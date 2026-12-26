# RoadTo — Architecture & build contract

> Formerly "Rebufo" (renamed 2026-10-26; see §13).
> iOS app (Expo SDK 58 / React Native 0.88 / React 19.3, Expo Router) + Supabase backend.
> UI language: **Spanish (Spain)**. Code, comments, identifiers: English.

This document is the contract every builder follows. Research backing the decisions lives in
`docs/research/01..05`. If something here conflicts with your instinct, follow this document and
mention the concern in your final report.

---

## 1. Product in one screen

Two flatmates (and later a few friends) training for triathlon:

1. **Plan the week** — weekly calendar (Mon–Sun), planned vs completed sessions, compliance colours,
   weekly totals, race countdown and training phase.
2. **Imprevistos** — log surprises (pádel, fútbol, injury, illness, overload, work, stress, travel…)
   and get a **re-plan proposal** (diff) to accept/reject change by change.
3. **Coach** — deterministic rules engine (always available, offline) + AI coach (Claude via our
   edge function) + **"Conecta tu Claude"**: a personal MCP connector URL the user adds in claude.ai,
   so *their own* Claude (which already reads Garmin) can read the app context and write proposals.
4. **Juntos** — friends, masked calendar sharing (full / summary / busy), **Huecos** (common free
   slots), **Oportunidades** (same sport same day), **Quedadas** (joint sessions with invite/accept,
   linked in both calendars, treated as fixed constraints by re-planners), light feed with kudos.
5. **Data in** — Garmin Personal API (official per-user read-only key, server-side sync), Apple Health
   (HealthKit, on device), device calendar busy blocks (EventKit), daily check-in, nutrition log,
   and the Claude bridge (Claude writes Garmin metrics through MCP).
6. **Data out** — local notifications (reminders, morning summary, evening check-in, Sunday planning),
   push (invites, proposals ready, friend accepted…), iOS widgets (expo-widgets), ICS calendar feed.

Feature names in UI: **Quedadas** (joint sessions), **Huecos** (common free slots), **Imprevistos**
(life events). Race distances: "Distancia completa", "Media distancia" (never "70.3"); "Ironman" only
in the app name.

---

## 2. Repository layout & ownership

```
app.config.ts, eas.json, package.json, tsconfig.json, jest.config.js   (orchestrator — do not edit)
src/
  app/                      Expo Router routes (see §6). _layout.tsx, (tabs)/_layout.tsx, index.tsx are orchestrator-owned.
  domain/                   PURE TS (no RN/Expo imports). types.ts + changes.ts are contracts (orchestrator).
  data/                     repository.ts, context.ts, queries.ts, RepositoryProvider.tsx are contracts (orchestrator).
    createRepository.ts     data agent
    supabase/**             data agent
    demo/**                 data agent
  integrations/**           integrations agent (HealthKit, calendar, notifications, widgets, AppEffects)
  features/<area>/**        UI agents (components used by their screens)
  ui/**                     design system (orchestrator) — use it, don't fork it
  lib/                      env.ts, logger.ts, storage.ts (orchestrator)
supabase/
  migrations/20261025000100_schema.sql   tables (orchestrator contract)
  migrations/202610250002xx_*.sql        db agent (helpers, RLS, RPCs, triggers)
  migrations/202610250009xx_*_platform.sql  db agent; Supabase-only bits (realtime publication, pg_net, cron). Skipped by PGlite tests.
  config.toml, seed.sql, tests/**        db agent
  functions/**                           functions agent
docs/                                     research + this file; SETUP.md (orchestrator)
```

**Rules for all builders**
- Only create/edit files you own. Never edit contract files; if a contract is wrong or missing
  something, work around it locally and list the needed change in your final report.
- Do **not** run `npm install` / `npx expo install` (shared `node_modules`). Everything needed is
  installed (see package.json). If you truly need a package, report it.
- No `console.log` — use `logger` from `@/lib/logger`. Handle errors explicitly; show Spanish
  user-facing messages (`errorMessage()` helper).
- Immutability: never mutate props/query data; return new objects.
- Files < 800 lines, functions < 50 lines where reasonable. Many small files.
- Path alias `@/` → `src/`. In `src/**` import without file extensions.
- Typecheck with `npx tsc --noEmit` (whole project; ignore errors in files owned by others while
  the parallel build is in progress, but leave zero errors in yours).

---

## 3. Contracts (read these files first)

| File | What |
|---|---|
| `src/domain/types.ts` | All domain types (Workout, Race, LifeEvent, PlanChange, CoachRequest…). |
| `src/domain/changes.ts` | `applyPlanChanges(workouts, changes, ctx)` pure/immutable + `describeChange`. |
| `src/data/repository.ts` | `Repository` + `AuthApi` interfaces, `RepositoryError`, `ChangeTopic`. |
| `src/data/queries.ts` | TanStack Query hooks — the ONLY way screens read/write data. |
| `src/data/context.ts` | `useRepository()`, `useAuth()` (session, isLoading, auth api, mode). |
| `src/ui/*` | Design system: `Screen, Text, Button, IconButton, Card, Chip, Tag, SportBadge, Icon, TextField, Segmented, Stepper, ScorePicker, Row, Stack, SectionHeader, Divider, EmptyState, Loading, ErrorNotice, ListRow, Avatar, ProgressBar, ProgressRing, haptics, useTheme, space, radius, type, fonts, sportColor, intensityColor, complianceColor`. |
| `src/lib/env.ts` | `env`, `isBackendConfigured`, `functionsBaseUrl`. |
| `src/lib/storage.ts` | `readJson/writeJson/removeKey`, `StorageKeys`. |
| `supabase/migrations/20261025000100_schema.sql` | All tables & columns. |

Repository selection (`createRepository()`): Supabase when `isBackendConfigured`, otherwise the
**demo repository** (AsyncStorage, seeded). The demo must make every screen fully usable (web preview,
TestFlight before backend setup).

---

## 4. Domain API (`src/domain/**`, domain agent)

Pure functions, explicit types, Spanish labels, unit-tested (jest, `src/domain/__tests__/*.test.ts`,
≥80% lines). Backed by `docs/research/02-reglas-entrenamiento.md`. Exact exports other agents rely on:

### `dates.ts`
```ts
todayISO(now?: Date): ISODate
toISODate(d: Date): ISODate                    // local calendar date
parseISODate(s: ISODate): Date                 // local midday, safe for DST
addDays(date: ISODate, n: number): ISODate
diffDays(a: ISODate, b: ISODate): number       // a - b in days
startOfWeek(date: ISODate): ISODate            // Monday
weekRange(weekStart: ISODate): DateRange       // Mon..Sun
daysInRange(range: DateRange): ISODate[]
weekdayOf(date: ISODate): Weekday              // 0 = Monday
isoWeekNumber(date: ISODate): number
timeToMinutes(t: ISOTime): number
minutesToTime(min: number): ISOTime
formatDayShort(date: ISODate): string          // "lun 27"
formatDayLong(date: ISODate): string           // "lunes 27 de octubre"
formatDayLabel(date: ISODate, today?: ISODate): string // "Hoy", "Mañana", "Ayer" or "lun 27 oct"
formatDuration(min: number): string            // 45 → "45'", 75 → "1h 15'", 120 → "2h"
formatDistance(m: number, sport: Sport): string // swim "2.500 m", others "42,2 km"
formatTime(t: ISOTime | null): string          // "18:30" or ""
formatWeekRange(weekStart: ISODate): string    // "27 oct – 2 nov"
```

### `labels.ts`
`sportLabel(s)`, `intensityLabel(i)` ("Recuperación", "Fondo Z2", "Tempo Z3", "Umbral Z4", "VO2 Z5",
"Ritmo carrera"), `intensityZone(i)` ("Z1".."Z5","RC"), `difficultyLabel(i)` (Fácil/Moderada/Dura/Muy
dura/Máxima), `raceDistanceLabel(d)` + `raceDistanceDetail(d)` ("1,9 · 90 · 21,1 km"),
`lifeEventLabel(k)`, `bodyAreaLabel(a)`, `severityLabel(kind, s)`, `mealLabel(m)`,
`visibilityLabel(v)` + `visibilityHelp(v)`, `levelLabel(l)`, `statusLabel(st)`, `weekdayLabel(w)`,
`weekdayShort(w)`, `phaseLabel(p)`.

### `load.ts`
```ts
INTENSITY_IF: Record<Intensity, number>
estimateTss(w: { sport: Sport; durationMin: number; intensity: Intensity }): number
workoutLoad(w: Workout): number               // completed tss → rpe-based (sRPE) → planned estimate; 0 for skipped/rest
lifeEventLoad(e: LifeEvent): number           // sRPE-style for padel/football/other_sport, 0 otherwise
dailyLoads(workouts: Workout[], events: LifeEvent[], range: DateRange, opts?: { includePlanned?: boolean }): Record<ISODate, number>
computePmc(loads: Record<ISODate, number>, range: DateRange, seed?: { ctl: number; atl: number }): PmcPoint[]
// PmcPoint = { date, load, ctl, atl, tsb }   (CTL 42d, ATL 7d EWMA, TSB = CTL(yesterday) − ATL(yesterday))
type Compliance = 'done' | 'partial' | 'off' | 'missed' | 'unplanned' | 'adjusted' | 'pending'
complianceOf(w: Workout, today: ISODate): Compliance   // TrainingPeaks bands on TSS→duration→distance
weekSummary(workouts: Workout[], weekStart: ISODate, today: ISODate): WeekSummary
// WeekSummary = { plannedMin, completedMin, plannedTss, completedTss, sessions, completedSessions,
//   compliancePct (0..1 | null), bySport: Partial<Record<Sport, { plannedMin; completedMin; count }>> }
```

### `periodization.ts`
```ts
type Phase = 'prep' | 'base' | 'build' | 'peak' | 'taper' | 'race_week' | 'recovery' | 'transition'
phaseFor(date: ISODate, races: Race[]): PhaseInfo
// PhaseInfo = { phase, targetRace: Race | null, weeksToRace: number | null, daysToRace: number | null,
//   isRecoveryWeek: boolean, volumeFactor: number, focus: string /* Spanish one-liner */ }
nextRace(races: Race[], today: ISODate): Race | null   // next A, else next any
```

Short-notice plans (2026-11-26): `phaseFor(date, races, { level, recentWeeklyMinutes })`. When the A
race is closer than the minimum viable length (PLAN_TOO_SHORT), an intermediate or advanced athlete
whose last 4 weeks average at least `BASE_READY_HOURS` of the distance (`fitnessWeeklyMinutes`; full 10 h,
half 7,5 h, olympic 6 h…; null with < 2 weeks of training) gets a short base (⅓ of the training weeks)
and build weeks instead of the base-only survival plan; the race and taper weeks stay the same, so
week plans apply to the same weeks. Beginners and athletes without that history are unchanged. The
volume is the 4 weeks before the **current** week and every surface passes the same numbers: the
planner (`PlannerInput.fitnessWeeklyMinutes`, default `recentWeeklyMinutes`), the replanner, Plan →
General (`buildSeason`/`seasonWeekDetail`, `useFitnessMinutes`), the week view, Hoy, Progreso, the rules
coach and the server (planning context, briefing, `set_week_plans`).

### `readiness.ts`
```ts
computeReadiness(input: { today: ISODate; checkin: DailyCheckin | null; metrics: DailyMetrics[] /* last ~28 days */ }): Readiness
// Readiness = { score: number | null /* 0-100 */, level: 'green' | 'amber' | 'red' | 'unknown',
//   factors: string[] /* Spanish, e.g. "VFC 12% bajo tu media" */, recommendation: string }
```

### `planner.ts` (rules engine — must work fully offline)
```ts
generateWeek(input: PlannerInput): { changes: PlanChange[]; summary: string }
// PlannerInput = { weekStart; profile: Profile; races: Race[]; existing: Workout[] /* that week */;
//   lifeEvents: LifeEvent[]; busyBlocks: BusyBlock[]; jointSessions: JointSession[];
//   readiness?: Readiness | null; recentWeeklyMinutes?: number[] /* last 4 weeks completed */ }
// Only 'add' changes on days/slots not already used; never deletes user workouts.
// Respects availability (hours target × phase volumeFactor, rest day, long days, pool days, windows),
// busy blocks (pick start times inside windows not overlapping busy), joint sessions (already present),
// 80/20 intensity, no back-to-back hard days, long ride/run on long days, brick in build/peak, taper.
```

Additive inputs (implemented): `PlannerInput.today?` (first plannable day) and `history?` (completed
workouts of the last ~30 days: run cap 1.10×, long-ride +15 % cap, form guard, and the **weekly run
cap**: the week's run minutes, bricks' run leg included, ≤ max(1.15 × the biggest run week of the
last 3, +10', 50') — mirrored `runVolume.ts`; the allocation re-plans the runs keeping the long and
quality ones and gives the freed minutes to bike/swim (run-only plans just lose them); new runs are
trimmed when existing ones fill the week; `PlanWeekResult.runCapMinutes`; the server context shows
the same number as `phase.runMaxMinutes` for the coach and Claude). In race weeks the
planner adds a key 'Carrera: <nombre>' workout on the race date. `PhaseInfo` also has `subphase`,
`cadence` ('3:1' | '2:1'), `raceInWeek`, `warnings`; `phaseFor(date, races, opts?)`.
WorkoutStep convention: consecutive steps sharing the same `repeat` form one interval set
(work 8' ×4 + recovery 3' ×4 = (8' + 3') × 4); swim sets use `distanceM`. A step with `dose` is an
exercise (strength, mobility): `note` = its name, `repeat` = sets, `dose` = reps or seconds of a set ("12",
"30\""), `cue` = technique, `durationMin` = one set with its rest. The tables without equipment live in
`homeTables.ts`: quick templates of the editor and the strength session of a place without a gym (`places.ts`).

### `replanner.ts`
```ts
replanForEvent(input: ReplanInput & { event: LifeEvent }): { changes: PlanChange[]; summary: string }
replanForReadiness(input: ReplanInput & { readiness: Readiness }): { changes: PlanChange[]; summary: string }
replanMissed(input: ReplanInput & { missed: Workout[] }): { changes: PlanChange[]; summary: string }
// ReplanInput = { today: ISODate; weekWorkouts: Workout[]; profile: Profile; busyBlocks?: BusyBlock[]; lifeEvents?: LifeEvent[] }
// Never touches completed workouts. Joint sessions (jointSessionId) and isKey are protected:
// prefer adjusting others; if unavoidable, propose with an explicit reason mentioning the partner.
// Every change has a Spanish one-sentence `reason`. Injury rules include "consulta a un profesional".
// Optional inputs: jointSessions (partner names in reasons), races (warn when an A race is ≤7 days away).
// The editable window is today..today+6; callers re-planning a future week pass today = its Monday.
```

### `together.ts`
```ts
interface Interval { start: ISODateTime; end: ISODateTime }
freeSlots(input: { date: ISODate; busy: Interval[]; windows: TrainingWindow[]; minMinutes: number; dayStart?: ISOTime; dayEnd?: ISOTime }): Slot[]
// Slot = { date; start: ISOTime; end: ISOTime; minutes }
commonSlots(input: { range: DateRange; mine: { busy: Interval[]; windows: TrainingWindow[] }; theirs: { busy: Interval[]; windows: TrainingWindow[] }; minMinutes: number; travelBufferMin?: number }): Slot[]
friendBusyIntervals(items: FriendWeekItem[]): Interval[]    // busy + timed workouts of the friend
findOpportunities(input: { range: DateRange; myWorkouts: Workout[]; friendItems: FriendWeekItem[]; slots: Slot[] }): Opportunity[]
// Opportunity = { id: string; date; sport: Sport; kind: 'same_session' | 'same_sport' | 'free_slot';
//   myWorkoutId: UUID | null; friendItemId: UUID | null; start: ISOTime | null; durationMin: number;
//   score: number /* 0..1 */; title: string; reason: string /* Spanish */ }
```

### `fueling.ts`
`workoutFuel(w: Workout, day: { profile; hours; races; sessions }, now?): FuelItem[]`: what to eat and drink before, during and after a
session, `[]` when it asks for nothing (§44). `sessionFuel` is the same from a sport, a duration and an intensity; `fuelSentence` reads it aloud.
`intakeSchedule` / `fuelingScheduleText`: the race plan's g/h as minutes. General guidance, not medical advice.

### `matching.ts`
`matchActivity(activity: { date; sport; durationMin; startTime?: ISOTime | null }, planned: Workout[]): Workout | null`
— same day, compatible sport (brick ↔ bike/run), duration within 50–150 %, closest start time.

### `validation.ts` (zod 4)
`workoutDraftSchema`, `raceDraftSchema`, `lifeEventDraftSchema`, `checkinDraftSchema`,
`nutritionDraftSchema`, `profilePatchSchema`, `usernameSchema` — and `firstError(result)` → Spanish message.

---

## 5. Data layer (data agent)

- `createRepository.ts`: `export function createRepository(): Repository`.
- `supabase/client.ts`: supabase-js client with AsyncStorage session storage, `autoRefreshToken`,
  `persistSession`, `detectSessionInUrl: false`, AppState-based start/stop auto refresh (native only).
  Key = `env.supabaseKey` (publishable). Edge functions called with `supabase.functions.invoke`.
- `supabase/mappers.ts`: snake_case rows ↔ domain types (pure, unit-tested).
- `SupabaseRepository` implements every method using tables (RLS) and the RPCs in §7.
  `requestCoach` (only when `env.aiCoachEnabled`, otherwise straight to the rules engine — §13): invoke `coach` → `{ jobId }` (HTTP 202) → poll `coach_jobs` row every 2 s
  (max 170 s) → load proposal → `CoachResponse`. If the function answers 503 `ai_unavailable`
  (no API key) or fails, fall back to the domain rules engine locally, store the proposal with
  `createProposal({ source: 'rules' })` and return `engine: 'rules'`.
  Auth: email OTP (`signInWithOtp` + `verifyOtp({ type: 'email' })`); Apple via
  `expo-apple-authentication` + `signInWithIdToken({ provider: 'apple', token, nonce })` using a
  SHA-256 hashed nonce (`expo-crypto`). `deleteAccount` → RPC `delete_my_account`.
  Realtime: one channel with `postgres_changes` filtered by `user_id=eq.<me>` on workouts,
  notifications, plan_proposals, coach_jobs, joint_session_participants, races, life_events,
  daily_metrics; friendships (two filters requester/addressee) → `ChangeTopic`.
  Tokens: URL for MCP = `${functionsBaseUrl}/mcp/u/${secret}`; ICS = `${functionsBaseUrl}/ics/${secret}.ics`.
- `demo/DemoRepository`: in-memory state persisted to AsyncStorage (`StorageKeys.demoDb`), seeded on
  first run with: me (`Diego`, @diego), friend `Álex` (@alex, accepted friendship, visibility 'full'),
  an A race (Media distancia ~6 months out) + a B race, this week + next week of realistic workouts
  for both (some completed with RPE), a padel life event, busy blocks (clases), check-ins and metrics
  for 28 days, one pending joint session invite from Álex, two feed items, notifications.
  Demo auth: any email/code works; Apple sign-in also simulated. Friend side is simulated
  (Álex auto-accepts quedadas after ~2 s). `requestCoach` uses the rules engine (`engine: 'rules'`).
  Tokens: returns a fake URL and explains it needs the backend.
- Tests: `src/data/__tests__/*.test.ts` (mappers, demo repo flows: create/complete workout, apply
  proposal, propose/respond joint session, friend week masking).

---

## 6. Routes (Expo Router, `src/app/`)

Root Stack (orchestrator) already declares titles/presentation for each route below. Screens inside
a native header or modal render `<Screen inSheet>`; tab screens render `<Screen title=…>` (`overline` is retired, `docs/DESIGN.md` §3).
Navigate with `router.push('/workout/123')`, params via `useLocalSearchParams<{…}>()`. Tab
routes are reached with `router.navigate('/together')` (or `router.dismissTo` from a screen on top
of the tabs), never `router.push`, which would stack a second tab navigator. Five tabs since the
2026-11 rebrand: five tabs; since 2026-12-22 in the order Juntos · Plan · Hoy · Progreso · Tú, Hoy in the middle and still the screen the app opens on (`docs/DESIGN.md` §8).

