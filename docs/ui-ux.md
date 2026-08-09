[← Getting Started](getting-started.md) · [Back to README](../README.md) · [Calculations →](calculations.md)

# UI/UX Guide

Документ описывает текущую компоновку интерфейса, назначение панелей и ожидаемые пользовательские сценарии.

## Design Intent

Интерфейс рассчитан на инженерную работу, а не на landing page. Основные принципы:

- все рабочие области доступны на первом уровне страницы;
- данные ввода отделены от визуализаций и расчетных результатов;
- каждая область может быть свернута через `Показать / Скрыть`;
- экспортные кнопки расположены рядом с теми данными, которые они выгружают;
- предупреждения компоновки видны в строках оборудования и в 2D/3D-представлениях;
- CAD-lite viewport остается inspect-средой, а не полноценным CAD/CAE редактором.

## Semantic UI Foundation

UX-1 вводит общий semantic status foundation без смены UI framework и без изменения расчетных контрактов.

Status vocabulary:

| Semantic status | Current use |
| --- | --- |
| `normal` | Нормальное состояние оборудования, успешный import, отсутствие предупреждений баланса |
| `warning` | Пересечение оборудования, migration notice, WebGL fallback, предупреждения баланса |
| `error` | Выход оборудования за корпус или некорректные данные оборудования |
| `experimental` | Маркер экспериментального equipment-only balance |
| `selected` | Выбор оборудования в списке, инспекторе, 2D canvas и 3D сцене через `WorkbenchInteractionState` |
| `disabled` | Native `:disabled` styling для существующих controls |
| `stale` | Token-only placeholder; runtime stale state не реализован |
| `running` | Token-only placeholder; async phase state не реализован |

DOM presentation uses `data-ui-status="..."` and `ui-status--...` next to existing compatibility classes. Domain statuses are not renamed: equipment constraints still use `ok`, `intersects`, `outsideHull`, and `invalidEquipment`, mapped in the UI adapter as `ok -> normal`, `intersects -> warning`, `outsideHull -> error`, `invalidEquipment -> error`.

CSS tokens live in `src/app/styles.css`; the pure UI contract lives in `src/modules/ui/statusTokens.ts`. Canvas/Three.js adapters mirror the same semantic meanings through `src/modules/rendering/statusColors.ts` and must not import from `src/modules/ui/*` or read CSS custom properties at runtime.

Accessibility foundation in this increment:

- interactive actions and toggles are outside `<summary>` headers;
- repeated `Скачать SVG` buttons have contextual accessible names;
- equipment rows use deterministic safe accessibility IDs and preserve raw equipment IDs only in `data-equipment-id`;
- status and issue text are linked to equipment rows with `aria-describedby`;
- current canvas-like surfaces have local textual descriptions.

Non-goals for this increment: workbench shell redesign, public hero redesign, framework change, formulas, `ProjectInputs`, JSON schema, migrations and full CAD editing tools.

## Equipment Selection and Diagnostics

Реализован рабочий сценарий выбора, инспекции и диагностики оборудования:

- `WorkbenchInteractionState` — view-only состояние (`selectedEquipmentId`, `hoveredEquipmentId`), не входит в `ProjectInputs`, `ProjectEvaluation` или project JSON. Изменение selection/hover не вызывает `deriveProject()` и не загрязняет engineering state.
- **Selection lifecycle:** добавление → авто-выбор нового объекта; удаление выбранного → ближайший оставшийся по индексу; импорт/сброс → очистка selection/hover.
- **Equipment list:** строки поддерживают клик для выбора, визуальные маркеры `equipment-row--selected`, `data-equipment-selected="true"`, `aria-selected="true"` и инженерный `data-ui-status` сохраняются независимо. Hover — отдельный класс `equipment-row--hovered`.
- **Inspector (`#equipment-inspector`):** отображает параметры выбранного объекта (форма, масса, положение Body/SNAME-NED, размеры, объём, статус, проблемы). Пустое состояние: «Выберите оборудование для просмотра параметров». При наличии проблем — ссылка «перейти к проблеме» к панели диагностики.
- **2D canvas:** клик по проекции оборудования в профиле выбирает объект (CSS-pixel координаты, reverse-order hit-test). Selection и hover отображаются отдельными overlay-слоями поверх инженерного статуса.
- **3D scene:** selection и hover через material variants (`emissive` подсветка), обновляются без перестроения mesh и смены engineering-материалов.
- **Diagnostics queue (`#diagnostics-panel`):** единая очередь проблем компоновки и баланса с severity-сортировкой и dedupе. Записи с `[data-diagnostics-target]` кликабельны/фокусируемы (Enter/Space) — выбор оборудования, скролл к строке и фокус. Балансовые предупреждения `equipmentOnlyBuoyancyModel` — информационный disclaimer, не блокирующий. `invalidEquipment` dedupe между constraints и balance.

