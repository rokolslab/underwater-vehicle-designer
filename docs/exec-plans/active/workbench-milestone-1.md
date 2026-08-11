---
status: completed
created: 2026-08-09
completed: 2026-08-09
---

Visual/browser acceptance from this plan is superseded by the completed
[Milestone 1.1 corrective plan](workbench-milestone-1-1-density-live-viewport.md).

# Implementation Plan: Workbench Milestone 1

Application Shell, Geometry Workspace And Equipment Workspace

## Problem / Goal

Underwater Vehicle Designer is a browser-based engineering workbench for
conceptual submarine vehicle design: hull geometry, 2D/3D visualization,
equipment placement, diagnostics, equipment-only balance, theoretical drawing
and exports.

The current UI is organized as a long vertical page. Related engineering
actions are spatially separated. The most important failure is the equipment
workflow: equipment coordinates are edited far below the hull viewport, so the
user cannot immediately observe the selected object moving in the body.

The goal of this milestone is to establish a task-oriented application shell
and deliver two first-class workspaces:

- Geometry: hull parameters and live visualization in one context.
- Equipment: compact object list, live 2D/3D viewport, selected-equipment
  inspector, engineering status and diagnostics in one context.

This is an incremental UI/adapters refactor. It must not become a rewrite of
the engineering domain layer or a transition to full CAD/CAE.

## Repository Convention

This plan follows the existing feature-plan convention used in
`.ai-factory/archive/plans/`:

- YAML front matter with lifecycle status and creation date;
- explicit problem, scope and non-goals;
- architectural guardrails/invariants;
- ordered implementation tasks with affected files;
- verification gates and acceptance criteria;
- risks and decisions.

The requested active-plan location `docs/exec-plans/active/` did not exist and
is introduced by this plan. The existing `.ai-factory/archive/plans/` files
remain historical records and are not modified.

## Scope Of Milestone 1

### In scope

- Application shell with persistent project context and task navigation.
- A persistent viewport host shared by Geometry and Equipment workspaces.
- Geometry workspace combining hull controls and live visualization.
- Equipment workspace combining compact list, viewport, inspector, status and
  diagnostics.
- Contextual selected-equipment inspector as the primary detailed editor.
- Live X/Y/Z editing through the existing command/reducer/derive/publication
  flow.
- Numeric nudge controls with a selectable metric step.
- Desktop layouts for 1600x900 and 1280x800.
- Mobile inspect/edit flow for 390x844 with viewport context preserved.
- Reproduction, localization and regression protection for the rapid-edit
  `NotFoundError`.
- Vitest, DOM contract, E2E, build and export compatibility coverage.

### Compatibility hosting

The shell may expose Balance, Drawing and Data as task contexts so existing
functionality remains reachable. In this milestone those contexts are only
rehosted or kept behind compatibility surfaces; their internal UX is not
redesigned.

## Target Interaction Architecture

The confirmed target composition is:

```text
Persistent project toolbar and engineering summary
Task navigation: Geometry | Equipment | Balance | Drawing | Data

Context controls/list       Persistent live viewport       Context inspector
                            2D / 3D / split               properties + status
                            Diagnostics drawer
```

The viewport is a persistent DOM/Three.js host. Workspace changes replace or
reconfigure contextual panels around it instead of creating duplicate scenes.
Existing camera state, Canvas adapters, Three.js lifecycle and rendering
contracts should be preserved.

### State ownership

Add a transient `WorkbenchShellState` for:

- active workspace;
- diagnostics drawer state;
- selected nudge step.

Keep `WorkbenchInteractionState` responsible for transient equipment selection
and hover. Selection remains independent from engineering status.

Do not put shell state, selection, hover, drafts or panel state in
`ProjectInputs`, `ProjectEvaluation` or project JSON. Existing persisted
`ProjectViewState` remains limited to view settings already supported by the
project format.

## Architectural Invariants

- UI remains an adapter and never becomes engineering truth.
- `ProjectInputs`, `ProjectCommand`, `reduceProject`, `ProjectStore`,
  `deriveProject` and `ProjectEvaluationPublication` remain the canonical data
  flow.