| Route | Owner | Purpose / params |
|---|---|---|
| `index` | orch | auth/onboarding gate |
| `sign-in`, `verify` (`?email`) | ui-account | email OTP + Apple; demo hint |
| `onboarding` | ui-account | multi-step profile setup (what the app is for first, «Sobre ti» before the plan), sets `onboardedAt` |
| `heart-rate` | ui-account | May friends see the heart rate? Yes or no, asked once by itself (§37) |
| `about-you` | ui-account | **Sobre ti** full screen: the required questions still unanswered, opened by itself on every entry until they are answered (§34) |
| `(tabs)/today` | ui-plan | Hoy |
| `(tabs)/week` (`?week=YYYY-MM-DD`) | ui-plan | Plan |
| `(tabs)/together` (`?friend`) | ui-together | Juntos (tab): requests and invites, friends, upcoming quedadas, shared races, feed (the week compare is in `friends/[id]`) |
| `(tabs)/progress` | ui-coach | Progreso (tab): race line, three charts (week, form, recovery), then Nutrición, Hábitos |
| `stats/[section]` (`week`, `form`, `recovery`, `habits`) | ui-coach | detail of a Progreso chart |
| `(tabs)/me` | ui-account | Tú (tab): settings as iOS-style lists (Entrenamiento, Conexiones, Coach, App) |
| `morning` | ui-today | the daily check-in as one sheet (illness question, Sueño, Piernas, habits) then the result; opens by itself the first time Hoy is seen between 04:00 and 14:00 |
| `workout/[id]` (`?analyze=1`) | ui-plan | detail + complete/skip/move/edit/delete/invite; completed sessions get "Analizar sesión" (`analyze=1` starts it, from "¡Sesión hecha!") |
| `workout/edit` (`?id` or `?date&sport`) | ui-plan | create/edit (modal) |
| `event/edit` (`?id` or `?date&kind`) | ui-plan | imprevisto (modal) → offers re-plan |
| `checkin` (`?date`) | ui-plan | daily check-in (modal): 5 yes/no journal questions first, optional 1–5 scales folded |
| `settings/journal` | ui-account | "Preguntas de la mañana": pick the 5 journal habits (`profiles.journal_habits`) |
| `talk` (`?message…`) | ui-talk | voice coach (full-screen modal) |
| `meal` (`?source&date`) | ui-talk | meal photo / description (modal) |
| `briefing` (`?play=1`) | ui-today | morning report (modal) |
| `coach` (`?mode&weekStart&lifeEventId&message`) | ui-coach | v1 links; prepares the request and hands over to `/talk` |
| `proposal/[id]` | ui-coach | diff review, apply selected / all / discard (modal) |
| `races/index`, `races/edit` (`?id`) | ui-coach | races list / form |
| `nutrition` (`?date`) | ui-coach | nutrition log against the day's range (§36) |
| `recipes`, `recipes/[id]`, `shopping`, `settings/nutrition` | ui-coach | recipes, one recipe, the week's shopping list, «Tu alimentación» (§36) |
| `friends/add` | ui-together | search username, share invite (modal) |
| `friends/[id]` (`?week`) | ui-together | full week compare + huecos + oportunidades |
| `joint/new` (`?friendId&friendIds&date&sport&startTime&durationMin&fromWorkoutId&title&intensity&location&open`) | ui-together | propose quedada (modal) |
| `joint/[id]` | ui-together | quedada detail, accept/decline/cancel, «Repetir la semana que viene» |
| `notifications` | ui-together | **Avisos** inbox (bell on Hoy and Juntos); tap → `data.url` (tab paths via `dismissTo`) |
| `settings/profile` | ui-account | name, username, level, sports, thresholds, coach notes |
| `settings/availability` | ui-account | weekly hours, rest/long/pool days, windows |
| `settings/training` | ui-account | **Tu forma de entrenar**: sessions per sport, preferred days, long ride/run days, intensity model, fixed weekly sessions |
| `settings/context` | ui-account | **Tu contexto**: what the athlete told the coach (purpose, level, aim and days a week, sport, studies/work, habits), row by row and editable; «Contestar lo que falta» runs the optional questions + «¿Algo más que deba saber?» |
| `settings/notifications` | ui-account | **Notificaciones** prefs (stored in profile) |
| `settings/integrations` | ui-account | Garmin Personal API, Apple Salud, Calendario |
| `settings/claude` | ui-account | "Conecta tu Claude" (MCP URL generator + guide) |
| `settings/calendar-feed` | ui-account | Suscripción de calendario: ICS subscription URL (webcal) |
| `settings/calendar` | ui-account | Calendario: training events in the iPhone calendar, agenda read as busy time, link to the subscription |
| `settings/appearance` | ui-account | Apariencia: automático / claro / oscuro (this device) |
| `settings/morning` | ui-account | Rutina de la mañana: the morning report on/off, when it arrives and the habits the check-in asks about |
| `settings/coach-notes` | ui-account | Notas del coach (`profiles.coach_notes`) |
| `privacy` | ui-account | Privacidad y datos |

Shared feature components (owned by **ui-plan**, importable by others — implement exactly):
```ts
// src/features/workouts/SessionHero.tsx (the session as a card filled with the sport's `deep` colour)
// src/features/workouts/SessionRow.tsx (one line in a list: glyph, title, «1 h · 2.300 m», time or check)
// src/features/workouts/StepGraph.tsx (blocks, one per repetition: width = time, height = intensity)
// (they replace WorkoutCard and ComplianceDot, see docs/DESIGN.md §6)
// src/features/workouts/IntensityTag.tsx
export function IntensityTag(props: { intensity: Intensity }): JSX.Element
```

---

## 7. Database (db agent) — `supabase/migrations`

Tables: see schema migration. RLS enabled on **every** public table. Use `(select auth.uid())` in
policies, helpers `security definer` in schema `private` with `set search_path = ''`.

**Helpers** (`private`): `are_friends(a uuid, b uuid) boolean`, `is_session_participant(session uuid, u uuid) boolean`,
`set_updated_at()` trigger fn, `handle_new_user()` (trigger on `auth.users` insert → profile with
username `u` + 8 hex chars and display_name from email local part / `raw_user_meta_data.full_name`).

**Policies**
- Own-rows CRUD (`user_id = (select auth.uid())`): workouts, races, life_events, busy_blocks,
  daily_checkins, daily_metrics, nutrition_logs, plan_proposals. Prevent changing `user_id`.
  A trigger must reject setting `workouts.joint_session_id` to a session the user does not participate in.
- profiles: select/update own; no insert/delete from clients.
- friendships: select if party; delete if party; insert/update only through RPCs.
- joint_sessions / joint_session_participants: select if participant/organizer; writes via RPCs.
- activity_events: select own or friends'; kudos: select if event visible, insert/delete own (via RPC).
- notifications: select/update(read_at)/delete own. push_tokens: select/delete own; upsert via RPC.
- coach_jobs, ai_usage: select own; writes service role only.
- personal_tokens: select own **without** `token_hash` (column grants or RPC), update own `revoked_at`, insert via RPC.
- integration_credentials: RLS on, **no policies** (service role only).

**RPCs callable by `authenticated`** (all `security definer`, validate inputs, use `auth.uid()`):
| Function | Returns | Semantics |
|---|---|---|
| `apply_plan_changes(p_changes jsonb, p_proposal_id uuid default null)` | `jsonb {applied int, failed [{index,error}]}` | Same semantics as `src/domain/changes.ts` (camelCase JSON as in `PlanChange`), only own planned workouts; marks proposal applied/partially_applied. |
| `send_friend_request(p_username text)` | `uuid` | Creates pending; if reverse pending exists → accept it. Errors: not found, self, already friends. |
| `respond_friend_request(p_friendship_id uuid, p_accept boolean)` | `void` | Addressee only. |
| `block_user(p_user uuid)` | `void` | Pair row → `blocked`, owned by the blocker (only they can delete it = unblock). Repo `blockUser`. |
| `report_user(p_user uuid, p_reason text, p_context text, p_target uuid, p_details text)` | `void` | Stores a row in `user_reports` (owner reviews it; 20/day per reporter). Repo `reportUser`. |
| `list_friends()` | `table(friendship_id, status, direction, created_at, friend_id, username, display_name, avatar_url, sports)` | |
| `search_profiles(p_query text)` | `table(id, username, display_name, avatar_url, sports)` | ≥2 chars, ilike on username/display_name, excludes self, limit 20. |
| `get_friend_week(p_friend uuid, p_from date, p_to date)` | `table(kind, id, date, start_time, end_time, duration_min, sport, intensity, title, status, joint_session_id)` | Must be accepted friends; max 31 days; masked by friend's `visibility` (full: all; summary: no title; busy: only busy intervals). Busy blocks + timed workouts split per day in the friend's timezone, titles of busy blocks NEVER exposed. Life events: only padel/football/other_sport/travel/social, never health ones. |
| `propose_joint_session(p_session jsonb, p_invitees uuid[], p_from_workout uuid default null)` | `uuid` | Invitees must be accepted friends; creates session, participants (organizer accepted), organizer workout (link existing or create, source 'joint'). |
| `respond_joint_session(p_session_id uuid, p_accept boolean)` | `void` | On accept creates the invitee's linked workout; session → confirmed when ≥1 invitee accepted. |
| `cancel_joint_session(p_session_id uuid)` | `void` | Organizer only; status cancelled; deletes linked *planned* workouts of others, unlinks the organizer's. |
| `list_joint_sessions(p_from date, p_to date)` | `jsonb` (array of `JointSession` camelCase objects) | Sessions where caller participates. |
| `update_joint_session(p_session_id uuid, p_patch jsonb)` | `jsonb` (`JointSession`) | Organizer only (v3, migrations `20261104000100` and `20261215000100`); merged fields re-validated; a *changed* date cannot be in the athlete's past (an old quedada can still have its texts edited); every *planned* linked workout follows; others get `joint_updated`. |
| `list_open_joint_sessions(p_from date, p_to date)` | `jsonb` | Friends' open quedadas (`is_open`) from today the caller is not in; participants the caller is not friends with are left out. |
| `join_joint_session(p_session_id uuid)` | `jsonb` (`JointSession`) | Open quedada of a friend: participant accepted + linked workout, session confirmed, organizer gets `joint_response`. Max 11 people. |
| `list_joint_comments(p_session_id uuid)` / `add_joint_comment(p_session_id uuid, p_body text)` | `jsonb` | Participants only (declined: read only); 1..500 chars, 200 per quedada; others get `joint_comment`. Table `joint_session_comments` has no client access. |
| `list_friend_races()` | `jsonb` (`FriendRace[]`) | Friends' upcoming races; 'busy' friends skipped, `name` null for 'summary'. |
| `svc_propose_joint_session(p_user uuid, p_session jsonb, p_invitees uuid[])` | `jsonb` | Service role only (MCP `propose_joint_session`). `p_session.isOpen = true` allows no invitees and notifies every friend (`joint_open`). |
| `list_feed(p_limit int default 30)` | `table(id, actor_id, actor_username, actor_display_name, actor_avatar_url, actor_sports, type, payload, created_at, kudos_count, has_kudoed)` | Own + friends' events. |
| `toggle_kudos(p_event_id uuid)` | `boolean` (now kudoed?) | Event must be visible. Kept for installed builds: a kudos is the 'clap' sticker (§31). |
| `react_to_event(p_event_id uuid, p_sticker text default null)` | `text` (sticker left, null = none) | §31. One sticker per person and event; null or the same sticker removes it. |
| `feed_page`, `get_feed_post`, `like_event`, `set_event_reaction`, `*_event_comment`, `set_post_photo`, `get_feed_photo`… | | §38: the whole social feed of the app. `list_feed`, `toggle_kudos` and `react_to_event` stay only for installed builds. |
| `set_workout_score(p_workout_id uuid, p_score int)` | `void` | §31. Merges `score` into `completed` of the caller's completed workout. |
| `get_feed_activity(p_event_id uuid)` | `jsonb` | §31. A completed session of the feed with its numbers; null when not visible. `route` (§32) only for the athlete and for a `full` friend. `streams` and `heart` (§37): the same, and the heart rate only when the athlete shares it. |
| `get_workout_streams(p_workout_id uuid)` | `jsonb` | §37. `{streams, heart, sameRoute}` of the caller's own session; null without series. |
| `save_workout_heart(p_workout_id uuid, p_step_s int, p_heart jsonb)` | `boolean` | §37. The heart rate the iPhone reads from Apple Salud for the caller's session; never replaces what a watch file brought (false). |
| `week_standings(p_week_start date, p_weeks int default 1)` | `table(user_id, username, display_name, avatar_url, sports, week_start, planned, completed, excused, excused_days, avg_score)` | §31. Caller + friends who are not 'busy'; counts only; `excused` and `excused_days` only on the caller's own rows (0 for friends). |
| `register_push_token(p_token text, p_platform text)` | `void` | Upsert, reassign token to caller. |
| `mark_notifications_read(p_ids uuid[] default null)` | `void` | null = all. |
| `create_personal_token(p_scope text, p_label text)` | `jsonb {id, secret, prefix}` | secret = `'rb_' \|\| 64 hex chars` from two `gen_random_uuid()`; stores `encode(sha256(convert_to(secret,'UTF8')),'hex')`; prefix = first 10 chars; max 5 active per scope. |
| `list_personal_tokens()` | `table(id, scope, label, prefix, created_at, last_used_at, revoked_at)` | |
| `revoke_personal_token(p_id uuid)` | `void` | |
| `integration_status()` | `table(provider, state, key_expires_at, last_sync_at, last_error)` | |
| `delete_my_account()` | `void` | Deletes `auth.users` row of caller (cascades). |
| `is_username_available(p_username text)` | `boolean` | Own username counts as available. |
| `get_joint_session(p_session_id uuid)` | `jsonb` (camelCase `JointSession` or null) | Participants' names are not readable via RLS. v3: friends of the organizer also get an open quedada (only participants they are friends with). Feed event `joint_completed` ("entrenasteis juntos") is posted once every accepted participant completed their linked workout. |
| `claim_wake_briefing(p_date date, p_sleep_end timestamptz, p_due_at timestamptz)` | `boolean` | Wake-up briefing, Apple Salud path (§17): takes today's (profile time zone) briefing for this device before it schedules its own local notification; false when not in wake mode or the day is settled. `p_date` = today, wake-up within 18 h, due ≤ 1 h after it (else `validation`). Repo `claimWakeBriefing` (optional, absent in demo). |

