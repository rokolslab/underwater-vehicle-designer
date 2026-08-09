---
archived: 2026-08-09
---

# План реализации: CAD-lite 3D viewport

Ветка: feature/cad-lite-3d-viewport
Создан: 2026-08-07

## Original Request
Развить 3D-представление до воспроизводимого CAD-lite viewport.

Цель: реализовать следующую roadmap-веху после UX-2: пользователь понимает текущее 3D-представление, может воспроизвести рабочий ракурс, переключить режимы просмотра и исследовать корпус/оборудование без ложного ожидания полноценного CAD.

Учесть roadmap scope: режимы 3D, Боковой вид, 2D + 3D; первый запуск в 3D; локальное восстановление последнего viewport mode без записи в project JSON; fallback на 2D при недоступном WebGL; стандартные виды сбоку/сверху/спереди/изометрия; reset camera; fit model; видимый summary текущего режима и активного сечения; русские interaction hints; keyboard/text equivalent; reduced-motion; WebGL unavailable state.

Ограничения: не менять UI framework, расчетные формулы, ProjectInputs и JSON schema; не добавлять fake CAD tools, gizmo, drag/resize или прямое 3D editing; selection highlight уже реализован в UX-2 и должен использоваться, но не превращаться в persisted state. Сохранять архитектурное правило: UI не пересчитывает engineering geometry, rendering получает готовый ProjectEvaluation/ProfileSnapshot.

## Настройки
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "Развить 3D-представление до воспроизводимого CAD-lite viewport"
Rationale: План напрямую закрывает продуктовую roadmap-веху CAD-lite viewport после UX-2 без расширения инженерных формул, JSON schema или `ProjectInputs`.

## Границы Scope
- `viewportMode` (`3D`, `Боковой вид`, `2D + 3D`) является browser-local UI preference, не входит в `ProjectInputs`, `ProjectEvaluation`, `ProjectViewState`, `Scene3dSettings` и project JSON.
- `Scene3dSettings` продолжает означать реальные 3D display settings: `solid`/`x-ray`, opacity и section.
- Camera preset/current camera является view-only runtime state и не сохраняется в project JSON.
- Selection/highlight использует существующий `WorkbenchInteractionState` и `HullScene3dInteractionState`, без persisted state и без dirty project state.
- Rendering получает только готовый `ProjectEvaluation`/`ProfileSnapshot`; UI modules не пересчитывают geometry, constraints или balance.
- Не добавлять gizmo, drag/resize split divider, direct 3D editing, CAD-like tools или claims уровня full CAD/CAE.

## План Коммитов
- **Commit 1** (после задач 1-4): `feat: add local viewport modes and stable camera presets`
- **Commit 2** (после задач 5-7): `feat: wire cad-lite viewport fallback and accessibility`
- **Commit 3** (после задач 8-9): `test: cover cad-lite viewport contracts`

## Задачи

### Phase 1: Границы View-State
- [x] Task 1: Добавить локальный seam для viewport mode и preference.
  Результат: создать browser-local нормализованный contract режима viewport с default `3D`, безопасным восстановлением из localStorage, безопасной записью в localStorage и responsive helpers, которые могут отключать split mode на узких/mobile layout.
  Файлы: `src/app/viewportMode.ts` или `src/app/viewportPreference.ts`, опционально `src/app/viewportMode.test.ts`, точки wiring в `src/app/main.ts` только после покрытия модуля тестом.
  Ожидаемое поведение: первый запуск использует `3D`; следующий browser session восстанавливает последний local mode; недоступное storage тихо возвращается к `3D`; некорректные stored values нормализуются в `3D`; `2D + 3D` недоступен или coerced к single-pane mode ниже согласованного breakpoint; runtime fallback mode при WebGL failure отделён от stored preference и не пишет localStorage, пока пользователь явно не выбрал режим.
  Зависимости: блокирует задачи 2, 5, 6, 8.
  LOGGING REQUIREMENTS: DEBUG log preference read/write/normalization с requested и normalized mode; WARN log только при storage access failures или unsupported stored values; не логировать project data или equipment payloads.