- Geometry, equipment constraints and balance calculations remain in pure
  domain/application modules.
- UI does not duplicate geometry, containment, balance or mass calculations.
- `ProfileSnapshot` remains the shared source for Canvas, SVG, table and
  metrics adapters.
- Body/SNAME-NED convention is unchanged: +X nose, +Y starboard, +Z down.
- Selection and engineering status use separate state and visual contracts.
- Existing project JSON compatibility, migrations and SVG/CSV/JSON exports are
  preserved.
- The product remains CAD-lite: forms, numeric controls and live inspection;
  no direct-manipulation CAD gizmos.
- `main.ts` remains the composition root during migration; no framework
  migration or big-bang catalog move is allowed.
- Equipment-only balance remains explicitly equipment-only and is not presented
  as full hydrostatics.

## Current Implementation Facts

- [index.html](/home/rav/projects/underwater-vehicle-designer/index.html)
  places hull controls, viewport, equipment, diagnostics, balance, drawing and
  data as sequential `.workbench-zone` sections.
- [styles.css](/home/rav/projects/underwater-vehicle-designer/src/app/styles.css)
  uses a mostly single-column page flow. Equipment rows use a wide editable
  grid and overflow handling rather than a contextual workspace composition.
- [main.ts](/home/rav/projects/underwater-vehicle-designer/src/app/main.ts)
  owns DOM queries, event binding, commands, runtime commits, view state,
  publication rendering, export/import and scene lifecycle.
- [equipment.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/ui/equipment.ts)
  renders the equipment list as a full editor with name, shape, mass, X/Y/Z,
  orientation, dimensions, status and delete controls.
- [equipmentInspector.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/ui/equipmentInspector.ts)
  renders a second editable form for the selected object.
- [interactionState.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/ui/interactionState.ts)
  already provides transient selection/hover behavior.
- [canvas2d.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/rendering/canvas2d.ts)
  already supports equipment projection, hit testing and interaction overlay.
- [scene3d.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/rendering/scene3d.ts)
  already updates equipment interaction materials independently of engineering
  status and rebuilds equipment meshes when position changes.
- [diagnostics.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/ui/diagnostics.ts)
  already builds sorted, deduplicated diagnostics from constraints and balance.
- [project-json.ts](/home/rav/projects/underwater-vehicle-designer/src/modules/persistence/project-json.ts)
  persists project/view data but not selection or hover.

Browser walkthrough evidence is stored outside the repository in
`/tmp/uvd-ui-audit/screenshots/`. At 1600x900 and 1280x800 the viewport is
above the equipment editor and diagnostics are below it. At 390x844 the
viewport is completely outside the editing context.

## Implementation Sequence

### Phase 1: Runtime Safety And Shell Contract

1. Reproduce the rapid equipment edit with Playwright, capturing `console`,
   `pageerror`, render phase and active element.
2. Localize the reentrant DOM mutation between `main.ts` focus restoration and
   the `innerHTML` replacement in `equipment.ts`/
   `equipmentInspector.ts`.
3. Add a regression test before layout work. The test must perform repeated
   X/Y/Z updates and assert no runtime/page errors and a coherent latest
   publication.
4. Define shell DOM landmarks, workspace IDs and `WorkbenchShellState` without
   changing engineering contracts.
5. Add task navigation and persistent viewport host while retaining current
   selectors and compatibility surfaces.

Affected files: `index.html`, `src/app/main.ts`,
`src/app/projectEvaluationRuntime.ts` only if render scheduling needs a narrow
guard, `src/modules/ui/equipment.ts`,
`src/modules/ui/equipmentInspector.ts`, `src/modules/ui/interactionState.ts`,
new shell state/navigation adapters, DOM tests and E2E tests.

### Phase 2: Geometry Workspace

1. Place existing hull controls in a contextual Geometry panel.
2. Keep the live viewport adjacent and persistent.
3. Preserve existing normalization, `lastEdited` behavior and geometry mode
   presentation.
