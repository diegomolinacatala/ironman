# RoadTo: design contract (v7, «Pastel», 2026-12-24)

Source of truth for how the app looks, moves, reads and is navigated. v7 changes colour, the logo and the top of Hoy,
Plan and Juntos; motion, copy and navigation come from v5 («tinta y deporte», 2026-12-15) and still hold. Why it looks
like this, with sources and measurements: `docs/BRAND.md`. If code and this file disagree, this file wins.

## 0. Why the v5 redesign

The athlete said: functional, but unpleasant to open every day. Observed causes:

1. Every screen was a stack of identical boxes (icon tile + title + subtitle + chevron), so nothing
   stood out. Hoy had nine of them.
2. Useful content was hidden behind folds. Progreso showed six closed rows and no chart.
3. Folds bounced: under-damped springs plus layout animations that moved the card while its
   neighbours jumped.
4. The morning check-in was seven screens with seven slide transitions for seven taps.
5. Explanatory text everywhere ("Unas preguntas rápidas y preparo tu día", "Reloj, calendario y Claude").

## 1. Principles

- **One answer per screen.** Hoy: what do I do today? Plan: what does my week look like? Juntos: who do I
  train with? Progreso: am I getting better? Tú: change a setting. Anything else goes one tap away.
- **Show the thing, not a door to the thing.** A chart, a session, a number. Never a closed row that
  describes what is inside.
- **Colour opens the screen.** Hoy, Plan and Juntos start with a header in one pastel of the logo, about a third of
  the first view; everything under it is white. If a screen looks flat, look at how much colour it has, not which.
- **Yellow says «this way».** The main action, the race, first place. Never decoration.
- **Ink on colour.** What is written on a pastel is ink. Only on the night header is it paper.
- **Contrast in lightness, not in number of hues.** If it looks flat, separate light from dark first.
- **Say less.** See §5. It is a hard rule, checked in review.
- **Still by default.** Movement only answers a finger. See §4.

## 2. Colour (`colors.*`, `theme.sport(s)`, `brand`)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` / `bgElevated` | `#F5F6FA` / `#FAFBFD` | `#0E1016` / `#13161E` | canvas / bars |
| `surface` | `#FFFFFF` | `#1A1D27` | cards, lists, sheets |
| `surfaceAlt` / `surfacePressed` | `#E9EBF2` / `#DDE0EA` | `#272B38` / `#323745` | wells, tracks, secondary buttons / pressed |
| `border` / `borderStrong` | `#E6E8F0` / `#BFC5D2` | `#2A2E3A` / `#434959` | list hairlines / inputs |
| `text` / `textMuted` / `textFaint` | `#12141C` / `#50576A` / `#5F667A` | `#F3F5FA` / `#A8AFC0` / `#949CAF` | |
| `accent` / `accentPressed` / `onAccent` | `#FFD566` / `#F2C24A` / `#12141C` | same | primary button, the race, first place, priority A |
| `selected` / `selectedPressed` / `onSelected` | `#12141C` / `#2C3140` / `#FFFFFF` | `#F3F5FA` / `#D3D8E3` / `#12141C` | **chosen and today**: chips, days, segments of a scale, your own message, progress |
| `accentInk` | `#2B49D1` | `#A3B6FF` | text links and text actions only |
| `accentSoft` / `onAccentSoft` | `#FFF2D1` / `#12141C` | `#272B38` / `#FFDF8A` | quiet highlight |
| `navActive` | `#12141C` | `#FFD566` | active tab |
| `onFill` | `#12141C` | `#12141C` | text and icons on `sport.fill` |
| `avatar` | `#DDD0FF` | `#443A66` | a person without a photo |
| `glass` / `glassPressed` | white 42 % / 62 % | white 16 % / 26 % | controls and tracks on a coloured header |
| `success` `warning` `danger` `info` | `#0F7544` `#A34700` `#BE1033` `#2B49D1` | `#43D08E` `#FFA15C` `#FF7B8B` `#A3B6FF` | status only, with icon or text |

