# RoadTo: design contract (v5, «tinta y deporte», 2026-12-15)

Source of truth for how the app looks, moves, reads and is navigated. It replaces every earlier
version (navy chrome, folds everywhere, card stacks). If code and this file disagree, this file wins.

## 0. Why this redesign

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
- **Ink chrome, sport colour.** The interface is black, white and grey. Colour comes from the sport.
- **Say less.** See §5. It is a hard rule, checked in review.
- **Still by default.** Movement only answers a finger. See §4.

## 2. Colour (`colors.*`, `theme.sport(s)`)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `bg` | `#F5F5F7` | `#000000` | canvas |
| `surface` | `#FFFFFF` | `#131417` | cards, lists, sheets |
| `surfaceAlt` | `#ECECEF` | `#1E2025` | wells, tracks, secondary buttons |
| `surfacePressed` | `#E2E2E7` | `#282B31` | pressed |
| `border` / `borderStrong` | `#E3E3E8` / `#C7C7CE` | `#24262B` / `#3A3D44` | list hairlines / inputs |
| `text` / `textMuted` / `textFaint` | `#0B0C0E` / `#5A5E68` / `#6B707B` | `#F5F5F7` / `#A1A5AE` / `#8B9099` | |
| `accent` / `accentPressed` / `onAccent` | `#0B0C0E` / `#2A2C31` / `#FFFFFF` | `#F5F5F7` / `#D6D7DB` / `#0B0C0E` | primary button, selected state, today marker |
| `accentInk` | `#2459C4` | `#8DB2FF` | text links and text actions only |
| `accentSoft` / `onAccentSoft` | `#ECECEF` / `#0B0C0E` | `#1E2025` / `#F5F5F7` | neutral highlight |
| `success` `warning` `danger` `info` | unchanged | unchanged | status only, with icon or text |

Sports keep `base` and `tint` and gain **`deep`** (white text on it ≥ 5:1 in both schemes):
swim `#1F5F9E`, bike `#5A43B0`, run `#0C6E69`, brick `#8C3B7D`, strength `#47505D`,
mobility `#7C5A2E`, other `#A33C68`, rest `#5B616B`.

- `deep` fills exactly one thing per screen: the session hero. `base` is for glyphs, dots and chart
  series. `tint` for small backgrounds.
- **The mark** (2026-12-23, `assets/brand/mark.svg`): a T of three lanes with the r of Road inside, in the
  `base` colours of swim, bike and run, on white (on `#101825` for the dark icon). Never recolour, tilt or
  outline it. In the app it lives only on the sign-in screen (`BrandMark`) and the first onboarding step.
  After editing the SVG run `scripts/render-brand-assets.cjs` and copy the paths to `BrandMark.tsx`.
- No gradients, no glows, no coloured side stripes on cards, no tinted cards to "highlight".

## 3. Type, shape, space

- **Barlow** (road-sign heritage) for `hero`, `display`, `title`, `metric`, `metricSmall`.
  **Inter** for everything else.
- `hero` 56/58 Barlow 700 (−1) · `display` 34/38 Barlow 700 (−0.4) · `title` 24/28 Barlow 600 ·
  `heading` 17/22 Inter 600 · `body` 16/23 · `bodyStrong` 16/23 600 · `callout` 15/21 · `caption` 13/18 ·
  `metric` 34/38 Barlow 600 tabular · `metricSmall` 22/26 Barlow 600 tabular.
- `overline` (uppercase) is retired: never use it. Section titles are `heading`, sentence case.
- Gutter 20. Between sections 32. Between a section title and its content 12. Inside a card 16-20.
- Radius: 24 hero, 16 cards and lists, 12 buttons and inputs, pill for chips. Continuous corners.
- **No borders on cards.** `surface` on `bg` is enough separation. Hairlines only between list rows and
  on inputs. No shadows.
- **No icon tiles** (glyph inside a rounded square) and no icon before a card title. Glyphs sit bare,
  22 pt, only in list rows of Tú, in buttons and for sports.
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
- No exclamation marks, no em dashes, no emoji, no uppercase labels. The one exception is the six feed stickers (`features/social/stickers.ts`): there the emoji is the content, not copy. Likewise gold, silver and bronze exist only on the medals of Monday's podium (`features/social/Podium.tsx`).
- Accessibility labels may say more than the screen does.
- Legal, health and AI-consent texts keep their meaning in full: shorten their surroundings, not them.

## 6. Shared pieces (`src/ui` unless noted)

