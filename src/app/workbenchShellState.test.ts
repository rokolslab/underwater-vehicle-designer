import { describe, expect, it } from "vitest";
import {
  activateWorkspace,
  createWorkbenchShellState,
  engageWorkbench,
  isPrimaryWorkspace,
  isWorkspaceId,
  setNudgeStepMeters,
  workspaceIds,
} from "./workbenchShellState";

describe("workbench shell state", () => {
  it("starts in Geometry with the browser-validated nudge default", () => {
    expect(createWorkbenchShellState()).toEqual({
      activeWorkspace: "geometry",
      diagnosticsOpen: false,
      engaged: false,
      nudgeStepMeters: 0.05,
    });
  });

  it("engages the working shell without changing project state", () => {
    const initial = createWorkbenchShellState();
    const engaged = engageWorkbench(initial);

    expect(engaged).toEqual({ ...initial, engaged: true });
    expect(engageWorkbench(engaged)).toBe(engaged);
  });

  it("recognizes all five workspace tabs", () => {
    expect(workspaceIds).toEqual(["geometry", "equipment", "balance", "drawing", "data"]);
    expect(workspaceIds.every((workspace) => isWorkspaceId(workspace))).toBe(true);
    expect(isWorkspaceId("results")).toBe(false);
  });

  it("keeps Geometry and Equipment as primary workspaces", () => {
    expect(isPrimaryWorkspace("geometry")).toBe(true);
    expect(isPrimaryWorkspace("equipment")).toBe(true);
    expect(isPrimaryWorkspace("balance")).toBe(false);
  });

  it("activates a workspace immutably", () => {
    const initial = createWorkbenchShellState();
    const equipment = activateWorkspace(initial, "equipment");
    expect(equipment.activeWorkspace).toBe("equipment");
    expect(initial.activeWorkspace).toBe("geometry");
  });

  it("updates the view-only nudge step immutably", () => {
    const initial = createWorkbenchShellState();
    const updated = setNudgeStepMeters(initial, 0.1);
    expect(updated.nudgeStepMeters).toBe(0.1);
    expect(initial.nudgeStepMeters).toBe(0.05);
  });
});