Rules (most are tested in `src/ui/__tests__/palette.test.ts`):

- **Yellow is a fill.** Never a text, icon or line colour on a light surface , never darkened to make it
  readable. What goes on it is ink.
- **One lead per screen.** In a list of pending things only the first button is yellow. Pairs «No / Aceptar» keep
  their yes in yellow. While the header of Hoy has its yellow button, the first pending thing is quiet.
  «Chosen» and «today» are ink; a switch that is on is `success`; an unread badge is ink, not red.
- The only gradient is the header's, within one colour (`src/ui/header.ts`). No glows or neon, no coloured side stripes on cards.

**Sports** have five tones: `base` (bars, dots, lines; ≥ 3:1), `fill` (the pastel of panels and badges, ink on top
≥ 6.1:1), `lane` (the lanes drawn on a fill), `tint` (small backgrounds) and `deep` (night header, map route). In dark, `base` = `fill`.
Never use `fill` for something small on white: it disappears.

| | base | fill | | base | fill |
| --- | --- | --- | --- | --- | --- |
| swim | `#1C5CB0` | `#8CC3FC` | strength | `#CF5443` | `#E1897E` |
| bike | `#8F6AF0` | `#A382E9` | mobility | `#8C7040` | `#D8C6A6` |
| run | `#0F9A70` | `#89EFCA` | other | `#C0428C` | `#F2A9D4` |
| brick | `#BF6420` | `#F7B98A` | rest | `#7E8492` | `#CDD2DC` |

- **Headers** (`ColorScreen`, `headerTones`): Hoy takes the sport of the day's lead session (blue on a rest day), Plan is
  always violet, Juntos always green. At night, the `deep` of the same colour fading into the canvas, with paper text.
- `fill` also paints the session panels (`SessionHero`, `JointHero`) and `SportBadge`.
- **The race sign** (`features/races/RaceSign`): yellow panel, lanes, ink, in Progreso and Carreras. In Temporada the race
  is written straight on the header; on Hoy it is one line next to the bell.
- **The lanes** (`Lanes`): the three lanes of the mark, cropped at the right of a header or a filled panel. Still, silent for VoiceOver.
- **Zones** (`intensityColor`) go cool to hot and light to dark. **Compliance** pairs a light green with a dark red so
  «hecha» and «saltada» differ for colour-blind eyes; always with a glyph.
- **The mark** (`assets/brand/mark.svg`): a T of three lanes, blue, violet and green (`brand.mark`), with the r of Road
  inside, on white. In the app it lives on sign-in (`BrandHero`) and the first onboarding step. After editing the SVG run
  `scripts/render-brand-assets.cjs` and copy the paths to `BrandMark.tsx`.
- Widgets mirror these values by hand (`src/integrations/widgets`, guarded by `widgetLayouts.test.ts`).

## 3. Type, shape, space

- **Barlow Condensed** (road-sign heritage; condensed = bigger numbers in the same width) for `hero`, `display`, `title`, `metric`, `metricSmall`.
  **Inter** for everything else.
- `hero` 72/78 Barlow C. 700 (−0.5) · `display` 38/44 Barlow C. 700 · `title` 27/32 Barlow C. 600 ·
  `heading` 17/22 Inter 600 · `body` 16/23 · `bodyStrong` 16/23 600 · `callout` 15/21 · `caption` 13/18 ·
  `metric` 40/44 Barlow C. 600 tabular · `metricSmall` 26/30 Barlow C. 600 tabular. The detail of a session
  sets its title at 46/52; the headers of Hoy and Juntos, at 44/50.
- `overline` (uppercase) is retired: never use it. Section titles are `heading`, sentence case.
- Gutter 20. Between sections 32. Between a section title and its content 12. Inside a card 16-20.
- Radius: 26 the sheet under a header, 24 hero, 20 cards and lists, 12 inputs, pill for buttons and chips. Continuous corners.
- **No borders on cards.** `surface` on `bg` is enough separation. Hairlines only between list rows and
  on inputs. No shadows.
