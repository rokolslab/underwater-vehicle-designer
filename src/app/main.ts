import "./styles.css";
import { createAppStateController, type LastEdited } from "./appState";
import { DEFAULT_WATER_DENSITY_KG_PER_M3 } from "../modules/balance/equipment-balance";
import type { ProjectCommand } from "../application/project/commands";
import { createDefaultProjectInputs } from "../application/project/defaults";
import { deriveProject } from "../application/project/derive";
import type { ProjectInputs, ProjectProfileInputs } from "../application/project/model";
import { projectProfileInputsWithViewToProfileState } from "../application/project/normalize";
import { createProjectStore } from "../application/project/store";
import { renderCanvasProfile, renderCanvasInteractionOverlay, syncOverlayCanvasSize, createCanvasProfileScale, canvasToBodyXz, bodyXzToCanvas, hitTestEquipmentXz } from "../modules/rendering/canvas2d";
import { renderTheoreticalDrawing } from "../modules/rendering/theoretical-drawing";
import { createHullScene3d, type HullScene3dStatusEventDetail } from "../modules/rendering/scene3d";
import { defaultScene3dSettings, normalizeScene3dSettings } from "../modules/rendering/viewSettings";
import { buildCsv } from "../modules/persistence/csv";
import { buildProjectJson } from "../modules/persistence/project-json";
import { download } from "../modules/persistence/download";
import { buildSvg } from "../modules/persistence/svg";
import { buildTheoreticalDrawingSvg } from "../modules/persistence/theoretical-drawing-svg";
import { renderEquipmentCompactList, equipmentIdFromEvent, isEquipmentDeleteEvent, isEquipmentRowSelectionEvent, readEquipmentUpdate, updateEquipmentRowsInteraction, type EquipmentRenderSelection } from "../modules/ui/equipment";
import { renderEquipmentInspector } from "../modules/ui/equipmentInspector";
import { makeDiagnosticsViewModel, renderDiagnostics } from "../modules/ui/diagnostics";
import { renderBalanceMetrics } from "../modules/ui/metrics";
import { IMPORT_MIGRATION_UI_STATUS, IMPORT_SUCCESS_UI_STATUS, UI_STATUS_CLASS_NAMES, UI_STATUS_DATA_ATTRIBUTE, uiStatusClassName, uiStatusDataValue, type UiSemanticStatus } from "../modules/ui/statusTokens";
import { bindScene3dControls, readScene3dControls, updateScene3dControlBounds, updateScene3dSectionControlState, writeScene3dControls, type Scene3dControlElements } from "../modules/ui/scene3dControls";
import { applyViewportModeControls, bindViewportModeControls, type ViewportModeControlElements } from "../modules/ui/viewportModeControls";
import { renderTable } from "../modules/ui/table";
import { renderWorkbenchSummary, renderWorkbenchSummaryRuntimeState } from "../modules/ui/workbenchSummary";
import { writeIntegerInput, writeNumericInput, type ControlElements } from "../modules/ui/controls";
import { geometryModePresentation, normalizeGeometryMode, type ProfileSnapshot } from "../modules/geometry/model";
import type { Scene3dCameraPreset, Scene3dSettings } from "../modules/rendering/model";
import { logger } from "../shared/logger";
import { createProjectEvaluationRuntime, type ProjectEvaluationPublication } from "./projectEvaluationRuntime";
import { prepareProjectImport, type PreparedProjectImportResult } from "./projectImport";
import { inputsAndViewToSerializableProject, type ProjectViewState } from "./projectProjection";
import { readStoredViewportMode, viewportModeStorageKey, writeStoredViewportMode, type ViewportMode } from "./viewportMode";
import {
  activateWorkspace,
  createWorkbenchShellState,
  engageWorkbench,
  isPrimaryWorkspace,
  isWorkspaceId,
  setNudgeStepMeters,
  type WorkspaceId,
} from "./workbenchShellState";
import {
  createDefaultInteractionState,
  selectEquipment,
  resolveSelectionAfterDelete,
  clearHover,
  hoverEquipment,
  type WorkbenchInteractionState,
} from "../modules/ui/interactionState";

function requiredElement<T extends HTMLElement>(selector: string, type: { new (): T }): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`Required element not found: ${selector}`);
  }
  return element;
}

function readWaterDensity(input: HTMLInputElement): number {
  const requested = Number(input.value);
  if (Number.isFinite(requested) && requested > 0) {
    logger.debug("water density read from UI", { waterDensityKgPerM3: requested });
    return requested;
  }

  logger.warn("water density normalized", { requested: input.value, fallback: DEFAULT_WATER_DENSITY_KG_PER_M3 });
  input.value = String(DEFAULT_WATER_DENSITY_KG_PER_M3);
  return DEFAULT_WATER_DENSITY_KG_PER_M3;
}

const inputs: ControlElements = {
  length: requiredElement("#length", HTMLInputElement),
  breadth: requiredElement("#breadth", HTMLInputElement),
  height: requiredElement("#height", HTMLInputElement),
  slenderness: requiredElement("#slenderness", HTMLInputElement),
  cylindricalInsertLength: requiredElement("#cylindrical-insert-length", HTMLInputElement),
  geometryMode: requiredElement("#geometry-mode", HTMLSelectElement),
  stations: requiredElement("#stations", HTMLInputElement),
  showGrid: requiredElement("#show-grid", HTMLInputElement),
  showPoints: requiredElement("#show-points", HTMLInputElement),
};

const scene3dControls: Scene3dControlElements = {
  mode: requiredElement("#scene3d-mode", HTMLSelectElement),
  opacity: requiredElement("#scene3d-opacity", HTMLInputElement),
  sectionType: requiredElement("#scene3d-section-type", HTMLSelectElement),
  sectionX: requiredElement("#scene3d-section-x", HTMLInputElement),
  sectionPlane: requiredElement("#scene3d-section-plane", HTMLSelectElement),
  sectionOffset: requiredElement("#scene3d-section-offset", HTMLInputElement),
};

const viewportModeControls: ViewportModeControlElements = {
  root: requiredElement("#visualization-panels", HTMLElement),
  buttons: Array.from(document.querySelectorAll<HTMLButtonElement>("#viewport-mode-controls [data-viewport-mode]")),
  drawingPanel: requiredElement("#side-viewport-panel", HTMLElement),
  scene3dPanel: requiredElement("#scene3d-viewport-panel", HTMLElement),
};
const viewportSummary = requiredElement("#viewport-summary", HTMLElement);
const cameraPresetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-camera-preset]"));
const resetCameraButton = requiredElement("#scene3d-reset-camera", HTMLButtonElement);
const fitModelButton = requiredElement("#scene3d-fit-model", HTMLButtonElement);

