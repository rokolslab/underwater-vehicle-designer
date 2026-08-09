# План реализации: мобильный inspect/export flow с базовым редактированием

Branch: feature/mobile-inspect-export-flow
Created: 2026-08-09

## Original Request
Сформировать мобильный inspect/export flow с базовым редактированием

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "Сформировать мобильный inspect/export flow с базовым редактированием"
Rationale: План напрямую реализует продуктовую/UI-веху roadmap: mobile остаётся `inspect/export-first` режимом с базовым формовым редактированием без CAD-like parity.

## Контекст и границы

Целевой пользователь: технический специалист открывает проект на телефоне, быстро понимает состояние корпуса и оборудования, меняет основные параметры, проверяет диагностику и выполняет import/export.

Принятые решения:
- Mobile scope: `inspect/export-first` с базовым редактированием основных параметров корпуса и одного выбранного оборудования через формы.
- Не добавлять отдельное mobile-приложение, новый framework, JSON schema changes или persisted mobile/session state.
- Selection/hover остаются `WorkbenchInteractionState`, не входят в `ProjectInputs`, `ProjectEvaluation` или project JSON.
- Exports остаются рядом с соответствующими engineering surfaces; project JSON operations остаются в toolbar.
- Current equipment-only balance не называть полной гидростатикой.

Основные non-goals:
- Split view на mobile.
- CAD-like drag/resize/gizmo и direct scene editing.
- Full desktop editing parity для длинных списков оборудования.
- Массовое редактирование оборудования как основной mobile scenario.
- Изменение расчётных формул, координатного контракта или persistence DTO без отдельной предметной причины.

## Commit Plan
- **Commit 1** (after tasks 1-3): `feat: shape mobile workbench inspect flow`
- **Commit 2** (after tasks 4-6): `feat: improve mobile export and equipment editing`
- **Commit 3** (after tasks 7-8): `test: cover mobile inspect export flow`

## Tasks

### Phase 1: Mobile Flow Foundation

- [x] Task 1: Провести mobile audit существующей information architecture и закрепить DOM contract для inspect/export-first flow.

  Deliverable: существующая последовательность workbench zones в `index.html` и `src/app/styles.css` проверена и точечно доработана под mobile-first inspect/export path: compact summary, основные размерения, single-pane viewport, equipment inspector/list, diagnostics, export/data. Существующие IDs и first-level zones сохраняются, interactive descendants внутри `<summary>` не появляются, theoretical drawing остаётся с понятным локальным horizontal scroll. DOM contract tests фиксируют именно сохранение и mobile tightening существующей shell, а не переписывание структуры с нуля.

  Files: `index.html`, `src/app/styles.css`, `src/app/dom-contract.test.ts`.

  Dependency notes: базовая задача для всех последующих UI-изменений; не менять application contracts и JSON schema.

  Logging requirements: не добавлять runtime logs в static DOM/CSS; если потребуется новый UI helper для определения mobile affordance, логировать только DEBUG-level branch decisions в adapter boundary, без логов из pure modules.

- [x] Task 2: Уточнить mobile viewport behavior для `3D`, `Боковой вид` и suppressed `2D + 3D`.

  Deliverable: на mobile доступен один активный viewport за раз; `2D + 3D` не выглядит сломанным, когда suppressed ниже breakpoint; пользователь видит, какой режим фактически применён и как перейти к 2D для SVG export. WebGL fallback не блокирует 2D, diagnostics и exports. Expected narrow-layout split suppression показывается пользователю через summary/status UI и логируется как DEBUG-level layout decision; WARN остаётся для unexpected/invalid stored preference, storage failures и WebGL/context fallback events surfaced to user.

  Files: `src/app/viewportMode.ts`, `src/modules/ui/viewportModeControls.ts`, `src/modules/ui/viewportModeControls.test.ts`, `src/app/viewportMode.test.ts`, `src/app/styles.css`, `src/app/main.ts` only if needed for messages/wiring.

  Dependency notes: зависит от Task 1. Не сохранять active viewport mode в project JSON; view-only changes должны идти через existing rerender path без `deriveProject()`.

  Logging requirements: DEBUG для viewport mode resolution `{preferred, applied, reason, widthBucket}` и expected split suppression; WARN только для unexpected/invalid stored preference normalization, storage failures или WebGL fallback events already surfaced to user.