4. Keep drawing/data exports in their existing or compatibility contexts.

Affected files: `index.html`, `src/app/styles.css`,
`src/modules/ui/controls.ts` only for adapter contracts if required,
`src/app/main.ts`, DOM tests and relevant E2E tests.

### Phase 3: Equipment Workspace

1. Convert the equipment list into a compact selector/overview. Show name,
   type/shape, mass summary, short X/Y/Z summary and engineering status.
2. Make the inspector the only detailed editor for the selected equipment.
3. Keep selected-object status and selected-object diagnostics in the inspector.
4. Keep global diagnostics in a collapsible drawer adjacent to the workspace;
   the drawer must not require a long page scroll.
5. Preserve synchronized selection in list, 2D and 3D.

Affected files: `equipment.ts`, `equipmentInspector.ts`, `diagnostics.ts`,
`interactionState.ts`, `main.ts`, `index.html` and `styles.css`.

### Phase 4: Live Editing And Nudge

1. Keep valid numeric edits on the existing `UpdateEquipment` command path.
2. Preserve invalid intermediate text as a local DOM draft until valid input,
   blur or Enter normalization.
3. Add `0.01`, `0.05`, `0.10` and `0.50 m` nudge steps, with +/- controls per
   coordinate.
4. Build nudge commands from canonical equipment values, never from duplicated
   UI calculations.
5. Use stable inspector nodes and targeted value updates. Do not replace the
   active input subtree on every keystroke.
6. If necessary, coalesce publication rendering to the next animation frame,
   without introducing a noticeable debounce in visual feedback.

Affected files: `main.ts`, `equipmentInspector.ts`, new
`equipmentNudge.ts`, `commands.ts` only if the existing command contract is
insufficient, plus unit/integration tests.

### Phase 5: Responsive Layout And Verification

1. Implement desktop grid for 1600x900: list 260-300px, flexible viewport,
   inspector 340-380px, diagnostics drawer.
2. Implement 1280x800 fallback: narrower side panels, one primary viewport mode
   and drawer diagnostics.
3. Implement mobile 390x844: compact sticky viewport, sequential list and
   inspector flow, inline diagnostics and no horizontal overflow.
4. Run unit, DOM, E2E, build, encoding and export compatibility checks.

Affected files: `src/app/styles.css`, `index.html`, DOM/E2E tests and,
optionally, a dedicated Playwright Compose/CI service. The current Alpine app
container should not be made to run the glibc browser bundle; use a pinned
official Playwright runner for browser acceptance.

## Geometry Workspace Contract

Desktop layout:

- left: hull dimensions, geometry method and calculation settings;
- center: shared Canvas/Three.js viewport;
- right: compact geometry summary and validation messages when width permits.

At 1280px the right summary may collapse below the controls, but hull
parameters and viewport must remain simultaneously visible. At mobile the
viewport remains sticky while form controls scroll below it.

No new geometry calculations, shape formulas, geometry modes or persistence
fields are introduced by this workspace.

## Equipment Workspace Contract

Desktop layout:

- left: compact equipment selector/list;
- center: live 2D/3D viewport;
- right: selected-equipment inspector with coordinates, dimensions,
  orientation, mass, engineering status and selected diagnostics;
- bottom/right drawer: global diagnostics.

The list primarily supports selection and overview. Detailed editing belongs in
the inspector. The selected marker must not overwrite `ok`, `outsideHull`,
`intersects` or `invalidEquipment` engineering status semantics.

3D selection is visual synchronization only in this milestone. Direct 3D
object picking and CAD gizmos remain out of scope.

## Test And Browser Acceptance Criteria

### Unit and DOM tests

- Shell state and workspace navigation have pure tests.
- Compact equipment list has no duplicate detailed editor contract.
- Inspector draft parsing and nudge command creation are tested.
- Diagnostics selection/filtering remains independent of status.
- `dom-contract.test.ts` covers shell landmarks, persistent viewport and
  compatibility exports.
- Existing interaction, rendering, JSON and export tests remain green.

### Browser tests

