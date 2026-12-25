# RoadTo — notes for coding agents

Al empezar, lee `memoria/Inicio.md`, `memoria/Estado y relevo.md` y la nota pertinente. Al terminar cualquier tarea, actualiza siempre la bóveda de Obsidian siguiendo `memoria/Cómo trabajamos.md`. Es la memoria compartida del equipo (Diego, David, Nico y Darius, ver `memoria/Cómo trabajamos.md` › Equipo) y de sus asistentes, Claude Code y Codex.

**Git workflow (since 2026-11-26, see `CONTRIBUTING.md`):** never commit or push to `main` (a ruleset blocks it). Work on a branch (`feat/…`, `fix/…`, `docs/…`, `chore/…`), Conventional Commits, run `npm run test:all`, include the session note in `memoria/sesiones/`, open a PR with the template. The author squash-merges their own PR once the **Tests** check passes; no approval needed except for `.github/`, `scripts/asc/`, `scripts/ios/` (CODEOWNERS: Diego).

- Read `docs/V2.md`, `docs/V4.md`, `docs/ARCHITECTURE.md` and `docs/DESIGN.md` (design contract v5 «tinta y deporte»: ink chrome, sport colour, no folds on tabs, no springs, minimal copy) first: they are the contract (domain types, repository, query hooks, routes, RPCs, edge functions, MCP tools).
- Expo SDK 58 changed many APIs: follow `AGENTS.md` (read versioned docs, use `npx expo install`).
- UI copy is Spanish (Spain); code is English. Use `src/ui` primitives and `src/data/queries.ts` hooks only.
- Without `EXPO_PUBLIC_SUPABASE_*` the app runs on the local demo repository (`src/data/demo`).
- Checks: `npm run test:all` (typecheck + jest + PGlite DB tests + edge-function tests).
- Widget props must be property lists: pass them through `toPropertyList` (`src/integrations/widgets/plist.ts`), never send `null` to expo-widgets.
- iOS builds: GitHub Actions (`.github/workflows/ios.yml`) runs `expo prebuild` on a Mac and uploads to TestFlight; no EAS.
- After adding or updating an Expo package run `node scripts/ios/check-prebuilt-abi.mjs`: a prebuilt module built against another `expo-modules-core` closes the app at launch (build 7). `expo-file-system` is pinned to `58.0.11` and `expo-maps` to `58.0.10` for that reason.
- v2 (`docs/V2.md`): the in-app AI is on and free — `coach`/`briefing`/`meal` call Cloudflare Workers AI via `cloudflare/ai` (EXPO_PUBLIC_AI_COACH=0 disables). Never add a paid AI path without asking the owner.
- `src/domain/{zones,prescription,season,periodization,recoveryLayout,constants,runVolume,wakeWindow,weather,watchCompletion,illness}.ts` and part of `dates.ts` are mirrored into `supabase/functions/_shared/planning/domain/`: after editing them run `npm run sync:mirror` (`mirror.test.ts` fails otherwise). Never edit the mirror by hand.
- Jest replaces Reanimated globally (`jest.setup.ts`); worker tests: `node --test "cloudflare/ai/src/**/*.test.mts"`.

## Social ("Juntos") — state after v3 (2026-11-04)

Done: friends by @username, visibility `full|summary|busy`, week compare + Huecos + Oportunidades + weekly volume side by side, quedadas (propose / respond / cancel / **edit** / **open to all friends + join** / **comments**), feed with kudos + **`joint_completed`** ("entrenasteis juntos", posted when every accepted participant completed the linked workout, e.g. via Garmin sync), **friends' races + shared-race countdown**, **quedada invites on Hoy** (the first item of the single pending slot, «N más» opens Avisos; the old Juntos card is gone since the 2026-12 redesign, and a session shared with a friend shows the partner's name on its row), **quedada reminder ≥ 1 h before** (local notification), **morning briefing mentions today's quedada and pending invites**, **voice coach** gets `friendIds` when a friend is mentioned and may return a `quedada` suggestion (the app only prefills `/joint/new`, never sends it), **MCP `propose_joint_session`** (sends a real invite: Claude must confirm first). DB: `supabase/migrations/20261104000100_social_together.sql`; tests `supabase/tests/together.test.ts`.

Next ideas (not built): Live Activity for a quedada in progress; Garmin "same activity" detection by time overlap when the quedada had no linked workout; shared weekly goals/challenges; group chat beyond one quedada; Android.

## App Store (2026-11-12)

`docs/APP_STORE.md` is the release checklist (TestFlight external link for friends, listing texts, review notes, privacy labels). Moderation for guideline 1.2: `block_user` / `report_user` (`20261112000100_moderation.sql`, `useModeration`). Review account `revision@roadtoironman.app` signs in with a password typed as the 6-digit code (`scripts/review-account.mjs`). Public pages (support, privacy, terms) are built from `site/` + `docs/PRIVACY.md` + `docs/TERMS.md` by `.github/workflows/pages.yml`.

