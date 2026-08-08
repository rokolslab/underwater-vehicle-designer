import * as THREE from "three";
import type { ProfileSnapshot } from "../geometry/model";
import type { EquipmentConstraintReport, EquipmentConstraintStatus } from "../equipment/constraints";
import { equipmentStatus, equipmentStatusSummary } from "../equipment/constraints";
import type { EquipmentItem } from "../equipment/model";
import { logger } from "../../shared/logger";
import { buildHullMeshData, hullMeshSignature, isSameHullMeshSignature, type HullMeshSignature } from "./mesh";
import { createEquipmentMaterial, createEquipmentMesh, equipmentSignature } from "./equipment3d";
import type { Scene3dCameraPreset, Scene3dSection, Scene3dSettings, SectionRetainedHalfSpace } from "./model";
import { defaultScene3dSettings } from "./viewSettings";
import {
  bodyAxisToThree,
  bodyClippingPlaneToThree,
  type BodyClippingPlane,
} from "./coordinate-adapter";

export interface HullScene3dInteractionState {
  readonly selectedEquipmentId: string | null;
  readonly hoveredEquipmentId: string | null;
}

export type HullScene3dStatus = "available" | "unavailable" | "contextLost" | "contextRestored";

export interface HullScene3dStatusEventDetail {
  readonly status: HullScene3dStatus;
  readonly reason: string | null;
}

export interface HullScene3d {
  readonly isAvailable: boolean;
  readonly failureReason: string | null;
  readonly render: (
    snapshot: ProfileSnapshot,
    equipment?: readonly EquipmentItem[],
    settings?: Scene3dSettings,
    report?: EquipmentConstraintReport,
    interaction?: HullScene3dInteractionState,
  ) => void;
  readonly setEquipmentInteractionState: (interaction: HullScene3dInteractionState) => void;
  readonly setCameraPreset: (preset: Scene3dCameraPreset) => void;
  readonly resetCamera: () => void;
  readonly fitModel: () => void;
  readonly orbitBy: (deltaRotationX: number, deltaRotationY: number) => void;
  readonly zoomBy: (factor: number) => void;
  readonly resize: () => void;
  readonly dispose: () => void;
}

interface HullScene3dCameraState {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly target: { readonly x: number; readonly y: number; readonly z: number };
  readonly distance: number;
  readonly rotationX: number;
  readonly rotationY: number;
  readonly preset: Scene3dCameraPreset | "custom";
}

interface Scene3dE2EHooksWindow extends Window {
  readonly __UVD_ENABLE_E2E_HOOKS__?: boolean;
  __UVD_E2E__?: {
    bodyXzToCanvasPoint?: (right: number, down: number) => { readonly x: number; readonly y: number } | null;
    scene3dCameraState?: () => HullScene3dCameraState | null;
  };
}

interface ViewState {
  readonly target: THREE.Vector3;
  rotationX: number;
  rotationY: number;
  distance: number;
  preset: Scene3dCameraPreset | "custom";
  isDragging: boolean;
  activePointerId: number | null;
  lastPointerX: number;
  lastPointerY: number;
}

const initialRotationX = -Math.atan(1 / Math.sqrt(2));
const initialRotationY = Math.PI / 4;
const solidBodyOpacity = 0.9;
const xrayWireOpacity = 0.44;
const solidWireOpacity = 0.28;
let axisSchemeLogged = false;

export const scene3dCameraPresetRotations: Record<Scene3dCameraPreset, { readonly rotationX: number; readonly rotationY: number }> = Object.freeze({
  side: Object.freeze({ rotationX: 0, rotationY: 0 }),
  top: Object.freeze({ rotationX: -Math.PI / 2, rotationY: 0 }),
  front: Object.freeze({ rotationX: 0, rotationY: Math.PI / 2 }),
  isometry: Object.freeze({ rotationX: initialRotationX, rotationY: initialRotationY }),
});

