---
status: completed
created: 2026-08-09
completed: 2026-08-09
parent: workbench-milestone-1.md
---

# Corrective Execution Plan: Milestone 1.1

Density And Live Viewport Correction

> Superseded for scrolling, unified workspace density and diagnostics placement
> by `workbench-milestone-1-2-unified-density-scroll.md`. The engineering and
> camera invariants recorded here remain applicable.

## Problem / Goal

Milestone 1 established the required shell and data flow, but its visual
acceptance was too weak. At desktop sizes, oversized chrome pushes the actual
Three.js canvas below the visible editing area. Geometry controls also respond
to browser width instead of their narrow context-column width and can clip.

The goal is to make Geometry and Equipment behave as dense engineering
workspaces. At 1600x900 and 1280x800, Equipment list, the complete hull with
selected equipment, and selected X/Y/Z controls must be simultaneously visible
without page-level scrolling. Presence of viewport DOM alone is not acceptance.

## Scope

- Viewport-height desktop shell for Equipment; Geometry remains in normal
  document flow with page scrolling when needed.
- Independent overflow for Equipment list and inspector.
- Compact viewport toolbar with the Three.js canvas as the dominant surface.
- Stable first-entry framing and deliberate re-fit on load/reset/hull geometry
  changes, but never on equipment placement edits.
- Container-aware Geometry controls with no clipping.
- Systematic desktop density tokens and component rules.
- Browser acceptance and screenshots at 1600x900, 1280x800 and 390x844.
- Regression coverage for page overflow, viewport visibility, camera stability,
  rapid editing and export compatibility.

## Architectural Invariants

- Engineering calculations and `ProjectInputs` contracts remain unchanged.
- Existing command/reducer/derive/publication flow remains canonical.
- View-only layout and camera behavior do not enter project JSON.
- Body/SNAME-NED and selection/status independence remain unchanged.
- No direct manipulation, CAD gizmos or new placement calculations.
- Balance, Drawing and Data remain compatibility surfaces without redesign.

## Target Interaction Architecture

Desktop Equipment is a bounded application surface below the shell header:

```text
compact list (own scroll) | toolbar + live canvas | inspector (own scroll)
                         global diagnostics drawer
```

The central canvas remains visible while either side surface scrolls. Secondary
3D settings may collapse into a compact toolbar, but viewport mode, display
mode, camera presets and fit remain directly reachable.

Geometry uses the same persistent viewport and a container-query-aware context
panel. Primary dimensions precede method and traceability details.

## Implementation Sequence

1. Capture baseline panel/canvas rectangles and screenshots in Chromium.
2. Introduce density tokens and bound the desktop primary workspace to the
   available viewport height.
3. Recompose viewport chrome into a compact toolbar and maximize canvas height.
4. Add controlled fit scheduling for Equipment entry, load/reset and hull
   geometry changes; preserve camera during X/Y/Z and nudge edits.
5. Reflow Geometry controls by context-container width and lower formula
   prominence.
6. Extend E2E assertions for desktop page overflow, simultaneous visibility,
   Geometry clipping and camera stability.
7. Run tests/build/encoding/full Chromium E2E and capture final acceptance
   screenshots, including a before/after equipment movement pair.

## Browser Acceptance Criteria

- At 1600x900 and 1280x800, selected list row, complete hull and selected
  equipment, and inspector X/Y/Z controls are visible simultaneously without
  page-level vertical scrolling.
- Changing or nudging X/Y/Z produces visible movement with unchanged camera
  framing.
- Equipment list and inspector scroll internally when their content exceeds
  available height.
- First Equipment entry in 3D X-Ray frames the complete hull.
- Project load/reset and hull geometry changes produce a usable frame.
- Geometry has no horizontal clipping at 1600x900 or 1280x800.
- Mobile 390x844 preserves inspect/edit context and has no horizontal overflow.

## Risks