## Coach v4 (2026-11-09) — un entrenador de verdad, COROS y plan general

Every session carries targets (ppm / pace / W / RPE / sensations, derived from thresholds by `domain/zones.ts`, explicit `step.target` wins) and `coaching` (objective, keys, success, plan B); the coach (AI, rules, Claude, briefing) speaks with those numbers and reviews completed sessions (`domain/review.ts`). Watch = Garmin or COROS (`profiles.watch_brand`; COROS via Apple Salud + the official COROS connector in the athlete's Claude, guide in `/settings/coros` and `docs/SETUP.md` §8b). Plan → Temporada (`?view=general`) shows the weeks to the race (carga, más volumen, descarga, afinamiento, carrera) from `domain/season.ts`; week-level overrides live in `week_plans` (MCP `set_week_plans`) and the weekly rules planner honours them. Deploy the two `20261109*` migrations before the functions and the app.

## Planner and races (2026-11-26)

Ramp cap +20 % (+15 % beginner, +10 % stress) over the biggest of the last 3 weeks; weekly run cap +15 % (mirrored `domain/runVolume.ts`, `phase.runMaxMinutes` on the server); short-notice plans get base + build when the athlete's last 4 weeks already cover the base (`PhaseOptions.recentWeeklyMinutes`, `useFitnessMinutes`); B/C races carry `races.prep` (`training | taper | specific`, null = priority default). Details in `docs/ARCHITECTURE.md` §17. Deploy `20261128000200_race_prep.sql` before the functions and the app.

## Coach v6 (2026-12-15)

`docs/COACH.md` is the contract of the in-app coach and its link with Claude (pipeline, what code guarantees, model, test bench). Code computes facts (dates, gaps, sums, caps), the model judges and words them, code checks the week and the text before showing them. Do not change the coach prompt or model without `npm run eval:coach` (≥ 90 % and every critical situation; it spends the shared daily AI quota) and do not tune on `scripts/coach-eval/scenarios/holdout.mts`.

## Juntos: nota, stickers and weekly league (2026-12-22)

Each completed planned session gets a nota 0–100 against its plan (`domain/score.ts`, stored by the athlete's app in `completed.score` via `set_workout_score`) shown in the feed; kudos became six sticker reactions (`react_to_event`); on Mondays `/ranking` opens full screen by itself with last week's podium among friends (`week_standings` + `buildLeague`: relative to each one's plan, minimum 3 sessions, injury/illness never penalises, streaks and rotating awards; also a local notification). A friend's session in the feed opens `/activity/[id]` (`get_feed_activity`), with the map of the route when the watch recorded one (`workout_routes`; Apple Maps via `expo-maps` on iOS, pinned to 58.0.10 by the ABI check, OpenStreetMap tiles on web; §32, deploy `20261222000200_workout_routes.sql`). Tabs are Juntos · Plan · Hoy · Progreso · Tú. A logged injury is followed up every 3 days on Hoy and the answer re-plans the week as a proposal. Details in `docs/ARCHITECTURE.md` §31. Deploy `20261222000100_score_stickers_league.sql` before the app.

## Ánimo del coach y mentalización (2026-12-24)

The coach figure rests at the bottom right, never over the tab bar, and says one short line on Hoy now and then (`features/buddy/cheer.ts`: rules, no AI; never pushes with an injury, an illness or a red readiness). From the day before an A race (or a B race with a goal), `/mindset` opens on every entry (unless something else opened first in that entry: `src/lib/entry.ts`) until its five minutes are done: breathing, what was trained, what went well, the wall and a phrase, all from the athlete's own sessions. No migration. Details in `docs/ARCHITECTURE.md` §45.

## Para qué y «Sobre ti» al entrar (2026-12-22)

The first question, at sign-up and in the interview, is what the app is for (`athleteContext.purpose`, six options; no migration). The race is optional: its form opens with «Añadir carrera (opcional)» and it can be added any day in Plan › Temporada. The sign-up is as short as possible (David): name, purpose and sports, at most five questions of one tap each and the plan. Those questions are the `required` ones of `interviewModel.ts`: level (`profile.level`), how much to improve (`aim`; not asked for race/improve), days a week (`days`, 2-6 or «Decide tú»), injuries and time of day. Any other question is optional and lives only in Tú › Sobre ti («Contestar lo que falta»): put new ones there. Whoever has a required one left gets it full screen (`/about-you`, `useContextPrompt`) every time the app is opened or comes back, until they are answered; «Ahora no» only puts it off to the next entry. The plan follows the answers: automatic hours by days and aim (`autoVolume`) and never more training days than chosen (`fitToDays` and `trainingDays` in the rules planner; `phase.maxDays` and the `too_many_days` warning on the server). Purpose, aim and days reach the coach, the briefing and Claude through `athleteContextSummary`. Details in `docs/ARCHITECTURE.md` §34. Deploy the functions with the app.

## Food next to training (2026-12-23)

A meal photo closes the screen and is analysed and saved in the background (`features/meal/mealQueue.ts`); a doubtful one stays «Por revisar». The day's range comes from weight and training (`domain/nutritionTargets.ts`, mirrored; guidance for healthy adults, not a weight-loss plan). Recipes are our own catalogue (`domain/{foods,recipes}.ts`: allergens are a safety matter, mark a food when its usual brands carry one). Plan → Comidas holds the opt-in weekly menu and `/shopping` its list. Weight, diet and allergies are never shown to friends; diet and allergies are in every coach dossier, meals and targets only when the question is about food. Details in `docs/ARCHITECTURE.md` §36. Deploy `20261224000100_nutrition.sql`, then the functions, then the app.

## Social feed, whole activity, watch, races and routes (2026-12-24)

Nine pieces asked for by David, joined in `feat/super-mejora`. Deploy with `npm run deploy:backend` (every pending migration, `20261223*` and `20261224000100` included, and every function: shared code of `coach`, `meal`, `weather` and `planning` changed), the public site (`site/carreras.json`) and the app the same day; last, once the team runs the new version, `select private.schedule_race_jobs();`.

- **Activity** (§37): charts, zones, splits, laps, climbs and bests of every finished session, mine or a friend's (`domain/activityStreams.ts`, mirrored). A friend sees the heart rate only when `profiles.share_heart_rate is true` and visibility is `full`; `null` = never asked (`/heart-rate` asks once). Any new place that shows it has to check the same.
- **Feed** (§38): pages with map, like, sticker or photo reactions, comments, mute and report. `<ActivitySocial>` is the same block inside an activity. The map of a quedada only when everybody who went shares everything. Faces are seen only by friends; photos last 30 days (cron `rti-photo-purge`).
- **Workouts on the watch** (§39): today's and tomorrow's runs and rides go to COROS by themselves and are replaced when the plan changes (`watch-workouts`). Whoever had COROS connected before this version starts with it off and turns it on in Tú › Reloj (COROS cannot delete what is sent); new connections start on. Garmin is built and off until `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` and `GARMIN_TOKEN_SECRET` exist (`docs/GARMIN_STARTER.md`). Never use Garmin's unofficial access.
- **Watch face** (§40): `garmin/face` (Monkey C, 86 round Garmin models) asks `watch-face` with its own secret and is linked with a code in `/settings/watch-face`; COROS has no third-party faces, so the app gives a background picture. `domain/watchFace.ts` (mirrored), the preview and `Plan.mc`/`FaceView.mc` make the same choices: change all three. Not in Garmin's store yet.
- **Races near the athlete** (§41): our own hand-checked list (`site/carreras.json`), read once a day from each official page; the notice says when registration opens and asks sí/no. `domain/raceFit.ts` (mirrored) decides what fits.
- **The «i»** (§42): technical words open a small sheet; texts only in `domain/glossary.ts`.
- **Bike routes** (§43): the server finds rides around the city (`routes`, Valhalla + Overpass, no key), the phone fits the session on them.
- **What to eat, with icons** (§44): `domain/fueling.ts` › `workoutFuel`; the race plan rules on race day.

## Alta en cinco pasos y guía de cinco días (2026-12-23)

The sign-up is name, purpose and sports, the one-tap questions, «¿Qué conectamos?» (watch, calendar, alerts, morning report and Claude on one optional screen) and the plan. Do not add steps: what needs a guide (Garmin, COROS, Claude) opens it over that screen. One thing at most opens by itself per entry (`src/lib/entry.ts`: `claimEntry`). Whoever signs up on the device gets a guide (`src/features/guide`) for five days at most (David): one function or one-tap question at a time, two a day, inside the screen, never a pop-up, and what is closed does not come back. The app starts with the basics in sight and opens a phase more every day, everything by the third (`stage.ts`); nothing is locked and «Ver todo» in Tú opens it all. Its state is local (`rti.guide.v1`) and existing accounts have none: they must not notice anything. A new function worth knowing gets a row in `lessons.ts`; a new row of Tú that is not basic, one in `LATER` (`me.tsx`). Details in `docs/ARCHITECTURE.md` §46.

## Fuerza y movilidad (2026-12-25)

`docs/GYM.md` is the contract. 185 exercises with drawings made by code (the athlete's own coach moves), tables by goal, place, equipment, level, injuries and logged weights (`domain/gym/`), and a guided session: list, «Con mi coach» (`/gym/session`, the only screen that rotates) or only listening. No AI and no neural voice: the sentences are written in `domain/gym/lines.ts` and read by the phone. A solo session is a joint session of one; with others, `gym_live` keeps the phones together. Rules that must not break: a health restriction with `noTraining` offers no table; an exercise's `stress` must list every area it loads (it is what keeps an injured athlete safe); injuries are never sent to the others; only what the phone recognises by itself may listen for «hecha». Details in `docs/ARCHITECTURE.md` §47. Deploy `20261227000100_gym.sql` and `20261227000110_gym_platform.sql`, then the functions, then the app.