- **No icon tiles** (glyph inside a rounded square) and no icon before a card title. Glyphs sit bare,
  22 pt, only in list rows of Tú and in buttons. The exception is the sport: a soft square in `sport.fill`
  with the glyph in ink (`SportBadge`, 40; 34 in the week).
- The `sparkles` icon is banned. The coach is a speech bubble or a mic.
- A bordered, boxed card inside a card is a bug.

## 4. Motion (`src/ui/motion.tsx`)

Every rule here exists because the athlete noticed its absence.

- **No springs and no bounce in the interface.** One curve, `easeOut = Easing.bezier(0.22, 1, 0.36, 1)`,
  with `withTiming`. Durations: press 90 in / 160 out, fade 160, fold 240 open / 200 close, sheet 320 in / 240 out.
- **No layout animations.** `layout=`, `LinearTransition`, `springify()` and the directional presets
  (`FadeInDown`, `FadeInRight`…) are banned in the whole repository. Only `FadeIn` / `FadeOut`.
- **Mounting a screen does not animate.** No staggered entrances, no count-up numbers. Content that
  replaces a skeleton cross-fades (160 ms) in the same space.
- **Press** = opacity 0.6 for text and rows (row background `surfacePressed`), scale 0.98 for hero
  and buttons.
- **`Disclosure`** animates one shared value: the measured height of the content, clipped. Neighbours
  move with it frame by frame because it is real layout. Rotating chevron on the same value. Used only
  for optional detail inside a form or a detail screen, never on a tab.
- **`Sheet`**: the backdrop fades while the panel slides (they are separate), it follows the finger
  when dragged down from the header and closes past 25 % or with a flick.
- Skeletons are static blocks (no shimmer). Spinner only after 300 ms.
- Reduce Motion: everything instant.

## 5. Copy (Spanish of Spain, tú)

- A title names the thing. If a subtitle explains the title, delete the subtitle.
- Second lines carry **data** («1 h · 2.300 m», «mié 16, 19:00»), never a description of a feature.
- No instructions for obvious gestures, no reassurance, no "te ayudo a", "preparo", "ajusto", no
  enumerations of what a section contains.
- Buttons: one or two words, a verb: «Hecho», «Aceptar», «Guardar», «Planificar».
- Empty state: one line and one button. Error: what failed and «Reintentar».
- Coach-written text (briefing, verdicts) shows its first sentence; the rest after «Leer más».
- No exclamation marks, no em dashes, no emoji, no uppercase labels. The one exception is the six feed stickers (`features/social/stickers.ts`): there the emoji is the content, not copy. Likewise silver and bronze exist only on the podium (`features/social/Podium.tsx`), where the leader stands on yellow.
- Accessibility labels may say more than the screen does.
- Legal, health and AI-consent texts keep their meaning in full: shorten their surroundings, not them.

## 6. Shared pieces (`src/ui` unless noted)

| Piece | What |
| --- | --- |
| `Screen` | large title, optional `headerRight`, compact bar on scroll, gutter 20, section gap 32 |
| `ColorScreen` | the header of Hoy, Plan and Juntos: `tone`, title or `titleRow`, `headerRight`, `header`, then a sheet with the content. The compact bar on scroll keeps the colour |
| `Section` | `title?`, `action?: {label, onPress}`, children, 12 gap |
| `List` + `ListRow` | `surface`, radius 20, hairlines. Row: optional bare glyph, title, `value` at the right, chevron. 52 pt min |
| `Metric` | number + unit + small label, tabular |
| `Sheet` | the only bottom sheet |
| `Button` | `primary` yellow with ink, `secondary` `surfaceAlt` without border, `ghost` text link, `glass` on a header. Always a pill |
| `Segmented` | `surfaceAlt` track, `surface` thumb that slides 200 ms; `tone='glass'` on a header |
| `SessionHero` (`features/workouts`) | card filled with `sport.fill` with the lanes: sport and time, title in `display`, step graph, duration / distance / zone, all in ink |
| `SessionRow` (`features/workouts`) | `SportBadge`, title, «1 h · 2.300 m», at the right the time, or a check when done |
| `StepGraph` (`features/workouts`) | blocks: width = time, height = intensity. Tones: `onFill` (ink at several strengths), `zones` |
| `SportBadge`, `Lanes`, `RaceSign` (`features/races`) | see §2 |