- `details` and legacy viewport wrappers impose intrinsic heights that can
  defeat grid `min-height: 0`; every ancestor in the bounded path must be
  checked in-browser.
- Re-fitting from the broad publication path can accidentally reset the camera
  during equipment edits. Fit must be triggered by explicit workspace/project/
  hull events, not every publication.
- Container-query fallbacks must keep existing mobile behavior usable.
- Fixed diagnostics can obscure the canvas if workspace height does not reserve
  its collapsed footprint.

## Decisions

- Milestone 1 functional acceptance remains valid, but its visual/browser
  acceptance is superseded by this corrective plan.
- Desktop density starts from 34px controls, 13-14px body text, 40px tabs,
  12-16px panel padding and 6-10px related gaps, then is adjusted from browser
  evidence.
- Desktop Equipment uses no page scroll for its primary editing workflow.
- Geometry is not height-locked and retains normal page scrolling.
- All workspaces use a continuous dark shell background; light paper is scoped
  to panels and canvases rather than a page-level lower band.
- Auto-fit is event-driven and must not run for equipment coordinate edits.
- Balance, Drawing and Data receive no deep redesign in this increment.

## Progress

- [x] Record corrective problem, scope, invariants and acceptance gates.
- [x] Capture baseline browser geometry and screenshots.
- [x] Implement bounded Equipment workspace and compact viewport chrome.
- [x] Implement stable event-driven framing.
- [x] Implement container-aware Geometry layout and density pass.
- [x] Add regression checks.
- [x] Pass tests, build, encoding and full Chromium E2E.
- [x] Pass visual acceptance and save required screenshots.
- [x] Correct the over-broad Geometry scroll lock and remove the lower paper
  background band from all workspaces.

## Discoveries

- The primary height failure came from a hidden side-view `<details>` panel:
  the new desktop `display: grid` rule overrode native `[hidden]`, so both 2D
  and 3D surfaces contributed intrinsic height. An explicit `[hidden]` rule
  restored single-pane sizing.
- The existing Three.js renderer already fits initial and changed geometry and
  preserves camera state for equipment-only mesh updates. The correction only
  needed post-layout fit on Equipment entry plus import/reset.
- Container queries are required even at 1600px because the Geometry context
  column remains approximately 350px wide.
- The inspector markup already renders exactly one minus and one plus per axis;
  a unit assertion now protects the six-button contract.
- Screenshot review showed a 190px mobile sticky scene remains the useful
  compromise; desktop density rules are isolated behind `min-width: 941px`.
- The original density pass incorrectly coupled Geometry to Equipment's
  viewport-height scroll lock. Only Equipment requires page scroll suppression;
  Geometry now uses `height: auto` and verified document scrolling.
- The light strip under compatibility panels came from the legacy `body`
  gradient switching to `--paper` below 632px. Active workspaces now override
  it with a continuous `--abyss` background.

## Verification Results

- Vitest: 46 files, 391 tests passed.
- Production build: passed; existing bundle-size warning remains.
- Encoding: 279 files checked, 0 warnings, 0 errors.
- Chromium E2E: 19 tests passed.
- Desktop layout gate: at 1600x900 and 1280x800 document scroll remains zero;
  selected list row, scene, and X/Y/Z controls are simultaneously in viewport.
- Camera state before and after X nudge is identical.
- Geometry controls and formula remain within their context panel at both
  desktop target sizes; Geometry page scrolling is verified at 1280x500.
- Balance, Drawing and Data retain normal page overflow and the continuous dark
  shell background.
- Acceptance screenshots are stored in
  `docs/exec-plans/active/assets/workbench-milestone-1-1/`.

## Out Of Scope

- Deep redesign of Balance, Drawing or Data.
- Domain, engineering calculation or project JSON changes.
- CAD gizmos, drag placement, snapping or 3D object picking.
- Dockable/resizable user-configurable panels.
- Framework migration or broad `main.ts` rewrite.