### Phase 2: Layout И Controls Viewport
- [x] Task 2: Заменить always-split visualization area на центральный switchable viewport shell.
  Результат: добавить видимые controls для `3D`, `Боковой вид`, `2D + 3D`; обновить DOM/CSS так, чтобы active mode управлял видимостью panel; default desktop открывает `3D`; split view держит fixed proportion только на desktop; mobile предлагает отдельные `3D` и `Боковой вид` без split.
  Файлы: `index.html`, `src/app/styles.css`, новый `src/modules/ui/viewportModeControls.ts`, новый `src/modules/ui/viewportModeControls.test.ts`, `src/app/dom-contract.test.ts`.
  Ожидаемое поведение: inactive views скрываются без удаления DOM; переключение mode вызывает resize/rerender существующих render adapters, а не `deriveProject()`; side view остается полноценным инженерным представлением с доступным SVG action; 3D fallback может форсировать или рекомендовать side view при недоступном WebGL.
  Зависимости: зависит от задачи 1; блокирует задачи 5, 6, 8.
  LOGGING REQUIREMENTS: DEBUG log user mode changes и applied DOM mode; INFO log first-run local mode selection только один раз при app initialization; WARN log unsupported split suppression на narrow layout.

### Phase 3: Воспроизводимый Camera API
- [x] Task 3: Добавить deterministic CAD-lite camera controls в Three.js adapter.
  Результат: расширить `createHullScene3d()` explicit methods для standard views, reset camera, fit model, keyboard orbit/zoom equivalents и более полного e2e camera state, сохраняя текущую object-rotation model и Body/SNAME-NED clipping behavior.
  Файлы: `src/modules/rendering/model.ts`, `src/modules/rendering/scene3d.ts`, `src/modules/rendering/scene3d.test.ts`.
  Ожидаемое поведение: presets включают side, top, front и isometry; `Вид сбоку` показывает Body XZ, `Вид сверху` показывает Body XY, `Вид спереди` показывает Body YZ, `Изометрия` сохраняет узнаваемую ориентацию X/Y/Z axis helper; reset возвращает initial isometric orientation и model fit; fit model кадрирует текущий hull без изменения project state; camera actions не мутируют geometry/equipment и не serialize; clipping planes остаются корректными после preset changes.
  Зависимости: независима от задачи 2, но задачи 4 и 5 используют её результат; не переходить на true camera-orbit rewrite без тестового доказательства стабильности clipping и equipment transforms.
  LOGGING REQUIREMENTS: DEBUG log camera command, preset, previous/next rotation/distance, fit bounds и reduced-motion decision; WARN log ignored camera command, если renderer/snapshot недоступен.

### Phase 4: Camera Framing Lifecycle
- [x] Task 4: Стабилизировать camera framing policy для resize, render и explicit fit.
  Результат: отделить automatic hull framing от explicit `fit model`/`reset camera`; сохранить текущую camera distance/orientation при resize, section/mode changes, viewport mode переключениях и interaction-only updates; выполнить auto-fit только при первом hull render, замене geometry signature или явном user command.
  Файлы: `src/modules/rendering/scene3d.ts`, `src/modules/rendering/scene3d.test.ts`, `tests/e2e/import-export.spec.ts`, при необходимости `src/app/main.ts` для вызовов resize/rerender.
  Ожидаемое поведение: текущий `resize()` больше не вызывает `frameSnapshot()` на каждом render/resize; `render()` не сбрасывает zoom после `hullScene3d.render(...)`; смена `solid`/`x-ray`, section controls и viewport mode сохраняет user camera; replacement hull geometry кадрируется один раз; explicit `fit model` всегда кадрирует текущий hull.
  Зависимости: зависит от задачи 3; блокирует задачи 5, 8.
  LOGGING REQUIREMENTS: DEBUG log framing reason (`initial`, `geometryChanged`, `explicitFit`, `explicitReset`, `resizePreserve`) и previous/next distance; WARN log missing snapshot for explicit fit/reset; не логировать full `ProfileSnapshot`.