const canvas = requiredElement("#profile-canvas", HTMLCanvasElement);
const overlayCanvas = requiredElement("#profile-canvas-overlay", HTMLCanvasElement);
const theoreticalDrawingCanvas = requiredElement("#theoretical-drawing-canvas", HTMLCanvasElement);
const scene3dContainer = requiredElement("#hull-scene-3d", HTMLElement);
const scene3dFallback = requiredElement("#scene3d-fallback", HTMLElement);
const tableBody = requiredElement("#coordinate-rows", HTMLTableSectionElement);
const pointCountEl = requiredElement("#point-count", HTMLElement);
const equipmentList = requiredElement("#equipment-list", HTMLElement);
const equipmentInspector = requiredElement("#equipment-inspector", HTMLElement);
const diagnosticsQueue = requiredElement("#diagnostics-queue", HTMLElement);
const diagnosticsEmpty = requiredElement("#diagnostics-empty", HTMLElement);
const addEquipmentButton = requiredElement("#add-equipment", HTMLButtonElement);
const waterDensityInput = requiredElement("#water-density", HTMLInputElement);
const balanceMetrics = {
  totalMass: requiredElement("#balance-total-mass", HTMLElement),
  displacedVolume: requiredElement("#balance-displaced-volume", HTMLElement),
  weight: requiredElement("#balance-weight", HTMLElement),
  buoyancyForce: requiredElement("#balance-buoyancy-force", HTMLElement),
  netBuoyancy: requiredElement("#balance-net-buoyancy", HTMLElement),
  centerOfGravity: requiredElement("#balance-center-of-gravity", HTMLElement),
  centerOfBuoyancy: requiredElement("#balance-center-of-buoyancy", HTMLElement),
  momentArm: requiredElement("#balance-moment-arm", HTMLElement),
  deltaX: requiredElement("#balance-delta-x", HTMLElement),
  deltaY: requiredElement("#balance-delta-y", HTMLElement),
  bg: requiredElement("#balance-bg", HTMLElement),
  warnings: requiredElement("#balance-warnings", HTMLElement),
};
const workbenchSummary = {
  dimensions: requiredElement("#summary-dimensions", HTMLElement),
  geometryMode: requiredElement("#summary-geometry-mode", HTMLElement),
  stations: requiredElement("#summary-stations", HTMLElement),
  equipmentCount: requiredElement("#summary-equipment-count", HTMLElement),
  viewport: requiredElement("#summary-viewport", HTMLElement),
  operationStatus: requiredElement("#summary-operation-status", HTMLElement),
  constraints: requiredElement("#summary-constraints", HTMLElement),
  balance: requiredElement("#summary-balance", HTMLElement),
};
const projectImportNotice = requiredElement("#project-import-notice", HTMLElement);
const geometryFormula = requiredElement("#geometry-formula", HTMLElement);
const downloadSvgButton = requiredElement("#download-svg", HTMLButtonElement);
const downloadCsvButton = requiredElement("#download-csv", HTMLButtonElement);
const downloadProjectJsonButton = requiredElement("#download-project-json", HTMLButtonElement);
const uploadProjectJsonButton = requiredElement("#upload-project-json", HTMLButtonElement);
const projectJsonInput = requiredElement("#project-json-input", HTMLInputElement);
const downloadTheoreticalDrawingSvgButton = requiredElement("#download-theoretical-drawing-svg", HTMLButtonElement);
const resetButton = requiredElement("#reset", HTMLButtonElement);
const workbench = requiredElement(".workbench", HTMLElement);
const workspaceTabs = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-workspace-tab]"));
const primaryWorkspace = requiredElement("#primary-workspace", HTMLElement);
const balanceWorkspace = requiredElement("#balance-workspace", HTMLElement);
const outputWorkspace = requiredElement("#output-workspace", HTMLElement);
const compatibilityWorkspacePanels = Array.from(document.querySelectorAll<HTMLElement>("[data-compatibility-workspace]"));

const appState = createAppStateController(inputs);
const hullScene3d = createHullScene3d(scene3dContainer);

if (!hullScene3d.isAvailable) {
  scene3dFallback.classList.remove("is-hidden");
}

function showScene3dFallback(message: string): void {
  scene3dFallback.textContent = message;
  scene3dFallback.classList.remove("is-hidden");
}

function hideScene3dFallback(message: string): void {
  scene3dFallback.textContent = message;
  scene3dFallback.classList.add("is-hidden");
}

scene3dContainer.addEventListener("uvd:scene3d-status", (event) => {
  const detail = (event as CustomEvent<HullScene3dStatusEventDetail>).detail;
  if (detail.status === "contextLost") {
    showScene3dFallback("3D-контекст потерян. Боковой вид, 2D-экспорт и данные проекта остаются доступны.");
    logger.warn("3d fallback shown", { status: detail.status, reason: detail.reason });
    return;
  }

  if (detail.status === "contextRestored") {
    hideScene3dFallback("3D-контекст восстановлен. Если сцена не обновилась, используйте Fit model.");
    logger.info("[FIX] 3d fallback recovered", { status: detail.status, reason: detail.reason, hidden: true });
  }
});

interface UvdE2EHooksWindow extends Window {
  readonly __UVD_ENABLE_E2E_HOOKS__?: boolean;
  __UVD_E2E__?: {
    bodyXzToCanvasPoint?: (right: number, down: number) => { readonly x: number; readonly y: number } | null;
    scene3dCameraState?: () => unknown;
  };
}

function installE2ECanvasHook(): void {
  const e2eWindow = window as unknown as UvdE2EHooksWindow;
  if (!e2eWindow.__UVD_ENABLE_E2E_HOOKS__) return;

  e2eWindow.__UVD_E2E__ = {
    ...e2eWindow.__UVD_E2E__,
    bodyXzToCanvasPoint: (right: number, down: number) => {
      const publication = projectEvaluationRuntime.getPublication();
      if (!publication) return null;
      const scale = createCanvasProfileScale(canvas, publication.evaluation.hullGeometry);
      return bodyXzToCanvas(scale, right, down);
    },
  };
}

function writeGeometryModePresentation(geometryMode: unknown): void {
  const normalizedMode = normalizeGeometryMode(geometryMode);
  for (const option of inputs.geometryMode.options) {
    option.textContent = geometryModePresentation(option.value).label;
  }
  geometryFormula.textContent = geometryModePresentation(normalizedMode).formulaText;
}

const panelDetails = Array.from(document.querySelectorAll<HTMLDetailsElement>(".panel-details"));
const projectStore = createProjectStore(createDefaultProjectInputs());
let projectViewState: ProjectViewState = Object.freeze({
  showGrid: true,
  showPoints: true,
  scene3dSettings: defaultScene3dSettings,
});
let resizeFrame: number | null = null;
let projectImportRequestToken = 0;
let interactionState: WorkbenchInteractionState = createDefaultInteractionState();
let prevInteractionState: WorkbenchInteractionState = interactionState;
let preferredViewportMode: ViewportMode = readStoredViewportMode();
let appliedViewportMode: ViewportMode = preferredViewportMode;
let latestProjectOperationText = "Готово";
let latestProjectOperationStatus: UiSemanticStatus = "normal";
let workbenchShellState = createWorkbenchShellState();
let equipmentInspectionInitialized = false;
let equipmentXrayDefaultActive = false;
let sceneFitFrame: number | null = null;
document.body.dataset.activeWorkspace = workbenchShellState.activeWorkspace;