`list_friends` / `svc_list_friends` also return `visibility` (the friend's sharing level, only for accepted friendships).

**Added after review:** `profiles.ai_consent_at` (client-updatable); `svc_reserve_coach_job(p_user, p_request, p_limit)`
(service role, atomic daily limit); `unregister_push_token(p_token)` (called before sign-out/deletion);
`activity_events` is not selectable by clients (feed only via `list_feed`); friend_request notifications link to `/together`.

**RPC error contract:** `message` = Spanish user-facing text, `hint` = `RepositoryErrorCode`
(`not_authenticated | forbidden | not_found | validation | conflict | rate_limited`); SQLSTATE 42501
(auth/forbidden), P0002 (not found), 22023 (validation), 23505 (conflict). Profiles are created by the
sign-up trigger: clients `update` (never insert). `personal_tokens.token_hash` is not granted: use
`list_personal_tokens()`. `apply_plan_changes` returns `{applied, failed}` only (re-fetch workouts);
proposal → `applied` when nothing failed and every change of the proposal was applied, else
`partially_applied`.

**RPCs for the service role only** (`revoke execute … from public, anon, authenticated; grant … to service_role`):
`svc_resolve_token(p_token_hash text, p_scope text) returns uuid` (null if missing/revoked; updates
`last_used_at`), `svc_apply_plan_changes(p_user uuid, p_changes jsonb, p_proposal_id uuid)`,
`svc_get_friend_week(p_viewer uuid, p_friend uuid, p_from date, p_to date)`,
`svc_list_friends(p_user uuid)`. Public wrappers call these with `auth.uid()`.
`svc_reserve_speech(p_user uuid, p_chars int, p_user_daily_chars int, p_user_premium_chars int, p_premium_budget int, p_basic_budget int) returns text`
(`speech` function: the user's characters in 24 h + `p_chars` > `p_user_daily_chars` → null; else, since
00:00 UTC, `'premium'` while all users' premium characters + `p_chars` fit in `p_premium_budget` and the
user's fit in `p_user_premium_chars`, else `'basic'` while all users' basic characters + `p_chars` fit in
`p_basic_budget`, else null; inserts the `ai_usage` row only with a tier; see V2 §3).

**Triggers → notifications / feed** (Spanish titles):
friend request (addressee), friend accepted (requester), joint invite (invitee), joint response
(organizer), joint cancelled (others), plan proposal inserted with source `claude` or `ai_coach`
(owner: "Tu semana tiene N cambios propuestos"), kudos (event actor).
Feed: workout status → completed (`workout_completed`, payload sport/title/durationMin/distanceM,
skipped if actor visibility = 'busy', title omitted if 'summary'), race insert (`race_added`),
joint confirmed (`joint_confirmed`).

**Platform migration** (`…_platform.sql`, Supabase only): add tables to `supabase_realtime`
publication; `pg_net` trigger on `notifications` insert calling `/functions/v1/push-dispatch` with
Vault secrets `project_url` + `secret_key` (no-op if secrets missing); `pg_cron` jobs: garmin sync
(06:30 & 09:30 Europe/Madrid ≈ 05:30/08:30 UTC), push-dispatch sweep every 5 min.

**Tests** (`supabase/tests/*.test.ts`, run with `npm run test:db` → `node --test`, Node 24 native
TS — use explicit `.ts` extensions and `import type`): PGlite harness that creates stub `auth`
schema (`auth.users`, `auth.uid()` reading `request.jwt.claim.sub` / `request.jwt.claims`),
roles `anon`, `authenticated`, `service_role`, applies all migrations except `*_platform.sql`, and
helpers `asUser(id, fn)`. Cover RLS isolation, friend masking, joint session flow, apply_plan_changes,
tokens hashing (must equal Node `crypto.createHash('sha256')`).

---

## 8. Edge Functions (functions agent) — `supabase/functions`

Deno 2, `npm:` specifiers with pinned versions, one folder per function + `_shared/`.
`supabase/functions/_shared/types.ts` is a **mirror** of `src/domain/types.ts` (edge bundles cannot
import `src/`): keep PlanChange / WorkoutDraft / CoachRequest / CompletedData in sync. `daily_metrics`
rows with source `garmin` are written by both the Personal API sync and the Claude bridge; each
upserts only the fields it knows, so values merge field by field. Pure logic in
`_shared/**` (no Deno globals, explicit `.ts` imports, `import type`) is unit-tested with
`npm run test:functions` (`node --test`). `config.toml` entries are written by the db agent: give
your `verify_jwt` needs in your report (expected: coach/garmin = true … see below).

| Function | Auth | API |
|---|---|---|
| `coach` | user JWT (`verify_jwt=true`) | `POST CoachRequest` → `202 {jobId}`; inserts `coach_jobs`, runs Claude in `EdgeRuntime.waitUntil`, writes `plan_proposals` (source `ai_coach`) + job result. Before the model, when the athlete talks about a done session (or a session of today should be over and is still planned) and Garmin did not sync in the last 10 min, the job refreshes Garmin (`_shared/coach/garmin.ts`, metrics + activities, no FIT files, ≤ 20 s inside the job deadline); the prompt always gets the last Garmin sync time so the coach says «la última sincronización fue a las…» instead of «no se ha subido». `503 {error:'ai_unavailable'}` when there is no AI provider (neither the Workers AI worker nor Claude with `ANTHROPIC_API_KEY` + `AI_ALLOW_PAID=1`). Rate limit 30 jobs/user/day (`429`). |
| `mcp` | path token, `verify_jwt=false` | `POST /mcp/u/<secret>` Streamable HTTP, stateless JSON responses, dual-era (2025-03-26…2025-11-25 with `initialize`, and 2026-07-28 `_meta`/`server/discover`), GET/DELETE → 405. Resolve user via `svc_resolve_token(sha256(secret),'mcp')`. Never log the path. |
| `ics` | path token, `verify_jwt=false` | `GET /ics/<secret>.ics` → `text/calendar` (VTIMEZONE Europe/Madrid), workouts −14..+56 days + confirmed quedadas; all-day events when no start time. |
| `push-dispatch` | secret key (`verify_jwt=false`, check `apikey` == secret) | Sends unsent `notifications` (last 24 h) straight to APNs (see §13), respects `notification_prefs.social` for social types, marks `pushed_at`/`push_error`, deletes tokens Apple rejects. |
| `morning` | secret key (`verify_jwt=false`), pg_cron every 5 min via `private.morning_wake_tick()` | Wake-up briefing sweep (§17): `POST {action:'sweep'}` → `{ candidates, sent, fallbacks, checked, waiting, late, failed, skipped }`. |
| `apple-revoke` | `verify_jwt=false`, user JWT verified in code | `POST {authorizationCode}` → exchanges it at Apple and revokes the token (SIWA account deletion); `503 apple_not_configured` without `APPLE_*` secrets. |
| `speech` | `verify_jwt=false`, user JWT verified in code | `POST {text, voice?}` → `200 {audio (base64), mime, model, tier}`: consent, `svc_reserve_speech` (per-user chars in 24 h + per-user premium share + global premium and basic budgets per UTC day), then the worker's `POST /v1/speech` (15 s). `503 ai_unavailable` on any worker problem (the app keeps the iPhone voice). Contract in V2 §3 and `supabase/functions/README.md`. Never logs the text. |
| `garmin` | `verify_jwt=false`; user JWT verified in code for `connect/disconnect/sync`; secret key for `sync_all` (pg_cron) | Garmin **Personal API** (`docs/research/04` §3.2): exchange key → JWT, pull dailies/sleep/HRV/body battery/activities, upsert `daily_metrics (source 'garmin')`, match activities to planned workouts (complete them) or insert completed unplanned workouts (`source 'garmin'`, `external_id 'garmin:<id>'`). Key encrypted AES-GCM with `GARMIN_KEY_SECRET` (env). Defensive parsing; never log keys. A transient failure (no answer, HTTP 5xx) is retried once. State `error` (last sync failed) keeps the key linked: the cron, the foreground sync, the briefing/coach refresh, pull-to-refresh and «Sincronizar» all keep trying; only `expired` (401/403) asks for a new key. On-demand refresh shared by `briefing` and `coach`: `_shared/garmin/refresh.ts` + `_shared/platform/garmin-refresher.ts`. |

**Consent & privacy (coach):** the function answers `403 {error:'consent_required'}` when
`profiles.ai_consent_at` is null (the app falls back to rules and asks for consent first). The AI
context never contains busy-block titles (only start/end).

**Claude API (coach)** — follow the claude-api skill: `npm:@anthropic-ai/sdk@1.3.0`, model
**`claude-opus-5-5`**, adaptive thinking (omit `thinking`), `output_config: { effort: 'medium',
format: <JSON schema of {reply, summary, changes[]}> }` (structured outputs; no forced tool_choice,
no prefill, no temperature), streaming + `finalMessage()`, `timeout ~120 s`, `maxRetries: 1`, prompt
caching on the static system prompt, `client.beta.messages` with `betas: ['server-side-fallback-2026-07-01']`
+ `fallbacks: 'default'`, check `stop_reason` (`refusal`, `max_tokens`) before parsing, validate
every change (ids belong to the user's week, dates inside the week, durations sane) and drop invalid
ones. Record usage in `ai_usage`.

**MCP tools** (snake_case names, Spanish descriptions, `annotations` with `title` +
`readOnlyHint`/`destructiveHint`, `inputSchema` with `additionalProperties:false`, results as
`structuredContent` + JSON text block, errors as `isError: true` with actionable text):
1. `get_planning_context` (read) — profile, thresholds, availability, races + phase, week workouts
   (ids), life events, busy blocks (own titles ok), check-ins & metrics last 14 d, joint sessions,
   last 6 weeks load summary. Param `week_start?`, `detail?: concise|detailed`.
2. `get_friends_availability` (read) — accepted friends' masked weeks + common free slots.
3. `propose_joint_session` (write) — `{ friend_ids[0..10], sport, date, start_time?, duration_min,
   intensity, title, location?, notes?, is_open? }` → `svc_propose_joint_session` (invitees must be
   accepted friends; organizer's linked workout created; invitees get notification + push). Date from
   today to +60 d; ≥1 friend unless `is_open`; same date + sport + title returns the existing quedada
   (`created: false`). The description tells Claude it sends a real invitation: confirm first.
4. `propose_plan_changes` (write) — `{ week_start, summary, changes: PlanChange[], apply_now?: boolean }`
   → stores proposal (source `claude`); `apply_now` applies via `svc_apply_plan_changes`. Default:
   pending, the user reviews in the app (push notification is sent by trigger).
5. `log_life_event` (write) — imprevisto.
6. `log_daily_metrics` (write) — Garmin snapshot days (hrv, resting hr, sleep, body battery,
   training readiness, vo2max, stress, training status) → `daily_metrics (source 'garmin')`.
7. `log_completed_activity` (write) — match & complete a planned workout or create unplanned.
8. `get_plan_for_device` (read) — upcoming planned workouts as structured steps (Garmin-workout
   friendly JSON) so the user's Garmin connector can upload them to the watch.
9. `manage_race` (write) — add/update a race.
Server `instructions`: how to plan with these tools (always read context first, propose changes as a
proposal, propose a quedada only after the user confirms it, respect quedadas and key sessions, Spanish, Europe/Madrid, minutes).

---

## 9. Integrations (integrations agent) — `src/integrations`

Exports the screens rely on:
```ts
// healthkit.ts  (+ healthkit.web.ts stub returning unavailable)
isHealthAvailable(): boolean
requestHealthPermissions(): Promise<boolean>
syncHealth(repo: Repository, opts?: { days?: number }): Promise<{ metricsDays: number; workoutsCompleted: number; activitiesImported: number }>
// calendar.ts
getCalendarPermission(): Promise<'granted' | 'denied' | 'undetermined'>
requestCalendarPermission(): Promise<boolean>
listDeviceCalendars(): Promise<{ id: string; title: string; color: string | null; source: string }[]>
getSelectedCalendarIds(): Promise<string[]>; setSelectedCalendarIds(ids: string[]): Promise<void>
syncCalendarBusy(repo: Repository, range?: DateRange): Promise<{ blocks: number }>
// notifications.ts
getNotificationPermission(): Promise<'granted' | 'denied' | 'undetermined'>
requestNotificationPermission(): Promise<boolean>
registerForPush(repo: Repository): Promise<string | null>
rescheduleLocalNotifications(input: { workouts: Workout[]; profile: Profile; today: ISODate }): Promise<number>
// widgets/TodayWidget.tsx, RaceWidget.tsx, NextWorkoutWidget.tsx  (expo-widgets, 'widget' directive, names match app.config.ts)
// widgets/sync.ts
syncWidgets(input: { workouts: Workout[]; races: Race[]; jointSessions: JointSession[]; profile: Profile | null; today: ISODate }): void
// hooks.ts (for settings screens)
useHealthIntegration(): { available: boolean; enabled: boolean; lastSync: string | null; busy: boolean; connect(): Promise<void>; syncNow(): Promise<void>; disable(): Promise<void> }
useCalendarIntegration(): { permission; calendars; selectedIds; lastSync: string | null; busy: boolean; request(): Promise<void>; setSelected(ids: string[]): Promise<void>; syncNow(): Promise<void> }
useNotificationPermission(): { status; request(): Promise<boolean> }
// AppEffects.tsx — mounted once in root; when signed in & onboarded: register push, route on
// notification tap (data.url), on foreground: health sync, calendar sync, reschedule local
// notifications, refresh widgets. Web-safe (no native calls on web).
```
Widget deep links: `rebufo://workout/<id>`, `rebufo://today`, `rebufo://together`.

---

## 10. UI rules (all UI agents)

- Direction: **calm endurance** (2026-11 rebrand) — the binding spec is `docs/DESIGN.md`. Inter
  everywhere (`variant` `hero/display/title/heading/body/caption/metric/...`). Navy accent
  (`colors.accent`) only for the one primary action per screen; "today", "juntos" and selection use
  `accentSoft` + `onAccentSoft`. Sports colour-coded via `useTheme().sport(s)` / `SportBadge`.
  Compliance colours only for compliance, always with an icon. Light and dark are both designed.
- Hierarchy through scale contrast (tabular metrics, sentence-case headings), intentional rhythm
  (not uniform padding), cards with sport rails, pressed states (already in primitives), haptics.
- Every screen handles **loading / empty / error** (`Loading`, `EmptyState`, `ErrorNotice` with retry).
- Accessibility: labels on icon buttons, roles, ≥44 pt targets, dynamic type tolerant (no fixed
  heights on text containers), colour never the only signal.
- Spanish copy: friendly, short, tú. Dates "lun 27 oct", 24 h times, decimal comma.
- Confirm destructive actions with `Alert.alert` (native) — on web fall back to `window.confirm`
  via a small helper in your feature folder.
- Web preview must work (demo mode): guard native-only APIs with `Platform.OS`.
- **Trademarks:** TSS/CTL/ATL/TSB/IF are TrainingPeaks terms. Code may use them internally, but the
  UI says **Carga** (load), **Forma física** (fitness/CTL), **Fatiga** (ATL), **Frescura** (form/TSB).
  "Ironman" is not in the app name since the 2026-12-22 rename to RoadTo (§33);
  race distances stay generic ("Media distancia", "Distancia completa"), never "70.3" or the M-Dot logo.

---

## 11. Platform notes (from `docs/research/03-stack-expo-ios.md` — read the relevant section)

- `expo-calendar` SDK 58: the new object API is the default (`Calendar.listEvents(calendars, start, end)`);
  legacy `*Async` functions only via `expo-calendar/legacy`. Reading needs full access.
- `expo-notifications`: foreground notifications shown by default; weekly triggers use 1 = Sunday;
  category ids without `:`/`-`; ≤64 pending local notifications (rolling 7-day window).
- HealthKit: request authorization before ANY query (otherwise crash). Garmin does not write HRV/VO2max to Health.
- `@testing-library/react-native@14`: async API (`await render(...)`).
- No Expo Go for SDK 58: native features are verified on EAS dev builds; web preview uses demo mode.

---

## 12. Changes after the review (2026-10-25)

- **AI consent:** `profiles.ai_consent_at` (server stamps it when granted; `null` = withdrawn). The coach UI asks
  before the first AI request (sheet naming Anthropic and the data categories) and Privacidad lets the user withdraw.
  The coach function answers `403 consent_required` without it; the data layer falls back to rules. Coach deep links
  (`/coach?...`) only **prefill** — the user must tap to send. No busy-block titles in any AI/MCP context.
- **Feed privacy:** `activity_events` / `kudos` are not client-readable; `list_feed` rebuilds joint participants per
  viewer (names only for insiders/eligible friends, `othersCount` otherwise).
- **Limits:** `svc_reserve_coach_job` (atomic 30/day); coach job deadline 110 s, client polls up to 130 s;
  MCP/ICS token gate (per-token bucket, negative cache, per-IP failure budget).
- **Imports:** Garmin sync and `log_completed_activity` skip activities already completed from Apple Health
  (same day, compatible sport, duration ±max(10′,15 %), start ±45′); Claude-logged unplanned rows get
  `externalId 'claude:<uuid>'`; HealthKit unplanned rows `healthkit:<uuid>`.
  Since 2026-11-26 a look-alike the athlete marked done by hand (no activity id in `completed`,
  `domain/watchCompletion.ts`, mirrored) is not skipped: the Garmin sync (`enrichCompletedWorkout`, only while
  `completed->>externalId` is null), the HealthKit importer (`updateWorkout`) and `log_completed_activity`
  (`enriched_manual`) give it the activity's duration, distance, average/max HR, load, kcal, power, source and
  id, keeping the athlete's RPE, sensaciones and notes. A look-alike already linked to another activity keeps
  the old behaviour. `CompletedData` gains `maxHr`, `kcal`, `avgPowerW`, `bestPower1MinW`, `bestPower20MinW`.
- **Accounts:** sign-out/deletion unregister the push token (`unregister_push_token`) first; deletion of SIWA accounts
  re-authorises with Apple and calls `apple-revoke`; session stored encrypted (key in Keychain, blob in AsyncStorage).
  Device opt-ins (Apple Salud, calendars, last syncs) are namespaced per user (`<key>.user.<userId>`); sign-out cancels
  local notifications and clears widgets.
- **Engine:** injuries also restrict bricks; cardiac flags expire (endDate + 14 d or medical all-clear note, then 7 easy
  days); callers pass life events from `weekStart − 14`; replanner window is the rolling `today..today+6`
  (`replanWindowEnd`); `PlannerInput.nowMinutes` skips past slots today; B/C-race mini-tapers, rest-day race handling,
  first-A-race compression (PLAN_TOO_SHORT survival plan) and recovery weeks per subphase.
- **Navigation:** root `unstable_settings.anchor = '(tabs)'` (deep links always have a way back); tab-path notification
  taps use `router.navigate`; friend_request links to `/together`; new `/privacy` screen (also linked from sign-in).
- **OTA:** `runtimeVersion.policy = 'fingerprint'`.

---

## 13. Changes on 2026-10-26 (rename, no AI coach, no EAS)

- **Name:** "Road to Ironman" (RoadTo since 2026-12-22, §33); bundle id `io.github.diegomolinacatala.ironman`, App Group
  `group.io.github.diegomolinacatala.ironman`, widget extension `….ExpoWidgetsTarget`, URL scheme
  `roadtoironman://`. Internal storage/notification ids use the `rti.` prefix.
- **In-app AI coach off:** `env.aiCoachEnabled` (EXPO_PUBLIC_AI_COACH=1) gates every AI path. Off:
  `requestCoach` runs the local rules engine without calling the `coach` function; the UI shows no
  consent sheet, AI badge or Anthropic copy. The `coach` function and `ai_consent_at` stay for later.
  "Conecta tu Claude" (MCP, the user's own subscription) is unaffected.
- **Builds:** no EAS/Expo services. `.github/workflows/ios.yml` runs on a GitHub macOS runner:
  `npm ci` → typecheck + jest → `npx expo prebuild --platform ios --clean` → unsigned archive →
  ad-hoc entitlements (`scripts/ios/sign-archive.sh`) → export + upload to TestFlight with the App Store
  Connect API key (automatic cloud signing). Build number = workflow run number (`IOS_BUILD_NUMBER`).
  `EXPO_PUBLIC_*` values come from repository variables. expo-updates / expo-dev-client removed.
- **Push:** the app registers the raw APNs device token (`getDevicePushTokenAsync`); `push-dispatch`
  sends straight to APNs (HTTP/2, ES256 provider JWT from `APNS_KEY_ID` / `APNS_TEAM_ID` /
  `APNS_PRIVATE_KEY`, topic `APNS_TOPIC`), deleting tokens Apple reports as invalid.

## 14. Launch crash in TestFlight build 4 (2026-10-26)

- **Cause:** expo-widgets stores widget props in the App Group's `UserDefaults`, which only takes
  property lists. A JS `null` reaches Swift as `NSNull`, and `UserDefaults` throws. `createWidget(…,
  { next: null })` ran while `widgets/sync.ios.ts` was imported, so the app aborted on every launch.
  Web and jest never run that file.
- **Rule:** everything sent to a widget (initial props, `updateTimeline`, `updateSnapshot`) goes
  through `toPropertyList` (`widgets/plist.ts`), which drops `null`/`undefined`. Widget layouts must
  treat a missing key as no value (`!= null`, truthiness), never `!== null`.
  `__tests__/widgetSync.test.ts` loads `sync.ios.ts` against a fake that rejects what `UserDefaults`
  rejects.
- **Fatal JS errors in release** no longer abort silently: `index.ts` (the app entry, replacing
  `expo-router/entry`) installs `lib/fatalErrors.ts` before any app module loads. It shows an alert
  with the message and the top of the stack. Development builds keep the red box.

## 15. v2 "tu coach de bolsillo" (2026-10-27)

The product contract is `docs/V2.md`; this section lists what changed in the architecture.

- **Navigation:** three tabs (Hoy, Plan = `week`, Tú = `me`) plus an iOS 26 `NativeTabs.BottomAccessory`
  (`features/accessory`) that opens `/talk` (voice coach) and `/meal?source=camera`. Juntos and Progreso
  moved to root stack routes `/together` and `/progress`. New modals: `/briefing` (`?play=1` reads it
  aloud), `/talk` (fullScreenModal), `/meal` (`?source=camera|library|text`). `/coach` only redirects to
  `/talk` (prefill only).
- **Onboarding** (`features/onboarding`): forced, resumable step machine (bienvenida → objetivo → Garmin →
  Claude → calendario → informe → sobre ti (§34) → plan). The v2 migration resets `profiles.onboarded_at`, so existing users
  go through it once. Claude counts as connected when the `mcp` token created there has `lastUsedAt`.
- **In-app AI is ON** (`env.aiCoachEnabled`, `EXPO_PUBLIC_AI_COACH=0` disables) and costs nothing: the
  `coach`, `briefing` and `meal` functions use **Cloudflare Workers AI** through `cloudflare/ai` (see V2 §3,
  *AI provider*; the worker also serves `POST /v1/speech`, neural text-to-speech for the coach voice). `_shared/ai/provider.ts` picks Workers AI → Claude (optional) → none; the Workers port
  (`_shared/platform/workers-ai.ts`) implements the same `ClaudePort`. Consent copy names Cloudflare.
- **Coach rules first (2026-11-26):** with the AI on, a chat message the rules engine is sure about
  (`runRulesFirst`: a move, delete, swap, «hoy no puedo», a match, a dinner, exams, a trip, work or
  stress, no pool, little time, a softer week, more/less of a sport, tired today) is answered by it
  first: exact changes with full prescriptions, instantly, no AI quota (`CoachResponse.instant`, no
  «Modo sin IA»). Pain/illness, friends, questions, planning a whole week, compound or long messages
  go to the AI. `EXPO_PUBLIC_COACH_RULES_FIRST=0` sends everything to the AI. Imprevistos told in the
  message (exams, trips, matches…) are logged (`EditResult.logEvent`).
- **Coach chat reliability (2026-11-22):** chat uses the `concise` context; the model sees short workout ids
  (`w1`, `w2`… — `_shared/coach/short-ids.ts`, mapped back to UUIDs, unknown ids loosely matched by
  title/sport/date) and answers a short change shape (10 keys, structure + prescription in one nullable
  `prescription`; a missing prescription of a new session is filled from the athlete's zones,
  `coach/defaults.ts`). A message asking to change the plan (`coach/intent.ts`: "mueve…", "quita…",
  "hoy no puedo", "tengo pádel el jueves"…) makes changes mandatory and turns thinking on (effort
  `medium`). Each Workers call has its own timeout (`timeoutMs`); ONE repair re-prompt runs when the
  answer is cut, not JSON, every change was dropped or a requested change is missing; a reply never
  claims changes that are not in the proposal. The worker falls back to the reasoning text when
  thinking leaves `content` empty. App: a failed job's notice says why (`failureNotice`); the rules
  fallback understands the same edit intents (`src/data/demo/coachEdits.ts` → move / delete / easy
  update / `replanMissed` / `replanForEvent`); the history sent to the coach summarises each turn's
  proposal and whether it was applied, discarded or is pending; today's conversation is kept on the
  device (`features/talk/talkStorage.ts`, last 20 turns, cleared by "Nueva conversación").
- **New tables/columns:** `briefings` (select-own, server writes), `daily_metrics.sleep_*` (stages,
  start/end), `coach_jobs.extras` (`memory`, `lifeEventId`). Coach memory lines are appended to
  `profiles.coach_notes`; an imprevisto the coach detects is inserted into `life_events`.
- **Data layer:** `analyzeMeal`, `getBriefing`, `generateBriefing`. Every AI path falls back locally
  (`domain/briefing.ts` template, `domain/mealEstimate.ts`); a fallback briefing is cached on the device
  per user/date until a server one exists.
- **Integrations:** on-device speech-to-text (`integrations/speech/useVoiceInput`, expo-speech-recognition,
  es-ES) and text-to-speech (`useSpeaker`: natural Aura-2 voice first — `speechText.ts` prepares the text for the ear and cuts it in sentences, `neuralSpeech.ts` plays them with expo-audio and caches them in `Paths.cache/speech`, voice picked in Tú → Tu coach → Voz (`coachVoice.ts`, stored on the device); any failure hands the rest to expo-speech with the best installed Spanish voice; audio background mode). expo-audio is used WITHOUT its config plugin: the plugin would overwrite the Spanish `NSMicrophoneUsageDescription`; meal
  photos (`integrations/camera/mealPhoto`, downscaled JPEG, private copy in the app's documents); the
  **training calendar** (`integrations/calendar/trainingCalendar`): planned workouts of [today − 1, today + 21]
  written to a "RoadTo" calendar with an alarm, never read back as busy time; the
  `BriefingWidget` lock-screen widget → `roadtoironman://briefing?play=1`; the morning notification opens
  `/briefing?play=1`; foreground Garmin sync when the last one is older than 60 min.
- **Tests:** `jest.setup.ts` replaces `react-native-reanimated` with `src/test/reanimatedMock.tsx` (its own
  mock needs the native worklets runtime). Worker tests: `node --test "cloudflare/ai/src/**/*.test.mts"`.
- **Info.plist guard (build 6 rejected, ITMS-90683):** `expo-image-picker` with `microphonePermission: false`
  deleted the `NSMicrophoneUsageDescription` that `expo-speech-recognition` had written. Both now share one
  string (`MICROPHONE_PERMISSION` in `app.config.ts`) and CI runs `scripts/ios/check-info-plist.mjs` (final
  introspected Info.plist: every purpose string + background modes) before prebuild.
- **Prebuilt module guard (build 7 closed at launch, "DYLD Symbol missing"):** SDK 58 ships some modules
  as precompiled xcframeworks (`node_modules/<pkg>/prebuilds`) that go into the app byte-for-byte.
  `expo-file-system@58.0.12` was prebuilt against a newer `expo-modules-core` than the 58.0.26 `expo`
  installs, so it is pinned to `58.0.11`. CI runs `scripts/ios/check-prebuilt-abi.mjs`: every Swift
  symbol a prebuilt framework imports from another prebuilt framework must be exported by it. Re-run
  it after any `npx expo install`; unpin when `expo` moves to a core that matches.


## 16. v4 "un entrenador de verdad", COROS y plan general (2026-11-09)

The product contract is `docs/V4.md`; this section lists what changed in the architecture.

- **Shared pure modules, one copy for app and server.** `src/domain/zones.ts` (thresholds → ppm, pace,
  watts, RPE and sensations per zone; research 02 §2.1/§2.3), `src/domain/prescription.ts` (step lines,
  one-line target summary, plain-text prescription for calendar notes and ICS) and `src/domain/season.ts`
  (week-by-week overview to the target race + `applyWeekPlan`). Edge bundles cannot import `src/`, so
  `scripts/sync-domain-mirror.mjs` (`npm run sync:mirror`) generates
  `supabase/functions/_shared/planning/domain/` from `constants`, `dates` (subset), `recoveryLayout`,
  `periodization`, `zones`, `season`, `prescription` and `watchCompletion`; `mirror.test.ts` fails in
  `test:functions` when the copy is stale. The server's old approximate `phaseFor` is now an adapter over the mirrored engine, so the
  app, the AI coach, Claude and the briefing describe the same week.
- **Concrete sessions.** `WorkoutStep` gains `target` (explicit ranges), `cue` and `leg` (jsonb, no
  migration); targets are otherwise derived at render/export time from the step intensity and the current
  thresholds. `workouts.coaching jsonb` holds objective, keys, success criterion and plan B (validated in
  `apply_plan_changes`; direct client writes are validated by the repository). `CompletedData.feel` stores
  sensations (1–5); `domain/review.ts` compares the session with the plan; `domain/planB.ts` builds the
  easier version ("No es mi día").
- **Season plan.** Table `week_plans` (own rows, PK user + Monday, kind `load|push|recovery|rest`, optional
  minutes and note, source `manual|ai_coach|claude`, realtime topic `week_plans`), repository
  `listWeekPlans / saveWeekPlans / deleteWeekPlan`, hooks `useWeekPlans / useSaveWeekPlans /
  useDeleteWeekPlan`. Overrides apply only to prep/base/build weeks without a race; the rules planner honours
  them through `PlannerInput.weekPlan`. Plan tab: `?view=general` (default week view unchanged). The coach
  may suggest week plans (`CoachResponse.weekPlans`, stored in `coach_jobs.extras.weekPlans`); Claude writes
  them with the MCP tool `set_week_plans` (10 tools now).
- **COROS.** `profiles.watch_brand` (`garmin | coros`, null = Garmin). COROS has no personal API: data comes
  from Apple Salud on the iPhone (HealthKit importer, `source 'healthkit'`) and, optionally, from the athlete's
  Claude with the official COROS connector writing through our MCP (`log_daily_metrics` `source 'coros'`).
  Metrics merge priority everywhere: garmin > coros > healthkit > manual. The onboarding connects any
  watch through Apple Salud (§46); `/settings/coros` is the full guide. `get_plan_for_device` is
  device-neutral (Garmin JSON + provider-neutral steps Claude can push to the COROS calendar).
- **Deploy order:** `supabase db push` (`20261109000100_coach_v4.sql`, then `20261109000900_week_plans_platform.sql`)
  before deploying the edge functions or shipping the app.

## 17. Race plan, finish-time prediction and the wake-up briefing (2026-11-26)

- **Plan de carrera** (Carreras, under the next A race; highlighted and open from 21 days before):
  `domain/raceDay.ts` (documented coaching tables: bike × FTP sprint 0.90–0.95, olympic 0.85–0.90, half
  0.75–0.82, full 0.65–0.75; run off the bike = threshold pace × open-race factor × fade; leg distances),
  `domain/racePlan.ts` (swim pace per 100 m + feel, bike watts in three blocks with an uphill ceiling and an HR
  cap without FTP, run in three parts with HR guidance, fueling g/h + fluids + sodium + intakes by minute via
  `fueling.intakeSchedule`, T1/T2 checklist; missing thresholds degrade to HR, then RPE/feel, and `missing`
  says what to add), `domain/racePlanCopy.ts` (Spanish copy). UI: `features/races/RacePlanSection.tsx`.
- **Previsión** (`domain/racePrediction.ts` + `domain/bikeSpeed.ts`): per-leg and total range (optimistic –
  conservative). Swim = CSS + race offset + 3–6 s/100 m open water, course up to 3 % longer (level CSS when
  missing, flagged); bike = flat-course physics P·η = Crr·m·g·v + ½ρ·CdA·v³ (CdA by level 0.36/0.32/0.28, Crr
  0.005, 80 kg, ρ 1.20, η 0.975) on the plan's power band, slow end +4 % for turns/aid stations/wind, or, without
  FTP, the median speed of recent rides at race heart rate; run = plan pace band, slow end + tough-day fade;
  typical transitions; total = sum of the legs. Hidden (with a hint) without FTP/rides or threshold pace. The
  plan's fueling is timed with the predicted leg minutes.
- **Informe al despertar** (optional; `notification_prefs.morningMode = 'wake'`, `wakeDelayMin` 5/10/15/30,
  optional `wakeWindow`; fixed time stays the default). Shared pure module `domain/wakeWindow.ts`, mirrored
  to the server: usual window from the last 21 nights (earliest − 30 min, latest + 60 min, weekday/weekend
  apart when each has enough nights, trimmed with ≥ 7), the athlete's own window wins, default = the 2 h before
  the fixed time; `decideWake` → wait / check / send at wake-up + delay / fallback at
  max(window end, fixed time), held up to 3 h while a night is known to go on, never more than 3 h late.
  - *Server path (real):* migration `20261128000400_wake_notification.sql` — `briefing_notices` (user, local
    day; `watching → push | device | skipped`; select-own RLS), notification type `morning_briefing` (inserted
    already read), RPCs `svc_wake_candidates`, `svc_record_wake_check`, `svc_send_morning_briefing`,
    `svc_skip_morning_briefing`, `claim_wake_briefing`. `20261128000500_wake_notification_platform.sql` adds the
    cron job `rti-morning-wake` (every 5 min, `private.morning_wake_tick()` calls the `morning` function only
    while someone in wake mode is in an unsettled morning). The sweep (`_shared/morning/*`) sends through the
    existing notifications → push-dispatch path; Garmin users get a light pull of today's sleep at most every
    10 min inside their window (`_shared/garmin/sleep-pull.ts`, 2 Personal API calls).
  - *Device path (best effort):* Apple Salud only reaches the server when the app syncs. The HealthKit config
    plugin now has `background: true` (background-delivery entitlement); `integrations/health/sleepWatch.ts`
    registers a sleep observer (`configureBackgroundTypes`) so iOS may wake the app when a watch app writes the
    night; `useWakeBriefing` → `health/wakeBriefing.ts` reads the main sleep (`sleepWindowsByDate`: naps do not
    move the wake-up), claims the day and schedules a local `wake_briefing` notification at wake-up + delay
    (outside the rolling window, cancelled on sign-out). Wake mode with a backend drops the local fixed-time
    briefing (`ScheduleInput.serverWake`); demo keeps it. HealthKit drafts now carry `sleepStart`/`sleepEnd`.
  - *Deploy order:* `supabase db push` (20261128000400, then 000500) → `functions deploy morning` → once
    `select private.schedule_platform_jobs();` → app build (new entitlement). Needs `APNS_*`; Garmin pulls need
    `GARMIN_KEY_SECRET`.

## 18. Planner and races (2026-11-26)

Four changes approved by David; the contract details live in §4 (`periodization.ts`, `planner.ts`) and `docs/V4.md`.

- **Softer ramp cap.** `rampCapMinutes`: the volume cap over the biggest of the last 3 weeks is +20 % at most
  (+15 % beginners, +10 % under life stress; +15' minimum). The coach prompt states the same numbers.
- **Weekly run cap.** Mirrored `domain/runVolume.ts`; the rules planner caps the week's run minutes (bricks count
  their run leg) and the planning context shows the same number as `phase.runMaxMinutes`.
- **Short-notice plans from real volume.** `PhaseOptions.recentWeeklyMinutes` (see §4 `periodization.ts`).
- **How a B/C race is prepared — `races.prep`** (migration `20261128000200_race_prep.sql`): `text`, null or
  `'training' | 'taper' | 'specific'` (check constraint; covered by the table grants and own-rows RLS).
  `Race.prep?` / `RaceDraft.prep?` (`RACE_PREPS`, `RacePrep`), zod `raceDraftSchema.prep`, app mappers (a null
  prep is left out of inserts), server `mapRace` / `RACE_COLS` / `RaceWrite`, demo repository and both seeds
  (the demo B race is `specific`), MCP `manage_race` (`prep`, nullable). null = the priority's default (B →
  `taper`, C → `training`); A races ignore it (`racePrepOf`).
  - `training` («Como entreno»): race week × 0.9, the race alone (no activation), easy day before, no recovery
    week after (the old C behaviour).
  - `taper` («Solo afinar»): mini-taper (race week × 0.65, activation D−1, no hard day 48 h before) and the
    post-race recovery (the old B behaviour).
  - `specific` («Preparación específica»): `PhaseInfo.specificPrep` = 1 session two weeks before the race week
    and 2 the week before (`SPECIFIC_PREP_SESSIONS`), only in prep/base/build weeks of a plan towards an A
    race. `specializeForRace` (planner and Plan → General detail) retargets short race-pace bricks and turns
    bike/run quality sessions into race-pace sets (`BK_RP`, new `RN_RP`) with the B race's distance
    (`SessionSpec.raceDistance`, `specificFor`); long sessions and long bricks keep serving the A race. They
    become key sessions and the Z1-Z2 guard eases them last. Then the mini-taper and recovery as `taper`.
  Plan → General's `why` and the week focus say which preparation applies; the form asks «¿Cómo la
  preparas?» for B/C races (`RaceForm`, `raceFormModel`).
- **Deploy order:** `supabase db push` (`20261128000200_race_prep.sql`) before deploying the edge functions
  (`RACE_COLS` reads `prep`) or shipping the app.

## 19. Indoor trainer, offline saves, repeated quedadas and zone reviews (2026-11-26)

- **MyWhoosh** (`domain/mywhoosh.ts`): hand-curated catalog of free MyWhoosh workouts (source: the fan site
  mywhooshinfo.com, checked 26-11-2026). `myWhooshFor(workout, { thresholds, raceDistance })` reads the session's
  main set (kind, rep length, rep count, then duration; sweet spot from the title or its 88–94 % target; race pace
  → tempo or sweet spot by % FTP; rides over 105' → «90 Minute Endurance» + free ride). Opt-in device setting
  `rti.myWhoosh.v1` (`features/workouts/myWhooshSetting.ts`, Tú › Entrenamiento); when on, planned bike sessions
  show one line under the structure (`detail/MyWhooshNote.tsx`).
- **Offline check-in and «Hecho»** (`data/offline/`): `useUpsertCheckin` and `useCompleteWorkout` run with
  `networkMode: 'always'` through `saveOrQueue`: a `network | unavailable | rate_limited | not_authenticated` error,
  a request slower than 10 s or `onlineManager` offline keeps the change in a per-account AsyncStorage queue
  (`rti.offline.queue.v1.user.<id>`, one item per `checkin:<date>` / `complete:<workoutId>`) and resolves with the
  optimistic result; other errors throw as before. `useWorkouts` / `useWorkout` / `useCheckins` lay the queue over
  the server data (`pendingOverlay.ts`), so the optimistic state survives refetches and restarts. `OfflineSyncBridge`
  (mounted by `RepositoryProvider` while signed in) flushes on sign-in, foreground, `onlineManager` back online,
  «Reintentar» and a 15 s → 5 min backoff timer. Idempotent: check-ins upsert by date; a queued «Hecho» first reads
  the session (deleted → dropped; same or newer manual «Hecho» → nothing sent; completed by the watch → only RPE,
  sensations and notes are added). «Reabrir» drops a queued «Hecho» (see §30 for failures). Notice: `features/offline/OfflineNotice.tsx`
  (Hoy, workout detail, check-in result). React Native has no network listener installed (no NetInfo): there the
  foreground and the timer do the work.
- **«Repetir la semana que viene»** (`joint/[id]`, organiser or accepted participant, not cancelled):
  `jointForm.repeatPrefill` opens `/joint/new` with the same sport, title, start time, duration, intensity, place and
  people (everyone but me who did not decline, `friendIds` comma-separated; the form keeps only current friends),
  date + 7 days (never in the past: `nextWeekDate`). Notes are not copied; open only if I organised an open one.
  The athlete reviews and sends; nothing is sent by itself.

## 20. Weather for outdoor training (2026-11-26)

Weather is a **separate layer that proposes changes to an existing week**; the planner
(`allocation`, `placement`, `periodization`, `plannerSupport`) is untouched and nothing is ever applied
without the athlete reviewing a proposal.

- **City, never the device location.** `profiles.weather_place / weather_lat / weather_lon` (all three or
  none, client-updatable; `Profile.weatherPlace`). Nothing to switch on: it follows the cities of *Tú › Sitios y
  tiempo* (`features/weather/useCityWeather.ts`, §35); one search per finished name, never while typing.
  (The old Plan hint for athletes without a city, `WeatherPlaceHint`, was removed in the 2026-12 redesign.)
- **Providers (free, allowed in a free App Store app).** Forecast: **MET Norway Locationforecast 2.0**
  (`compact`; NLOD 2.0 / CC BY 4.0: credit «Datos del tiempo: MET Norway», linking to the licence, wherever a
  forecast is shown). City search: **Nominatim / OpenStreetMap** (ODbL: «© colaboradores de OpenStreetMap»;
  usage policy: identifying `User-Agent`, at most 1 request/s for the whole app, no autocomplete, cached
  results). Both are called only from the server with `WEATHER_USER_AGENT` (app name + support page).
- **Edge function `weather`** (`verify_jwt = false`, JWT checked in code): `{ action: 'forecast' }` → the
  forecast of the athlete's own city (coordinates come from the profile, never the request, so it is not
  an open proxy) and `{ action: 'search', query }` → places. `_shared/weather/`: `met.ts` (fetch + parse,
  `Expires` / `If-Modified-Since`), `geocode.ts`, `service.ts` (cache-first `cachedForecast`, stale copy
  < 24 h when MET fails, UTC steps → local hours with 6-hour blocks spread as `coarse` hours,
  `safeForecast` that never throws for the AI paths), `prompt.ts` (compact Spanish context, no
  coordinates). Tables (service role only, no user id): `weather_forecasts` (PK coordinates rounded to
  2 decimals), `geocode_results` (30 days), `provider_calls` + `svc_reserve_provider_call` (global
  spacing). Migration `20261128000600_weather.sql`. Logs never contain the city, the query or coordinates.
- **Pure rules** `src/domain/weather.ts` (mirrored to the server by `sync:mirror`): dry hour = chance
  < 30 %, < 0.1 mm and no wet symbol; rainy hour = ≥ 0.5 mm (≥ 0.3 mm/h in a 6-hour block) with chance
  ≥ 60 % or unknown (MET gives no probability outside the Nordic area); a session is rainy when ≥ half its
  window is rainy (untimed: 07:00–22:00); a dry gap holds the session + 30'. Outdoor = run, bike, brick,
  unless the title says rodillo / trainer / MyWhoosh / Zwift / indoor / cinta…; swim, strength and
  mobility are never affected.
- **Wind (2026-11-27)** — `WIND_RULES` in `weather.ts`, km/h on MET's 10-minute mean (gusts only when MET
  gives `wind_speed_of_gust`: `/complete` in the Nordic area; `/compact`, which we use, never has them, so
  `gustKmh` is usually absent). Bike/brick: notice ≥ 25 (gust 40), strong ≥ 35 (gust 55); run: notice ≥ 30
  (gust 50), strong ≥ 45 (gust 60). A notice is only a line on the card («Viento (28 km/h) a las 18; entre
  las 7 y las 15 sopla menos»); strong wind makes the session actionable like rain (`kind 'wind'`, or
  `'rain'` carrying `wind`): the gap must be dry and without strong wind, and the same proposal flow moves
  it (calmer time, another day) or sends it indoors. Rain and wind give ONE line / change per session.
  Timed sessions: the worst hour counts; untimed: strong only when ≥ half the day is. Low wind is silent.
- **Proposal builder** `src/domain/weatherPlan.ts` (app only): key sessions first; same-day dry gap →
  new time; week scope: another day's dry gap that keeps the re-planner rules (rest day, restrictions,
  no two hard sessions a day, no hard days in a row, ≤ 2 sessions a day, never two of a sport); else
  `weatherIndoor.ts` (bike → «Rodillo», same structure; run → pool or trainer with a similar load; brick →
  trainer). Quedadas only get a sentence (decide it with your partner). `weatherWeek.ts` folds the layer
  into «Planificar semana» as one proposal (`model 'weather:plan:<signature>'`).
- **Checks** (`src/features/weather/`, mounted by `AppEffects`): weekly on the first open on Monday (or
  Sunday ≥ 18:00 for the next week) and daily on the first open of each day. At most one weather proposal
  a day; a signature (sessions + outcome, FNV-1a) is never proposed again once the athlete discarded it;
  sessions in a pending weather proposal are left out; out-of-date pending ones are closed by the app.
  Proposals are ordinary `replan` proposals (`source 'rules'`, `model 'weather:<day|week>:<signature>'`),
  shown as the pending item of Hoy («Cambios por el tiempo», `features/today/PendingBlock.tsx`) and in Avisos.
- **Messages.** Hoy: one quiet line on today's outdoor session (rain on the card, a dry forecast inside the
  details, always with the credit; a wind notice or strong wind is on the card too). Briefing: one sentence only when today's outdoor session falls in the
  rain or in strong wind, both in the local script (`briefingScript.ts`) and in the server context/prompt. AI coach: seven
  days of outlook in its context (`weather` in `coach/messages.ts`). Demo mode: deterministic example
  forecast and a fixed list of cities, labelled «Tiempo de ejemplo».
- **Deploy:** `supabase db push` (`20261128000600_weather.sql`), then deploy `weather`, `briefing` and
  `coach`, then ship the app. No secrets needed (`GEOCODER_URL` / `MET_FORECAST_URL` optional overrides).

## 21. Planner for real athletes: habitual volume, long sessions, exams, beginners (2026-11-26)

Found with an evaluation harness (`planWeek` for realistic athletes, automatic availability, a month of history);
tests in `src/domain/__tests__/plannerRealistic.test.ts`.

- **Habitual volume (automatic availability only).** Mirrored `season.ts`: `habitualWeeklyMinutes(recent)` (average
  of the recent weeks, null with < 2 or all zero), `habitualFloorMinutes(info, weeklyHours, recent, plan?, minMinutes?)` and
  `weekMinutesFor({ weeklyHours, info, auto, recentWeeklyMinutes, plan, minMinutes })` (`minMinutes`: §34). A normal prep/base/build week never asks
  for less than the habitual volume, a descarga never for less than `HABITUAL_RECOVERY_SHARE` (60 %) of it; both are
  capped by the automatic peak hours, and the planner's ramp cap still applies on top. No floor for taper, race and
  post-race weeks, a «Semana libre» or a week with explicit minutes. The planner uses the 4 weeks before the current
  week (`fitnessWeeklyMinutes`, default `recentWeeklyMinutes`); Plan → General (`buildSeason` with
  `recentWeeklyMinutes`), the week view (`weekPhaseOf`) and the server (`planning/phase.ts` `targetMinutes`) show the
  same number.
- **Long sessions first.** Half/full distance in prep/base/build: with few minutes a sport gets fewer sessions rather
  than losing its long one (`SportPlanInput.keepLong`). Placement queues long sessions and bricks before quality
  sessions (`queueRank`), so they take the weekend and the quality goes on weekdays (this also fixes a long run on a
  Wednesday in maintenance weeks). A sport's only session is never a quality one.
- **Exams** (`restrictions.ts` `examEffects`): on exam days only easy sessions of ≤ 45' (`EXAM_DAY_MAX_MIN`), no
  quality the day before, at most one quality session in the week (swim CSS included). The planner cuts the whole
  week by `examVolumeFactor` (−30 %, −40 % at severity 3; not applied to a descarga, already lighter), swaps heavy
  strength for maintenance and says it in the summary: «Semana de exámenes: 5h 35' en vez de 8h, sin series el día
  antes ni el día del examen.» (or «coincide con la descarga»).
- **Stress never lifts a week.** Life stress (stress/work/exam events of severity ≥ 2, or `PlannerInput.checkinStress`
  ≥ 4 from today's check-in, passed by `useWeekData`) moves the cadence to 2:1 and slows the ramp; when the calm
  cadence gives the week a descarga or less volume, that phase stays (`stressedPhase`).
- **Beginners:** at most 1 quality session in base and 2 in build (`BEGINNER_QUALITY_MAX`, swim CSS counted) and
  maintenance strength instead of heavy.

## 22. «Tu forma de entrenar»: the athlete's own distribution (2026-11-26)

Tú › Entrenamiento › **Tu forma de entrenar** (`settings/training`, `TrainingPrefsEditor`, `trainingPrefsModel.ts`;
the row shows the summary or «Automático»). Stored in `profiles.training_prefs jsonb` (nullable = everything
automático; `20261128000700_training_prefs.sql`: own row, client-writable, outline + 8 KB checked by the database,
every field by `trainingPrefsSchema` in `validation.ts`). Mirrored `domain/trainingPrefs.ts`: `parseTrainingPrefs`
(lenient reader used by the app mappers and `db/rows.ts` `mapProfile`), `trainingPrefsSummary` /
`trainingPrefsSentence`, `fixedSessionsOn`, `lowIntensityShareFor`. Everything optional:

- **Sessions per week per sport** (`sessionsPerWeek`, swim/bike/run 0-7, strength 0-3). `allocateWeek` uses the
  number instead of the table and weights the sport's share of the week (×½-×2, 0 = no time), so sessions stay
  above the minimum length; the week's minutes, the run cap and the minimum session lengths still apply. No strength
  in race and post-race weeks whatever the number.
- **Preferred days** (`preferredDays` per sport, `longRideDays`, `longRunDays`, 0 = Monday). Soft: placement adds
  `OFF_PREFERENCE_PENALTY` on other days and `RESERVED_DAY_PENALTY` when a session without a preference takes a day
  another sport prefers; long ride/run days become the week's long-session days; the rest day avoids preferred days.
- **Intensity model** (`intensityModel`): «Automático» (Z1-Z2 ≥ 75 %), «Polarizado 80/20» (≥ 80 %, at most 2 hard
  sessions, tempo/sweet spot → threshold), «Piramidal» (≥ 70 %, threshold/VO2 → tempo/sweet spot, one more quality
  in base). `enforceIntensityDistribution(…, minShare)` checks the share.
- **Fixed weekly sessions** (`fixedSessions`, ≤ 10: sport, weekday, optional time, 10-360', title). Each planned week
  proposes them as new workouts (easy, `source: 'rules'`) unless that day already has a session of that sport, a race
  or a restriction that forbids it; they count as existing sessions (volume, sport sessions, the day's load) so the
  planner plans around them, and their day is never the rest day.
- The week summary ends with «Según tu forma de entrenar: piscina L y X, larga S.».
- Server: `athlete-view.ts` `trainingPrefsView` → MCP `get_planning_context` `athlete.trainingPrefs` («automático» or
  the choices with `summary`, `how`, `intensity.lowIntensityShare`); the coach and the briefing read the same view.
  Safety (injuries, illness, load ramp) always wins over the preferences.

## 23. «Tu contexto»: the coach gets to know the athlete (2026-11-27)

Tú › Entrenamiento › **Tu contexto** (`settings/context`, `features/context/*`); since 2026-12-22 also a step of the
onboarding and a full-screen prompt until the required questions are answered (§34), instead of the card on Hoy. Stored in
`profiles.athlete_context jsonb` (null = nothing told; `20261128000900_athlete_context.sql`: own row, outline + 8 KB
checked by the database, every field by `athleteContextSchema`). Mirrored `domain/athleteContext.ts`
(`parseAthleteContext`, the planner hints and `athleteContextSummary`).

- **Guided interview** (`interviewModel.ts`, deterministic and free): one question at a time with chips (and an
  optional text for injuries and races), saved after every answer (`answered` makes it resumable), ~15 questions. The
  `required` ones are asked at the start and have no «Saltar» (§34); the rest are optional and only here.
  Deporte: per sport (only the athlete's) background («Empiezo ahora», «1-2 años», «Varios
  años», «Desde pequeño») and goal («Mantener», «Mejorar un poco», «Mejorar mucho»; by sport only to prepare a race or
  improve, §34); injuries; previous races.
  Estudios/trabajo: occupation, load, typical schedule, exam periods (students) and «épocas con menos tiempo» with
  dates. Hábitos: breakfast/lunch/dinner, wake-up/bed on weekdays (prefilled from the watch's nights,
  `watchSleepTimes`), whether weekends change (then weekend times), preferred time to train. With the
  required ones answered the screen is the summary by section: each row reopens its question (and the follow-ups it
  opens), and «Contestar lo que falta» runs the optional ones in a row.
- **Periods** become life events (`useContextSave`): exams → kind `exam` (severity 2: −30 % week, no series the day
  before or on exam days), «menos tiempo» → kind `work` (severity 2); the event id is kept in the period, removing
  the period deletes it.
- **«¿Algo más que deba saber?»** (`ContextChat`): with the Coach IA on and consent given, a coach chat turn with
  `topic: 'context'` (the server answers with `CONTEXT_TASK`: listen, save 0-3 memory facts to `coach_notes`, ask at
  most one question; changes, imprevistos, quedadas and week plans are dropped by `contextOnlyOutput`, no repair).
  Without the AI, on a rules fallback, or when the AI saved nothing, the text is kept in `athleteContext.notes` (≤ 5)
  and the coach answers «Apuntado…». The rules coach never plans from it (`data/demo/coachContext.ts`).
- **Rules planner**: `sportFocus` → `allocateWeek({ focus })`: «mantener» with years of background = one session
  fewer (≥ 1) and ×0.8 of the sport's share; «mejorar mucho» (or a new swimmer) = one more (≤ 5) and ×1.2; an explicit
  count in «Tu forma de entrenar» wins. `lifeLoadFactor` lowers the automatic hours with studies/work load (media
  ×0.95, alta ×0.88, studying and working −4 %, never below ×0.85; manual hours untouched). On days without
  training windows the week model uses the waking day (`wakingDayOn`: wake-up +30', bed −60', weekend times apart),
  keeps meals free (`mealRanges`: breakfast 30', lunch and dinner 75') and placement prefers the athlete's time of
  day (`preferredTime` on `DayState`, other anchors +180'). The week summary adds «Según tu contexto: …». Days a week,
  aim and level: §34.
- **Coach, briefing and Claude**: `athlete-view.ts` `athleteContextView` → `athlete.context` in the planning context
  (MCP `get_planning_context`, the AI coach): «sin contar» or `{ how, summary, sportFocus, periods }`; the briefing's
  `athlete.context` is the summary line. Deploy the migration before the functions (they select the column).

## 24. «Mis sitios», the Sunday/Wednesday questions and «¿Sales con alguien?» (2026-11-27)

Migration `20261128000800_week_questions_places.sql`: `profiles.places` and `profiles.week_questions` (jsonb, own row
only, outline + size checked; PGlite tests `supabase/tests/week-questions-places.test.ts`). Which city counts each day,
the two switches and what the server reads: §35.

- **Mis sitios** (Tú › Entrenamiento › Mis sitios, `domain/places.ts`): main city + optional city of the weekends away,
  each with bici de carretera / rodillo / piscina / gimnasio. The athlete is at home every day except Saturday and
  Sunday of a week they answered «Sí, vuelvo». Per day: no bike and no trainer → `blockedSports` bike + brick; no pool
  → swim blocked; only the trainer → new bike/brick sessions titled «Rodillo · …»; only the road bike → never a rodillo
  session; no gym → strength «con gomas y peso corporal». `weekContext.withWeekContext` merges these restrictions
  into the planner (`weekPlanContext`) and the re-planner (`makeCtx`), like the imprevistos; `adaptChangesToPlaces`
  retitles the planner's new sessions. `placesReplan.replanForPlaces` fits planned sessions (move, else run/strength,
  else drop; quedadas only get a note) and is proposed after «Sí, vuelvo» for the weekend.
- **Preguntas de la semana** (switch in Mis sitios, off by default; `domain/weekQuestions.ts`), one pending item on Hoy
  (`features/weekQuestions/TodayQuestions`, ranked by `features/today/pending.ts`), local reminder at 19:00 (replaces «Planifica tu semana» on Sunday):
  - Sunday (Monday while open) «Tu semana» for the next week: priority (Entrenar con gente / Un poco de todo / Cuando
    mejor me vaya), load (Muchas cosas / Normal / Más libre), optional «¿Qué planes tienes?». Then «Planificar semana».
    «Muchas cosas» = day restriction volume ×0.8, one quality session less, weekday sessions ≤ 75'. «Más libre» =
    ×1.1 before the ramp cap (`weekVolumeBoost` in `computeBudget`). «Con gente» / «Un poco de todo» =
    `features/week/socialPlan.withSocial` on «Planificar semana»: the friends' common slots (`commonSlots`) and
    `domain/weekSocial.socialLayer` puts new bike/run/swim sessions in them on the same day (con gente: also timed
    ones; un poco de todo: only untimed) and names the friend in the reason; the summary suggests the quedadas. The
    plans text is stored only (not read by the coach yet).
  - Wednesday (also Thursday), only with a second place, «¿Este fin de semana vuelves a {away}?»: «Sí» → weekend at the
    other place + a pending `replan` proposal for Saturday/Sunday (Hoy banners). When the road bike is there and not
    at home: «¿Quieres salir en bici?» → «¿Con quién?» (friends' chips → `/joint/new` prefilled with the weekend ride).
- **¿Sales con alguien?** (everyone, `domain/rideCompanion.ts`): the next planned outdoor bike (`isOutdoorSession`, no
  quedada) of today..today+2, one at a time, asked once per workout (device: `rti.rideAsk.v1`); a friend prefills
  `/joint/new` with that workout, «Solo» closes it. Nothing is sent without the athlete.


## 25. Stress that is costing sleep: ease, bedtime reminder, breathing (2026-11-27)

Approved by David (exam periods first). Mirrored pure module `domain/stressSleep.ts` (`npm run sync:mirror`):

- **Signal** `stressSleepSignal({ today, metrics, checkins, lifeEvents, localMinutes? })` looks at the nights that end on
  today, yesterday and the day before. A night is flagged when the day before was stressful **and** the night was worse
  than the athlete's own baseline (median of the 28 days before the window, ≥ 7 values per metric; no baseline = that
  metric is not judged). Stressful: watch `stressAvg` ≥ max(baseline + 10, 35) (without a baseline ≥ 50), check-in
  stress 4-5 (that day or the next morning), or an exam that day or in the next 2. Worse: −45' of sleep (watch, else the
  check-in hours), score −10, +20' awake (and ≥ 30'), or to bed 45' later. **≥ 2 of 3 flagged** → signal; level `high`
  with 3 nights, an exam from today − 3 to today + 3 or −90' of sleep, else `moderate`. No data = null (silent).
  `headline` «Estrés alto 3 días y dormiste 1 h menos de lo habitual», `message` adds «: hoy suave y acuéstate antes.»,
  `usualBedtimeMin` (median `sleepStart` of the last 21 nights, ≥ 5, else 23:00), `easeDays` 2 / 3.
- **Ease** `domain/replanStressSleep.ts` `replanForStressSleep`: today .. today + easeDays − 1; keeps the key session
  (isKey, else the first quality/long; −15 % when high), other quality/long → easy ≤ 60', the rest −20 % (−30 % high),
  quedadas untouched. Hoy's `AdaptNudge` kind `stress` (after today's readiness, before missed sessions; shown even
  after the check-in) offers «Suavizar» (a `replan` proposal to review) and «Respirar 3 min». The rules coach uses it
  for a replan when the readiness alone changes nothing.
- **Planner** `PlannerInput.stressSleep` (this and next week only, `useWeekData`): life stress (2:1 cadence, slower
  ramp) and the week × 0.9 (moderate) / × 0.85 (high), × 0.9 on top of the exam cut; never on a descarga; summary
  «Estrés alto y peor sueño estos días: la semana va un 10 % más suave y la progresión se frena.».
- **Bedtime reminder** local notification kind `bedtime` (category `calm`, button «Respirar», opens `/breathing`):
  45' before the usual bedtime (after midnight = that night), only on a flagged day, body with the figure and the
  suggested bedtime (30' earlier). `notification_prefs.bedtimeReminder` (jsonb, no migration), absent = **on**: it
  only exists on flagged days, at most once a day, and the athlete can turn it off in Notificaciones («Acuéstate antes»).
  Built by `AppEffects` → `useBedtimeReminder` → `usePlanMirrors`; it needs the app to be opened that day.
- **Breathing** `/breathing` (modal «Respira», `features/stress/BreathingSession.tsx`): inhale 4 s / exhale 6 s for
  3 min, Reanimated circle (still with reduced motion), optional soft haptic per phase. From the notification, the
  Tú › Coach › Respiración (the old stress card on Hoy is gone).
- **Briefing**: the local script says one spoken sentence after the sleep (`domain/briefingStress.ts`) and an easy
  focus; server `briefing/context.ts` `stressSleep` (`planning/wellness.ts` `stressSleepView`, bedtimes in the
  profile zone; life events read today − 3 .. today + 3, metrics 31 days) with a prompt rule. Coach, MCP and Claude:
  `get_planning_context` `wellness.stressSleep` (+ a note, the coach prompt and the MCP instructions).

## 26. Imported plans (2026-11-27)

Tú › Entrenamiento › **Importar un plan** (`/plan-import`, modal) brings a coach's plan in and makes it the base
of those weeks.

- **Domain** (`src/domain/planImport*.ts`, not mirrored): one normalized `ImportedPlan` (sessions with `week`
  (1-based) + `day` (0 = Monday), optional `sourceDate`, sport, duration, distance, intensity in the app's zones,
  steps, description, `confidence` high/medium/low) built by `buildPlan`/`normalizeSession`. Readers:
  `planImportText.ts` (rules parse of pasted text: weeks, day prefixes, `4x8' Z4 rec 3'` steps, Z/RPE/%FTP →
  zones; also the demo and the AI fallback for text), `planImportTable.ts` (CSV parser, header synonyms →
  `ColumnMapping`, list or grid layouts, Excel serial dates), `planImportIcal.ts` (VEVENTs → sessions).
  `importToWorkouts(plan, startMonday, today)` → `WorkoutDraft[]` with `source: 'imported'` (past sessions skipped).
- **Sources:** photo / PDF / pasted text → `plan-import` edge function (free Workers AI: vision model for photos,
  text model for text and PDF text extracted with unpdf; scanned PDFs → `422 scanned_pdf`); `.xlsx`
  (`integrations/files/xlsx.ts`, fflate) and CSV parsed on the device; **TrainingPeaks** through its iCal feed
  (Premium only, rolling ~5 days back / 14 ahead, fetched from the device); **Garmin**: the Personal API has no
  calendar / scheduled-workout endpoint and the Training API is write-only for approved partners, so the UI
  explains it and suggests a screenshot or TrainingPeaks.
- **Data:** `plan_imports` (select own; writes via `apply_plan_import(p_import, p_workouts, p_replace)` and
  `delete_plan_import(p_id)`), `workouts.plan_import_id` (`Workout.importId`), `WORKOUT_SOURCES` + `'imported'`.
  Repository `parsePlanImport / listPlanImports / applyPlanImport / deletePlanImport`, hooks `usePlanImports /
  useParsePlanImport / useApplyPlanImport / useDeletePlanImport`, topic `plan_imports`. Applying replaces (toggle) the
  app's own planned sessions (rules / ai_coach / claude, no quedada, from today) in the imported weeks.
- **Adapting on top:** `generateWeek` returns no changes for a week with imported sessions
  (`isImportedWeek`, `IMPORTED_WEEK_SUMMARY`); the AI coach sees `imported: true` and its `plan_week` adds in
  imported weeks are dropped (`dropAddsInImportedWeeks`). The re-planner (events, readiness, missed sessions,
  weather, restrictions) still moves / eases imported sessions as proposals; `plan_update` keeps the source.
- **Deploy order:** `supabase db push` (`20261128001000_plan_import.sql`), `functions deploy plan-import coach`, app.

## 27. Morning journal and post-workout analysis (2026-11-27)

- **Journal (Whoop-style).** `DailyCheckin.habits` holds yes/no answers keyed by `HabitId`
  (`domain/types.ts` `HABIT_IDS`, copy in `domain/habitCatalog.ts`, mirrored to the edge functions).
  The five 1–5 scales are now optional (`null` = not answered). Each athlete picks 5 habits
  (`profiles.journal_habits`, null = `DEFAULT_HABITS`) in Tú › Entrenamiento › Preguntas de la mañana.
  `sick` makes readiness amber on its own; `niggle` is a note. The coach, the MCP planning context and
  the analysis see the answers in words (`habitAnswerLines`: "Bebió alcohol ayer: sí").
- **"Qué te afecta"** (Progreso): `domain/habitImpacts.ts` compares the watch-only readiness score
  (`computeReadiness` with `checkin: null`) on "sí" vs "no" days over 90 days, once a habit has 5 of each.
  Correlation, said as such in the card.
- **Analysis.** `analysis` edge function (`_shared/analysis/`): stored row in `workout_analyses`
  (select-own, service-role writes) or one structured AI call (Workers AI, effort low, 30/24 h,
  consent) with plan vs done, that morning's check-in, last-7-days load and tomorrow's plan. App:
  `getWorkoutAnalysis`, `analyzeWorkout` (null = AI unavailable → `domain/workoutAnalysis.rulesAnalysis`).
  `CompleteSheet` ends on "¡Sesión hecha!" with "Analizar sesión".
- **Migration:** `20261127001000_journal_and_analysis.sql` (deploy before the app and the function).

## 28. «¿Bajo la carga?»: the athlete decides every load cut (2026-11-28)

Nothing lowers the training load on its own. The exam cut (§21: −30/−40 %, no series the day before or on the exam
day, maintenance strength, ≤ 45' easy on exam days), the stress-and-sleep cut (§25: −10/−15 %), life stress (§21:
slower ramp, 2:1 cadence; from check-in stress ≥ 4, stress costing sleep or stress/work/exam events of severity ≥ 2),
the day restrictions of stress and work events (less volume, less quality) and «Tu contexto»'s studies/work load
(§23 `lifeLoadFactor`, up to −15 % of the automatic hours) only apply to a week the athlete answered «Sí, bájala».
This supersedes the automatic behaviour described in §21, §23 and §25.

- **Storage:** `profiles.week_questions.weeks[].relief` (`'reduce' | 'keep'`, absent = not asked yet), per Monday,
  independent of the Sunday/Wednesday questions' `enabled` flag (`withAnswers(…, { relief })`). The DB check of
  `20261128000800` only checks the outline, so no migration; zod (`weekQuestionsSchema`) and `parseWeekQuestions`
  accept it. Not `week_plans`: a relief is not a week override (that table needs a `kind`).
- **Planner** (`domain/weekRelief.ts`, `planner.ts`): `PlannerInput.relief` (default `reliefFor(profile, week)`).
  Only on `'reduce'` do exams, stress and work events reach `restrictionsForDates` (`eventsForLoad`; their time blocks
  stay busy), `examOf`, `lifeStress`, `stressSleepWeekFactor` and `lifeLoadFactor`. With reasons (`reliefDetails`:
  `exams`, `stress_sleep`, `life_load`, `checkin_stress`, `stress_event`, each with its figure) and no answer, the
  week is the normal one and `PlanWeekResult.reliefQuestion` carries the reasons, `normalMinutes`, `reducedMinutes`
  (the same week planned with `'reduce'`) and the copy («Tienes exámenes (mar 1 dic – jue 3 dic).» / «¿Bajo la carga?
  Te quito un 30 % (de 8h a 5h 35') y nada de series el día antes ni el día del examen.»); the summary says «…:
  mantengo tu carga normal». `'keep'` = normal load («Mantengo tu carga normal esta semana, como me dijiste.»), never
  asked again that week. `generateWeek` returns `reliefQuestion` too.
- **UI:** `features/week/WeekReliefCard.tsx` (QuestionCard shell, «Sí, bájala» / «No, puedo con todo») on Hoy (this
  week, as a pending item) and the review of a pending `generate_week` proposal (Plan no longer shows it). «Sí» stores `reduce`
  and offers the lighter week as a proposal: an empty week is planned again (`usePlanWeek`); a planned one gets
  `domain/replanRelief.ts` `replanForRelief` (stress/work/exam days via `replanStress`, no series the day before an
  exam, the rest × reduced/normal; quedadas and key sessions protected); on the review it discards the normal
  proposal and replaces it with the lighter one. «No» stores `keep`.
- **Still proposals, unchanged:** logging an exam/stress/work imprevisto → «Reorganizar» (`replanForEvent`), the
  «Suavizar» stress card, weather, readiness/illness, injuries, «Muchas cosas» / «Más libre» (the athlete's own
  answer). Exam periods from «Tu contexto» still become `exam` events (useful context) but only cut on `reduce`.
- **Server / AI / Claude:** the planning context has `relief: [{ weekStart, decision, reasons[{reason, detail}] }]`
  (`planning/relief.ts`; `profiles.week_questions` is read into `Profile.weekReliefs`) and a note; the coach prompt,
  `CONTEXT_HOW` and the MCP instructions say never to cut on their own: with `decision=null` plan the normal load and
  ask with the figures, `reduce` = the lighter week, `keep` = normal load. The briefing's stress focus is advice
  («Si puedes, hoy suave…»), never a claim that the plan was lowered.

## 29. Coach v6: facts by code, judgement by the model (2026-12-15)

`docs/COACH.md` is the contract for the coach chat and its relation with Claude; where §13, §15 or §28 disagree on the chat, it wins.

- **Pipeline** (`_shared/coach`): `when` (dates in the message) → `topics` → `dossier` (text file with the agenda, real free
  gaps, trends, quedadas, recent proposals) → `prompt` (short core + only the rule blocks needed) → `ambiguity` → model
  (`understood` → `changes` → … → `reply`) → `tidy` → `validate` → `planning/week-check` → `verify` → one `repair` →
  `narrate` / `settle`. The model never sees UUIDs (`w1`, `f1`) nor computes dates, sums or gaps.
- **Shared with Claude:** `planning/{agenda,trends,week-check,done-summary}.ts` feed both the dossier and the MCP
  `get_planning_context`; `propose_plan_changes` (also `dry_run`) returns the same `weeks` and `warnings`. New MCP tools
  `get_coach_conversation` and `remember_about_athlete`, and four MCP prompts.
- **Model:** `AI_COACH_MODEL` (default Gemma 4 26B) for the chat only; `AI_MODEL` (Qwen 3.8) for the rest. The worker falls
  back from each one to the other.
- **App:** `CoachResponse.options` (quick replies), `.check` (how the week ends up), `.askClaude`. `runRulesFirst` answers only
  when there is exactly one possible reading (`coachCertainty.ts`); `runRulesIfSure` is the only fallback when the AI fails,
  otherwise the app says so and offers «Reintentar» and «Preguntárselo a Claude».
- **No migrations.** `coach_jobs.extras` (jsonb) gained `options`, `check` and `before`.
- **Evaluation:** `npm run eval:coach` runs real situations through the real job and model (local worker; mind the shared daily quota).

## 30. Audit round: rules that changed (2026-12-15)

- **A session that changes length changes whole.** Never patch `durationMin` alone: steps, distance, TSS, title, description
  and coaching follow (`domain/stepScale.ts`: `scaledDistanceM`, `resizedText`, `resizedCoaching`). Callers: the replanner
  (`replanCore.shortenedPatch`), the editor (`features/workouts/form.ts`), and both proposal writers, the in-app coach and
  `propose_plan_changes`, through `_shared/planning/resize.ts` `withResizedSessions`. What the author of the change wrote wins.
- **Today is state.** Screens that can stay open use `useToday()` (`src/lib/useToday.ts`: foreground + next local midnight),
  not `todayISO()` at render.
- **Life events** are loaded `LIFE_EVENT_LOOKBACK_DAYS` (21) back (`features/events/lifeEventLookback.ts`), so a return after a
  cardiac or illness block still counts. Multi-day and untimed events occupy every day through `freeTime.eventRangeOn`.
- **Offline queue** (§19): only `validation | forbidden | not_found | conflict` drops an item; any other failure keeps it until 5
  failures *and* 24 h. What is dropped is told once (`OfflineNotice`). Values are validated before queueing, «Hecho» keeps the
  moment it was done, and a flush stops when the account changes.
- **Common free slots** (`planning/slots.ts`) take the athlete's `now`: no past hours of today.
- **ICS feed:** Europe/Madrid keeps its VTIMEZONE; any other profile zone is sent as UTC instants.
- **Garmin and COROS sync** isolate rows: one row the database refuses is logged and skipped.

## 31. Nota, stickers and the weekly league (2026-12-22)

Migration `20261222000100_score_stickers_league.sql` (deploy before the app). Tests: `supabase/tests/league.test.ts`, `src/domain/__tests__/score.test.ts`.

- **Nota (0–100) of a session against its plan** — `domain/score.ts` `workoutScore`: half duration (full between 80 % and 120 % of the plan, 0 at 40 % / 160 %), half execution from the coach's verdict (`review.ts`: on plan 100, easier 80, nothing logged 80, harder 60). Only planned sessions; doing more is never rewarded. The athlete's own app computes it (`integrations/effects/useScoreSync.ts`, this week and the last, whenever the stored value differs) and stores it with `set_workout_score` in `completed.score`. `list_feed` adds it to `workout_completed` payloads at read time (`payload.score`), so a later RPE or re-sync updates the feed. Known limit: no nota until the athlete's app has seen the session.
- **Stickers** — `kudos.sticker` (`clap | fire | strong | rocket | laugh | crown`), one per person and event; `list_feed` returns `my_sticker` and `reactions` (count per sticker). A fixed set: nothing to moderate. The notification stays «te ha dado kudos», on the first reaction only.
- **Weekly league** — `week_standings` returns counts per athlete and week (planned sessions without rest days or unplanned activities, completed, `excused` = not done on a day with an injury or illness logged, `excused_days`, mean nota). `domain/score.ts` `buildLeague` turns them into: points = 50 × done/due + 35 × mean nota + 15 × min(1, done/5), where due = planned − excused; a minimum of 3 sessions to be ranked (`short` otherwise, `excused` when injured or ill: listed last, never penalised); streak of weeks that count (≥ 80 % of the plan or, from 3 sessions on, all but one; an excused week freezes it, so do up to two weeks in a row without a plan, and one miss every 4 weeks is forgiven, §48); delta against the athlete's own previous 4 weeks; rotating awards (most constant, best execution, most improved) only when one person stands out. Everything is relative to the own plan, so a 3-session plan competes with a 9-session one. Constants: `LEAGUE`.
- **Where it shows** — only on Mondays: `/ranking` (`app/ranking.tsx`, full-screen modal) with a podium (`features/social/Podium.tsx`, medals, revealed from third to first; `podiumOf` in `leagueModel.ts`) and, when I am not on it, my own row under it (`myPlaceLine`, never «último»). Only my own row says why a week has no points: a friend who was injured or ill and one who did not reach the minimum read the same, «Esta semana no cuenta» (`leagueRow`). `week_standings` does not send it either (`20261226000900_league_injury_privacy.sql`): a friend's sessions missed on those days are left out of `planned`, and `excused` and `excused_days` are 0 except on the caller's own rows. Same points; a friend's streak is not frozen by those weeks, so it can read shorter than on their own phone. It opens by itself the first time the athlete is on Hoy on a Monday (`useMondayRanking`, once per week via `features/today/pendingFlags.ts`, after the morning ritual, needs a friend in the league), from the Monday 09:00 local notification (`weekly_ranking`, only with friends and `notificationPrefs.social`) and from a row in Juntos that exists only that day.
- **A feed session, opened** — a completed session of the feed is tappable: my own opens `/workout/[id]`, a friend's `/activity/[id]` with the numbers of `get_feed_activity` (everything numeric in `completed` for a `full` friend, only duration, distance and nota for `summary`, never notes). The map of the route is §32. The nota also shows next to the verdict on the athlete's own session (`workoutVerdict`).
- **Injury follow-up** — `domain/injuryCheck.ts`: every 3 days while an `injury` life event lasts, and on its last day, Hoy asks «¿Sigues con la lesión?» (`features/events/InjuryCheckCard.tsx`). «Ya estoy bien» ends it yesterday; «3 días / 1 semana / 2 semanas más» moves its end date; then `replanForEvent` runs with the updated event and opens the proposal to review (never applied by itself).

## 32. Map of the route (2026-12-22)

Migration `20261222000200_workout_routes.sql` (deploy before the `garmin` function and the app). Tests: `supabase/functions/_shared/garmin/route.test.ts`, `supabase/tests/league.test.ts` (privacy), `src/domain/__tests__/route.test.ts`.

- **Source** — the Garmin activity file the sync already downloads for the per-second metrics (`garmin/analysis.ts`): `fit.ts` now also reads `position_lat` / `position_long` of each `record`. So only bike and run sessions of ≥ 20 min synced from Garmin after this change get a route (the file is downloaded once, `completed.analyzedAt`). Apple Salud and COROS give none yet: the HealthKit route needs a native query and a new build, the COROS connector only returns summaries.
- **Storage** — `garmin/route.ts` `routeFromSamples`: Douglas-Peucker (8 m, doubled until ≤ 1000 points) and Google's encoded polyline (5 decimals), a few hundred bytes to a few KB. It goes to the table `workout_routes` (`workout_id` PK, cascade), never into `workouts.completed`, so plan reads do not grow. Two columns: `polyline` (the whole track) and `shared_polyline` (without the surroundings of the start and of the end: home; at least 200 m, see §37), null when nothing is left. A session indoors, without fix or that never moves 200 m has no row.
- **Privacy** — RLS: only the athlete selects their rows, only the service role writes. Friends go through `get_feed_activity`, which returns `route` = `polyline` to the athlete, `shared_polyline` to a friend when the athlete's visibility is `full`, nothing for `summary` / `busy`.
- **Drawing on iOS** — `features/workouts/RouteMap.ios.tsx`: Apple Maps through `expo-maps` (`AppleMaps.View`: free, no key, no config plugin, follows light / dark, the athlete can move and zoom it) with the track as a polyline in the sport's colour and a flag at the start and at the end. The camera comes from `domain/route.ts` `routeCamera` (centre + zoom; expo-maps has no fit-to-bounds). `expo-maps` is pinned to **58.0.10**: 58.0.11 is prebuilt against a newer `expo-modules-core` and fails `scripts/ios/check-prebuilt-abi.mjs` (it would close the app at launch). Needs iOS 17 (SwiftUI Map): an older iPhone gets the still map below. A native module: only in a new build, never over the air. No location permission is asked (`isMyLocationEnabled: false`, plugin not added).
- **Drawing elsewhere (web, iOS < 17)** — `RouteMap.tsx` → `RouteMapStatic.tsx` with `routeDrawing` (Web Mercator, north up, the track fitted in the box plus the z/x/y tiles behind it, drawn between half and full size so the map stays sharp): OpenStreetMap tiles as plain `Image`s with the trace on top (`react-native-svg`). A still image; ≤ 12 tiles per map. Offline the trace stays on a plain background. Both versions sit above the numbers in `/activity/[id]` and under the hero in `/workout/[id]` (`useWorkoutRoute` → `Repository.getWorkoutRoute`).
- **Tiles** — `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, straight from the device, with «© OpenStreetMap» on the map and an app `User-Agent` (their tile usage policy: attribution, identification, no bulk download; there is no SLA, so heavy use would need another provider). The device's IP and the area requested reach the OpenStreetMap Foundation: declared in `docs/PRIVACY.md`.
- **Demo** — `data/demo/socialOps.ts` `demoRouteFor`: every completed run or ride shows the same example loop.

## 33. The app is called RoadTo (2026-12-22)

"Road to Ironman" became **RoadTo** : short, valid for any goal and without a registered trademark. Changed everywhere the athlete, Claude or the store sees it. Kept on purpose, because installed apps and outside services depend on them:

- URL scheme `roadtoironman://` (Supabase redirect list, COROS return, widgets, events already written), bundle id, App Group, slug, `rti.` storage prefix.
- iCalendar UID domain `roadtoironman.app`: another one would duplicate every event in subscribed calendars.
- Review account `revision@roadtoironman.app`: it is a real user in Supabase.
- Repository, GitHub Pages URLs, Supabase project and applied migrations.

The device calendar "Road to Ironman" is still recognised as ours (`integrations/calendar/trainingCalendarTitle.ts`) and renamed on the next sync. Athletes who connected Claude before keep the old connector name; the MCP instructions say both are the same.

## 34. What the app is for, and «Sobre ti» until it is answered (2026-12-22)

No migration: `purpose`, `aim` and `days` are new keys of `profiles.athlete_context` (§23; the database checks the outline and the size, not every key) and the level is `profiles.level`. Deploy the functions so that the coach, the briefing and Claude read them.

- **Purpose** (`AppPurpose`, `PURPOSES` in `domain/athleteContext.ts`): «Preparar una carrera», «Mejorar mi nivel», «Ponerme en forma», «Volver tras una lesión o un parón», «Complementar otro deporte», «Entrenar con amigos». One answer, first question of the interview. `athleteContextSummary` opens with «usa la app para …». It decides which questions come next; the plan follows the answers to those, not the purpose itself.
- **Level, aim and days** — right after the purpose. «¿Qué nivel tienes ahora?» is saved in `profile.level` (the same as Tú › Perfil). «¿Cuánto quieres mejorar?» (`aim`: «Mantener», «Mejorar un poco», «Mejorar mucho») is asked once, or sport by sport (`<sport>_goal`) to prepare a race or improve and when it was already told that way. «¿Cuántos días a la semana quieres entrenar?» (`days`): 2 to 6, or «Decide tú» (null).
- **What is asked at the start** — only what changes the first plan (`required` in `interviewModel.ts`): purpose, level, aim (not for a race or to improve: there it is told by sport, optional), days, injuries and time of day. One question per screen, one tap each, and no «Saltar»: every one has a neutral answer («Decide tú», «Ninguna», «Me da igual») and the app works the same with «Ahora no». The rest of the interview is optional, in Tú › Sobre ti (§23), and never opens by itself. A new question goes there.
- **Onboarding** — the goal step asks the purpose and the sports. For «Preparar una carrera» the race form opens with «Añadir carrera (opcional)» (already open when a race is saved) and may be left blank (`knowsRace` in `goalModel.ts`): it is added any day in Plan › Temporada or Juntos › Mis carreras. The step «Sobre ti» (`steps/ContextStep.tsx`) runs the required questions before the plan, which uses the answers; «Atrás» goes back one question (`reopenLast`). Short path: welcome → goal → context → plan, 7 or 8 screens in all. Guided path: after the connections.
- **Every entry until answered** — `features/context/useContextPrompt.ts` (mounted by Hoy) opens `/about-you` full screen 750 ms after the app is opened or comes back from the background, over any tab and never over another screen; the morning check-in waits behind it. «Ahora no» puts it off to the next entry (in memory: nothing is stored) and a swipe does not close it. Only the required questions open it. Athletes who finished the interview before this change are asked only what is new: purpose, level, aim (unless they told it by sport) and days. It replaces the card on Hoy and in Avisos: `promptDismissed` is gone and is ignored in the rows that still carry it.
- **One interview, three places** — `ContextFlow` (`features/context/ContextScreen.tsx`) serves `settings/context` (summary, editable rows, optional questions and closing chat), the onboarding step and `/about-you` (both with `onDone`: only the required questions left, the question as the screen title, and the last answer waits for the save because the first plan reads it).
- **Hours by days and aim** — `autoVolume(ctx)`: the automatic hours × days/6 × aim (mantener 0.8, mejorar un poco 0.9, mejorar mucho 1), and never less than 45' for each of the first three days (`minMinutes`, also in a descarga). `weeklyHoursFor`/`weekMinutesFor` apply it, so the planner, Plan › Temporada, the week view and the server show the same number. Manual hours stay as they are. Reference for a load week without a race, 3 days and no aim told: 2.3 h beginner, 3.2 h intermediate, 3.9 h advanced.
- **Days in the rules planner** (`__tests__/trainingDays.test.ts`) — `days` is a maximum. `fitToDays` (allocation): one session per day, and up to two only when the week averages more than an hour a day; with more sports than days they take turns (the least trained lately first); strength shares a day and gives way when it would leave a sport under 30'. `trainingDays` (placement): no new day beyond the maximum, every day used before one is doubled, and days spread out. Sessions done or already there count, a missed one does not, and a started week gets its part. The race and its last easy sessions take their days first, and a race is never dropped. Strength as the only sport: the chosen days, or 3 sessions, instead of one of 30'.
- **Days in the coach and Claude** — `phase.maxDays` in the planning context, the availability line of the dossier and the `too_many_days` warning of `checkPlan` (`docs/COACH.md` §4.2 and §4.9).
- **Known limits** — moving a session because of rain (`weatherPlan.ts`) or because it was missed (`findMoveTarget`) does not count days; the athlete accepts each of those changes.

## 35. Cities by day, maximums, my races and the profile photo (2026-12-23)

Deploy `20261223000100_profile_photo.sql` and `20261223000200_week_answers_kept.sql`, then the functions, then the app.

- **Where the athlete is** (`domain/whereabouts.ts`, mirrored): the city chosen on Hoy (`places.here = { key, since }`)
  → the weekend answer → the main city. With the Wednesday question on, a choice lasts until that Friday or that
  Sunday; with it off, until it is changed. `cityOn` gives the forecast city, `placeRestrictionOn` the sports that
  cannot be trained (`gear.run` is new; absent = yes).
- **Weather by itself**: `useCityWeather` locates the cities without coordinates and keeps `weatherPlace` on today's
  city. The server (`weather/service.ts` › `hoursByCity`) gives each day the forecast of its city; a city that fails
  leaves its days empty, never with the other one's weather.
- **Two questions, two switches**: `week_questions.enabled` = Sunday, `weekend` = Wednesday (absent = same as `enabled`).
  `answersFor` only gives the answers of the question that is on.
- **Proposals**: the Wednesday answer and `CityPicker` (Hoy) run `usePlacesReplan` over the next seven days; the new
  proposal replaces the previous one of its kind and the picker opens it. A quedada that does not fit is only told.
- **Maximums**: manual hours are the most of a week (`weekMinutesFor`, `computeBudget`; minutes set for that very week may
  go over). `availability.dayMaxMin` (`domain/dayCap.ts`, both modes) is `DayState.dayCapMin` for the planner and
  `fitsDayCap` for the moves (re-planner and weather); a race ignores it. The suggestion is a quarter of what the usual
  day leaves free between 07:00 and 22:00 [H].
- **Coach and Claude**: `dayLimits` in the planning context (city, sports, only trainer, maximum), «LÍMITES POR DÍA» in the
  dossier, and the warnings `sport_unavailable`, `day_too_long` and `week_over_max` of `checkPlan`. The first one always
  blocks a change; the maximums only a week the coach plans (in the chat the athlete may be asking for it). The prompt is
  the same.
- **«¿Menos tiempo?»** asks first about the exam dates already told; changing those dates removes the period and opens the
  question again.
- **Profile photo**: a 160 px JPEG as a data URL in `profiles.avatar_url` (≤ 20 000 characters), so every RPC that returns the
  profile already carries it. `Avatar` never loads a remote address.

## 36. Food next to training (2026-12-23)

Migration `20261224000100_nutrition.sql` (deploy before the functions and the app). Tests: `supabase/tests/nutrition.test.ts`,
`domain/__tests__/{nutritionPlan,recipes}.test.ts`, `features/meal/__tests__/mealQueue.test.ts`, `features/food/__tests__/foodScreens.test.tsx`.

- **A photo and nothing else** — `useMealFlow` keeps the photo on the phone (`keepMealPhoto`), queues it (`features/meal/mealQueue.ts`,
  AsyncStorage, per account) and closes the screen. `integrations/effects/useMealQueue.ts` analyses and saves one at a time, on start,
  on coming back to the app and on a timer. The photo id is the row id, so a lost answer never saves a meal twice. Without connection or AI quota
  the photo waits; a photo without food, or one that keeps failing, stays in `/nutrition` to be written by hand. A low-confidence
  estimate is saved with `needs_review` («Por revisar»), and opening it offers half, one, one and a half and double portions. The AI permission is asked before the first photo.
- **Usual meals** — `frequentMeals.ts`: the same meal twice in the last weeks (compared by word stems: the AI never words it twice alike) is offered as a row that logs it again. No AI.
- **The day's range** — `domain/nutritionTargets.ts` (mirrored): carbohydrate and protein per kg from the hardest thing of the day
  (`FUEL_LEVELS`), shown as a range. It is guidance for healthy adults, not a weight-loss
  plan, and on the longest days it can still fall short of what was spent. Race day has its own minimum. Without a weight there is no target.
- **Recipes** — `domain/{foods,recipes}.ts`: a catalogue written by us, macros and allergens summed from each food. `recipeMatch.ts`
  filters by diet, allergens and dislikes and ranks by what the athlete usually eats and by the day. Foods that usually carry an allergen
  in shops (muesli, stock, bread, hummus) are marked with it. The app always says to read the label.
- **Menu and shopping** — `domain/menuPlan.ts`, stored in `meal_plans` (one row per week). Pressing «Preparar» is the opt-in and it is
  not offered until «Tu alimentación» is saved. Each day keeps the level it was built for: when training or weight changes, `outdatedDays` offers
  «Ajustar» and touches only those days. An allergy added later hides the unsafe dishes at once (`fitPlan`) in Menu, Compra and Hoy.
- **Coach and Claude** — diet and allergies are in every dossier when there is something to respect; weight, targets and meals only
  when the question is about eating (`food` topic in `coach/topics.ts`). `get_planning_context` always includes `food`. Prompts are unchanged.
- **Privacy** — `nutrition_profiles` and `meal_plans` are own-row only; nothing goes to friends or to the feed. `docs/PRIVACY.md`.
- **AI cost** — only photos and free text use the AI; `MEAL_DAILY_LIMIT` went from 40 to 15 per person and day because the free quota is shared.

## 37. A finished session, whole (2026-12-24)

Migration `20261226000100_workout_streams.sql` (deploy it first, then the `garmin` and `coros` functions, then the app). What Strava shows and what
we do with each item: `docs/research/06-strava-actividad.md`. Tests: `domain/__tests__/activityStreams.test.ts`,
`_shared/garmin/{fit,garmin,route}.test.ts`, `_shared/coros/coros.test.ts`, `supabase/tests/workout-streams.test.ts`, `features/activity/__tests__`,
`features/social/__tests__/ActivityScreen.test.tsx`.

- **One builder** — `domain/activityStreams.ts` (mirrored) `buildActivityStreams({sport, file, thresholds})` turns the samples of a file into
  `{streams, heart}`: series of ≤ 360 points, totals, zones, splits (1 km; bike 5 km; swim 100 m), the laps of the watch, best efforts,
  best powers, climbs and gym sets. Everything that comes from the heart rate is in `heart` and nowhere else: not sharing it is leaving out one column.
- **Rules worth knowing** — pace is distance over *moving* time, best efforts are by the clock (both as Strava). A pause is a hole longer than 5 s in
  the samples in which the distance did not go on at a moving pace (a watch with «smart recording» writes less often), or the watch standing still.
  A swim best effort never goes through a rest of 10 s or more. Pace on the flat: Minetti's cost of the slope. Climb: ≥ 500 m, ≥ 35 m up and ≥ 3 %; its category
  is length × gradient with Strava's limits, from 80 m of height. A pool length the watch counted twice (under 0.6 × the median time) gives no best
  effort nor strokes. A jump of altitude during a pause is no climb. A gym file with one set for the whole session has no table, and an exercise the
  watch only guesses has no name.
- **Garmin** — the file is now downloaded for every sport of ≥ 5 min (before: bike and run of ≥ 20), 120 days back and 4 per sync, newest first. `completed.streamsAt`
  marks a session as read. History fills up by itself, 4 sessions per sync. A file that fails is asked for
  again after all the others (`completed.streamsTries`): it never holds up the queue. A copy that Apple Salud brought first gives way to the watch's activity.
- **COROS** — the official connector gives the FIT file of each session (`downloadActivityFitFiles`, 50 per person and 24 h) and COROS asks for it
  to be downloaded only when the person agrees: `profiles.coros_files`, off by default, switched on by connecting and changed in Tú › Reloj › COROS
  («Recorrido y gráficas»). The shape of the answer is not documented: the reader takes any of the usual ones, and it is **not tested against a real account**.
  An answer without a file is an error to try again, never «this session has no file», and the log says its shape (keys and types, no values).
- **Apple Salud** — only the heart rate, with the permission the app already has (`integrations/health/heart.ts`, `save_workout_heart`).
- **Storage** — `workout_streams` (`streams`, `heart`, `bests`, and `external_id`: a session linked to another activity later does not show them; no client access, ≤ 128 KB and ≤ 32 KB by check; up to 15 KB in real files). Places («1.º de 12») are
  computed on reading, among the sessions of that sport *up to that day*. `workout_routes.waypoints` (9 positions) finds the same route on other days.
- **Privacy** — `get_feed_activity`: `summary` gets no series; `full` gets them; the heart rate (series, zones, mean, maximum, drift, decoupling) needs
  `full` *and* `profiles.share_heart_rate` `= true`. The column is null until the athlete answers, existing accounts included, and
  null shares nothing (`share_heart_rate_at` keeps when it was answered): consent is a yes, and the rule lives in the server. It is checked on every read, so the answer also covers old sessions.
  The app asks once per device (`/heart-rate`, `features/account/useHeartRatePrompt.ts`): 2.4 s after an entry in which nothing else has opened over Hoy, with
  «Sobre ti» answered, never on a Monday (ranking) nor in the 10 minutes after signing up. «Sí» and «No» look the same; closing it leaves it unanswered.
  Later it is changed in Tú › Perfil y zonas › «Compartir mi pulso». `score`, `tss` and `kcal` can depend on the heart rate in part and
  stay with it off (the policy says so). A friend never gets the bounds of the zones, W/kg nor the other
  times over the route. The series plus the seconds per zone allow an estimate of the bounds: `docs/PRIVACY.md` says so.
  **Any new place that shows heart rate to a friend must check that `share_heart_rate` is true.**
- **Screens** — `features/activity/ActivityBody.tsx` draws both `/activity/[id]` (friend) and `/workout/[id]` (own, `OwnActivity.tsx`): figures, map (line by
  heart rate, pace, power, height, gradient or time; own screen), one card per series read all at once with a finger, tables that point at the map and the charts when tapped,
  power curve and 25 W bands. Models without React: `streamModel`, `mapModel`, `tableModel`, `powerModel`, `zoneModel`.
- **Home** — the hidden circle at each end of a friend's track is centred on a fixed square of ≈ 200 m, not on the door: around the door itself, the edge of
  the hole gave the door away with one or two sessions. At least 200 m stay hidden from any point of the square. Tracks saved before are trimmed again when their file is read.
- **Demo** — `data/demo/streams.ts` writes a synthetic file per completed session and runs the same builder.

## 38. Social feed (2026-12-24)

Migrations `20261226000200_social_feed.sql` and `20261226000210_social_feed_platform.sql` (the cron job `rti-photo-purge`, 03:20). Deploy both before the app;
no function changes. Tests: `supabase/tests/social-feed.test.ts`, `src/data/__tests__/demoFeed.test.ts`, `features/social/__tests__/postModel.test.ts`,
`features/together/__tests__/screens.test.tsx`. Why each thing is in or out: `docs/research/07-feed-social.md`.

**Server** (tables have no client access: only `security definer` RPCs)

| What | How |
|---|---|
| Feed | `feed_page(p_before, p_before_id, p_limit, p_sport)`: my posts and my friends', newest first, keyset pages. `get_feed_post(event \| workout \| race)` for one. Same visibility rules as `list_feed`; people outside my friends keep their name and lose their photo |
| Quedada | A `joint_completed` post stands for the individual ones, with everyone's numbers in `sessions`. The map only when **every** participant shares `full` (`private.joint_shares_route`; whoever declined counts, and without the quedada there is no map), and always `shared_polyline`; the same on the individual post of a quedada. Likes, reactions and comments on the individual posts stay on them: they are not carried over to the shared one |
| Like | `activity_likes`, `like_event(p_event_id, p_liked)`. Apart from the reaction. Not on my own post, except a quedada |
| Reaction | `kudos` as before (one per person and post) plus `photo_id`. `set_event_reaction` takes a sticker, a saved face or a photo taken now (`instant`) |
| Photos | `feed_photos`: JPEG bytes in Postgres, `saved` (one per sticker, until replaced or deleted), `instant` and `post` (30 days). Faces ≤ 45 kB and 400 px, sessions ≤ 200 kB and 1100 px (read from the JPEG header). Per person: 30 faces and 10 sessions a day (`feed_usage`, deleting gives none back), 20 MB in all. `get_feed_photo` gives one to the owner and their friends only; the client asks for each once |
| Comments | `activity_comments` (≤ 500 characters, flat), likes, delete mine or any on my post. `@usuario` tells that person, if they can see the post; five at most. 100 comments a day |
| Notifications | Type `kudos` / `joint_comment` with `data.eventId`; one per post while unread, rewritten without a new push; a mention only gives way to another by the same person. At most 20 new ones a day from one person to another. Deleting a comment deletes its notice, and with it that of the earlier ones it had replaced. `url` stays `/together` for installed builds; the app opens `/post/[id]` (`notificationHref`, `urlFromNotificationData`) |
| Quiet | `feed_mutes` (a friend), `post_mutes` (one post), `feed_prefs.hidden_sports` (sports that are not posted; `publish_workout` posts one by hand) |
| Moderation (Apple 1.2) | `private.reject_offensive` refuses slurs in comments, quedadas (messages, title, notes) and names and usernames (at sign-up an offensive one becomes «Atleta»); a title that comes from a watch is left out of the post. `report_user` takes `post`, `post_comment` and `photo`, checks that the target is of that person and visible to me, and keeps a copy in `evidence` (deleted 90 days after the review). A reported photo is hidden from everyone at once (`hidden_at`) and kept for the review even if its owner deletes it. After five photo reports in a day by the same person, or once reviewed, only that person stops seeing it |
| End of a friendship | `on_friendship_end`: what each one left on the other's posts (likes, reactions, comments) goes, also when blocking |

shortcut: photos in the database, not in Storage: free and with the same rules as everything else. Past 200 MB in `feed_photos`, move them to a bucket.

**App**

| Piece | What |
|---|---|
| `app/(tabs)/together.tsx` | «Actividad» (feed) and «Agenda» (quedadas, races). `Screen` takes `renderList` to put its title and pull-to-refresh on a `FlatList` |
| `features/social/PostCard.tsx` | The card. `postModel.ts` decides its numbers, who may respond and what a sticker sends |
| `PostMap.tsx` | Only cards on screen mount the street map (`onViewableItemsChanged`); the rest keep the bare SVG trace. So no tile is asked for ahead (OpenStreetMap's policy bans it) and few native maps are alive. Below iOS 17 there are no tiles in the feed, only the trace |
| `ReactionSheet.tsx` | The six stickers (with my face when saved), «Enviar una foto», «Mis caras» |
| `PostConversation.tsx` | Who liked, faces, comments. In `/post/[id]` (`?by=race` = the id of a race) and `ActivitySocial.tsx` |
| `ActivitySocial.tsx` | For any activity screen: `eventId` (a post) or `workoutId` (mine; offers «Publicar en Juntos» when it is not in the feed) |
| `ShareSheet.tsx` | SVG → PNG on the sport's colour or transparent (`toDataURL`) → share sheet. Always the shared track |
| `usePostActions.tsx` | Menu of a post, by role: photo, remove, no notifications, mute, report, block |

Likes and reactions show at once and settle with the server's answer (`useSocialMutation`), in order per post. Comments, photos and
mutes ask only for that post again (`usePostMutation`), not for every page.

## 39. Today's workout on the watch (2026-12-24)

Migrations `20261226000300_watch_workouts.sql` and `20261226000310_watch_workouts_platform.sql`, function `watch-workouts` (deploy in
that order, then `coros` and `mcp`, then the app). Code in `_shared/watch-workouts/`. Tests: `supabase/tests/watch-workouts.test.ts`,
`_shared/watch-workouts/watch.test.ts` (fake COROS and Garmin servers that keep a calendar), `features/settings/__tests__/watchWorkouts.test.tsx`.

The planned sessions of **today and tomorrow** (athlete's time zone) are kept in the calendar of the watch account, structured and with one
target per step. Tomorrow goes ahead because a watch only takes a workout when it syncs with the phone.

| | COROS | Garmin |
| --- | --- | --- |
| How | official MCP, the connection that already existed (`coros_mcp`) | Training API, own OAuth (`garmin_training`) |
| State | on for whoever has COROS connected | off until the server has `GARMIN_CLIENT_ID/SECRET` + `GARMIN_TOKEN_SECRET` (`docs/GARMIN_STARTER.md`) |
| Sports | run, bike; a brick is two workouts | the same |
| Changed session | same entry, replaced (`updateScheduledWorkout`) | same workout, replaced (`PUT`) |
| Moved or removed | no delete: the entry becomes «Sin entreno» and is used again for the next session of that day and sport | deleted |

- **When** — triggers on `workouts`, `profiles` (thresholds, time zone), `races` and `integration_credentials` set `watch_deliveries.requested_at`,
  whoever wrote the change (app, coach, Claude, a proposal, an import). A statement trigger calls the function at once through `pg_net`; `rti-watch-workouts`
  (every 5 min) picks up what was lost, the retries and each athlete's new day.
- **Once** — `svc_claim_watch_delivery` leases a delivery for 5 minutes. A change during a delivery sets `requested_at` again, so the newest plan always follows.
- **Only what changed** — `watch_workouts` is the ledger: which session is in which remote entry, with the hash of what was sent. Same hash, no call.
- **Never two copies** — before creating, the calendar is read, and an entry of that day with **exactly the session's name** is taken as the
  session: an answer lost on the way, a new connection, or a copy made by the athlete or their Claude. That entry is then replaced like any
  other, even if the athlete typed it. One already done is only taken for a session we had sent: a new
  session of the same name is sent, since leaving a workout out would be worse than an extra one. A calendar that is not understood stops the delivery. COROS ids carry their date (`2026-12-24/101`): COROS promises no more.
- **A missed session moved to today** — the ledger rows of the wanted sessions are read whatever their day, so the old one is let go first (deleted in Garmin).
- **Connection** — both tables outlive a disconnection: the switch stays as it was and the entries are found again. Garmin's callback only hands the code to the app,
  which finishes with its own session (`finish`); deleting the account ends Garmin's permission first.
- **Told** — the migration leaves a notice to whoever had COROS connected; the screen says it before connecting.
- **Hands off** — completed entries, the athlete's other entries and COROS plans are never written. What the athlete deletes there stays deleted until the session changes or «Reintentar».
- **Failures** — retries after 5, 15, 60 and 180 min (or `Retry-After`), then it waits for a change or a new day. One refused workout does not stop the others. A
  refused access marks the credential `expired`.
- **What leaves** — title (as written, so whatever the athlete put in it), date, structure and targets (`StepContext.plain`). Never the description, cues, coaching or notes.
- **App** — Tú › Reloj (`features/settings/WatchWorkouts.tsx`): switch, each session with since when it is there, and the failure with its next try.
- **Claude** — the MCP texts tell it not to create today's and tomorrow's run and bike when COROS is connected.
- Garmin rows are not returned by `integration_status()`: released apps read any unknown provider as the personal Garmin key.
- Unverified without a watch and an account: that an edited workout reaches the watch by itself (COROS documents only new ones), and Garmin's exact answers.

- **Who was already connected** — the migration leaves `watch_deliveries.enabled = false` for the COROS accounts that existed (they connected to bring data in, and COROS cannot delete what is sent) and tells them where to turn it on; a new connection starts on. Decided by the review board of 2026-12-25.

## 40. The watch face (2026-12-24)

Migration `20261226000400_watch_face.sql`, then the `watch-face` function, then the app; the face goes to Garmin's store after them.
Tests: `supabase/tests/watch-face.test.ts`, `_shared/watch-face/watch-face.test.ts`, `domain/__tests__/watchFace.test.ts`,
`features/watchFace/__tests__`, `garmin/face/source/PlanTest.mc` (in Garmin's simulator).

- **What it shows** — date, time, the next session still to do (sport and hour, title, duration and target), the days to the race and
  the day as a ring: length = time, thickness = intensity, dim = done. Rest or all done: what comes tomorrow. No seconds, steps or battery.
- **One builder** — `domain/watchFace.ts` (mirrored) writes eight days of finished texts, from yesterday; the watch only picks and fits
  them (`garmin/face/source/Plan.mc`). The preview in the app draws the athlete's own plan with the same builder, colours and places
  (`features/watchFace`): a change of layout or of choice is made in both.
- **Linking** — the watch makes a secret and sends it as a bearer; the server stores its SHA-256 in `watch_faces` and answers with a
  code of 8 characters. Typing it in `/settings/watch-face` (`link_watch_face`) gives the watch an owner and erases the code. A device
  flow because Garmin's settings are typed by hand in another app and a secret typed by a person is short or copied around. Removing
  the watch in the app deletes the row: it gets a new code and forgets the plan on its next request.
- **Wire** — `GET /functions/v1/watch-face` → `{from, days, race, every}` linked, `{code, every}` not linked. Any other status means
  «keep what you have». `every` is minutes until the next request: 30 by day, until 5:00 at night, 5 in the first hour without a link and
  60 after it. A change of plan is on the watch in half an hour at most with the phone near.
- **Without a phone** — it goes on with the stored days; after 24 h without news the last line says from which day the data is.
- **Battery** — one short request each half hour and one drawing per minute. AMOLED always-on: only the time, thin, dim and moving.
- **Models** — 86 round Garmin watches from API 3.2 with 64 colours or AMOLED (`garmin/face/manifest.xml`). The server address is written at
  build time by `scripts/garmin/build-face.mjs`; the signing key stays out of the repository.
- **COROS** — it has no third-party faces: only its own library and «Create Your Own», a layout over a picture. The app gives that picture (the
  sports and the race, nothing that goes out of date) and points to COROS's training plan widget for the session of the day.

## 41. Races near the athlete (2026-12-24)

Migrations `20261226000500_races_nearby.sql` and `20261226000501_races_nearby_platform.sql`, then `push-dispatch` and the new `races`
function, then the app, and last the cron (below). Tests: `supabase/tests/races-nearby.test.ts`, `_shared/races/races.test.ts`, `domain/__tests__/raceFit.test.ts`,
`features/races/__tests__/{nearModel,NearbyScreens}.test.ts(x)`, `data/__tests__/racesNear.test.ts`.

```
site/carreras.json ─► race_events ◄─ races (cron, each page once a day) ─► race_open notice ─► «Sí» / «No»
 (by hand: which)      (what we know)    official page → date, state, link     push + Avisos       answer_race_notice
```

- **Source** — `site/carreras.json`, our own list of races that repeat every year: name, place, distances and official page, checked by hand.
  Only facts, and only from pages that allow it: open data (Madrid, CC BY 4.0), Wikidata coordinates (CC0) and the page of each organiser.
  Calendars and timing platforms that forbid reuse (RFEA, FETRI, TRICV, FACV, FNCV, rockthesport, cronoaddiction…) are not read; a race that
  lives only there is not in the list. `web: null` = the organiser does not want robots (or has no page): the app shows it with its link and never
  announces its opening. Add a race there, run `node scripts/race-catalogue.mjs <id>` to see what the reader understands, and publish the site:
  the server picks up the list by itself, no deploy.
- **Reading** — `_shared/races/`: `fetch.ts` (public https names only, robots.txt on every hop, size and time limits), `page.ts` (date of the
  next edition, `open | soon | closed | sold_out | unknown`, opening day and link; when in doubt it says nothing), `state.ts` (an
  opening counts only when it is seen: known before as not open, and now open with words or a link that were not there), `sweep.ts`. A page that fails keeps what was known.
- **What fits** — `domain/raceFit.ts` (mirrored; the list and the notices use the same). Each distance is `fit`, `late` (no weeks enough), `bigger` or
  `no`, from the longest session of 12 weeks, the level and the athlete's own races. A `bigger` one is never recommended: it is **asked
  about once** («¿Quieres avisos de maratones?»). An answer in `profiles.race_prefs.tiers` always wins. In a city = 3 km, near = 60 km; cities are
  the ones in Sitios and up to 4 more in `race_prefs.cities`.
- **Notice** — type `race_open`, once per race, edition and athlete (`race_notices`). `data.question` is `openings` («¿Quieres seguir
  recibiendo estos avisos?») until they said yes, or the tier being asked about. The answer comes from the buttons of the notification (category
  `race_open`), from Avisos or from the race, and goes through `answer_race_notice`: it is stored in the notice, in
  `notification_prefs.raceOpenings` or in `race_prefs.tiers`. A trigger keeps `raceOpenings` when a form saves the preferences without it. A `notifications_type_check` redefined later must keep `race_open`.
- **Screens** — `/races/near` (Para ti / Todas, by city and then close), `/races/near/[id]` (sign up, add to my races), `/settings/races` (cities,
  distances, notices).
- **Cron** — job `rti-races`, minute 17 of every hour. **It is not scheduled by the migration**: older app versions would get a question they
  cannot answer. Last step, once the version with these screens is out: `select private.schedule_race_jobs();`. Until then the list is empty.

## 42. The «i» of the technical words (2026-12-24)

Asked by David: whoever has never trained with data understands every metric, chart and word of sport or food without leaving the
screen. It is the only exception to «say less» (`docs/DESIGN.md` §5). Tests: `domain/__tests__/glossary.test.ts`,
`ui/__tests__/InfoButton.test.tsx`.

- **Texts** — `src/domain/glossary.ts`: `GLOSSARY` (title and text by `TermId`). Two or three sentences: what it is, what it is for,
  why it matters. They describe what the app computes, so they change with the maths; the ranking text reads its figures from `LEAGUE`.
- **Button** — `InfoButton` (`src/ui`): 14 pt outlined glyph in `accentInk` that grows with the text, 44 pt to touch, «Información sobre …» for VoiceOver, the house `Sheet`. `Section`,
  `Metric` and `TextField` take it as `info="…"`. VoiceOver reads a `Pressable` or an `accessible` view as one, so the button is always
  a sibling: `InfoCard` puts it on top of a card, right after the title (an unseen copy of the title keeps the place).
- **New term** — one entry in `GLOSSARY` and `info="id"` (or `<InfoButton term="id" />`) beside the word. The type gives the ids and
  the test checks length, exclamation marks, dashes, emoji and trademarks (§10).
- **One per word and screen**, beside the word it explains. None where the screen already says it, for everyday words, or on a row that
  is a button and leads to the explained word (`ReadinessLine` in Hoy, the race line of Progreso).

| Screen | Terms |
| --- | --- |
| Tú › Perfil y zonas · Preferencias | `ftp` `thresholdPace` `css` `maxHr` `thresholdHr` `restingHr` `zones` · `intensityModel` |
| Progreso · suggested threshold | `fitness` `recovery` · `ftp`, `thresholdPace` or `maxHr` |
| `/stats/form` · `/stats/recovery` · `/stats/week` | `fitness` `fatigue` `freshness` · `hrv` `restingHr` · `compliance` |
| Progreso › Estadísticas | `intensitySplit` `easyRuns` `load` |
| Report and check-in | `readiness` `sleepScore` `hrv` `bodyBattery` |
| Session, its form and «Hecho» | `zones`, or `rpe` in strength and mobility · `zones` `keySession` `brick` · `rpe` |
| Plan › Temporada | `phases`, `recoveryWeek` or `taper`, by the kind of the week (`weekTerm`); none in race weeks, weeks off and the recovery after a race |
| `/races`, its legs and its food sheet | `prediction` · `ftp` or `rpe`, by the target of the leg · `carbsPerHour` `sodium` |
| `/nutrition` · recipe | `dayTarget` or `carbLoading`, `macros` · `macros` |
| What to eat and drink in a session (`FuelDetail`) | `carbsPerHour` on gels or guava, `sodium` on electrolytes |
| `/ranking` | `league` |
| `/activity/[id]` and the finished `/workout/[id]` | figures: `score` `load` `rpe` `decoupling` `normalizedPower` `best20` `avgHr` · charts: `avgHr` `flatPace` `normalizedPower` `relativeIntensity` `work` `cadence` `swolf` `powerCurve` · `zones` (a friend's), `climbs`, `powerSplit`, `wattsPerKg` |
| `/settings/races` · `/workout/route` | `raceDistances` · `gpx` |

In the activity the id travels with the figure (`info` in `ActivityStat`, `Figure` and `SeriesModel`). `work` only on the bike (the text talks about pedals), `wattsPerKg` only on
the athlete's own (with the watts it gives the weight away) and never `maxHr` there: it explains the athlete's maximum, not the one of a session. `efficiency` is written and has no screen yet.

Sources of the texts:

| Terms | Source |
| --- | --- |
| FTP, normalised power, best 20 minutes | TrainingPeaks: «Power Training Levels», «What Is Threshold Power?», «Normalized Power» |
| CSS | Wakayoshi 1992; PMC10875687, PMC6942486 |
| Maximum, threshold and resting heart rate, zones | Tanaka 2001 (PubMed 11153730), PMC7523886; Friel's guide to setting zones; American Heart Association, Mayo Clinic, Cleveland Clinic |
| HRV | Cleveland Clinic, Harvard Health; PMC3936188 |
| RPE | Foster 2001; PMC5673663 |
| Polarised, pyramidal, intensity split | PMC4621419, PMC11329428 |
| Load, fitness, fatigue, freshness | TrainingPeaks help centre and «A Coach's Guide to ATL, CTL & TSB» |
| Taper, recovery week, phases | Bosquet 2007 (PubMed 17762369), PMC10171681; Bell 2023 (PMC10511399); Friel on periodisation |
| Day's target, macros | ACSM, AND and DC 2016 position (PubMed 26917108); EU register 432/2012 for protein |
| Carbohydrate per hour and loading | Jeukendrup 2014 (PMC4008807); Burke 2011 (PubMed 21660838); doi 10.1007/s40279-022-01757-1 |
| Carbohydrate and diabetes | Riddell 2017 (Lancet Diabetes Endocrinol 5(5):377-390) |
| Sodium | NBK572128, PMC8001428; doi 10.3390/ijerph19063651; GSSI, Sports Science Exchange 122 |
| Body Battery, sleep score | Garmin's manual and blog; Craven 2022 (PMC9584849) for the day after a bad night |
| Decoupling, efficiency | TrainingPeaks on aerobic decoupling (the 5 % is a coaching rule of thumb); PubMed 1447078, 22410803 |
| Cadence, SWOLF, pace on the flat | University of Michigan 2019 on 100 km runners; Garmin's «Swim Terminology»; Strava's help on Grade Adjusted Pace |
| Intensity in %, work, best powers, W/kg | TrainingPeaks help on Intensity Factor; TrainerRoad and TrainRight on kJ and kcal; IOC 2023 statement on REDs (PubMed 37752011) |
| Brick | World Triathlon |
| Compliance, nota, ranking, forecast, readiness | our own code: `domain/{load,score,readiness}.ts`, `features/social/leagueModel.ts`, `features/races/racePlanModel.ts` |

## 43. Bike routes that fit the session (2026-12-24)

Migration `20261226000700_ride_routes.sql` (deploy before the function `routes`, then the app; without the function the section
does not show). Tests: `supabase/functions/_shared/routes/routes.test.ts`, `supabase/tests/ride-routes.test.ts`,
`domain/__tests__/rideRoutes.test.ts` (real rides), `features/rides/__tests__`, `data/__tests__/rideRoutes.test.ts`.

- **Split** — the server finds rides around a place (once per place); the phone fits the session on them
  (`domain/rideRoutes.ts`), so changing the session, the FTP or the day needs no new search.
- **Start** — the centre of the city of the day (`profiles.places`). When at least two of the last twelve recorded rides set off from
  the same place less than 25 km from it (`start.habit`), the section offers «Salir desde donde sueles»: off by default, per account on the
  phone (`features/rides/usualStart.ts`) and sent as `usual`. Either is rounded to 2 decimals (about 1 km). The phone is never asked where it is.
- **Who sees a set** — a city's rides serve everyone (`route_pools.owner` null) and keep no trace of who asked. The ones around an
  athlete's usual start are theirs only: shared, they would tell anyone probing the map that somebody sets off from there.
- **Engines** — Valhalla by FOSSGIS (`VALHALLA_URL`; no key, one call per second for the whole app through `provider_calls`, fair use and no
  SLA) with the bicycle costing, which never uses motorways or roads closed to bikes; `trace_attributes` gives the road under each
  metre. Overpass (`OVERPASS_URLS`) gives signals, stops, give-ways, level crossings, passes and towns by 0.25° squares, kept 90 days in
  `route_controls`. Both can be replaced (own server, Stadia Maps) with a secret.
- **A search** (`_shared/routes/build.ts`) — there and back in several directions, loops and, for hills, passes. 20-45 s, so the answer is
  `building` and the app asks again every 5 s; it plans to stop before the 150 s of the edge runtime (slow providers may
  still cut the last call: then nothing is saved and the place is free again after 3 minutes). A set is kept 60 days, or one day
  when it was cut short. `svc_claim_route_search` decides who may start one: one per place, two in all, one per athlete and minute, eight
  per athlete and day. A refusal writes nothing. `private.prune_ride_routes` (daily, and on each search) forgets old sets and keeps 800.
- **A route** (`track.ts`) — events (signal, stop, crossing, rail, yield, roundabout, turn) with the direction in which they count, road
  pieces (kind, name, urban, one-way, unpaved), height every 100 m and `turns`: where a ride may turn round earlier (the same road the
  other way). Never on a one-way road, nor on a national road except at a roundabout; a route that needs it is dropped.
- **Fitting** — speed from watts and slope (`bikeSpeed.ts`), corrected by the athlete's last outdoor rides (0.75-1.25). The ride lasts what the plan
  says (±12 %); when the steps leave out over 10 % of `durationMin`, that is easy riding before and
  after (not in bricks). Efforts look for the stretch with fewest cuts
  between the warm-up and the cool-down; hill efforts repeat a climb. Rests of up to a minute join their efforts. A stretch is repeated four
  times at most. Climbs are only looked for when the title or a work step's note asks for them.
- **Verdict** — «Encaja»: no stop inside an effort, few slow points, none downhill. «Con pegas»: some. «No encaja» is only shown,
  saying so, when there is nothing better; then the app also looks at rides 10 km shorter. The reason starts with the verdict and its cause.
- **App** — `RideRoutesSection` in the planned part of `/workout/[id]` (up to three) and `/workout/route` (map, profile, each effort, GPX).
  Hidden for the trainer, for places with only a trainer and for rides under 30 min. The GPX carries a waypoint where each effort starts and ends.
- **Not taken into account** — wind (the stored forecast has no direction), real traffic, road works, and lights missing in OpenStreetMap.

## 44. What to eat and drink, at a glance (2026-12-24)

No migration, no server, no AI: everything is worked out on the phone from what the app already has. Tests:
`domain/__tests__/fueling.test.ts`, `features/workouts/__tests__/SessionPieces.test.tsx` and the ones of Hoy, `/workout/[id]` and `/nutrition`.

- **The rules** — `domain/fueling.ts`, with the figures and where each comes from in `docs/research/02-reglas-entrenamiento.md` §12.1.
  `sessionFuel` turns sport, minutes, intensity and start time into `FuelItem[]`: one icon each, with `when`, `what`, `how` and an example plate.
  The count on the icon is the number of minutes in the schedule, so card and detail cannot disagree. An empty list draws nothing.
- **What a day adds** — `workoutFuel`: heat of the hours of the session (`sessionHeat`, only with a city) or indoors, where the bottle is a ceiling
  («Hasta 700 ml»), never a target; the session before (no meal in the middle of it); one that starts within the hour after (a single recovery, after the last)
  and another that also takes carbs within 8 h (refuel by the hour). On race day the amounts belong to the race plan (`domain/racePlan.ts`) and the icons
  only remind what to carry; in the short ones, water. Once the session is done only the recovery is left, for two hours; missed or skipped, nothing.
- **Diet, allergies and tastes** — `FUEL_FOODS` (gel, guava) and the example plates go through `canEatFood`, the same filter as the recipes. If the athlete
  cannot have a gel it is guava, or the other way round; if neither, the carbs go in the bottle. A plate needs one food of every group or it is not shown.
  Brands of gels, guava and sports drinks differ in their traces, so their line names what the athlete has to avoid. A profile that was never filled in is not
  «no allergies»: like one that fails to load, it gives amounts and no foods, plus the row to fill it in or to retry. While it loads there are no icons.
- **The icons** — `features/workouts/FuelIcon.tsx`: six 24 × 24 paths of one ink. The colour comes from outside (white on the sport, `text` elsewhere). To add one:
  its name in `FuelIconName`, its path in `GLYPHS` and the rule that returns it.
- **On the card** — `SessionHero` takes `fuel={{ items, onPress }}`. The button is a sibling laid over the strip, not a child: a button inside the card's button
  does not exist for VoiceOver. `useSessionFuel.tsx` gives the items to `/workout/[id]`, and with its sheet to Hoy and `/nutrition`.
- **Whoever else talks about food** — the coach without AI answers with `workoutFuel` and the same profile (`demo/coachReply.ts`). Texts that everybody
  reads (briefing, session tips) say «hidratos» and name no food; only the race plan still suggests a gel before the start.
- **The clock** — `lib/useNow.ts` keeps the time in state (new on coming back to the app and every ten minutes). A `new Date()` in render would be frozen by the React Compiler.

## 45. The coach cheers, and five minutes before an important race (2026-12-24)

App only: no migration, no function, no AI call. New package: `expo-keep-awake` (it already came with `expo`).

- **Where the figure rests**: bottom right by default, above the tab bar. `BOTTOM_BAR` (64 pt, `buddyModel.ts`) stays free on every
  screen, so it can be dragged anywhere but over the tab bar or a pinned button. The stored place is `…place.v2`: everybody starts
  once from the new corner. `useTabBottomPadding` leaves room to scroll the last row above it.
- **What it says** (`features/buddy/cheer.ts`, pure; `CheerBubble`): one line next to the figure, only on Hoy, until it is tapped
  (`pendingFlags.cheerSeen`). In this order: a session done as planned (nota ≥ 95, so one without pulse, RPE or sensations is not
  congratulated), race day, the day before, a key or hard session today, and otherwise two days a week. Nothing that pushes with
  an active injury or illness or with a red readiness. Pushed aside, the figure says nothing.
- **Mental preparation** (`/mindset?race=<id>`, `features/races/mindsetModel.ts`, `MindsetSession`): for an A race, or a B race with
  a goal. From the day before until it is done, `useMindsetPrompt` opens it on every entry over Hoy (`useEntryPrompt`; when something else took the entry first it waits for the next one, §46), not once a session of race day is done. Six steps that add up to 300 s; «Seguir» waits for the time of each one and
  «Ahora no» puts it off to the next entry. The figures are the sessions done in the last 16 weeks. The phrase chosen at the end is
  what the figure says on race day. Done = `pendingFlags.mindset[<race id>:<date>]`, on the device.
- **Notice** `race_mindset` at 20:00 the day before (with «Antes de cada entreno» on), only while it is not done.

## 46. Sign-up in five steps, one thing per entry and the five-day guide (2026-12-23)

No migration and nothing to deploy: the guide's state lives on the device.

- **Steps** (`features/onboarding/onboardingModel.ts`): `welcome` (name), `goal` (purpose and sports, none chosen beforehand), `context` (the required questions, one tap each; the bar moves with every answer), `connect` and `plan`. The web without demo has no `connect`. Saved progress of the old steps resumes at `context`. «Atrás» from `connect` opens the last question again, and an answer that is stored late never moves a step that is already behind (the plan would be made twice). With «Ahora no» before saying the level the first plan is a beginner's (`gentle` in the stored progress, saved when the plan is asked for); the question stays unanswered. The guided steps for Garmin, COROS, Claude, calendar and morning report are one screen now (`connect`), which opens the guides of Tú instead of having its own.
- **«¿Qué conectamos?»** (`steps/ConnectStep.tsx`): one list, all off and optional. Watch = three buttons: Garmin and COROS save `watchBrand` and open their guide over the sign-up (`/settings/integrations`: the Garmin key, the COROS account or Apple Salud), Apple Watch is Apple Salud at once (`watchBrand: 'coros'` is set by itself when a COROS source writes in it); calendar = write the sessions, without an alarm of their own, and read busy time from the calendars listed under it, each one a chip to leave out; alerts = the iOS permission; morning report = its time, only on with that permission (`morning` in the stored progress); Claude opens its own screen, which says what it will read. A switch opens the iOS prompt at once, with no screen of ours in between (App Review 5.1.1(iv)). «Continuar» waits for the first read once iOS has the permission, never more than 10 s (2.1a). A brand only shows as connected with its account linked or its data in Apple Salud, and «Continuar» leaves `watchBrand` on the watch that is connected, not on the last guide opened. A guide closed while Garmin or COROS still import holds «Continuar» too (`useIsSyncingWatch`, 10 s at most).
- **Notifications of a new account** (`calmPrefs`, saved with `onboardedAt`): the reminder before each session and the news of friends, which is what the row says. The morning report starts off unless they asked for it in «¿Qué conectamos?»; the evening question, the Sunday reminder and the bedtime one start off and are turned on in Tú. iOS is not asked out of the blue after signing up (`registerForPush(repo, ask)`); a known account on a new phone still is.
- **One thing at most opens by itself each time the app is entered** (`lib/entry.ts`: `useEntry`, `claimEntry`): «Sobre ti», else the morning sheet, else Monday's ranking, else the mental preparation of §45, else the question about the heart rate (§37). Each waits its own delay (750, 900, 1600, 2200 and 2400 ms) and the first to `claimEntry` keeps the entry: the rest wait for the next one. `/ranking` opened from its notification counts as this week's and as this entry's. In a new account the morning sheet has to earn its place: it opens only while it is being answered, and closed it does not come back by itself (`shouldOpenMorning`). Existing accounts keep it every morning.
- **The guide** (`features/guide`) exists only for who signs up on this device (`startGuide` in `OnboardingFlow`) and lasts five days (`GUIDE_DAYS`). `lessons.ts` is the catalogue: one function, one sentence and the screen it opens. Opening that screen by any way teaches it (`useGuideVisits`, in `AppEffects`), so nobody is told about what they already use. What the sign-up already offered, or asks for a permission, is only in the index (`indexOnly`): nobody is asked twice. `needs` leaves out what makes no sense for the athlete (the season without a race, the photo of a meal without the permission of the AI).
- **Pace** (`guideModel.ts`): one thing at a time, one per entry and two a day at most. What is read and left there gives way to something else the next day. Closed, nothing else until tomorrow and that one does not come back; three closed in a row silence it, but the phases go on. From the second day, every two lessons, an optional question of «Sobre ti» that one tap answers (`nextOneTap`), never while a required one is unanswered. The last day says goodbye and points at Tú › Guía. It is silent while Hoy has something pending, and nothing is spent under another screen; for those five days, whatever was closed, Hoy does not scold for missed sessions (`usePending`), because nobody has yet learnt to mark them.
- **Phases** (`stage.ts`): the first day only the basics are in sight; a phase more every day, or every three lessons tried, whichever comes first, and everything by the third. It hides ways in, never screens: the switch of Plan (Temporada), the switch and the list of Progreso, and the rows of Tú in `LATER`; links, the coach and Tú › Guía reach everything. «Ver todo» in Tú opens it all at once and the guide goes on. What is done with friends has its own tab, in sight from the first day. The empty charts of Progreso wait until the guide is over (`useNewcomer`).
- **How it shows: the coach says it** (`features/buddy/CoachBubble.tsx`) — a bubble next to the floating figure, only on Hoy and only when nothing is pending there (`guide/quiet.ts`, told by Hoy). With two sessions or more the bubble would cover one, so the same words go on top of them (`CoachOnTop`). The first time it introduces itself, whatever it has to say, and on the last day it says goodbye. VoiceOver announces it. Hoy leaves extra room under its last row meanwhile. Pushing the coach aside silences it; signing up brings it back to its place.
- **Tú › Guía** (`/guide`) is the index of everything, forever, with what was tried marked «Visto».
- **State** — `rti.guide.v1.user.<id>` in AsyncStorage: ids of what was on offer, opened or answered and a few dates. It never leaves the phone, a new phone starts without a guide, existing accounts have none (they see the whole app, as always), and deleting the account removes it (`forgetGuide`). The answers go where they always did, `profiles.athlete_context`.
- **Tú › Reloj** says where the data really comes from (`watchValue`), not the brand chosen; every screen shares the Apple Salud opt-in (`healthChanged` in `integrations/hooks.ts`), and pull-to-refresh reads it when there is no Garmin link (`refreshSyncFor`).
- **One voice** (`CoachBuddy.tsx`): for those five days the figure says what the guide has; the cheers of §45 start afterwards. It waits for the sign-up to end, and Hoy leaves extra room under its last row for the bubble (`useTabBottomPadding(room)`).

## 47. «Fuerza y movilidad»: tables, guided sessions and training together (2026-12-25)

The contract is `docs/GYM.md`; this is what the rest of the app needs to know. No AI call: every sentence is written beforehand and the voice is the phone's.

- **A table lives in the steps of its workout** (`steps[].exercise`, `restSec`, `dose`, `repeat`; `domain/gym/steps.ts`), so Plan, Hoy, the coach, Claude and older apps keep reading it.
  A strength or mobility session without exercises gets its table when it is opened (`tableForWorkout`), with the athlete's goal, place, equipment, level, injuries and weights.
- **One algorithm and one engine**: a table is a joint plan of one (`pair.ts`), and a solo session is a joint session of one (`session.ts`). The state says what is done, not a position, so phones may come, go or press at once.
- **Two drivers, one screen** (`features/gym/session/driver.ts`): `useSoloDriver` (device storage, works offline, survives closing the app) and `useLiveDriver` (`gym_live`, realtime plus a read every few seconds, compare-and-set on `version`).
- **Data**: `gym_settings`, `exercise_logs`, `gym_live`, `gym_live_members`; writes through RPCs; notification kind `gym_invite`. The weights of a session wait in the offline queue (`gym_logs`).
- **On the device**: the session in progress (`rti.gym.current.v1`), the exercises already explained, and the last known level, settings, injuries and weights (`rti.gym.athlete.v1`, erased on signing out), so that a table made without coverage still avoids an injury.
- **Rotation**: `app.config.ts` allows every orientation and the root Stack holds portrait; only `gym/session` rotates. A new root screen inherits portrait.
- **Deploy**: `20261227000100_gym.sql`, then `20261227000110_gym_platform.sql`, then the functions (their step schema rejects unknown fields), then the app.

## 48. Constancy: the week on Hoy, the way back and the notice after a week away (2026-12-26)

Why these pieces and not others (daily streaks, points…), and what David changed on 27-12: `docs/retencion/2026-12-26-comite.md`. No AI. Deploy `20261228000100_shared_streaks.sql` before the app.

- **One rule** (`domain/score.ts`): `weekTarget(due)` = 80 % of the plan or, from three sessions on, all but one. `weekStreak` (weeks that are over), `keptWeeks` (of the last 12 with a plan) and `countedWeek` use it, so Monday's ranking and Hoy agree. `LEAGUE_WEEKS` is 26, the server's maximum.
- **The current week** (`features/today/weekProgress.ts`, pure; `useWeekProgress`): the same sessions the league counts, minus the ones missed injured or ill, plus one week of streak as soon as it counts. `mood`: `off` = injury or illness today («En pausa»), `easy` = red readiness or symptoms (only what is done). It shows in `WeekLine` and in «Hecho» (`weekClose`).
- **A streak with a friend** (`shared_streaks`, `SharedStreakSection` in `/friends/[id]`, weeks under the friend in Juntos): one asks, the other accepts, either leaves; unfriending or blocking deletes it. Read and written only through `list_shared_streaks`, `propose_shared_streak`, `respond_shared_streak` and `end_shared_streak`. `private.week_state` repeats `weekTarget` in SQL and the demo does in `streakOps.ts`: change the three together. Both done = one more week; an injury or illness that leaves the week undone freezes it (so do two weeks without a plan); anything else goes back to zero, with no forgiven week. The friend gets only `done | open | paused`. A trigger on `life_events` tells the other once a week (`streak_paused`), never why.
- **«Te falta 1» and «Tu racha peligra»** (`weekPush`, pure): for the next day of this week with a session to do. At risk = every session left is needed, and the week would really end the streak (the forgiven week is spent) or a streak with a friend. `WeekLine` says it that day, and the first reminder of that day carries it (`ScheduleInput.weekPush`, off with `notificationPrefs.streakReminder: false` or without session reminders). Only that reminder: before the session it is still true, whatever the watch marks later. Whoever wakes up red without opening the app still gets it.
- **The way back** (`adaptNudge.ts`, kind `return`): seven days without any session (a watch activity counts), with sessions planned in them; not with an injury or illness in those days, symptoms, a race within 14 days or a proposal waiting. It goes before the other offers, silences «te saltaste», the relief and week questions and the coach's hard-day line (`CheerBubble`), and is asked once per absence (`pendingFlags.returnAnswered`). «Suavizar» = `replanMissed({ gapDays })`: 75 % volume, nothing hard, key sessions included; only quedadas stay. Always a proposal.
- **The notice** (`comeback` in `notifications/schedule.ts`): one local notification seven days after the last opening, at 19:00, with `notificationPrefs.workoutReminders`; every opening moves it. None with an injury or illness logged today, nor when the Sunday or Wednesday reminder goes out at that same time.
- **Sign-up**: the last step's title is the real number of sessions left this week.
- **Measuring**: `scripts/retention.sql`, read only and totals only, run by hand in Supabase. It leaves health data out; tested in `supabase/tests/retention.test.ts`.
- **Known limits**: a session skipped on a red day counts as not done; a friend's streak can read shorter than on their own phone (§31); installed apps keep the old rule until they update, so the same streak can differ between two phones for a while.