### Phase 5: Wiring В `main.ts` И Видимый Summary
- [x] Task 5: Подключить viewport mode, camera controls, section controls и summary через `main.ts` без расширения engineering state.
  Результат: bind viewport mode controls, standard view buttons, reset camera и fit model; обновить summary/readout для текущего viewport mode, active section и numeric opacity; отключать или скрывать section-dependent controls, когда section disabled; сохранить синхронизацию selection highlight в 2D и 3D.
  Файлы: `src/app/main.ts`, `src/modules/ui/scene3dControls.ts`, `src/modules/ui/workbenchSummary.ts` или новый `src/modules/ui/viewportSummary.ts`, `index.html`, `src/app/styles.css`.
  Ожидаемое поведение: mode/camera/section UI changes используют `projectEvaluationRuntime.rerender()` или adapter methods для view-only rendering; они не dispatch `ProjectCommand`; JSON import не перезаписывает local viewport mode; project reset сбрасывает project data и существующие persisted view settings, но не пишет viewport mode в JSON.
  Зависимости: зависит от задач 1-4; блокирует задачи 6, 8.
  LOGGING REQUIREMENTS: DEBUG log bind lifecycle, section summary updates, disabled-control state и view-only rerenders; INFO log user-triggered camera reset/fit; не включать equipment internals кроме selected/hovered IDs, уже используемых для interaction diagnostics.

### Phase 6: WebGL Fallback И Context State
- [x] Task 6: Усилить WebGL unavailable и context-loss states structured 2D fallback.
  Результат: показать структурированное русское unavailable state при failure создания WebGL renderer или context loss; автоматически сохранять доступность `Боковой вид`; исключить blank 3D area; показать recoverable status при context restore.
  Файлы: `src/modules/rendering/scene3d.ts`, `src/app/main.ts`, `index.html`, `src/app/styles.css`, `src/app/dom-contract.test.ts`.
  Ожидаемое поведение: initial renderer failure показывает fallback и выбирает/сохраняет usable 2D access без перезаписи stored viewport preference; context lost вызывает browser-совместимый handling, останавливает drawing и обновляет status; context restored может rebuild или запросить clean rerender; export и 2D остаются доступны; failure state читается screen readers через `role="status"`/`aria-live`.
  Зависимости: зависит от задач 1, 2 и 5; не вводить fake WebGL simulation или fake CAD controls.
  LOGGING REQUIREMENTS: WARN log renderer creation failure, context lost и failed restoration с reason; INFO log context restored/recovered; DEBUG log fallback mode transition и last render input reuse без dump full snapshots.

### Phase 7: Accessibility, Interaction Hints И Reduced Motion
- [x] Task 7: Добавить русские interaction hints и keyboard/text equivalents для 3D exploration.
  Результат: заменить English pseudo-content hint на видимую русскую help; добавить keyboard-operable buttons или key handling для orbit/zoom/reset/fit/presets; обеспечить text equivalents для всех pointer-only actions; учитывать `prefers-reduced-motion`, избегая camera animations или используя instant transitions.
  Файлы: `index.html`, `src/app/styles.css`, `src/modules/rendering/scene3d.ts`, `src/modules/ui/scene3dControls.ts`, `scripts/check-encoding.mjs`, релевантные tests.
  Ожидаемое поведение: 3D area focusable только при полезной keyboard semantics; controls не размещаются внутри `<summary>`; statuses не color-only; hints объясняют, что это inspect viewport, а не CAD editor; при reduced motion нет animated fly-to.
  Зависимости: зависит от задач 2-5; согласуется с fallback copy из задачи 6.
  LOGGING REQUIREMENTS: DEBUG log keyboard command handling и reduced-motion branch; WARN log unsupported keys только в development-safe paths при необходимости; не логировать каждый repeated keydown на INFO.

