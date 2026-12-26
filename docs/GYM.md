# Fuerza y movilidad: contract

Requested by David on 2026-12-25. Exercise tables made for each athlete, done as a list or with the athlete's own coach
as a personal trainer, alone or with other people. **No AI call anywhere**: every text is written beforehand.

## 1. Rules that shape everything

| Rule | Why |
| --- | --- |
| The coach speaks with the **phone's own voice** (`expo-speech`), never with the natural one | The natural voice costs 2,727 of the 10,000 free neurons a day per 1,000 characters, shared by every user: one guided session would silence the coach for everybody. It also works without coverage and is on time for a countdown |
| Drawings are **key poses of an articulated body** wearing the head of the athlete's own coach | His coach does the exercise. No image files, no licences |
| **A solo session is a joint session of one**: one engine | One thing to test |
| Never push somebody ill, injured or in the red: tone `friend`, no «una más» | Same rule as `buddy/cheer.ts` |
| Injuries are never sent to the others: a member's card carries only «these exercises are out» | Health data |
| Works **offline** when alone; what was done is queued (`data/offline`) and an interrupted session can be resumed | Gyms have no coverage |
| No background audio (App Review 2.5.4 rejected it): the screen stays awake (`useKeepAwake`), «Solo escuchar» is a dark screen | |
| Copy: `docs/DESIGN.md` §5. Spanish of Spain, tú, no exclamation marks, no em dashes, no emoji. Also what is spoken | |

## 2. Domain (`src/domain/gym`, pure, types in `types.ts`)

| File | What |
| --- | --- |
| `catalogue.ts` | `EXERCISES`, `exerciseById(id): Exercise \| undefined`. Data in `exercises/*.ts` |
| `generator.ts` | `buildTable(input): GymTable`, `alternatives(table, index, input): Exercise[]`, `replaceItem(...)`, `tableMinutes(table)` |
| `steps.ts` | table ↔ `WorkoutStep[]` (`exercise`, `dose`, `repeat`, `durationMin`, `restSec`), `tableDraft(table, date): WorkoutDraft` |
| `progression.ts` | `recommendLoad(exercise, logs, opts): { kg: number \| null; change: 'first' \| 'same' \| 'up' \| 'down'; why: string \| null }` |
| `pair.ts` | `buildJointPlan(members, opts): JointPlan` |
| `tone.ts` | `toneFor(...)`: `tough` for who wants to improve a lot or prepares a race, `friend` for who wants to stay active, `calm` in the relaxing mode |
| `lines.ts` | everything the coach says, by moment, pattern and tone, with a rotation that does not repeat |
| `session.ts` | the engine: plan + phones → steps; reducer; shared state of several phones |
| `cues.ts` | when each thing of a step is said, and by whose coach |
| `sync.ts` | connected phones, what a phone sends by itself, conflicts, reading a saved session |
| `meditation.ts` | pace of the relaxing mode and the guided meditation |

### Generator