function markWorkbenchEngaged(): void {
  const nextState = engageWorkbench(workbenchShellState);
  if (nextState === workbenchShellState) return;
  workbenchShellState = nextState;
  document.body.dataset.workbenchEngaged = "true";
}

workbench.addEventListener("click", markWorkbenchEngaged, { capture: true });
workbench.addEventListener("input", markWorkbenchEngaged, { capture: true });
workbench.addEventListener("change", markWorkbenchEngaged, { capture: true });

function viewportWidth(): number {
  return window.matchMedia("(max-width: 899px)").matches ? Math.min(window.innerWidth, 899) : window.innerWidth;
}

function applyCurrentViewportMode(): void {
  const appliedMode = applyViewportModeControls(viewportModeControls, preferredViewportMode, viewportWidth());
  appliedViewportMode = appliedMode;
  renderViewportSummary(projectViewState.scene3dSettings, appliedMode);
  renderWorkbenchSummaryRuntimeState(workbenchSummary, {
    viewportText: viewportModeLabel(appliedMode),
    operationText: latestProjectOperationText,
    operationStatus: latestProjectOperationStatus,
  });
  logger.debug("viewport mode applied", { preferred: preferredViewportMode, applied: appliedMode, reason: preferredViewportMode === appliedMode ? "preferred" : "narrow-layout" });
}

function applyWorkspace(workspace: WorkspaceId): void {
  workbenchShellState = activateWorkspace(workbenchShellState, workspace);
  document.body.dataset.activeWorkspace = workspace;
  primaryWorkspace.hidden = !isPrimaryWorkspace(workspace);
  primaryWorkspace.dataset.activeWorkspace = workspace;
  balanceWorkspace.hidden = workspace !== "balance";
  outputWorkspace.hidden = workspace !== "drawing" && workspace !== "data";

  for (const panel of compatibilityWorkspacePanels) {
    const panelWorkspace = panel.dataset.compatibilityWorkspace;
    if (panel === balanceWorkspace) continue;
    panel.hidden = panelWorkspace !== workspace;
  }

  for (const tab of workspaceTabs) {
    const selected = tab.dataset.workspaceTab === workspace;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }

  if (workspace === "equipment" && !equipmentInspectionInitialized) {
    equipmentInspectionInitialized = true;
    equipmentXrayDefaultActive = true;
    try {
      if (localStorage.getItem(viewportModeStorageKey) === null) preferredViewportMode = "3d";
    } catch {
      preferredViewportMode = "3d";
    }
  }

  const workspaceSceneSettings = workspace === "equipment" && equipmentXrayDefaultActive
    ? { ...projectViewState.scene3dSettings, mode: "x-ray" as const }
    : projectViewState.scene3dSettings;
  writeScene3dControls(scene3dControls, workspaceSceneSettings);

  if (isPrimaryWorkspace(workspace)) {
    applyCurrentViewportMode();
    projectEvaluationRuntime.rerender();
    scheduleRenderResize();
    if (workspace === "equipment") scheduleSceneFit();
  }
  logger.debug("workspace activated", { workspace });
}

function scene3dSectionSummary(settings: Scene3dSettings): string {
  if (settings.section.type === "crossSectionX") return `поперечное X ${settings.section.x.toLocaleString("ru-RU")} м`;
  if (settings.section.type === "longitudinalPlane") return `${settings.section.plane.toUpperCase()} ${settings.section.offset.toLocaleString("ru-RU")} м`;
  return "нет";
}

function viewportModeLabel(mode: ViewportMode): string {
  if (mode === "side") return "Боковой вид";
  if (mode === "split") return "2D + 3D";
  return "3D";
}

function renderViewportSummary(settings: Scene3dSettings, appliedMode = viewportModeControls.root.dataset.viewportMode as ViewportMode | undefined): void {
  const mode = appliedMode === "side" || appliedMode === "split" || appliedMode === "3d" ? appliedMode : preferredViewportMode;
  const suppressed = preferredViewportMode === "split" && mode !== "split";
  const sideHint = mode === "3d" ? "; для SVG бокового вида выберите «Боковой вид»" : "";
  viewportSummary.textContent = `Viewport: ${viewportModeLabel(mode)}${suppressed ? " (2D + 3D недоступен на узком экране)" : ""}; сечение: ${scene3dSectionSummary(settings)}; прозрачность: ${settings.hullOpacity.toLocaleString("ru-RU")}${sideHint}`;
  logger.debug("viewport summary updated", { viewportMode: mode, sectionType: settings.section.type, hullOpacity: settings.hullOpacity });
}

function setProjectOperationStatus(message: string, status: UiSemanticStatus = "normal"): void {
  latestProjectOperationText = message;
  latestProjectOperationStatus = status;
  projectImportNotice.replaceChildren(message);
  projectImportNotice.classList.remove("is-hidden");
  projectImportNotice.classList.remove(...UI_STATUS_CLASS_NAMES);
  projectImportNotice.classList.add(uiStatusClassName(status));
  projectImportNotice.setAttribute(UI_STATUS_DATA_ATTRIBUTE, uiStatusDataValue(status));
  projectImportNotice.classList.toggle("project-import-notice--migration", status === "warning");
  renderWorkbenchSummaryRuntimeState(workbenchSummary, {
    viewportText: viewportModeLabel(appliedViewportMode),
    operationText: message,
    operationStatus: status,
  });
}

function scene3dBoundsFromSnapshot(snapshot: ProfileSnapshot) {
  return Object.freeze({
    totalLength: snapshot.extents.totalLength,
    maxHalfBreadthY: snapshot.extents.maxHalfBreadthY,
    maxHalfHeightZ: snapshot.extents.maxHalfHeightZ,
  });
}

function getInteractionState(): WorkbenchInteractionState {
  return interactionState;
}

function setInteractionState(
  next: WorkbenchInteractionState,
  trigger: string,
): void {
  if (next === interactionState) return;
  const prev = interactionState;
  interactionState = next;
  logger.debug("[ui.interaction]", {
    trigger,
    selectedEquipmentId: next.selectedEquipmentId,
    hoveredEquipmentId: next.hoveredEquipmentId,
    prevSelectedId: prev.selectedEquipmentId,
    prevHoveredId: prev.hoveredEquipmentId,
  });
}