| Piece | What |
| --- | --- |
| `Screen` | large title, optional `headerRight`, compact bar on scroll, gutter 20, section gap 32 |
| `Section` | `title?`, `action?: {label, onPress}`, children, 12 gap |
| `List` + `ListRow` | `surface`, radius 16, hairlines. Row: optional bare glyph, title, `value` at the right, chevron. 52 pt min |
| `Metric` | number + unit + small label, tabular |
| `Sheet` | the only bottom sheet |
| `Button` | `primary` ink, `secondary` `surfaceAlt` without border, `ghost` text link |
| `Segmented` | `surfaceAlt` track, `surface` thumb that slides 200 ms |
| `SessionHero` (`features/workouts`) | card filled with `sport.deep`: sport and time, title in `display`, step graph in white, duration / distance / zone |
| `SessionRow` (`features/workouts`) | sport glyph in `base`, title, «1 h · 2.300 m», at the right the time, or a check when done |
| `StepGraph` (`features/workouts`) | blocks: width = time, height = intensity. Tones: `onDeep` (white at 35-100 %), `zones` |

## 7. Screens

### Hoy
Header: title = weekday and date («Martes 15»), line under it «168 días para Valencia» when there is a race.
Bell at the right. Then, in order:
1. **Week strip**: seven days, letter + number + up to three sport dots (filled = done). Tap = that day's
   sessions appear below. Today selected by default. Replaces «Tu semana», «Mañana» and «También hoy».
2. **Readiness line** (only today): ring 44 + one word («Listo», «Normal», «Cansado») + the report's
   headline on one or two lines → `/briefing`. Without check-in: «¿Cómo has dormido?» + button «Responder» → `/morning`.
3. **Sessions of the chosen day**: every session as its own `SessionHero`, in time order (earliest on top); the weather line only on the next pending one.
   Rest day: the word «Descanso» in `title` and nothing else.
4. **One pending thing** (`pending.ts`, one ranked list: invite, plan proposal, plan relief, adapt nudge,
   weekly questions, ride companion): the first one only, with its one or two actions, and
   «2 más» → `/notifications`.
No coach bar: the figure is the way to the coach. With a second city, the header has one more `callout` line with
the city that counts now and a chevron: tap = choose the other one.
With nothing in 4, for five days after signing up the floating coach may say one thing (§8): never two things asking at once.
No meals, no folds, no nudges outside 4. Offline and Garmin notices are one `caption` line under the header.

### Morning check-in (`/morning`)
One sheet, one screen, no steps, no transitions. «Buenos días, Diego». Illness question first when there is
a signal. «Sueño» and «Piernas»: five-segment selectors with the chosen word at the right. «Ayer»: the journal
habits as chips that toggle on (off = no). Button «Listo» pinned at the bottom, enabled from the start.
Saving swaps the content (one 160 ms fade) for the result: ring, one word, one sentence, the day's session as
`SessionHero`, and «Empezar el día». The report fills its line when it arrives; nobody waits for it.

### Onboarding
Five steps with a segmented bar on top, which moves with every answer, and one pinned button. Everything is a tap except
the name. «¿Qué conectamos?» is one list, all off: three buttons for the watch and a switch each for the rest. Its second lines say what each one is for, the one place
where a row may (App Review asks for the reason next to the switch).

### Before an important race (`/mindset`)
Full screen, opens by itself from the day before until it is done. One thing per screen: breathing, what you trained, what went
well, the wall, the race imagined and a phrase. The coach figure at the top right. «Seguir» waits for the time of the step, with the
seconds in the button; «Ahora no» under it.

### «Sobre ti» (`/about-you`)
Full screen, opens by itself on every entry while a required question is unanswered; the same screen is a step of the
onboarding. One question per screen as the `display` title, answered with one tap on a chip, and «Ahora no» pinned at
the bottom. No bar, no «Saltar», no cross, no swipe. The optional questions are only in Tú › Sobre ti, behind
«Contestar lo que falta», with a thin progress bar and «Saltar».

### Plan
Title «Plan», segmented Semana / Temporada. Week row: «14-20 dic» with arrows, hours done / planned, and one
thin bar split by sport. Then the **agenda**: seven days, day at the left, `SessionRow`s at the right, star
on key sessions, one line for rest days and life events. The whole week fits on one screen. The hour grid
stays as the second view behind a header icon. «+» menu: Entreno, Imprevisto, Planificar semana, Importar plan.
No legend, no key-session card, no weather hint, no summary fold.
Temporada: race and days on top, the volume chart by weeks coloured by phase, tap a week to see it.