## Design Assets

Локальный набор шрифтов для будущего визуального сравнения хранится в [`design-assets/fonts/`](../design-assets/fonts/README.md). Каталог содержит WOFF2-файлы с кириллицей, лицензии и справку по Onest, Manrope, Golos Text, Commissioner, IBM Plex Sans и IBM Plex Mono. Эти шрифты пока не подключены к сайту и не являются частью текущей дизайн-системы.

## Page Structure

Workbench теперь имеет явный desktop shell:

- верхняя project toolbar содержит JSON-сохранение, JSON-загрузку, `Сброс` и навигационные якоря по рабочим зонам;
- компактная инженерная сводка показывает размерения, режим, число станций, число объектов оборудования, applied viewport, import/export status, severity компоновки и equipment-only balance status из текущей `ProjectEvaluationPublication`;
- параметры корпуса, viewport, оборудование, диагностика и экспорт/данные разделены как самостоятельные зоны первого уровня;
- SVG/CSV exports остаются рядом с теми представлениями, которые они сохраняют, а не переезжают в project toolbar.

Порядок рабочих зон и панелей на странице:

| Panel | Purpose |
| --- | --- |
| Project toolbar | JSON project operations, reset and anchors to workbench zones |
| Engineering summary | Compact read-only overview from current inputs/evaluation |
| `Размерения` | Основные параметры корпуса, метода и расчетных настроек |
| `Viewport` | Browser-local переключатель `3D`, `Боковой вид`, `2D + 3D` |
| `Боковой вид` | 2D-профиль, сетка, точки, SVG export |
| `3D корпус` | Three.js-просмотр, camera presets и сечения |
| `Оборудование` | Добавление и редактирование объектов внутри корпуса |
| `Баланс` | Масса, плавучесть, ЦТ, ЦВ и плечо |
| `Теоретический чертеж` | Судостроительные проекции корпуса |
| `Параметрические точки профиля` | Таблица станций и CSV export |

Первый запуск открывает `3D`. Последний выбранный viewport mode восстанавливается из `localStorage`, но не входит в project JSON и не является dirty project state. `2D + 3D` доступен только на desktop ширине; на узком экране split runtime-coerced к single-pane mode без перезаписи сохраненного preference. На mobile пользователь видит applied mode в `#viewport-summary` и compact summary; если нужен SVG бокового вида, нужно переключиться в `Боковой вид`.

Mobile inspect/export flow рассчитан на один активный viewport: пользователь быстро проверяет summary, основные размерения, viewport, выбранное оборудование, диагностику и exports без split view.

## Размерения

Панель `Размерения` сгруппирована на три control cluster:

- `Геометрия корпуса`: `L`, `lambda`, `B`, `H`, число станций и `ЦВК`;
- `Метод и формула`: режим геометрии и текущая формула/traceability text;
- `Расчётные настройки`: плотность воды для equipment-only balance.

Project operations больше не дублируются внутри `Размерения`; они находятся в верхней toolbar. Все input/select IDs сохранены для текущего `src/modules/ui/controls.ts` и `src/app/main.ts` wiring.

Поля ввода:

| Field | Meaning | Constraints |
| --- | --- | --- |
| `Длина L` | Полная длина корпуса, м | `>= 0.1` |
| `Удлинение lambda = L / H` | Связь длины и высоты | `>= 0.1` |
| `Ширина B` | Максимальная ширина корпуса по Body Y | `>= 0.01` |
| `Высота H` | Максимальная высота корпуса по Body Z | `>= 0.01` |
| `Точек обвода` | Количество равных интервалов станций | `8..80` |
| `ЦВК, м` | Длина цилиндрической вставки | `0..L/2` |
| `Плотность воды, кг/м3` | Вход балансового расчета | `> 0`, default `1025` |

Связь `H = L / lambda` двунаправленная:

- если пользователь редактирует `lambda`, пересчитывается `H`;
- если пользователь редактирует `H`, пересчитывается `lambda`.

`B` редактируется независимо. В строке режима показывается пользовательское имя режима (`Базовая формула` или `Классическая методика`) и активная формула: базовая формула масштабирует один shape factor по `B/H`, классическая методика использует `MaxWl(B)`/`MaxBt(H)`.

## Боковой вид

Панель показывает проекцию Body XZ: экран вправо — `+X` (нос справа), экран вниз — `+Z`.

Controls:

| Control | Effect |
| --- | --- |
| `Сетка` | Показывает или скрывает сетку на canvas |
| `Точки обвода` | Показывает или скрывает станции/точки |
| `Скачать SVG` | Экспортирует текущий 2D-профиль |

Состояния оборудования с проблемами передаются в 2D-renderer, чтобы пользователь видел, где объект выходит за пределы или пересекается.

## 3D корпус

Панель построена на Three.js и работает как CAD-lite inspect viewport. Она помогает воспроизвести ракурс и исследовать корпус/оборудование, но не предоставляет gizmo, drag/resize, direct 3D editing или полноценные CAD/CAE операции.

| Control | Values | Effect |
| --- | --- | --- |
| `Режим` | `Сплошной`, `Рентген` | Меняет прозрачность корпуса: обычный внешний вид или прозрачный корпус для компоновки |
| `Прозрачность` | `0.12..0.45` | Регулирует прозрачность корпуса |
| `Сечение` | `Нет`, `X`, `Плоскость` | Включает clipping/section view |
| `X` | число, м | Положение поперечного сечения |
| `Плоскость` | `XY`, `XZ` | Продольная секущая плоскость |
| `Смещение` | число, м | Смещение продольной плоскости |
| `Сбоку`, `Сверху`, `Спереди`, `Изометрия` | standard views | Детерминированные camera presets для Body XZ/XY/YZ и исходной изометрии |
| `Reset camera` | button | Возвращает изометрию и fit текущей модели |
| `Fit model` | button | Кадрирует текущий корпус без изменения project state |

Сечения доступны в обоих режимах отображения и задаются в Body: `X ∈ [-L/2,+L/2]`, плоскость `XY` означает `z = offset`, `XZ` — `y = offset`. Clipping сохраняет половины `x <= offset`, `z <= offset` или `y <= offset` соответственно; пределы offset используют `H/2` для `XY` и `B/2` для `XZ`. Section-dependent inputs отключаются, когда соответствующий тип сечения не активен. Оси в сцене подписаны: X — нос, Y — правый борт, Z — вниз.

Viewport summary показывает текущий mode, активное сечение и численную прозрачность. Клавиатурные equivalents: стрелки вращают сцену, `+`/`-` меняют масштаб, `0` сбрасывает камеру, `F` кадрирует модель. При `prefers-reduced-motion` камера не анимируется: переходы instant.

При раскрытии свернутой панели или переключении viewport mode приложение вызывает resize/rerender существующих adapters без повторного `deriveProject()`. Resize, смена section и переключение viewport не сбрасывают пользовательскую camera distance/orientation; auto-fit выполняется при первом hull render, изменении geometry signature или явном `Fit model`/`Reset camera`.

Если WebGL недоступен или контекст потерян, показывается русское status-сообщение (`role="status"`, `aria-live="polite"`). 2D, таблицы и exports остаются доступными. Context restore показывает recoverable status и переиспользует последний render input без dump полного `ProfileSnapshot`.

