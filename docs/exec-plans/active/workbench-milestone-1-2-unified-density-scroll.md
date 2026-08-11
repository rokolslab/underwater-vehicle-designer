---
status: completed
created: 2026-08-11
completed: 2026-08-11
parent: workbench-milestone-1-1-density-live-viewport.md
---

# Corrective Execution Plan: Milestone 1.2

Unified Density, Scrolling And Non-Overlapping Diagnostics

## Problem / Goal

The previous correction over-constrained Equipment to the viewport height and
applied compact shell rules unevenly. On shorter or scaled browser windows,
Equipment cannot page-scroll, the 3D surface can be clipped, compatibility
workspaces are visually larger, and the diagnostics drawer can still resolve
to the earlier fixed-position rule and overlap content.

The goal is one compact application-shell density across all five workspaces,
normal document scrolling whenever content exceeds the window, a fully usable
3D surface, and diagnostics that always participate in layout flow.

## Decisions

- The latest product decision supersedes the Milestone 1.1 desktop Equipment
  page-scroll suppression. Equipment may page-scroll when required.
- Geometry, Equipment, Balance, Drawing and Data share compact shell, tab,
  heading, button and panel density.
- Equipment list and inspector may retain local overflow where useful, but no
  ancestor may make content unreachable.
- Global diagnostics are an in-flow panel below the Equipment work area and
  must never use fixed positioning or overlap another panel.
- Engineering/domain/persistence boundaries remain unchanged.
- Balance, Drawing and Data receive density/layout normalization only, not a
  deep workflow redesign.

## Implementation Sequence

1. Remove workspace-specific document scroll locks and fixed-height shell
   assumptions.
2. Apply compact shell/header/tabs/control density to all five workspaces.
3. Give the persistent 2D/3D surface a responsive minimum height and re-run
   the existing fit pipeline after layout changes.
4. Override diagnostics positioning with the active Equipment selector and
   keep it in the grid/document flow.
5. Update E2E contracts for scroll reachability, non-overlap, uniform density
   and camera framing.
6. Capture Equipment, Geometry and compatibility screenshots at 1280x800 and
   run the complete regression suite.

## Progress

- [x] Record the superseding scroll and density decisions.
- [x] Implement unified shell density and scroll behavior.
- [x] Remove diagnostics overlap.
- [x] Verify 3D framing and viewport reachability.
- [x] Pass tests/build/E2E and browser screenshot acceptance.

## Discoveries

- The earlier diagnostics rule had a more specific fixed-position selector than
  the first corrective override. The active Equipment selector now explicitly
  resolves it to `position: static` in the workspace grid.
- The viewport-height shell made lower Equipment content unreachable under
  browser scaling and short windows. Restoring normal document flow is more
  robust than combining nested list/inspector scroll areas with a fixed center.
- Compatibility workspaces inherited the old topbar and tab sizing because the
  first density pass was scoped to primary workspaces. Density now starts at
  the active application shell and applies consistently to all five tabs.
- Playwright 1.62 downloads an Ubuntu fallback browser for the Alpine dev
  container. The fallback requires Alpine `gcompat`; Alpine Chromium itself
  could not create a headless WebGL context in this environment.

## Verification Results

- Vitest: 46 files, 391 tests passed.
- Production build: passed; the existing bundle-size warning remains.
- Encoding: 280 files checked, 0 warnings, 0 errors.
- Chromium E2E: 19 tests passed, including rapid editing, live X/Y/Z and
  nudge, camera stability, Equipment scroll reachability, Geometry clipping,
  compact compatibility chrome and diagnostics non-overlap.
- Browser screenshots confirm the complete hull and selected equipment remain
  visible in the live 3D viewport while list and coordinate controls are
  present at 1280x800 and 1600x900.
- Acceptance screenshots are stored in
  `assets/workbench-milestone-1-1/`, including the 1280x800 full-page
  Equipment view that proves diagnostics remain below the work area.

## Out Of Scope

- Engineering calculations, `ProjectInputs`, JSON or export changes.
- Deep redesign of Balance, Drawing or Data.
- CAD gizmos, drag placement or direct manipulation.