### Workout
Hero (same `SessionHero`, larger graph) that continues from the card tapped. Steps as a readable list with
targets. Objective in one sentence, keys as a short list. Done: plan vs done in numbers, the coach's first
sentence. One pinned button: «Hecho» (or «Analizar»). Everything else in the header «…» menu.

### Juntos
Invites and requests as compact rows with «Aceptar» / «No». Friends as a row of avatars (add = «+»), tap → both
agendas, with that friend's races on top («La corréis los dos» on the shared ones). «Próximas»: upcoming sessions
together, «Proponer» as section action. «Mis carreras»: the next one big, up to three more as rows, «Con Nico» on the
ones a friend also runs; it is the one place for my races (Hoy's countdown, Progreso's race line and Temporada only
link to them). Nobody else's races here. «Actividad»: the feed, visible,
latest five, «Ver más».

### Progreso
No folds. Race line (days and predicted time). Then real charts in full width, each with one big number:
Esta semana (hours by week, eight weeks), Forma (fitness curve), Recuperación (HRV, pulse, sleep as three small
lines). Tap a chart → `/stats/[section]` with the detail. Below, a `List`: Nutrición, Hábitos.

### Tú
iOS Settings: name, photo and username (tap = choose or remove the photo), then `List`s with every row visible and its value at the right. No folds, no
subtitles. Groups: Entrenamiento, Conexiones, Coach, App, Cuenta. In a new account the rows of the later phases are
behind «Ver todo» for up to two days (`features/guide/stage.ts`): too much at once was the first thing people
noticed. Guía is the index: titles only, except a gesture, which no screen explains.

### Coach
A chat. Messages, composer (camera for a meal, mic), nothing else. Empty: the coach big, waving, «Hola, soy el coach
Adrián», one question, «Editar» under it (→ Aspecto), and three short example prompts. A proposal is one card with
what changes («mar: Series → Rodaje 40'»), «Aplicar» and «Ver».

## 8. Navigation

Five tabs, in this order: Juntos, Plan, Hoy, Progreso, Tú (Hoy in the middle, under the thumb; the app still opens on it). Pushed screens use the native header with a back arrow. Quick tasks
are `modal` page sheets that close with a swipe. From code, switch tabs with `router.navigate`, never `push`.
Every screen must be reachable. Avisos (`/notifications`) is the inbox: things to answer first, then news.

**Coach figure** (`src/features/buddy`, mounted in the root layout): a 64 pt bubble in the day's sport `tint`
over every signed-in screen except onboarding, `/talk`, settings and forms (it covered their pickers). Big head, small body, dressed for the next session
of today (swim cap, goggles and racing swimwear: triangular briefs for him, one-piece for her; helmet and shades, headband, dumbbell; hoodie, mug and closed eyes on rest days). Tap =
`/talk`. It rests at the bottom right, above the tab bar, which it never covers. Drag = move, it rests on the nearest side; past an
edge = pushed aside, a tap brings it back. It is never closed. After the first five days, on Hoy it says one short line now and then in an ink bubble
(`accent` with `onAccent` text, `bodyStrong`), closed with a tap. Tú › Aspecto (saved on the device): name («el coach» / «la coach» without one), man or woman, skin, a
hairstyle of that body, hair colour, and the clothes, accessories and colours of each kit (`lookModel.ts`). iOS sheets cover it while open.
Right after signing up it asks on Hoy «¿Te enseño la app en un minuto?» («Enséñame», «Ahora no»), and the quick tour goes tab by tab
(`TourBubble.tsx`): the name of the tab, one or two short sentences, «Siguiente», «2 de 6» and a cross. The screen under it stays in use.
For five days after signing up it speaks on Hoy (`CoachBubble.tsx`), only of what is hidden: a `surface` bubble with a hairline, the colour of
what the coach says in the chat, that hangs from the figure, opens towards the free side and starts in the free space
over the tabs. One sentence and one button, or one question with its chips, and a cross. Pushed aside, it says nothing.
Here a sentence may explain a function: it is the one place, and it goes away for good once read.

## 9. Light, dark, accessibility

`src/ui/appearance.ts` keeps `system | light | dark`. Design both; check both. Text ≥ 4.5:1. Targets ≥ 44 pt.
Dynamic Type up to 1.4 wraps instead of truncating. State is never colour alone. VoiceOver reads every chart as
one sentence.