function renderPublication(publication: ProjectEvaluationPublication): void {
  const { inputsSnapshot, evaluation } = publication;
  const currentInteraction = getInteractionState();
  const equipmentFocusState = focusedEquipmentField();
  const scene3dBounds = scene3dBoundsFromSnapshot(evaluation.hullGeometry);
  updateScene3dControlBounds(scene3dControls, scene3dBounds);
  const normalizedProjectSceneSettings = normalizeScene3dSettings(projectViewState.scene3dSettings, scene3dBounds);
  if (normalizedProjectSceneSettings !== projectViewState.scene3dSettings) {
    replaceProjectViewState({ ...projectViewState, scene3dSettings: normalizedProjectSceneSettings });
    writeScene3dControls(scene3dControls, normalizedProjectSceneSettings);
  }
  const scene3dSettings = workbenchShellState.activeWorkspace === "equipment" && equipmentXrayDefaultActive
    ? { ...normalizedProjectSceneSettings, mode: "x-ray" as const }
    : normalizedProjectSceneSettings;
  if (workbenchShellState.activeWorkspace === "equipment" && equipmentXrayDefaultActive) {
    writeScene3dControls(scene3dControls, scene3dSettings);
  }
  updateScene3dSectionControlState(scene3dControls);
  renderViewportSummary(scene3dSettings);

  logger.debug("project evaluation rendered", {
    length: evaluation.hullGeometry.state.length,
    breadth: evaluation.hullGeometry.state.breadth,
    height: evaluation.hullGeometry.state.height,
    cylindricalInsertLength: evaluation.hullGeometry.state.cylindricalInsertLength,
    totalLength: evaluation.hullGeometry.extents.totalLength,
    stations: evaluation.hullGeometry.state.stations,
    equipmentCount: inputsSnapshot.equipment.length,
    scene3dMode: scene3dSettings.mode,
    constraintIssueCount: evaluation.constraints.issues.length,
    invalidEquipmentCount: evaluation.constraints.issues.filter((issue) => issue.reason === "invalidEquipment").length,
    balanceWarningCount: evaluation.balance.warnings.length,
  });

  const interaction = {
    selectedEquipmentId: currentInteraction.selectedEquipmentId,
    hoveredEquipmentId: currentInteraction.hoveredEquipmentId,
  };

  renderCanvasProfile(canvas, evaluation.hullGeometry, projectViewState, inputsSnapshot.equipment, evaluation.constraints);
  syncOverlayCanvasSize(overlayCanvas, canvas);
  renderCanvasInteractionOverlay(overlayCanvas, canvas, evaluation.hullGeometry, inputsSnapshot.equipment, interaction);
  renderTheoreticalDrawing(theoreticalDrawingCanvas, evaluation.theoreticalDrawing);
  renderEquipment(publication);
  renderEquipmentInspector(equipmentInspector, inputsSnapshot.equipment, currentInteraction.selectedEquipmentId, evaluation.constraints, workbenchShellState.nudgeStepMeters);
  restoreEquipmentFocus(equipmentFocusState);
  renderDiagnostics(
    diagnosticsQueue,
    diagnosticsEmpty,
    makeDiagnosticsViewModel(inputsSnapshot.equipment, evaluation.constraints, evaluation.balance),
  );
  renderTable(tableBody, pointCountEl, evaluation.hullGeometry);
  renderBalanceMetrics(balanceMetrics, evaluation.balance);
  renderWorkbenchSummary(workbenchSummary, inputsSnapshot, evaluation);
  hullScene3d.render(evaluation.hullGeometry, inputsSnapshot.equipment, scene3dSettings, evaluation.constraints, interaction);
}

const projectEvaluationRuntime = createProjectEvaluationRuntime({
  derive: deriveProject,
  render: renderPublication,
  onError: (phase, error) => logger.error("project evaluation runtime failed", {
    phase,
    error: error instanceof Error ? error.message : String(error),
  }),
});

function renderCurrentViewsForSize(): void {
  const publication = projectEvaluationRuntime.getPublication();
  if (!publication) {
    hullScene3d.resize();
    return;
  }

  const currentInteraction = getInteractionState();
  const interaction = {
    selectedEquipmentId: currentInteraction.selectedEquipmentId,
    hoveredEquipmentId: currentInteraction.hoveredEquipmentId,
  };
  renderCanvasProfile(canvas, publication.evaluation.hullGeometry, projectViewState, publication.inputsSnapshot.equipment, publication.evaluation.constraints);
  syncOverlayCanvasSize(overlayCanvas, canvas);
  renderCanvasInteractionOverlay(overlayCanvas, canvas, publication.evaluation.hullGeometry, publication.inputsSnapshot.equipment, interaction);
  renderTheoreticalDrawing(theoreticalDrawingCanvas, publication.evaluation.theoreticalDrawing);
  hullScene3d.resize();
}

function scheduleRenderResize(): void {
  if (resizeFrame !== null) return;
  resizeFrame = window.requestAnimationFrame(() => {
    resizeFrame = null;
    renderCurrentViewsForSize();
  });
}

function scheduleSceneFit(): void {
  if (sceneFitFrame !== null) window.cancelAnimationFrame(sceneFitFrame);
  sceneFitFrame = window.requestAnimationFrame(() => {
    sceneFitFrame = null;
    renderCurrentViewsForSize();
    hullScene3d.fitModel();
  });
}

applyCurrentViewportMode();

const resizeObserver = typeof ResizeObserver === "undefined"
  ? null
  : new ResizeObserver(() => scheduleRenderResize());

resizeObserver?.observe(canvas);
resizeObserver?.observe(theoreticalDrawingCanvas);
resizeObserver?.observe(scene3dContainer);

for (const details of panelDetails) {
  details.addEventListener("toggle", () => {
    if (details.open) scheduleRenderResize();
  });
}

function focusedEquipmentField(): { id: string; field: string; root: "inspector" | "list"; selectionStart: number | null; selectionEnd: number | null } | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLInputElement || active instanceof HTMLSelectElement)) return null;
  const row = active.closest<HTMLElement>("[data-equipment-id], [data-equipment-editor-id]");
  const field = active.dataset.field;
  const id = row?.dataset.equipmentId ?? row?.dataset.equipmentEditorId;
  if (!id || !field) return null;

  return {
    id,
    field,
    root: active.closest("#equipment-inspector") ? "inspector" : "list",
    selectionStart: active instanceof HTMLInputElement ? active.selectionStart : null,
    selectionEnd: active instanceof HTMLInputElement ? active.selectionEnd : null,
  };
}

function restoreEquipmentFocus(focusState: ReturnType<typeof focusedEquipmentField>): void {
  if (!focusState) return;
  const root = focusState.root === "inspector" ? equipmentInspector : equipmentList;
  const idAttribute = focusState.root === "inspector" ? "data-equipment-editor-id" : "data-equipment-id";
  const selector = `[${idAttribute}="${CSS.escape(focusState.id)}"] [data-field="${CSS.escape(focusState.field)}"]`;
  const nextActive = root.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
  if (!nextActive) return;

  nextActive.focus({ preventScroll: true });
  if (nextActive instanceof HTMLInputElement && nextActive.type === "text" && focusState.selectionStart !== null) {
    nextActive.setSelectionRange(focusState.selectionStart, focusState.selectionEnd ?? focusState.selectionStart);
  }
  logger.debug("[FIX] equipment editor focus restored after render", { id: focusState.id, field: focusState.field });
}