Goals: `strength` 3-5 × 4-6, rest 120-180 s · `muscle` 3-4 × 8-12, 60-90 s · `fit` 2-3 × 10-15, 30-60 s · `endurance` (support of
swim/bike/run: legs, single leg, posterior chain, calves, core, pulling) 3 × 6-10, 60-120 s · `prevention` 2-3 × 10-15, 30-60 s · `mobility` holds and slow reps.
`prevention` looks after what swimming, cycling and running overload (shoulder, neck, lower back, knee, hip, groin, hamstrings, calf and Achilles, shin, ankle):
its main work is only what is in `PREVENTS` (`exercises/prevention.ts`: which sports and what each exercise looks after, also said in the «i» and in the library's «Prevención»),
and every table for one, however short, has something for each of the three sports (with others whose goals are different, from 20 minutes on). The nordic curl goes at 4-6 repetitions with 90 s of rest; like the jumps, it and the Copenhagen plank never go next to a hard session of legs.
It never treats an injury: with one, the rules of §4 «Health first» decide, as for any goal.
A table = warm-up, main, cooldown, and fits the minutes (±10 %). Main work alternates patterns so that nothing rests twice in a row.
One session a week = full body. More = rotates A/B by what the logs say was done longest ago. Only exercises whose equipment is
there; at the gym, everything. No exercise whose `stress` has an injured area. `level` ≤ athlete's (beginner 1, intermediate 2, advanced 3).
The same input always gives the same table (`seed`), and another seed another one.

### Weights

Double progression per exercise, against the last log of the last 21 days with the same `targetReps`. Steps: barbell/machine 2.5 kg (legs 5),
dumbbell 1 kg up to 10 and 2 above, kettlebell 4. First time: null, and the screen asks to start light. Everything else keeps the weight.

| When | Weight |
| --- | --- |
| Step ≤ 10 % of the weight | up with every repetition done and not `hard`, or with `easy` (two steps if together they are ≤ 10 %), or with «Hoy me siento fuerte», never after `hard` |
| Step > 10 % | up with `easy`, or after 3 sessions in a row at that weight, complete and not `hard` |
| Step > 25 % | up with `easy` twice in a row, or after 5 sessions like those |
| Up by a step > 10 % and below the bottom of the range, or with sets missing, the first time at the new weight | back to the previous weight, and the count starts again. With the bottom in every set it stays, but that does not count as complete |
| Below the bottom of the range twice in a row | down 10 % |
| No recent log with those repetitions | converted from the last one (Epley), up only if it was neither `hard` nor short |
| More than 14 days since that weight | never up |
| More than 21 / 56 days without it | × 0.9 / × 0.8, and × the conversion if there are more repetitions |
| `progress: false` (by choice, a red day, a possible illness) | never up; everything that lowers it still does |

A log without `targetReps` is a session cut short: never complete. What goes by time (carries) has none either, so it goes up only with `easy`.
Without weight, `versionsFor` moves on: easy or complete → its `harder` version, and no easier one for 21 days. That version may be one level above
the athlete's (only that exercise, never a jump), and it stays theirs while it goes well. With nothing harder within reach: a beginner may get one
more set, up to the goal's limit, if there is time, and holds start at their longest. «Fácil, bien, duro» is asked only where it changes something (`feelMatters`).

### Joint plan

```ts
interface JointSlot { id: string; block: BlockKind; items: Record<MemberId, TableItem | null> }
interface JointPlan { members: MemberId[]; slots: JointSlot[] }
```
A slot is **shared** when everybody does the same exercise in it (sets, reps and weight may differ; the largest number of sets
rules and who has fewer rests). Each member's goal, level, equipment (common to the place) and exclusions decide their exercises; the plan
maximises shared slots without giving anybody something that does not serve their goal, and puts the others in parallel with
similar duration and the same pattern when possible. Warm-up and cooldown are always shared.

### Engine

A phone **covers** one or more members: its owner, and everybody who joined without a connected phone (they look at the host's).
`stepsFor(plan, covered)` gives the steps of that phone: `hello`, `explain` (who speaks, whose exercise), `set` (who does it now), `rest`
(seconds, what is next), `meet` (wait for the other phones before a shared slot), `bye`.
- Same exercise: the coaches take turns to explain (one slot each).
- Different exercises on one phone: each coach explains to their own athlete, first one and then the other, and the sets alternate, one works while the other rests.
- Different exercises on several phones: each phone shows its own coach and goes at its own pace, and they `meet` before the next shared slot.
- A phone that stops answering is covered by the host's from the next step, and it takes its member back when it returns.

Explanations only the first time an athlete does an exercise (device memory of explained ids), and always on demand with the «i».

## 3. Data

| Table | What |
| --- | --- |
| `gym_settings` | one row per athlete (`GymSettings`) |
| `exercise_logs` | one row per exercise and session (`ExerciseLog`) |
| `gym_live` | a joint session: host, status `lobby \| live \| done \| cancelled`, `plan`, `state`, `version`, `same_room` |
| `gym_live_members` | who is invited or in: status `invited \| joined \| declined \| left`, `card`, `seen_at`, `phone`, `joined_at` (order of the plan: host, then who came in first) |

Only accepted friends can be invited, and only an accepted invitation (`joined`) shares the **card**: name, coach look and body, tone, goal, level,
figure, excluded exercise ids and starting weights. RLS: only members read a session. Writes go through RPCs; `state` changes by compare-and-set on `version`.
A guest without the app is only in the plan (`guest:<n>`), nothing of theirs is stored.

Repository: `getGymSettings`, `saveGymSettings`, `listExerciseLogs`, `saveExerciseLogs`, `createLive`, `getLive`, `listMyLives`, `joinLive`, `leaveLive`,
`putLive(id, version, patch)` (throws `conflict`), `beatLive(id, phone)` → server clock, `finishLive`, `subscribeLive(id, onChange)`.

## 4. Screens (`src/app/gym`, `src/features/gym`)

| Route | What |
| --- | --- |
| `/gym` | hub: make a table (goal, place, minutes), today's or a planned session, invitations, muscles worked this week, exercises |
| `/gym/table` | the table: drawings, sets × reps, weight; change an exercise; «Lista», «Con mi coach», «Con alguien» |
| `/gym/session` | full screen, the only one that rotates. List or personal coach |
| `/gym/live/[id]` | the waiting room of a joint session |
| `/gym/exercises`, `/gym/exercise/[id]` | library; drawing, how to do it, muscles, my weights |
| `/settings/gym` | goal, place, equipment, figure, weights, tone |

Entry points: a strength or mobility session («Empezar»), Plan › «+», Progreso, Tú.

**How they connect.** `/gym/table?workoutId=<id>` opens the table of a session of the plan (`tableForWorkout`); `/gym/table?goal=&place=&minutes=` a new one.
Starting alone: the table is written in the steps of its workout (created today when there is none; without coverage it starts anyway with `workoutId: null`),
`prepareSession(...)` (`features/gym/currentSession.ts`) and `/gym/session`. With somebody: `/gym/live/new?workoutId=&minutes=&place=` (who, same room or not) creates the live and
replaces itself with `/gym/live/<id>`; when the host starts, every phone goes to `/gym/session?live=<id>`.
A session left halfway shows «Seguir» on the hub, alone or with others: the phone keeps its copy until the results are saved, whatever the server says.
Joining adds one to `version`, so a host who starts at that moment reads again and counts them in. A host who leaves or creates another session turns one that had
started into `done`, never `cancelled`: the others go on and save on their own. Without coverage the end of a joint session waits in the queue whole (`gym_finish`).
Wherever minutes are shown for relaxing mode or several people they come from `planMinutes`. The athlete's `level` and tone come from the profile (`toneFor`).

**Personal coach.** Night blue (`#101825`), white text. The coach in the centre, from top to bottom; when there is something to show (the
exercise, the countdown, the weights) it moves to the left (landscape) or up (portrait) and that takes the rest. While the athlete works, the
coach does the exercise too. Time: big countdown, spoken at half, at 10 and from 5 to 1. Reps: «Hecha», a tap anywhere on the big area, or saying «hecha» with the
microphone on (only recognised on the phone: one that cannot do it keeps the button). Rest: countdown, what comes next and the weight to write down, already filled in. «Solo escuchar»: dark screen, one big button.
Buttons: pause, back, skip, mute, listen only, leave.

**Relaxing mode** (mobility): water, rain or soft music on a loop, the coach slower and lower, longer pauses, and at the end a guided meditation is offered.

**Muscles**: a man's or a woman's body, front and back, with the primary and secondary muscles of the session or week highlighted.

**Health first.** `useTableInput().restriction` is today's, from `domain/restrictions.ts`. Told to rest (cardiac signs, fever, severe injury): no table and no
session, alone or with anybody, only the note and a way to save what was left halfway. Coming back from an illness: light tables whatever the goal. Any other
injury: its exercises are out and the note goes above the table; a sore back, or one without a known area, gives a light table too.

## 5. Checks

`npm run test:all`. Drawings: `node scripts/gym/sheet.mjs <out.png> [filter…]` renders every key image: look at it after touching a pose.