- At 1600x900, list, viewport and inspector are visible in the same workspace
  without page navigation; diagnostics are available without scrolling to a
  separate page zone.
- At 1280x800, the core three surfaces remain usable with one primary viewport
  mode.
- At 390x844, editing equipment keeps the viewport visible and introduces no
  document-level horizontal overflow.
- Editing X, Y and Z updates the equipment position in the viewport and keeps
  the selected object synchronized in list, 2D and 3D.
- Nudge +/- updates the same canonical equipment values as numeric editing.
- Repeated rapid updates produce no `console.error`, `pageerror`,
  `project evaluation runtime failed` or `NotFoundError`.
- Camera state survives equipment edits.
- Selection/hover are absent from JSON export.
- Existing JSON import/migration, JSON/SVG/CSV/theoretical drawing exports and
  project compatibility remain unchanged.

### Verification gates

- `npm run test`
- `npm run test:e2e` through the pinned official Playwright image
- `npm run check:encoding`
- `npm run build`
- Browser screenshots/manual checks at 1600x900, 1280x800 and 390x844

## Risks

### Rapid-edit DOM reentrancy

The browser evidence confirms repeated `innerHTML` replacement errors during
fast inspector editing. The first implementation gate is a deterministic
regression test and stable inspector subtree. Focus restoration must not cause
nested renders or move the active node during `blur`.

### Publication/render cost

Every valid coordinate update currently derives the full evaluation and renders
all surfaces. Measure the existing path first. If needed, coalesce only
presentation rendering while keeping canonical dispatch and engineering
publication coherent.

### Workspace compatibility

Moving DOM nodes may invalidate IDs used by `main.ts`,
`dom-contract.test.ts`, E2E selectors, export proximity and focus navigation.
Keep IDs stable or update every caller in the same change.

### Mobile density

Trying to preserve desktop parity on 390px will recreate the current failure.
Use a compact sticky viewport and keep inspect/edit actions focused.

### Browser test infrastructure

The app development image is Alpine/musl and cannot launch the downloaded
Ubuntu/glibc Chromium bundle. Browser acceptance requires a separate pinned
Playwright runner or CI image; do not mix this infrastructure fix with domain
or UI state changes.

## Decisions

### Confirmed

- The milestone is limited to Application Shell, Geometry and Equipment.
- Equipment uses compact list + live viewport + contextual inspector.
- Numeric X/Y/Z editing and nudge are used; direct CAD gizmos are excluded.
- Existing command/reducer/derive/publication and persistence boundaries remain.
- Selection remains transient and independent from engineering status.
- Body/SNAME-NED convention and project JSON compatibility remain unchanged.
- Show all five workspace tabs: Geometry, Equipment, Balance, Drawing and Data.
  Geometry and Equipment receive the target UX in Milestone 1; Balance,
  Drawing and Data remain compatibility surfaces in the new shell.
- Keep selected-equipment diagnostics permanently visible in the contextual
  inspector. Expose global project diagnostics through a compact bottom
  drawer/panel.
- Use 3D X-Ray as the default inspection viewport on the first entry to the
  Equipment workspace so X/Y/Z movement is visible in three dimensions. Keep
  side 2D available as a precision inspection mode.
- After an explicit user choice, viewport preference may be stored as
  browser-local state. It must not enter `ProjectInputs` or project JSON.
- Start nudge browser evaluation with `0.01`, `0.05`, `0.10` and `0.50 m`.
  These values are a UI hypothesis and may be adjusted from browser evidence
  without changing the engineering model.

## Progress

- [x] Read repository instructions and required architecture/product/UI docs.
- [x] Inspected current DOM, UI adapters, rendering adapters, persistence and
  relevant unit/E2E tests.
- [x] Ran browser walkthrough at 1600x900, 1280x800 and 390x844.
- [x] Reproduced rapid equipment-edit runtime error.
- [x] Confirmed existing equipment selection E2E behavior after starting the
  app with a compatible Playwright browser runner.