function renderEquipment(publication: ProjectEvaluationPublication): void {
  const currentInteraction = getInteractionState();
  const selection: EquipmentRenderSelection = {
    selectedEquipmentId: currentInteraction.selectedEquipmentId,
    hoveredEquipmentId: currentInteraction.hoveredEquipmentId,
  };
  renderEquipmentCompactList(equipmentList, publication.inputsSnapshot.equipment, publication.evaluation.constraints, selection);
  prevInteractionState = currentInteraction;
}

function commitEquipmentEditFromElement(source: HTMLElement, eventType: "input" | "change"): void {
  const root = source.closest<HTMLElement>("[data-equipment-id], [data-equipment-editor-id]");
  const id = root?.dataset.equipmentId ?? root?.dataset.equipmentEditorId ?? null;
  if (!root || !id) {
    logger.warn("equipment edit ignored: selected equipment missing", { source: source.closest("#equipment-inspector") ? "inspector" : "row" });
    return;
  }
  const previousShape = projectStore.getSnapshot().equipment.find((item) => item.id === id)?.shape;
  const nextShape = root.querySelector<HTMLSelectElement>('[data-field="shape"]')?.value;
  const isShapeChange = source instanceof HTMLSelectElement && source.dataset.field === "shape" && previousShape !== nextShape;
  logger.debug("equipment edit committed from UI", {
    id,
    eventType,
    source: root.closest("#equipment-inspector") ? "inspector" : "row",
    fieldGroup: source.dataset.field === "shape" ? "shape" : source.dataset.field && ["x", "y", "z"].includes(source.dataset.field) ? "position" : "properties",
    patchShape: nextShape,
  });
  commitProjectCommand({
    type: "UpdateEquipment",
    id,
    update: readEquipmentUpdate(root, { includeDimensions: !isShapeChange }),
  });
}

function renderInteractionViews(): void {
  const currentInteraction = getInteractionState();
  if (currentInteraction === prevInteractionState) return;

  const publication = projectEvaluationRuntime.getPublication();
  if (!publication) return;

  const prevSelection: EquipmentRenderSelection = {
    selectedEquipmentId: prevInteractionState.selectedEquipmentId,
    hoveredEquipmentId: prevInteractionState.hoveredEquipmentId,
  };
  const nextSelection: EquipmentRenderSelection = {
    selectedEquipmentId: currentInteraction.selectedEquipmentId,
    hoveredEquipmentId: currentInteraction.hoveredEquipmentId,
  };

  updateEquipmentRowsInteraction(equipmentList, prevSelection, nextSelection);

  const interaction = {
    selectedEquipmentId: currentInteraction.selectedEquipmentId,
    hoveredEquipmentId: currentInteraction.hoveredEquipmentId,
  };

  if (currentInteraction.selectedEquipmentId !== prevInteractionState.selectedEquipmentId) {
    renderEquipmentInspector(equipmentInspector, publication.inputsSnapshot.equipment, currentInteraction.selectedEquipmentId, publication.evaluation.constraints, workbenchShellState.nudgeStepMeters);
  }

  renderCanvasInteractionOverlay(overlayCanvas, canvas, publication.evaluation.hullGeometry, publication.inputsSnapshot.equipment, interaction);
  hullScene3d.setEquipmentInteractionState(interaction);

  prevInteractionState = currentInteraction;
}

function canvasHitSlopMeters(scale: ReturnType<typeof createCanvasProfileScale>, event: PointerEvent | MouseEvent): number {
  const isCoarsePointer = event instanceof PointerEvent && event.pointerType !== "mouse";
  if (!isCoarsePointer) return 0;
  const center = canvasToBodyXz(scale, scale.width / 2, scale.height / 2);
  const offset = canvasToBodyXz(scale, scale.width / 2 + 12, scale.height / 2);
  return Math.abs(offset.bodyX - center.bodyX);
}

function readFileText(file: File): Promise<string> {
  logger.debug("project json file read started", { name: file.name, size: file.size });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") {
        logger.debug("project json file read completed", { name: file.name, bytes: reader.result.length });
        resolve(reader.result);
        return;
      }
      reject(new Error("Project file was not read as text."));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Project file read failed.")));
    reader.readAsText(file);
  });
}

function writeProfileControls(profile: ProjectProfileInputs, view: ProjectViewState): void {
  const profileState = projectProfileInputsWithViewToProfileState(profile, view);
  writeNumericInput(inputs.length, profileState.length);
  writeNumericInput(inputs.breadth, profileState.breadth);
  writeNumericInput(inputs.height, profileState.height);
  writeNumericInput(inputs.slenderness, profileState.slenderness);
  writeNumericInput(inputs.cylindricalInsertLength, profileState.cylindricalInsertLength);
  inputs.geometryMode.value = normalizeGeometryMode(profileState.geometryMode);
  writeGeometryModePresentation(profileState.geometryMode);
  writeIntegerInput(inputs.stations, profileState.stations);
  inputs.showGrid.checked = view.showGrid;
  inputs.showPoints.checked = view.showPoints;
  logger.debug("profile controls written from project json", {
    length: profileState.length,
    geometryMode: normalizeGeometryMode(profileState.geometryMode),
    breadth: profileState.breadth,
    height: profileState.height,
    slenderness: profileState.slenderness,
    stations: profileState.stations,
  });
}

function commitProfileFromControls(source: LastEdited): void {
  const profileState = appState.readState(source);
  commitProjectCommand({
    type: "ReplaceProfile",
    profile: {
      geometryMode: normalizeGeometryMode(profileState.geometryMode),
      length: profileState.length,
      breadth: profileState.breadth,
      height: profileState.height,
      cylindricalInsertLength: profileState.cylindricalInsertLength,
      stations: profileState.stations,
    },
  });
}

function replaceProjectViewState(view: ProjectViewState): void {
  projectViewState = Object.freeze({ ...view });
}

function commitProjectCommand(command: ProjectCommand): ProjectInputs {
  const before = projectStore.getSnapshot();
  const committed = projectStore.dispatch(command);
  if (committed !== before) renderCommittedState(committed);
  return committed;
}

function applyPreparedProjectImport(result: Extract<PreparedProjectImportResult, { ok: true }>): void {
  replaceProjectViewState(result.view);
  const committed = projectStore.dispatch({ type: "ReplaceProject", project: result.inputs });
  logger.debug("projectImportCommitted", {
    migrated: result.migratedFromVersion === 1,
    warningCount: result.warnings.length,
    equipmentCount: committed.equipment.length,
  });

  try {
    appState.setLastEdited("height");
    writeProfileControls(committed.profile, projectViewState);
    writeScene3dControls(scene3dControls, projectViewState.scene3dSettings);
    writeNumericInput(waterDensityInput, committed.balanceSettings.waterDensityKgPerM3);
  } catch (error) {
    logger.error("project json import post-commit controls failed", {
      phase: "postCommitControls",
      error: error instanceof Error ? error.message : String(error),
    });
    window.alert("Проект импортирован, но не удалось обновить элементы управления.");
    return;
  }

  try {
    setInteractionState(createDefaultInteractionState(), "import");
    renderCommittedState(committed);
    scheduleSceneFit();
  } catch (error) {
    window.alert("Проект импортирован, но не удалось обновить отображение.");
  }
}