## Оборудование

Панель позволяет добавлять и редактировать объекты компоновки.

Общие поля:

| Field | Meaning |
| --- | --- |
| `Наименование` | Пользовательское имя объекта; может содержать пробелы |
| `Форма` | `Сфера`, `Цилиндр`, `Блок` |
| `Масса` | Масса в кг |
| `X`, `Y`, `Z` | Центр в Body/SNAME-NED: нос, правый борт, вниз |
| `Ось` | Главная ось цилиндра: `X`, `Y`, `Z` |
| `Р`, `Дл.`, `Lx`, `By`, `Hz` | Радиус/длина или размеры блока по Body X/Y/Z |

Status states:

| Status | Meaning |
| --- | --- |
| `Норма` | Объект валиден и не нарушает ограничения |
| `Вне корпуса` | Объект выходит за радиус или длину корпуса |
| `Пересечение` | Объект пересекается с другим объектом |
| `Ошибка данных` | Некорректные масса, размеры, имя или координаты |

Если пользователь нажимает `Добавить` в свернутой панели, панель автоматически раскрывается.

## Баланс

Блок отображает агрегаты по списку оборудования:

| Metric | Meaning |
| --- | --- |
| `Масса, кг` | Сумма масс валидного оборудования |
| `Вытесненный объем, м3` | Сумма вытесненных объемов оборудования |
| `Вес, Н` | `sum(m) * g` |
| `Плавучесть, Н` | `rho * g * sum(V)` |
| `Запас плавучести, Н` | `Плавучесть - Вес` |
| `ЦТ` | Центр тяжести по массам |
| `ЦВ` | Центр величины по вытесненным объемам |
| `deltaX`, `deltaY`, `BG` | Смещения ЦВ относительно ЦТ и `BG = CG.z - CB.z` |
| `Mx`, `My`, `Mz` | Моменты в Body/NED |

Предупреждения выводятся внизу панели. Текущий ЦВ рассчитан только по вытесненным объемам оборудования и не является ЦВ внешнего герметичного корпуса.

## Теоретический чертеж

Панель содержит отдельный canvas-лист с судостроительными проекциями:

- `Бок` — профиль корпуса с батоксами;
- `Полуширота` — вид сверху с ватерлиниями;
- `Корпус` — поперечные сечения относительно миделя;
- носовые и кормовые шпангоуты разделены по сторонам ДП.

Все проекции используют данные `TheoreticalDrawing`, построенные из общего `ProfileSnapshot`. На узком экране лист остаётся крупным и прокручивается внутри `.theoretical-drawing-scroll` по горизонтали, чтобы не создавать overflow всего документа.

## Параметрические точки профиля

Таблица показывает станции:

| Column | Meaning |
| --- | --- |
| `N` | Номер точки |
| `s` | Параметрическая координата от носа `0` к корме `L` |
| `радиус верх` | Положительный радиус профиля |
| `радиус низ` | Отрицательный радиус профиля |

Кнопка `Скачать CSV` выгружает эту таблицу в формате с разделителем `;`.

## UX Rules for Future Work

- Не возвращать дублирующие расчетные метрики в верхнюю шапку, если эти значения уже заданы пользователем.
- Не помещать ввод оборудования рядом с 3D-сценой, если это уменьшает рабочую ширину строк.
- Не использовать англоязычные предупреждения в UI.
- Сохранять экспортные кнопки рядом с соответствующим представлением.
- Не превращать project toolbar в pseudo-CAD ribbon: она содержит только project operations и навигацию по существующим engineering surfaces.
- Не добавлять camera presets, gizmo или pointer picking без отдельного плана и state contract.
- Проверять mobile layout: кнопки и текст не должны перекрывать соседние поля.

## See Also

- [Calculations](calculations.md) — как UI-значения превращаются в расчет.
- [Data and Export](data-and-export.md) — JSON/CSV/SVG форматы.
- [Architecture](architecture.md) — какие модули отвечают за UI.