function createGeometry(snapshot: ProfileSnapshot): THREE.BufferGeometry {
  const mesh = buildHullMeshData(snapshot);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(mesh.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

function createAxisLabel(text: string, color: string, position: THREE.Vector3, scale: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    context.font = "600 28px sans-serif";
    context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const material = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.name = `body-axis-label:${text}`;
  sprite.position.copy(position);
  sprite.scale.set(scale * 3.6, scale * 0.45, 1);
  return sprite;
}

export function createBodyAxisHelper(length: number): THREE.Group {
  const helper = new THREE.Group();
  helper.name = "body-axis-helper";
  const axisLength = Math.max(length, 0.1);
  const labelOffset = axisLength * 1.15;
  const axes = [
    { axis: "x" as const, label: "X — нос", color: 0xdc2626 },
    { axis: "y" as const, label: "Y — правый борт", color: 0x16a34a },
    { axis: "z" as const, label: "Z — вниз", color: 0x2563eb },
  ];

  for (const { axis, label, color } of axes) {
    const mapped = bodyAxisToThree(axis);
    const direction = new THREE.Vector3(mapped.x, mapped.y, mapped.z);
    const arrow = new THREE.ArrowHelper(direction, new THREE.Vector3(), axisLength, color, axisLength * 0.12, axisLength * 0.06);
    arrow.name = `body-axis:${axis}`;
    arrow.userData.bodyAxis = axis;
    helper.add(arrow);
    helper.add(createAxisLabel(label, `#${color.toString(16).padStart(6, "0")}`, direction.multiplyScalar(labelOffset), axisLength));
  }

  if (!axisSchemeLogged) {
    logger.info("3d body axis scheme initialized", {
      sourceFrame: "Body/SNAME-NED",
      targetFrame: "Three.js",
      axisMapping: "three=(body.x,-body.z,body.y)",
      labels: axes.map(({ label }) => label),
    });
    axisSchemeLogged = true;
  }
  return helper;
}

interface RendererResult {
  readonly renderer: THREE.WebGLRenderer | null;
  readonly failureReason: string | null;
}

function createRenderer(container: HTMLElement): RendererResult {
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xffffff, 1);
    container.append(renderer.domElement);
    renderer.domElement.className = "scene3d-canvas";
    return { renderer, failureReason: null };
  } catch (error) {
    const failureReason = error instanceof Error ? error.message : String(error);
    logger.warn("3d renderer initialization failed", {
      error: failureReason,
    });
    return { renderer: null, failureReason };
  }
}

function updateCamera(camera: THREE.PerspectiveCamera, viewState: ViewState): void {
  camera.position.set(viewState.target.x, viewState.target.y, viewState.target.z + viewState.distance);
  camera.lookAt(viewState.target);
  camera.updateProjectionMatrix();
}

type CameraFramingReason = "initial" | "geometryChanged" | "explicitFit" | "explicitReset";

function frameSnapshot(
  camera: THREE.PerspectiveCamera,
  viewState: ViewState,
  snapshot: ProfileSnapshot,
  reason: CameraFramingReason,
): void {
  const previousDistance = viewState.distance;
  const maxSectionAxis = Math.max(
    snapshot.extents.maxRadius,
    snapshot.extents.maxHalfBreadthY,
    snapshot.extents.maxHalfHeightZ,
  );
  const boundingRadius = Math.hypot(snapshot.extents.totalLength / 2, maxSectionAxis);
  const verticalFov = THREE.MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.1));
  const limitingFov = Math.max(0.1, Math.min(verticalFov, horizontalFov));
  viewState.target.set(0, 0, 0);
  viewState.distance = Math.max((boundingRadius / Math.sin(limitingFov / 2)) * 1.12, 2);
  camera.near = Math.max(0.01, viewState.distance / 100);
  camera.far = viewState.distance * 20;
  updateCamera(camera, viewState);
  logger.debug("3d camera framing applied", {
    reason,
    totalLength: snapshot.extents.totalLength,
    maxRadius: snapshot.extents.maxRadius,
    maxSectionAxis,
    aspect: camera.aspect,
    previousDistance,
    nextDistance: viewState.distance,
  });
}