function userFacingImportWarnings(warnings: readonly string[]): readonly string[] {
  const unique = new Set<string>();
  let equipmentNormalizationCount = 0;
  for (const warning of warnings) {
    if (/^(project\.equipment\[|equipment )/i.test(warning)) {
      equipmentNormalizationCount += 1;
      continue;
    }
    unique.add(warning);
  }
  if (equipmentNormalizationCount > 0) {
    unique.add(`Нормализованы данные оборудования (${equipmentNormalizationCount}). Проверьте выделенные строки.`);
  }
  return Object.freeze([...unique]);
}

function showProjectImportNotice(migratedFromVersion: 1 | undefined, warnings: readonly string[]): void {
  const messages = userFacingImportWarnings(warnings).filter((warning) => !warning.includes("старая ось z"));
  const semanticStatus = migratedFromVersion === 1 ? IMPORT_MIGRATION_UI_STATUS : IMPORT_SUCCESS_UI_STATUS;
  const migrationMessage = migratedFromVersion === 1
    ? "Проект v1 успешно преобразован в Body/SNAME-NED. Проверьте, что оборудование осталось на правильном (правом или левом) борту."
    : "Проект успешно импортирован.";
  projectImportNotice.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = migrationMessage;
  projectImportNotice.append(title);
  if (messages.length > 0) {
    const details = document.createElement("span");
    details.textContent = ` ${messages.join(" ")}`;
    projectImportNotice.append(details);
  }
  projectImportNotice.classList.remove("is-hidden");
  projectImportNotice.classList.remove(...UI_STATUS_CLASS_NAMES);
  projectImportNotice.classList.add(uiStatusClassName(semanticStatus));
  projectImportNotice.setAttribute(UI_STATUS_DATA_ATTRIBUTE, uiStatusDataValue(semanticStatus));
  projectImportNotice.classList.toggle("project-import-notice--migration", migratedFromVersion === 1);
  projectImportNotice.focus();
  logger.info("project json import notice shown", { migratedFromVersion, userWarningCount: messages.length });
  latestProjectOperationText = projectImportNotice.textContent || migrationMessage;
  latestProjectOperationStatus = semanticStatus;
  renderWorkbenchSummaryRuntimeState(workbenchSummary, {
    viewportText: viewportModeLabel(appliedViewportMode),
    operationText: latestProjectOperationText,
    operationStatus: latestProjectOperationStatus,
  });
}

type ProjectExportActionKind = "project-json" | "profile-svg" | "stations-csv" | "theoretical-svg";

function runProjectExportAction(kind: ProjectExportActionKind): void {
  logger.debug("project export action started", { kind, dataSource: kind === "project-json" ? "store" : "publication" });
  try {
    if (kind === "project-json") {
      download(
        "underwater-vehicle-project.json",
        "application/json;charset=utf-8",
        buildProjectJson(inputsAndViewToSerializableProject(projectStore.getSnapshot(), projectViewState)),
      );
      setProjectOperationStatus("Проект JSON сохранён.");
      logger.info("project export completed", { kind, dataSource: "store" });
      return;
    }

    const publication = projectEvaluationRuntime.getPublication();
    if (!publication) {
      setProjectOperationStatus("Экспорт недоступен: расчет проекта ещё не опубликован.", "warning");
      logger.warn("project export unavailable", { kind, dataSource: "publication" });
      return;
    }

    if (kind === "profile-svg") {
      download("underwater-vehicle-profile.svg", "image/svg+xml;charset=utf-8", buildSvg(publication.evaluation.hullGeometry));
      setProjectOperationStatus("SVG бокового вида сохранён.");
    } else if (kind === "stations-csv") {
      download("underwater-vehicle-profile.csv", "text/csv;charset=utf-8", buildCsv(publication.evaluation.hullGeometry));
      setProjectOperationStatus("CSV станций сохранён.");
    } else {
      download("underwater-vehicle-theoretical-drawing.svg", "image/svg+xml;charset=utf-8", buildTheoreticalDrawingSvg(publication.evaluation.theoreticalDrawing));
      setProjectOperationStatus("SVG теоретического чертежа сохранён.");
    }
    logger.info("project export completed", { kind, dataSource: "publication" });
  } catch (error) {
    setProjectOperationStatus("Не удалось выполнить экспорт. Подробности в журнале.", "error");
    logger.error("project export action failed", {
      kind,
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    logger.debug("project export action completed", { kind });
  }
}

function renderCommittedState(inputsSnapshot: ProjectInputs): void {
  const profile = projectProfileInputsWithViewToProfileState(inputsSnapshot.profile, projectViewState);
  logger.debug("profile render started", { source: appState.getLastEdited(), equipmentCount: inputsSnapshot.equipment.length });
  writeGeometryModePresentation(profile.geometryMode);
  projectEvaluationRuntime.commit(inputsSnapshot);
}

inputs.length.addEventListener("input", () => commitProfileFromControls(appState.getLastEdited()));
inputs.breadth.addEventListener("input", () => commitProfileFromControls(appState.getLastEdited()));
inputs.slenderness.addEventListener("input", () => commitProfileFromControls("slenderness"));
inputs.height.addEventListener("input", () => commitProfileFromControls("height"));
inputs.cylindricalInsertLength.addEventListener("input", () => commitProfileFromControls(appState.getLastEdited()));
inputs.geometryMode.addEventListener("change", () => commitProfileFromControls(appState.getLastEdited()));
inputs.stations.addEventListener("input", () => commitProfileFromControls(appState.getLastEdited()));
inputs.showGrid.addEventListener("change", () => {
  replaceProjectViewState({ ...projectViewState, showGrid: inputs.showGrid.checked });
  projectEvaluationRuntime.rerender();
});
inputs.showPoints.addEventListener("change", () => {
  replaceProjectViewState({ ...projectViewState, showPoints: inputs.showPoints.checked });
  projectEvaluationRuntime.rerender();
});
waterDensityInput.addEventListener("input", () => {
  const snapshot = projectStore.getSnapshot();
  commitProjectCommand({
    type: "ReplaceBalanceSettings",
    balanceSettings: { ...snapshot.balanceSettings, waterDensityKgPerM3: readWaterDensity(waterDensityInput) },
  });
});
bindScene3dControls(scene3dControls, () => {
  const publication = projectEvaluationRuntime.getPublication();
  if (!publication) return;
  const scene3dSettings = normalizeScene3dSettings(readScene3dControls(scene3dControls), scene3dBoundsFromSnapshot(publication.evaluation.hullGeometry));
  equipmentXrayDefaultActive = false;
  replaceProjectViewState({ ...projectViewState, scene3dSettings });
  updateScene3dSectionControlState(scene3dControls);
  renderViewportSummary(scene3dSettings);
  projectEvaluationRuntime.rerender();
});
bindViewportModeControls(viewportModeControls, (mode) => {
  preferredViewportMode = writeStoredViewportMode(mode);
  applyCurrentViewportMode();
  scheduleRenderResize();
});

for (const tab of workspaceTabs) {
  tab.addEventListener("click", () => {
    const workspace = tab.dataset.workspaceTab;
    if (isWorkspaceId(workspace)) applyWorkspace(workspace);
  });
  tab.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const currentIndex = workspaceTabs.indexOf(tab);
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const nextTab = workspaceTabs[(currentIndex + direction + workspaceTabs.length) % workspaceTabs.length];
    nextTab?.focus();
    nextTab?.click();
  });
}
for (const button of cameraPresetButtons) {
  button.addEventListener("click", () => {
    const preset = button.dataset.cameraPreset;
    if (preset !== "side" && preset !== "top" && preset !== "front" && preset !== "isometry") return;
    hullScene3d.setCameraPreset(preset as Scene3dCameraPreset);
    logger.info("3d camera preset selected", { preset });
  });
}
resetCameraButton.addEventListener("click", () => {
  hullScene3d.resetCamera();
  logger.info("3d camera reset requested");
});
fitModelButton.addEventListener("click", () => {
  hullScene3d.fitModel();
  logger.info("3d camera fit requested");
});
window.addEventListener("resize", () => {
  applyCurrentViewportMode();
  scheduleRenderResize();
});
window.addEventListener("beforeunload", () => {
  if (resizeFrame !== null) {
    window.cancelAnimationFrame(resizeFrame);
    resizeFrame = null;
  }
  if (sceneFitFrame !== null) {
    window.cancelAnimationFrame(sceneFitFrame);
    sceneFitFrame = null;
  }
  resizeObserver?.disconnect();
  hullScene3d.dispose();
});

addEquipmentButton.addEventListener("click", () => {
  const equipmentPanel = addEquipmentButton.closest<HTMLDetailsElement>("details");
  if (equipmentPanel) equipmentPanel.open = true;
  const before = projectStore.getSnapshot();
  const beforeIds = before.equipment.map((e) => e.id);
  const committed = projectStore.dispatch({ type: "AddEquipment" });
  if (committed === before) return;
  const newId = committed.equipment.map((e) => e.id).find((id) => !beforeIds.includes(id));
  if (newId) {
    setInteractionState(
      selectEquipment(createDefaultInteractionState(), newId),
      "add",
    );
  }
  renderCommittedState(committed);
  logger.info("equipment added by user", { count: committed.equipment.length });
});

equipmentList.addEventListener("click", (event) => {
  if (isEquipmentDeleteEvent(event)) {
    const id = equipmentIdFromEvent(event);
    if (!id) return;
    if (!window.confirm("Удалить выбранное оборудование?")) {
      logger.debug("[ui.equipment] delete cancelled", { id, result: "cancelled" });
      return;
    }
    logger.debug("[ui.equipment] delete confirmed", { id, result: "confirmed" });
    const before = projectStore.getSnapshot();
    const beforeIds = before.equipment.map((e) => e.id);
    const currentSelectionId = getInteractionState().selectedEquipmentId;
    const currentHoverId = getInteractionState().hoveredEquipmentId;
    const committed = projectStore.dispatch({ type: "DeleteEquipment", id });
    if (committed === before) return;
    const afterIds = committed.equipment.map((e) => e.id);
    let nextInteraction = interactionState;
    if (currentSelectionId === id) {
      const resolvedId = resolveSelectionAfterDelete(currentSelectionId, id, beforeIds, afterIds);
      nextInteraction = { ...nextInteraction, selectedEquipmentId: resolvedId };
    }
    if (currentHoverId === id) {
      nextInteraction = { ...nextInteraction, hoveredEquipmentId: null };
    }
    if (nextInteraction !== interactionState) {
      setInteractionState(Object.freeze(nextInteraction), "delete");
    }
    renderCommittedState(committed);
    logger.info("equipment deleted by user", { id, count: committed.equipment.length });
    return;
  }

  if (!isEquipmentRowSelectionEvent(event)) return;
  const rowId = equipmentIdFromEvent(event);
  if (!rowId) return;
  const nextState = selectEquipment(getInteractionState(), rowId);
  setInteractionState(nextState, "row");
  renderInteractionViews();
});

equipmentList.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  commitEquipmentEditFromElement(target, "change");
});

