---
status: completed
created: 2026-08-11
completed: 2026-08-11
parent: workbench-milestone-1-2-unified-density-scroll.md
---

# Corrective Execution Plan: Milestone 1.3

Progressive Workbench Header

## Problem / Goal

The compact promotional header still occupies vertical space after the user
starts engineering work. Keep it for first-entry orientation, add the requested
call to action, then promote project Save / Load / Reset actions to the first
interface row after the first workbench interaction.

## Decisions

- Engagement is browser-only UI state and never enters `ProjectInputs`, project
  JSON or exports.
- Any click, input or change inside the workbench engages the compact working
  shell. Merely opening the page does not.
- The promotional header and coordinate strip collapse together. The existing
  project action buttons are reused rather than duplicated.
- Project import status remains directly below the upper project/summary row.

## Progress

- [x] Record the interaction decision.
- [x] Implement view-only engagement state and progressive header.
- [x] Add regression coverage.
- [x] Verify desktop and mobile browser behavior.

## Discoveries

- The existing project action row could become the first interface row without
  moving or duplicating its buttons; only the promotional header and coordinate
  strip need to collapse.
- The import notice originally preceded the workbench, which could displace the
  project actions after loading. It now follows the project/summary row.
- Existing mobile action widths wrapped Reset to a second row. Engaged mobile
  state uses a compact three-column action grid while preserving full labels.

## Verification Results

- Vitest: 46 files, 392 tests passed.
- Production build and encoding checks passed.
- Chromium E2E: 19 tests passed, including the new initial-to-engaged shell
  transition and the existing engineering workflows.
- Browser screenshots verify the initial prompt at 1280x800 and one-row engaged
  project actions at desktop and 390x844.
- Screenshots are stored in `assets/workbench-milestone-1-1/` as
  `header-initial-1280x800.png`, `equipment-1280x800.png` and
  `header-engaged-mobile-390x844.png`.

## Out Of Scope

- Project dirty-state tracking or persistence.
- Changes to engineering calculations, project JSON or exports.
- Redesign of workspace contents.
