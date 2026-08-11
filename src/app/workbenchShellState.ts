export type WorkspaceId = "geometry" | "equipment" | "balance" | "drawing" | "data";

export interface WorkbenchShellState {
  readonly activeWorkspace: WorkspaceId;
  readonly diagnosticsOpen: boolean;
  readonly engaged: boolean;
  readonly nudgeStepMeters: number;
}

export const workspaceIds: readonly WorkspaceId[] = Object.freeze([
  "geometry",
  "equipment",
  "balance",
  "drawing",
  "data",
]);

export function isWorkspaceId(value: string | undefined): value is WorkspaceId {
  return workspaceIds.includes(value as WorkspaceId);
}

export function createWorkbenchShellState(): WorkbenchShellState {
  return Object.freeze({
    activeWorkspace: "geometry",
    diagnosticsOpen: false,
    engaged: false,
    nudgeStepMeters: 0.05,
  });
}

export function engageWorkbench(state: WorkbenchShellState): WorkbenchShellState {
  if (state.engaged) return state;
  return Object.freeze({ ...state, engaged: true });
}

export function activateWorkspace(state: WorkbenchShellState, activeWorkspace: WorkspaceId): WorkbenchShellState {
  if (state.activeWorkspace === activeWorkspace) return state;
  return Object.freeze({ ...state, activeWorkspace });
}

export function setNudgeStepMeters(state: WorkbenchShellState, nudgeStepMeters: number): WorkbenchShellState {
  if (state.nudgeStepMeters === nudgeStepMeters) return state;
  return Object.freeze({ ...state, nudgeStepMeters });
}

export function isPrimaryWorkspace(workspace: WorkspaceId): boolean {
  return workspace === "geometry" || workspace === "equipment";
}