equipmentList.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || target instanceof HTMLSelectElement) return;
  commitEquipmentEditFromElement(target, "input");
});

equipmentInspector.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target instanceof HTMLSelectElement && target.matches("[data-nudge-step]")) {
    const requestedStep = Number(target.value);
    if ([0.01, 0.05, 0.1, 0.5].includes(requestedStep)) {
      workbenchShellState = setNudgeStepMeters(workbenchShellState, requestedStep);
    }
    return;
  }
  if (target instanceof HTMLInputElement) return;
  commitEquipmentEditFromElement(target, "change");
});

equipmentInspector.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || target instanceof HTMLSelectElement) return;
  commitEquipmentEditFromElement(target, "input");
});

equipmentInspector.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const button = target.closest<HTMLButtonElement>('[data-action="nudge-equipment"]');
  if (!button) return;
  const axis = button.dataset.axis;
  const direction = Number(button.dataset.direction);
  if ((axis !== "x" && axis !== "y" && axis !== "z") || (direction !== -1 && direction !== 1)) return;

  const selectedId = getInteractionState().selectedEquipmentId;
  const selected = projectStore.getSnapshot().equipment.find((item) => item.id === selectedId);
  if (!selected) return;
  const position = {
    ...selected.position,
    [axis]: Number((selected.position[axis] + workbenchShellState.nudgeStepMeters * direction).toFixed(4)),
  };
  commitProjectCommand({ type: "UpdateEquipment", id: selected.id, update: { position } });
});

equipmentList.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.closest("input, select, textarea, button, [data-action]")) return;
  const row = target.closest<HTMLElement>("[data-equipment-id]");
  if (!row) return;
  event.preventDefault();
  const rowId = row.dataset.equipmentId;
  if (!rowId) return;
  const nextState = selectEquipment(getInteractionState(), rowId);
  setInteractionState(nextState, "keyboard");
  renderInteractionViews();
});

canvas.addEventListener("pointerup", (event) => {
  const publication = projectEvaluationRuntime.getPublication();
  if (!publication) return;
  const equipment = publication.inputsSnapshot.equipment;
  if (equipment.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  const cssX = event.clientX - rect.left;
  const cssY = event.clientY - rect.top;
  if (cssX < 0 || cssY < 0 || cssX > rect.width || cssY > rect.height) return;

  const scale = createCanvasProfileScale(canvas, publication.evaluation.hullGeometry);
  const { bodyX, bodyZ } = canvasToBodyXz(scale, cssX, cssY);

  const totalLength = publication.evaluation.hullGeometry.extents.totalLength;
  if (Math.abs(bodyX) > totalLength / 2 + 2 || Math.abs(bodyZ) > scale.yLimit + 2) return;

  const hitId = hitTestEquipmentXz(bodyX, bodyZ, equipment, canvasHitSlopMeters(scale, event));
  if (!hitId) return;
  const nextState = selectEquipment(getInteractionState(), hitId);
  setInteractionState(nextState, "canvas");
  renderInteractionViews();
});

diagnosticsQueue.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const entry = target.closest<HTMLElement>(".diagnostics-entry");
  if (!entry) return;
  navigateDiagnosticsEntry(entry);
});