export function retainedHalfSpaceForSection(section: Exclude<Scene3dSection, { type: "disabled" }>): SectionRetainedHalfSpace {
  if (section.type === "crossSectionX") return "x<=offset";
  return section.plane === "xy" ? "z<=offset" : "y<=offset";
}

export function bodyClippingPlaneForSection(
  section: Exclude<Scene3dSection, { type: "disabled" }>,
): BodyClippingPlane {
  if (section.type === "crossSectionX") {
    return Object.freeze({ normal: Object.freeze({ x: -1, y: 0, z: 0 }), constant: section.x });
  }

  if (section.plane === "xy") {
    return Object.freeze({ normal: Object.freeze({ x: 0, y: 0, z: -1 }), constant: section.offset });
  }

  return Object.freeze({ normal: Object.freeze({ x: 0, y: -1, z: 0 }), constant: section.offset });
}

export function clippingPlanesForSection(section: Scene3dSection): THREE.Plane[] {
  if (section.type === "disabled") return [];
  const bodyPlane = bodyClippingPlaneForSection(section);
  const threePlane = bodyClippingPlaneToThree(bodyPlane);
  logger.debug("3d body clipping plane converted", {
    sourceFrame: "Body/SNAME-NED",
    targetFrame: "Three.js",
    section,
    retainedHalfSpace: retainedHalfSpaceForSection(section),
    bodyPlane,
    threePlane,
  });
  return [new THREE.Plane(
    new THREE.Vector3(threePlane.normal.x, threePlane.normal.y, threePlane.normal.z),
    threePlane.constant,
  )];
}

export function transformClippingPlanesToWorld(
  localPlanes: readonly THREE.Plane[],
  matrixWorld: THREE.Matrix4,
): THREE.Plane[] {
  return localPlanes.map((plane) => plane.clone().applyMatrix4(matrixWorld));
}

export function clippingPlanesForSettings(settings: Scene3dSettings): THREE.Plane[] {
  return clippingPlanesForSection(settings.section);
}

function applyViewSettings(
  bodyMaterial: THREE.MeshStandardMaterial,
  wireMaterial: THREE.LineBasicMaterial,
  settings: Scene3dSettings,
): void {
  if (settings.mode === "solid") {
    bodyMaterial.transparent = true;
    bodyMaterial.opacity = solidBodyOpacity;
    bodyMaterial.depthWrite = true;
    wireMaterial.opacity = solidWireOpacity;
  } else {
    bodyMaterial.transparent = true;
    bodyMaterial.opacity = settings.hullOpacity;
    bodyMaterial.depthWrite = false;
    wireMaterial.opacity = xrayWireOpacity;
  }

  bodyMaterial.needsUpdate = true;
  wireMaterial.needsUpdate = true;
  logger.debug("3d view settings applied", {
    mode: settings.mode,
    opacity: bodyMaterial.opacity,
    depthWrite: bodyMaterial.depthWrite,
  });
}