### Phase 8: Tests И Verification Gates
- [x] Task 8: Добавить и обновить automated coverage для CAD-lite viewport contracts.
  Результат: обновить unit, DOM contract, persistence-boundary и Playwright e2e tests для mode switching, local preference, JSON non-persistence, camera controls, fallback, accessibility, mobile no-split behavior, selection preservation и feasible reduced-motion behavior.
  Файлы: `src/app/dom-contract.test.ts`, `src/app/projectProjection.test.ts`, `src/app/projectEvaluationRuntime.test.ts`, `src/modules/rendering/scene3d.test.ts`, `src/modules/rendering/viewSettings.test.ts`, `src/modules/ui/scene3dControls.test.ts`, новый `src/modules/ui/viewportModeControls.test.ts`, новый `src/app/viewportMode.test.ts`, `src/modules/persistence/project-json.test.ts`, `tests/e2e/import-export.spec.ts`, `scripts/check-encoding.mjs`.
  Ожидаемое поведение: tests явно assert, что `viewportMode`, camera preset/current camera и selection/hover отсутствуют в exported JSON; view-only actions не вызывают `deriveProject()`; desktop first launch is `3D`; local preference восстанавливается after reload; forced WebGL fallback не overwrites local preference; resize/section/mode switches preserve camera distance/orientation unless explicit fit/reset; mobile не имеет split view и horizontal overflow; WebGL unavailable state оставляет side view usable.
  Зависимости: зависит от задач 1-7; обновить существующие tests, которые сейчас assert отсутствие camera presets и одновременную видимость 2D/3D by default.
  LOGGING REQUIREMENTS: tests должны assert meaningful logging hooks только там, где existing logger patterns делают это stable; избегать brittle assertions на exact DEBUG payloads, кроме failure-state contracts.
  Verification commands: `npm run check:encoding`, `npx vitest run src/app/dom-contract.test.ts src/app/projectProjection.test.ts src/app/projectEvaluationRuntime.test.ts src/modules/rendering/viewSettings.test.ts src/modules/rendering/scene3d.test.ts src/modules/ui/scene3dControls.test.ts src/modules/persistence/project-json.test.ts`, `npm run test:e2e`, `npm run test`, `npm run build`. Дополнительно выполнить targeted desktop/mobile viewport smoke для `3D`, `Боковой вид`, `2D + 3D`, WebGL fallback, keyboard controls и reduced-motion; если manual smoke недоступен, зафиксировать точный blocker в итоговой заметке.

### Phase 9: Documentation Checkpoint
- [x] Task 9: Обновить user, architecture и testing documentation под реализованное CAD-lite viewport behavior.
  Результат: задокументировать новые viewport modes, camera presets, fallback behavior, local-only viewport preference, JSON non-persistence, accessibility affordances, reduced-motion behavior и честные CAD-lite limitations.
  Файлы: `docs/ui-ux.md`, `docs/design/briefs/cad-lite-workbench-3d.md`, `docs/design/impeccable-analysis.md`, `DESIGN.md`, `docs/architecture.md`, `docs/data-and-export.md`, `docs/testing.md`, опционально `.ai-factory/ROADMAP.md` progress update после завершения реализации.
  Ожидаемое поведение: docs явно говорят, что продукт не является full CAD/CAE; active viewport mode/camera являются local UI state, а не project data; persistence `Scene3dSettings` остается ограниченным actual 3D display settings; WebGL fallback сохраняет 2D work available.
  Зависимости: зависит от задач 1-8 и должен отражать implemented behavior, а не aspirational scope.
  LOGGING REQUIREMENTS: runtime logging отсутствует; implementation notes должны упомянуть новые user-visible WARN/INFO behavior из задач 1-6.