diagnosticsQueue.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const entry = target.closest<HTMLElement>(".diagnostics-entry");
  if (!entry) return;
  event.preventDefault();
  navigateDiagnosticsEntry(entry);
});

function navigateDiagnosticsEntry(entry: HTMLElement): void {
  const equipmentId = entry.dataset.diagnosticsTarget;
  if (!equipmentId) return;

  const row = equipmentList.querySelector<HTMLElement>(`[data-equipment-id="${CSS.escape(equipmentId)}"]`);
  if (!row) {
    logger.warn("diagnostics target missing from equipment list", { targetId: equipmentId });
    return;
  }

  const details = row.closest<HTMLDetailsElement>("details");
  if (details && !details.open) details.open = true;

  const nextState = selectEquipment(getInteractionState(), equipmentId);
  setInteractionState(nextState, "diagnostics");
  renderInteractionViews();

  row.scrollIntoView({ behavior: "smooth", block: "nearest" });
  row.focus({ preventScroll: true });
  logger.debug("diagnostics navigation completed", { targetId: equipmentId, openedPanel: Boolean(details), focusTarget: "equipment-row" });
}

function clearCoarsePointerHover(event: PointerEvent): boolean {
  if (event.pointerType === "mouse") return false;
  const nextState = clearHover(getInteractionState());
  setInteractionState(nextState, "coarse-pointer");
  renderInteractionViews();
  return true;
}

equipmentList.addEventListener("pointerover", (event) => {
  if (clearCoarsePointerHover(event)) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const row = target.closest<HTMLElement>("[data-equipment-id]");
  if (!row) return;
  const id = row.dataset.equipmentId;
  if (!id) return;
  if (getInteractionState().hoveredEquipmentId === id) return;
  const nextState = hoverEquipment(getInteractionState(), id);
  setInteractionState(nextState, "hover");
  renderInteractionViews();
});

equipmentList.addEventListener("pointerout", (event) => {
  if (event.relatedTarget && event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest("[data-equipment-id]")) return;
  const nextState = clearHover(getInteractionState());
  setInteractionState(nextState, "hover");
  renderInteractionViews();
});

diagnosticsQueue.addEventListener("pointerover", (event) => {
  if (clearCoarsePointerHover(event)) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  const entry = target.closest<HTMLElement>(".diagnostics-entry[data-diagnostics-target]");
  if (!entry) return;
  const equipmentId = entry.dataset.diagnosticsTarget;
  if (!equipmentId) return;
  if (getInteractionState().hoveredEquipmentId === equipmentId) return;
  const nextState = hoverEquipment(getInteractionState(), equipmentId);
  setInteractionState(nextState, "hover");
  renderInteractionViews();
});

diagnosticsQueue.addEventListener("pointerout", (event) => {
  if (event.relatedTarget && event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest(".diagnostics-entry[data-diagnostics-target]")) return;
  const nextState = clearHover(getInteractionState());
  setInteractionState(nextState, "hover");
  renderInteractionViews();
});

downloadSvgButton.addEventListener("click", () => {
  runProjectExportAction("profile-svg");
});

downloadCsvButton.addEventListener("click", () => {
  runProjectExportAction("stations-csv");
});

downloadProjectJsonButton.addEventListener("click", () => {
  runProjectExportAction("project-json");
});

uploadProjectJsonButton.addEventListener("click", () => {
  logger.debug("project json import file picker requested");
  projectJsonInput.click();
});

projectJsonInput.addEventListener("change", async () => {
  const file = projectJsonInput.files?.[0];
  if (!file) return;
  const requestToken = projectImportRequestToken + 1;
  projectImportRequestToken = requestToken;

  try {
    let json: string;
    try {
      json = await readFileText(file);
    } catch (error) {
      if (requestToken !== projectImportRequestToken) return;
      logger.error("project json import file read failed", {
        phase: "fileRead",
        fileName: file.name,
        error: error instanceof Error ? error.message : String(error),
      });
      setProjectOperationStatus("Не удалось прочитать файл проекта.", "error");
      return;
    }
    if (requestToken !== projectImportRequestToken) return;

    const result = prepareProjectImport(json);
    if (requestToken !== projectImportRequestToken) return;
    if (!result.ok) {
      logger.warn("project json import rejected", { phase: "prepare", fileName: file.name, error: result.error });
      setProjectOperationStatus(result.error, "error");
      return;
    }

    applyPreparedProjectImport(result);
    if (result.warnings.length > 0) {
      logger.warn("project json import completed with normalization warnings", {
        fileName: file.name,
        warningCount: result.warnings.length,
      });
    }
    showProjectImportNotice(result.migratedFromVersion, result.warnings);
    logger.info("project json import completed", { fileName: file.name, equipmentCount: result.inputs.equipment.length });
  } catch (error) {
    logger.error("project json import failed unexpectedly", {
      phase: "prepare",
      fileName: file.name,
      error: error instanceof Error ? error.message : String(error),
    });
    setProjectOperationStatus("Не удалось обработать файл проекта.", "error");
  } finally {
    if (requestToken === projectImportRequestToken) projectJsonInput.value = "";
  }
});

downloadTheoreticalDrawingSvgButton.addEventListener("click", () => {
  runProjectExportAction("theoretical-svg");
});

resetButton.addEventListener("click", () => {
  appState.setLastEdited("slenderness");
  replaceProjectViewState({ ...projectViewState, showGrid: true, showPoints: true });
  const defaultProject = createDefaultProjectInputs();
  const committed = projectStore.dispatch({
    type: "ReplaceProject",
    project: {
      ...defaultProject,
      balanceSettings: { ...defaultProject.balanceSettings, waterDensityKgPerM3: DEFAULT_WATER_DENSITY_KG_PER_M3 },
    },
  });
  setInteractionState(createDefaultInteractionState(), "reset");
  writeProfileControls(committed.profile, projectViewState);
  writeScene3dControls(scene3dControls, projectViewState.scene3dSettings);
  waterDensityInput.value = String(DEFAULT_WATER_DENSITY_KG_PER_M3);
  renderCommittedState(committed);
  scheduleSceneFit();
});

try {
  logger.info("application started");
  writeProfileControls(projectStore.getSnapshot().profile, projectViewState);
  writeScene3dControls(scene3dControls, projectViewState.scene3dSettings);
  waterDensityInput.value = String(DEFAULT_WATER_DENSITY_KG_PER_M3);
  renderCommittedState(projectStore.getSnapshot());
  installE2ECanvasHook();
} catch (error) {
  logger.error("application initialization failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  throw error;
}