- [x] Task 3: Расширить compact summary и mobile navigation без дублирования инженерных расчётов.

  Deliverable: summary ясно показывает ключевые параметры проекта, applied viewport state из Task 2, число оборудования, наиболее серьёзную диагностику и import/export availability/status на узком экране. Если compact summary не получает новые DOM slots, он должен явно ссылаться на `#viewport-summary` и общий project operation status surface, чтобы не дублировать state. Mobile anchors не перекрываются sticky/compact elements, а критичные данные не скрываются ради сокращения страницы.

  Files: `src/modules/ui/workbenchSummary.ts`, `src/modules/ui/workbenchSummary.test.ts`, `src/app/styles.css`, `index.html`, `src/app/main.ts` только для wiring существующего renderer.

  Dependency notes: зависит от Tasks 1-2. Summary должен потреблять `ProjectInputs`, `ProjectEvaluation` и adapter-level viewport/status state, не читать canvas/table DOM и не пересчитывать geometry/balance.

  Logging requirements: DEBUG при формировании adapter-level summary state только если вводится новый runtime branch; INFO не нужен для каждого render, чтобы не шуметь при resize/rerender.

### Phase 2: Export, Import, Equipment Inspect/Edit

- [x] Task 4: Ввести общий mobile-safe dispatcher для export actions и видимые project operation status states.

  Deliverable: существующие export buttons и возможные compact mobile export actions используют один adapter-level dispatcher для `project-json`, `profile-svg`, `stations-csv`, `theoretical-svg`. Существующий `#project-import-notice` либо обобщается в shared project operation status surface, либо получает явный sibling status element; DOM contract tests фиксируют выбранный surface. Пользователь получает русское `role="status"`/`aria-live` сообщение для success, unavailable publication, parse/read error, download error и migration warning; import `window.alert()` error paths заменяются status UI кроме true fallback. Повторный import того же файла остаётся возможным.

  Files: `src/app/main.ts`, optional `src/app/projectExportActions.ts` or `src/modules/ui/exportStatus.ts` if extracting a small seam, `src/modules/persistence/download.ts`, `src/app/projectImport.ts`, `index.html`, `src/app/styles.css`, `src/app/dom-contract.test.ts`.

  Dependency notes: зависит от Task 1. Pure builders in `src/modules/persistence/*` остаются без DOM/browser status; export uses latest successful `ProjectEvaluationPublication` where required and `ProjectStore` for project JSON. Если Task 3 показывает operation availability/status в summary, wiring должен идти через shared adapter state, а не через чтение DOM status text.

  Logging requirements: DEBUG before/after each export action with action kind and data source (`store` or `publication`); INFO for successful user-triggered import/export completion; WARN for unavailable publication or import migration warning; ERROR for download, FileReader, parse and unexpected dispatcher failures with action kind and filename when available.

- [x] Task 5: Реализовать mobile equipment inspect/edit path вокруг выбранного оборудования через shared form field contract.

  Deliverable: на mobile пользователь может выбрать оборудование, увидеть inspector и отредактировать основные поля выбранного объекта формой: имя, масса, позиция X/Y/Z, shape-specific dimensions/orientation. Перед добавлением editable inspector извлечь небольшой shared renderer/reader для equipment form fields из существующей row editor logic, чтобы `equipment.ts` и `equipmentInspector.ts` не расходились. Редактирование идёт через existing `UpdateEquipment` command; shape changes сохраняют текущий contract с default dimensions for new shape; selection остаётся transient; focus/soft keyboard не сбрасываются из-за лишнего rerender. Desktop row editor продолжает работать.

  Files: `src/modules/ui/equipmentInspector.ts`, `src/modules/ui/equipment.ts`, `src/modules/ui/equipmentInspector.test.ts`, `src/modules/ui/equipment.test.ts`, `src/app/main.ts`, `src/app/styles.css`, `index.html` if inspector markup contract changes.

  Dependency notes: зависит от Tasks 1 и 3. Shared helper остаётся UI/browser-adapter seam и не попадает в `ProjectInputs`, `ProjectEvaluation` или project JSON; не добавлять view-only edit mode в project JSON.

  Logging requirements: DEBUG при user-triggered inspector edit submit/input with equipment id, field group and normalized patch shape; INFO only for add/delete equipment actions already meaningful to user; WARN for invalid or missing selected equipment during edit; ERROR for unexpected command dispatch failure.