## 7. Screens

### Hoy
**Header** (`features/today/TodayHeader`), in the colour of the sport: «Hoy» (or the chosen day), «168 días para Valencia» and
the bell; the next session to do, or the last one once all are done: sport and time, title, duration / distance / zone,
«Ver entreno», and the coach figure dressed for it. Done or skipped: the word instead of the button. Rest day: «Descanso».
While loading it shows blocks, never «Descanso». Then, on the sheet, in order:
1. **Week strip**: seven days, letter + number + up to three sport dots (filled = done). The chosen day is an ink pill.
   Tap = that day, header included.
2. **One card** (`DayList`): how I am (only today: ring + one word + headline → `/briefing`; without check-in «¿Cómo has
   dormido?» + «Responder» → `/morning`) and the other sessions of the day as rows, each with its «…» menu.
3. **One pending thing** (`pending.ts`, one ranked list: invite, plan proposal, plan relief, adapt nudge,
   weekly questions, ride companion, context): the first one only, with its one or two actions, and
   «2 más» → `/notifications`.
4. **Coach bar**: a pill that looks like a text field, «Habla con tu coach», camera and violet mic.
No meals, no folds, no nudges outside 3. Offline and Garmin notices are one `caption` line under the strip.

### Morning check-in (`/morning`)
One sheet, one screen, no steps, no transitions. «Buenos días, Diego». Illness question first when there is
a signal. «Sueño» and «Piernas»: five-segment selectors with the chosen word at the right. «Ayer»: the journal
habits as chips that toggle on (off = no). Button «Listo» pinned at the bottom, enabled from the start.
Saving swaps the content (one 160 ms fade) for the result: ring, one word, one sentence, the day's session as
`SessionHero`, and «Empezar el día». The report fills its line when it arrives; nobody waits for it.

### Plan
Violet header: «14-20 dic» with arrows, segmented Semana / Temporada, the hours done large («2,2 de 9,8 h») and a thin
progress bar in ink. Then seven bars, one per day, split by sport (`WeekBars`; what is past, paler), and the
**agenda**: seven days, day at the left, `SessionRow`s at the right, star on key sessions, one line for rest days and life events. The hour grid
stays as the second view behind a header icon. «+» menu: Entreno, Imprevisto, Planificar semana, Importar plan.
No legend, no key-session card, no weather hint, no summary fold.
Temporada: the weeks left and the race on the header, the volume chart by weeks coloured by phase, tap a week to see it.

### Workout
Hero (same `SessionHero`, larger graph) that continues from the card tapped. Steps as a readable list with
targets. Objective in one sentence, keys as a short list. Done: plan vs done in numbers, the coach's first
sentence. One pinned button: «Hecho» (or «Analizar»). Everything else in the header «…» menu.

### Juntos
Green header: my next quedada (day and time, title, with whom, «sin confirmar» until somebody accepts) with their faces and
my coach figure → `/joint/[id]`; with none, «Nada previsto» and «Proponer». Then invites and requests as compact rows
with «Aceptar» / «No». Friends as a row of avatars (add = «+»), tap → both agendas. «Próximas»: the quedadas after that
one. «Ranking de la semana»: last week's podium, all week, → `/ranking`. «Actividad»: the feed, visible, latest five, «Ver más».

### Progreso
No folds. Race sign (days and predicted time). Then real charts in full width, each with one big number:
Esta semana (hours by week, eight weeks), Forma (fitness curve), Recuperación (HRV, pulse, sleep as three small
lines). Tap a chart → `/stats/[section]` with the detail. Below, a `List`: Nutrición, Hábitos, Carreras.