export function createHullScene3d(container: HTMLElement): HullScene3d {
  const rendererResult = createRenderer(container);
  const renderer = rendererResult.renderer;
  let isContextLost = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1000);
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    metalness: 0.08,
    roughness: 0.42,
    transparent: true,
    opacity: solidBodyOpacity,
    depthWrite: true,
  });
  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x134e4a, transparent: true, opacity: solidWireOpacity });
  const equipmentMaterials = {
    ok: createEquipmentMaterial("ok"),
    outsideHull: createEquipmentMaterial("outsideHull"),
    intersects: createEquipmentMaterial("intersects"),
    invalidEquipment: createEquipmentMaterial("invalidEquipment"),
  };

  const equipmentSelectionMaterials: Record<EquipmentConstraintStatus, THREE.MeshStandardMaterial> = {
    ok: new THREE.MeshStandardMaterial({ color: 0x0b7f77, metalness: 0.04, roughness: 0.36, emissive: 0x0b7f77, emissiveIntensity: 0.35, transparent: false, depthWrite: true }),
    outsideHull: new THREE.MeshStandardMaterial({ color: 0xbd3434, metalness: 0.04, roughness: 0.36, emissive: 0xbd3434, emissiveIntensity: 0.35, transparent: false, depthWrite: true }),
    intersects: new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.04, roughness: 0.36, emissive: 0xd97706, emissiveIntensity: 0.35, transparent: false, depthWrite: true }),
    invalidEquipment: new THREE.MeshStandardMaterial({ color: 0xbd3454, metalness: 0.04, roughness: 0.36, emissive: 0xbd3454, emissiveIntensity: 0.35, transparent: false, depthWrite: true }),
  };

  const equipmentHoverMaterials: Record<EquipmentConstraintStatus, THREE.MeshStandardMaterial> = {
    ok: new THREE.MeshStandardMaterial({ color: 0x38a19c, metalness: 0.04, roughness: 0.36, emissive: 0x0b7f77, emissiveIntensity: 0.15, transparent: false, depthWrite: true }),
    outsideHull: new THREE.MeshStandardMaterial({ color: 0xe05555, metalness: 0.04, roughness: 0.36, emissive: 0xbd3434, emissiveIntensity: 0.15, transparent: false, depthWrite: true }),
    intersects: new THREE.MeshStandardMaterial({ color: 0xeba028, metalness: 0.04, roughness: 0.36, emissive: 0xd97706, emissiveIntensity: 0.15, transparent: false, depthWrite: true }),
    invalidEquipment: new THREE.MeshStandardMaterial({ color: 0xe05565, metalness: 0.04, roughness: 0.36, emissive: 0xbd3454, emissiveIntensity: 0.15, transparent: false, depthWrite: true }),
  };

  const equipmentMeshMap = new Map<string, { mesh: THREE.Mesh; status: EquipmentConstraintStatus }>();
  let prevSelection3dId: string | null = null;
  let prevHover3dId: string | null = null;
  const hullGroup = new THREE.Group();
  const equipmentGroup = new THREE.Group();
  const axisHelper = createBodyAxisHelper(0.75);
  const viewState: ViewState = {
    target: new THREE.Vector3(),
    rotationX: initialRotationX,
    rotationY: initialRotationY,
    distance: 6,
    preset: "isometry",
    isDragging: false,
    activePointerId: null,
    lastPointerX: 0,
    lastPointerY: 0,
  };
  let currentHull: THREE.Object3D | null = null;
  let currentSignature: HullMeshSignature | null = null;
  let currentEquipmentSignature: string | null = null;
  let localClippingPlanes: THREE.Plane[] = [];
  let currentSnapshot: ProfileSnapshot | null = null;
  let worldClippingPlanes: THREE.Plane[] = [];
  let lastRenderInput: {
    readonly snapshot: ProfileSnapshot;
    readonly equipment: readonly EquipmentItem[];
    readonly settings: Scene3dSettings;
    readonly report?: EquipmentConstraintReport;
    readonly interaction?: HullScene3dInteractionState;
  } | null = null;

  function dispatchStatus(status: HullScene3dStatus, reason: string | null): void {
    container.dispatchEvent(new CustomEvent<HullScene3dStatusEventDetail>("uvd:scene3d-status", {
      detail: { status, reason },
    }));
  }

  scene.background = new THREE.Color(0xffffff);
  scene.add(hullGroup);
  scene.add(equipmentGroup);
  scene.add(axisHelper);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa99c, 1.6));

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(3, 6, 8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xf8fafc, 0.8);
  fillLight.position.set(-5, -3, 4);
  scene.add(fillLight);

  function draw(): void {
    if (!renderer || isContextLost) return;
    renderer.render(scene, camera);
  }

  function applySceneRotation(): void {
    currentHull?.rotation.set(viewState.rotationX, viewState.rotationY, 0);
    equipmentGroup.rotation.set(viewState.rotationX, viewState.rotationY, 0);
    axisHelper.rotation.set(viewState.rotationX, viewState.rotationY, 0);
    updateWorldClippingPlanes();
  }

  function resize(): void {
    if (!renderer) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const previousDistance = viewState.distance;
    updateCamera(camera, viewState);
    draw();
    logger.debug("3d scene resized", { width, height, framingReason: "resizePreserve", previousDistance, nextDistance: viewState.distance });
  }

  function disposeCurrentHull(): void {
    if (currentHull) {
      hullGroup.remove(currentHull);
      currentHull.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) {
          object.geometry.dispose();
        }
      });
      currentHull = null;
      currentSignature = null;
    }
  }
  function disposeEquipmentMeshes(): void {
    equipmentGroup.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
      }
    });
    equipmentGroup.clear();
    equipmentMeshMap.clear();
    prevSelection3dId = null;
    prevHover3dId = null;
    currentEquipmentSignature = null;
  }

  function updateWorldClippingPlanes(): void {
    if (worldClippingPlanes.length === 0) return;
    currentHull?.updateMatrixWorld(true);
    const matrixWorld = currentHull?.matrixWorld ?? new THREE.Matrix4();
    const transformedPlanes = transformClippingPlanesToWorld(localClippingPlanes, matrixWorld);

    for (let index = 0; index < transformedPlanes.length; index += 1) {
      worldClippingPlanes[index].copy(transformedPlanes[index]);
    }

    logger.debug("[FIX] 3d clipping planes transformed", {
      count: worldClippingPlanes.length,
      rotationX: currentHull?.rotation.x ?? null,
      rotationY: currentHull?.rotation.y ?? null,
      planes: transformedPlanes.map((plane) => ({ normal: plane.normal.toArray(), constant: plane.constant })),
    });
  }

  function updateClippingPlanes(settings: Scene3dSettings): void {
    localClippingPlanes = clippingPlanesForSettings(settings);
    worldClippingPlanes = localClippingPlanes.map((plane) => plane.clone());
    if (renderer) renderer.localClippingEnabled = worldClippingPlanes.length > 0;
    bodyMaterial.clippingPlanes = worldClippingPlanes;
    wireMaterial.clippingPlanes = worldClippingPlanes;
    bodyMaterial.needsUpdate = true;
    wireMaterial.needsUpdate = true;
    updateWorldClippingPlanes();
  }
  function replaceEquipment(
    items: readonly EquipmentItem[],
    report: EquipmentConstraintReport | undefined,
  ): void {
    try {
      disposeEquipmentMeshes();
      const equipmentIds = new Set(items.map((item) => item.id));
      for (const id of report?.statusById.keys() ?? []) {
        if (!equipmentIds.has(id)) logger.warn("3d status map references missing equipment", { id });
      }

      for (const item of items) {
        try {
          const status = equipmentStatus(report, item.id);
          const mesh = createEquipmentMesh(item, equipmentMaterials[status]);
          mesh.userData.status = status;
          equipmentGroup.add(mesh);
          equipmentMeshMap.set(item.id, { mesh, status });
        } catch (error) {
          logger.error("3d equipment mesh creation failed", {
            id: item.id,
            shape: item.shape,
            status: equipmentStatus(report, item.id),
            error: error instanceof Error ? error.message : String(error),
          });
          throw error;
        }
      }
      applySceneRotation();
      currentEquipmentSignature = equipmentSignature(items, report);
      logger.debug("3d equipment meshes replaced", {
        count: items.length,
        signature: currentEquipmentSignature,
        statusSummary: equipmentStatusSummary(report),
      });
    } catch (error) {
      logger.error("3d equipment mesh replacement failed", {
        count: items.length,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
  function restoreEquipmentMaterial(mesh: THREE.Mesh, originalStatus: EquipmentConstraintStatus): void {
    mesh.material = equipmentMaterials[originalStatus];
    mesh.material.needsUpdate = true;
  }

  function setEquipmentInteractionState(interaction: HullScene3dInteractionState): void {
    if (!renderer) return;

    const selectedId = interaction.selectedEquipmentId;
    const hoveredId = interaction.selectedEquipmentId === interaction.hoveredEquipmentId
      ? null
      : interaction.hoveredEquipmentId;

    const toRestore = new Set<string>();
    if (prevSelection3dId && prevSelection3dId !== selectedId && prevSelection3dId !== hoveredId) {
      toRestore.add(prevSelection3dId);
    }
    if (prevHover3dId && prevHover3dId !== selectedId && prevHover3dId !== hoveredId) {
      toRestore.add(prevHover3dId);
    }
    if (prevSelection3dId === prevHover3dId && prevSelection3dId && prevSelection3dId !== selectedId && prevSelection3dId !== hoveredId) {
      toRestore.add(prevSelection3dId);
    }

    for (const id of toRestore) {
      const entry = equipmentMeshMap.get(id);
      if (entry) {
        restoreEquipmentMaterial(entry.mesh, entry.status);
      }
    }

    if (hoveredId) {
      const entry = equipmentMeshMap.get(hoveredId);
      if (entry) {
        entry.mesh.material = equipmentHoverMaterials[entry.status];
        entry.mesh.material.needsUpdate = true;
      } else {
        logger.debug("[rendering.3d] hovered equipment not in mesh map", { equipmentId: hoveredId });
      }
    }

    if (selectedId) {
      const entry = equipmentMeshMap.get(selectedId);
      if (entry) {
        entry.mesh.material = equipmentSelectionMaterials[entry.status];
        entry.mesh.material.needsUpdate = true;
      } else {
        logger.debug("[rendering.3d] selected equipment not in mesh map", { equipmentId: selectedId });
      }
    }

    prevSelection3dId = selectedId;
    prevHover3dId = hoveredId;
    draw();
  }

  function replaceHull(snapshot: ProfileSnapshot): void {
    try {
      disposeCurrentHull();

      const geometry = createGeometry(snapshot);
      const body = new THREE.Mesh(geometry, bodyMaterial);
      const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geometry), wireMaterial);
      const group = new THREE.Group();
      group.add(body);
      group.add(wire);
      group.rotation.set(viewState.rotationX, viewState.rotationY, 0);
      currentHull = group;
      currentSignature = hullMeshSignature(snapshot);
      hullGroup.add(group);
      updateWorldClippingPlanes();
      const framingReason: CameraFramingReason = currentSnapshot ? "geometryChanged" : "initial";
      currentSnapshot = snapshot;
      frameSnapshot(camera, viewState, snapshot, framingReason);
      logger.debug("3d hull mesh replaced", {
        points: snapshot.smoothPoints.length,
        totalLength: snapshot.extents.totalLength,
        cylindricalInsertLength: snapshot.state.cylindricalInsertLength,
      });
    } catch (error) {
      logger.error("3d hull geometry replacement failed", {
        mode: "replaceHull",
        totalLength: snapshot.extents.totalLength,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  function render(
    snapshot: ProfileSnapshot,
    equipment: readonly EquipmentItem[] = [],
    settings: Scene3dSettings = defaultScene3dSettings,
    report?: EquipmentConstraintReport,
    interaction?: HullScene3dInteractionState,
  ): void {
    if (!renderer) return;
    lastRenderInput = { snapshot, equipment, settings, report, interaction };
    if (isContextLost) return;
    applyViewSettings(bodyMaterial, wireMaterial, settings);
    updateClippingPlanes(settings);
    const nextSignature = hullMeshSignature(snapshot);
    if (!isSameHullMeshSignature(currentSignature, nextSignature)) {
      replaceHull(snapshot);
      replaceEquipment(equipment, report);
    } else {
      const nextEquipmentSignature = equipmentSignature(equipment, report);
      if (currentEquipmentSignature !== nextEquipmentSignature) {
        replaceEquipment(equipment, report);
      }
    }
    if (interaction) {
      setEquipmentInteractionState(interaction);
    }
    resize();
  }

  function onPointerDown(event: PointerEvent): void {
    if (!event.isPrimary || viewState.isDragging) return;
    viewState.isDragging = true;
    viewState.activePointerId = event.pointerId;
    viewState.lastPointerX = event.clientX;
    viewState.lastPointerY = event.clientY;
    container.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent): void {
    if (!viewState.isDragging || viewState.activePointerId !== event.pointerId || !currentHull) return;
    event.preventDefault();
    const dx = event.clientX - viewState.lastPointerX;
    const dy = event.clientY - viewState.lastPointerY;
    viewState.lastPointerX = event.clientX;
    viewState.lastPointerY = event.clientY;
    orbitBy(dy * 0.008, dx * 0.008);
  }

  function orbitBy(deltaRotationX: number, deltaRotationY: number): void {
    if (!renderer || !currentHull) {
      logger.warn("3d camera command ignored", { command: "orbitBy", reason: renderer ? "missingSnapshot" : "rendererUnavailable" });
      return;
    }

    const previous = { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance };
    viewState.rotationY += deltaRotationY;
    viewState.rotationX = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, viewState.rotationX + deltaRotationX));
    viewState.preset = "custom";
    applySceneRotation();
    draw();
    logger.debug("3d camera command applied", {
      command: "orbitBy",
      previous,
      next: { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance },
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }

  function onPointerUp(event: PointerEvent): void {
    if (viewState.activePointerId !== event.pointerId) return;
    viewState.isDragging = false;
    viewState.activePointerId = null;
    if (container.hasPointerCapture(event.pointerId)) {
      container.releasePointerCapture(event.pointerId);
    }
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    zoomBy(event.deltaY > 0 ? 1.08 : 0.92);
  }

  function onKeyDown(event: KeyboardEvent): void {
    const orbitStep = event.shiftKey ? 0.18 : 0.08;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      orbitBy(-orbitStep, 0);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "orbitBy" });
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      orbitBy(orbitStep, 0);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "orbitBy" });
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      orbitBy(0, -orbitStep);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "orbitBy" });
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      orbitBy(0, orbitStep);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "orbitBy" });
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomBy(0.92);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "zoomBy" });
      return;
    }
    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      zoomBy(1.08);
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "zoomBy" });
      return;
    }
    if (event.key === "0") {
      event.preventDefault();
      resetCamera();
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "resetCamera" });
      return;
    }
    if (event.key.toLowerCase() === "f") {
      event.preventDefault();
      fitModel();
      logger.debug("3d keyboard camera command handled", { key: event.key, command: "fitModel" });
    }
  }

  function onContextLost(event: Event): void {
    event.preventDefault();
    isContextLost = true;
    dispatchStatus("contextLost", "webglcontextlost");
    logger.warn("3d renderer context lost", { reason: "webglcontextlost" });
  }

  function onContextRestored(): void {
    isContextLost = false;
    dispatchStatus("contextRestored", "webglcontextrestored");
    logger.info("3d renderer context restored");
    if (lastRenderInput) {
      logger.debug("3d renderer context restored with last render input", {
        hasSnapshot: true,
        equipmentCount: lastRenderInput.equipment.length,
      });
      render(lastRenderInput.snapshot, lastRenderInput.equipment, lastRenderInput.settings, lastRenderInput.report, lastRenderInput.interaction);
    }
  }

  function zoomBy(factor: number): void {
    if (!renderer) {
      logger.warn("3d camera command ignored", { command: "zoomBy", reason: "rendererUnavailable" });
      return;
    }

    const previous = { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance };
    viewState.distance = Math.max(1, Math.min(viewState.distance * factor, 200));
    updateCamera(camera, viewState);
    draw();
    logger.debug("3d camera command applied", {
      command: "zoomBy",
      previous,
      next: { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance },
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }

  function setCameraPreset(preset: Scene3dCameraPreset): void {
    if (!renderer || !currentHull) {
      logger.warn("3d camera command ignored", { command: "setCameraPreset", preset, reason: renderer ? "missingSnapshot" : "rendererUnavailable" });
      return;
    }

    const previous = { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance };
    const rotation = scene3dCameraPresetRotations[preset];
    viewState.rotationX = rotation.rotationX;
    viewState.rotationY = rotation.rotationY;
    viewState.preset = preset;
    applySceneRotation();
    draw();
    logger.debug("3d camera command applied", {
      command: "setCameraPreset",
      preset,
      previous,
      next: { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance },
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }

  function fitModel(): void {
    if (!renderer || !currentSnapshot) {
      logger.warn("3d camera command ignored", { command: "fitModel", reason: renderer ? "missingSnapshot" : "rendererUnavailable" });
      return;
    }

    const previous = { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance };
    frameSnapshot(camera, viewState, currentSnapshot, "explicitFit");
    draw();
    logger.debug("3d camera command applied", {
      command: "fitModel",
      previous,
      next: { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance },
      fitBounds: {
        totalLength: currentSnapshot.extents.totalLength,
        maxHalfBreadthY: currentSnapshot.extents.maxHalfBreadthY,
        maxHalfHeightZ: currentSnapshot.extents.maxHalfHeightZ,
      },
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }

  function resetCamera(): void {
    if (!renderer || !currentSnapshot) {
      logger.warn("3d camera command ignored", { command: "resetCamera", reason: renderer ? "missingSnapshot" : "rendererUnavailable" });
      return;
    }

    setCameraPreset("isometry");
    const previous = { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance };
    frameSnapshot(camera, viewState, currentSnapshot, "explicitReset");
    draw();
    logger.debug("3d camera command applied", {
      command: "resetCamera",
      previous,
      next: { rotationX: viewState.rotationX, rotationY: viewState.rotationY, distance: viewState.distance },
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
  }

  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerup", onPointerUp);
  container.addEventListener("pointercancel", onPointerUp);
  container.addEventListener("wheel", onWheel, { passive: false });
  container.addEventListener("keydown", onKeyDown);
  renderer?.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer?.domElement.addEventListener("webglcontextrestored", onContextRestored);
  resize();
  logger.debug("3d scene created", { hasRenderer: Boolean(renderer) });

  function dispose(): void {
    container.removeEventListener("pointerdown", onPointerDown);
    container.removeEventListener("pointermove", onPointerMove);
    container.removeEventListener("pointerup", onPointerUp);
    container.removeEventListener("pointercancel", onPointerUp);
    container.removeEventListener("wheel", onWheel);
    container.removeEventListener("keydown", onKeyDown);
    renderer?.domElement.removeEventListener("webglcontextlost", onContextLost);
    renderer?.domElement.removeEventListener("webglcontextrestored", onContextRestored);
    disposeCurrentHull();
    disposeEquipmentMeshes();
    bodyMaterial.dispose();
    wireMaterial.dispose();
    Object.values(equipmentMaterials).forEach((material) => material.dispose());
    Object.values(equipmentSelectionMaterials).forEach((material) => material.dispose());
    Object.values(equipmentHoverMaterials).forEach((material) => material.dispose());
    axisHelper.traverse((object) => {
      if (object instanceof THREE.Sprite) {
        object.material.map?.dispose();
        object.material.dispose();
      }
    });
    renderer?.dispose();
    renderer?.domElement.remove();
    logger.debug("3d scene disposed");
  }

  function getCameraState(): HullScene3dCameraState | null {
    if (!renderer) return null;
    return Object.freeze({
      position: Object.freeze({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
      target: Object.freeze({ x: viewState.target.x, y: viewState.target.y, z: viewState.target.z }),
      distance: viewState.distance,
      rotationX: viewState.rotationX,
      rotationY: viewState.rotationY,
      preset: viewState.preset,
    });
  }

  const e2eWindow = window as unknown as Scene3dE2EHooksWindow;
  if (e2eWindow.__UVD_ENABLE_E2E_HOOKS__) {
    e2eWindow.__UVD_E2E__ = {
      ...e2eWindow.__UVD_E2E__,
      scene3dCameraState: getCameraState,
    };
  }

  return {
    isAvailable: Boolean(renderer),
    failureReason: rendererResult.failureReason,
    render,
    setEquipmentInteractionState,
    setCameraPreset,
    resetCamera,
    fitModel,
    orbitBy,
    zoomBy,
    resize,
    dispose,
  };
}