- [x] Task 6: Адаптировать diagnostics и touch interactions для mobile inspect path без расширения 3D editing scope.

  Deliverable: tapping diagnostics opens нужную equipment panel before scroll/focus, selects объект, updates inspector, 2D overlay and 3D highlight without full derive. Порядок в wiring должен быть явным: open panel, update transient selection, render inspector/interaction views, then scroll/focus target. Coarse pointer не оставляет stale hover. Canvas tap selection получает разумный mobile hit-slop for small equipment через parameterized 2D hit-test helper with unit coverage. 3D остаётся inspect viewport; 3D picking не входит в этот план.

  Files: `src/modules/ui/diagnostics.ts`, `src/modules/ui/interactionState.ts`, `src/modules/rendering/canvas2d.ts`, `src/app/main.ts`, `src/app/styles.css`, related tests.

  Dependency notes: зависит от Tasks 2 и 5. Selection/hover updates stay view-only and must not call `deriveProject()`; renderer adapters consume existing publication and interaction state.

  Logging requirements: DEBUG for diagnostics navigation `{targetId, openedPanel, focusTarget}` and selection source (`row`, `inspector`, `diagnostics`, `canvas`); WARN for diagnostics target missing from current equipment list; ERROR only for unexpected renderer interaction failures.

### Phase 3: Verification, Documentation, Release Gates

- [x] Task 7: Добавить targeted automated coverage для gaps mobile inspect/export flow.

  Deliverable: покрытие дополняет уже существующие DOM, viewport, selection/import/export и E2E checks и фокусируется на gaps из Tasks 2-6: shared project operation statuses, expected split suppression logging/status, inspector edit parsing via shared form helper, diagnostics open-before-scroll/focus ordering, coarse-pointer hover clearing, canvas mobile hit-slop and Playwright mobile scenarios at `390x844` for import JSON, equipment inspect/edit, diagnostics navigation, project JSON export, SVG/CSV/theoretical exports and selection not persisted to JSON.

  Files: `src/app/dom-contract.test.ts`, `src/app/viewportMode.test.ts`, `src/modules/ui/*.{test.ts}`, `src/modules/rendering/canvas2d.test.ts`, `tests/e2e/import-export.spec.ts`, optional new focused test files colocated with new seams.

  Dependency notes: зависит от Tasks 1-6. Do not add broad brittle visual snapshots unless a stable baseline is explicitly introduced; prefer behavioral mobile checks and overflow/touch contracts.

  Logging requirements: tests may assert user-visible statuses and exported content; do not assert exact DEBUG log text unless a new logger helper contract is introduced. If logger assertions are needed, verify levels/action kinds rather than full prose.

- [x] Task 8: Обновить docs and run release gates for the mobile UI increment.

  Deliverable: documentation explains mobile inspect/export flow, suppressed split behavior, theoretical drawing horizontal scroll, import/export statuses, WebGL fallback and equipment-only balance wording. Release gates pass or blockers are documented.

  Files: `docs/ui-ux.md`, `docs/data-and-export.md`, `docs/testing.md` if gates change, `docs/design/briefs/mobile-demo-export-flow.md` if the brief needs post-decision update.

  Dependency notes: зависит от Tasks 1-7. Docs checkpoint is mandatory for this plan; do not update roadmap completion status here unless implementation is fully complete and explicitly requested.

  Logging requirements: no runtime logging. Verification commands to run and record in final implementation summary: `npm run check:encoding`, `npm run test`, `npm run build`, targeted `npm run test:e2e -- tests/e2e/import-export.spec.ts` or full `npm run test:e2e` when targeted Playwright execution is not sufficient.

## Verification Checklist

- `npm run check:encoding`
- `npm run test`
- `npm run build`
- Targeted Playwright mobile/import-export flow: `npm run test:e2e -- tests/e2e/import-export.spec.ts` or full `npm run test:e2e` when targeted execution is not sufficient.
- Manual smoke at agreed mobile widths: `390x844` and one narrow width around `360px`, checking no horizontal document overflow, touch targets, import/export feedback and theoretical drawing scroll.

## Open Implementation Notes

- Keep `main.ts` changes incremental: extract tiny browser-adapter seams only where they reduce duplicated export/equipment/mobile logic.
- Do not use `ProjectViewState` for mobile-only flow state unless a separate versioned persistence decision is made.
- 3D equipment picking is out of scope for this plan; rely on row/inspector/diagnostics/canvas selection and keep mobile 3D inspect-only.
- Treat `running`/`stale` status tokens carefully: they are currently token placeholders, so adding runtime usage requires tests and docs.