### Tú
iOS Settings: name and username, then `List`s with every row visible and its value at the right. No folds, no
subtitles. Groups: Entrenamiento, Conexiones, Coach, App, Cuenta.

### Coach
A chat. Messages, composer, nothing else. Three short example prompts when empty. A proposal is one card with
what changes («mar: Series → Rodaje 40'»), «Aplicar» and «Ver».

## 8. Navigation

Five tabs, in this order: Juntos, Plan, Hoy, Progreso, Tú (Hoy in the middle, under the thumb; the app still opens on it). Pushed screens use the native header with a back arrow. Quick tasks
are `modal` page sheets that close with a swipe. From code, switch tabs with `router.navigate`, never `push`.
Every screen must be reachable. Avisos (`/notifications`) is the inbox: things to answer first, then news.

**Coach figure** (`src/features/buddy`, mounted in the root layout): a 64 pt bubble in the day's sport `tint`
over every signed-in screen except onboarding, `/talk` and Hoy, where the figure stands in the header. Big head, small body, dressed for the next session
of today (swim cap, goggles and racing swimwear: triangular briefs for him, one-piece for her; helmet and shades, headband, dumbbell; cap and whistle on rest days). Tap =
`/talk`. Drag = move, it rests on the nearest side; past an edge = pushed aside, a tap brings it back. It is
never closed. Man or woman, skin and hair in Tú › Aspecto, saved on the device. iOS sheets cover it while open.

## 9. Light, dark, accessibility

`src/ui/appearance.ts` keeps `system | light | dark`. Design both; check both. Text ≥ 4.5:1. Targets ≥ 44 pt.
Dynamic Type up to 1.4 wraps instead of truncating. State is never colour alone. VoiceOver reads every chart as
one sentence.

## 10. Fast: ten rules

From «UX Rules Behind Fast Apps» (reel by nuhushaik, 2026-12-24). The app must feel as fast as the thumb. Every new screen
goes through this list.

| # | Rule | How we do it | Piece |
| --- | --- | --- | --- |
| 1 | Accept any format | Dates, times, paces, distances, macros and emails are understood the way people write them («16 de mayo», «1830», «4 30», «800 m») and tidied on leaving the field. | `lib/typedInput.ts`, `workouts/TypedField.tsx` |
| 2 | Recognise, don't recall | An empty field offers what was used before: recent meals, places of other quedadas. Never the name of somebody who may be blocked. | `recentMeals`, `recentPlaces` |
| 3 | Show the work | A wait of seconds names its real steps («Leer tu Garmin», «Escribir tu informe»). Never a step that does not happen. | `ui/WorkSteps.tsx` |
| 4 | Check while typing | A green tick when it is right; what is wrong only after a pause or on leaving, never mid-word. | `TextField` `valid`, `error` |
| 5 | Only what is needed | The rare fields go under «Más», open when they already have something. Not on tabs (§1). | `Disclosure` |
| 6 | Shape before data | First load = grey blocks in the shape of what is coming, still, without shimmer. `Loading` only where there is no shape. | `ui/Skeleton.tsx` |
| 7 | Act first, send after | Done, skip, move, delete, accept, react, comment, add a meal: on screen at once, taken back with a message if the server says no. | `data/optimisticMutation.ts` |
| 8 | Answer in 0.1 s | The button says what it is doing («Guardar» → «Guardando…») and the form closes when it is saved. | `Button` `loadingLabel` |
| 9 | Recommend one | When there is a sensible choice it comes chosen and marked «Recomendado». One per question. | `ui/RecommendedTag.tsx` |
| 10 | Say how long | Time left comes from the median of the last real waits on this phone; with no history there is no figure. | `lib/waitTimes.ts` |

Limits of rule 7: only for changes the phone can work out alone and take back. Creating a race, accepting a plan proposal or
sending an invitation wait for the server, because their result is calculated there. An action taken back undoes only what it
wrote (`data/undoEdit.ts`), and a list is not reloaded while another action on it is still on its way.