- [x] Saved this execution plan.
- [x] Confirm final navigation/default viewport/diagnostics decisions.
- [x] Implement Phase 1 runtime safety and shell contract.
- [x] Implement Geometry workspace.
- [x] Implement Equipment workspace and nudge.
- [x] Validate the nudge hypothesis in Chromium and retain
  `0.01 / 0.05 / 0.10 / 0.50 m` with `0.05 m` as default.
- [x] Complete responsive and verification gates.
- [x] Pass browser acceptance at 1600x900, 1280x800 and 390x844 with
  screenshots stored under `docs/exec-plans/active/assets/workbench-milestone-1/`.
- [x] Pass final Vitest, build, encoding and full Chromium E2E gates.

## Discoveries

- The current UI already has useful shell, selection, diagnostics and viewport
  primitives; the primary problem is composition and render lifecycle, not a
  missing engineering model.
- Equipment list and inspector duplicate editing responsibilities. Making the
  list compact is required to meet the target layout at 1280px.
- `main.ts` performs broad publication rendering, so stable DOM ownership and a
  narrower render boundary are prerequisites for safe live editing.
- Rapid X editing triggers the exact reported runtime family: `innerHTML`
  replacement during a focus/blur mutation, followed by `project evaluation
  runtime failed`.
- Numeric inspector fields previously committed on both `input` and `change`.
  The blur-time `change` could read the form while focus was entering the next
  coordinate and overwrite a just-committed axis value. Numeric/text fields now
  commit only on `input`; select controls retain `change` semantics.
- Diagnostics can already be derived from canonical constraints/balance output;
  the milestone needs placement and filtering, not a new calculation layer.
- Existing E2E selection tests pass when run with the compatible official
  Playwright image; the Alpine app image is suitable for Vite but not for the
  glibc Playwright browser bundle.
- Browser acceptance showed that a document-flow diagnostics section still sat
  below the tall viewport at 1280x800. The Equipment project diagnostics drawer
  is therefore fixed to the lower desktop viewport edge and remains an inline
  panel on mobile.
- At 390x844 a 238px scene plus panel chrome consumed too much editing height.
  The mobile scene stage was reduced to 190px and nonessential scene chrome is
  hidden while the full controls remain available on wider layouts.
- Browser inspection showed that separate mobile panel switching was not needed
  for this milestone: the 190px sticky viewport preserves hull context while
  the compact list and inspector remain reachable in a single vertical flow.
- Final browser acceptance reported zero document overflow and zero captured
  console/page errors at all three target viewports. The 1280x800 capture uses
  an outside-hull state to verify synchronized error status and the open global
  diagnostics drawer.
- The default Equipment X-Ray initially reused persisted
  `ProjectViewState.scene3dSettings`. It was changed to a transient workspace
  override so merely entering Equipment does not alter exported project JSON;
  explicit 3D control changes retain the existing persistence behavior.

## Verification Results

- Vitest: 46 files, 391 tests passed.
- Production build: passed; the existing bundle-size warning remains.
- Encoding: 277 files checked, 0 warnings, 0 errors.
- Chromium E2E: 16 tests passed.
- Browser acceptance: passed at 1600x900, 1280x800 and 390x844.
- Rapid-edit acceptance: repeated X/Y/Z input produced no `NotFoundError`,
  `pageerror`, console error or lost axis update.

## Out Of Scope

- Balance workspace redesign.
- Drawing workspace redesign.
- Data workspace redesign.
- New balance, hydrostatics, mass-property or placement calculations.
- Changes to `ProjectInputs`, `ProjectEvaluation` contracts or project JSON
  schema/migrations unless a separately approved compatibility fix is required.
- Direct-manipulation CAD gizmos, drag-to-place, 3D object picking or snapping.
- Full CAD/CAE workflows, undo/redo, autosave, dirty-state model or server
  persistence.
- Resizable/dockable user-configurable panels.
- Workspace deep links and persisted active workspace state.
- Framework migration or a big-bang move from `main.ts`.
- New visual assets, decorative dashboard cards, fake-CAD controls or generic
  SaaS dashboard patterns.
