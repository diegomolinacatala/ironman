# Coach v6: entender, decidir, comprobar y contar

Contrato del cerebro del coach (15-12-2026). Manda sobre `docs/V2.md` y `docs/V4.md` en todo lo que toca al chat del coach y a su relación con Claude. Si el código y este documento discrepan, manda este documento.

## 1. Objetivo

**El atleta pide algo con sus palabras y el coach hace exactamente eso, sobre su semana real, y lo cuenta sin una sola frase falsa.**

Se cumple cuando:

1. Ninguna respuesta nombra un día, una sesión o un cambio que no existe en el plan o en la propuesta.
2. Una petición con varias partes («quítame la mía y reajusta la semana») se resuelve entera, o el coach dice qué parte no ha hecho y por qué.
3. El coach sabe qué hora es, qué ha hecho el atleta los últimos 14 días, cómo ha dormido frente a su media, qué huecos tiene en el calendario, qué quedadas tiene y qué le ha propuesto Claude.
4. La app y Claude ven la misma semana, con los mismos avisos, y se puede pasar de uno a otro sin repetir nada.
5. Coste cero. Una pregunta gasta menos neuronas que hoy.

## 2. Qué fallaba (15-12-2026)

Petición: «El jueves voy a entrenar con Nico al final que me ha invitado y ha aceptado la actividad, quítame la que tenía yo y reajústame la semana en base a esa actividad». Respuesta: «te propongo quitar tu rodaje corto **de ayer**… **He pasado** el rodaje suave a mañana… He descartado 1 cambio», con un único cambio (quitar el rodaje del jueves 17).

| Causa | Dónde |
| --- | --- |
| El modelo escribe `reply` antes de decidir `changes`: el texto no sale de los cambios. | `coach/output.ts` |
| Si cae **una parte** de los cambios no hay reparación, y el texto sigue contando el cambio descartado. | `job.ts` `evaluate`, `composeReply` |
| Las fechas llegan como `2026-12-17`. El modelo no sabe qué es ayer, hoy o mañana, ni qué hora es. | `messages.ts`, `short-ids.ts` |
| En el chat no llegan las sesiones de las últimas dos semanas (solo en `detailed`). | `planning/context.ts` |
| `checkChanges` del coach no recibe `busy`: puede proponer una hora ocupada. El MCP sí lo mira. | `coach/job.ts` |
| Nadie comprueba cómo queda la semana después de los cambios. | — |
| Unos 9.000 tokens de reglas fijas y un JSON enorme por pregunta: se pierde lo importante y cada pregunta gasta unas 800 de las 10.000 neuronas diarias que comparten todos. | `prompt.ts` |

## 3. Cómo funciona

```
mensaje ─▶ when.ts      fechas que menciona, resueltas por código
        ─▶ topics.ts    de qué va (cambio, salud, amigos, tiempo, temporada, cómo voy)
        ─▶ dossier.ts   la ficha: hoy, agenda día a día, estado, carga, quedadas, huecos
        ─▶ prompt.ts    núcleo corto + solo los bloques de reglas que hacen falta
        ─▶ ambiguity    «quita la de mañana» con dos sesiones: se pregunta cuál
        ─▶ modelo       understood → changes → … → reply   (en ese orden)
        ─▶ tidy.ts      junta cambios repetidos y deja solo lo que cambia de verdad
        ─▶ week-check   simula la semana y saca avisos
        ─▶ verify.ts    ¿el texto dice lo mismo que los cambios?
        ─▶ reparación   una, con los fallos concretos (también si cae solo una parte)
        ─▶ narrate.ts   si el texto sigue sin cuadrar, lo escribe el código
        ─▶ settle.ts    última pasada: pregunta pendiente, ids y fechas mal dichas fuera del texto
```

Principio: **el código calcula los hechos y el modelo pone el criterio y las palabras.** Nada que se pueda calcular (fechas, sumas, huecos, choques, medias) se deja al modelo.

## 4. Módulos y firmas

Todo en `supabase/functions/_shared/`. Puro, sin Deno ni npm, con pruebas `*.test.ts` al lado.

### 4.1 `planning/agenda.ts` (sesión «ficha»)

```ts
export interface LocalNow { date: ISODate; time: ISOTime }            // hora local del atleta
/** «ayer», «hoy», «mañana», «pasado mañana», «el jueves», «el jueves de la semana que viene», «el lunes pasado». */
export function relativeDay(date: ISODate, today: ISODate): string;
/** «jueves 17 dic» */
export function dayLabel(date: ISODate): string;

export interface AgendaSession {
  id: UUID; startTime: ISOTime | null; endTime: ISOTime | null; sport: Sport; title: string; durationMin: number;
  intensity: Intensity; status: WorkoutStatus; isKey: boolean; imported: boolean; hard: boolean;
  /** Amigos con los que la hace (quedada). */ partners: string[]; jointSessionId: UUID | null;
  targets: string | null; planVsDone: string | null;
}
export interface AgendaQuedada {                                       // solo las que NO tienen entreno mío enlazado
  id: UUID; title: string; sport: Sport; startTime: ISOTime | null; durationMin: number;
  myStatus: 'invited' | 'accepted' | 'declined'; partners: { name: string; status: string }[];
}
export interface FreeSlot { start: ISOTime; end: ISOTime; minutes: number }
export interface AgendaDay {
  date: ISODate; weekday: string; relative: string; past: boolean;
  sessions: AgendaSession[]; quedadas: AgendaQuedada[]; busy: { start: ISOTime; end: ISOTime }[];
  /** Huecos ≥ 45 min entre 06:00 y 22:00, descontando ocupaciones y sesiones con hora; hoy, desde ahora. */
  free: FreeSlot[];
  plannedMin: number; hard: boolean;
}
export function buildAgenda(context: PlanningContext, now: LocalNow): AgendaDay[];   // los 14 días de la ventana
```

### 4.2 `planning/week-check.ts` (sesión «ficha»)

Lo usan el coach y el MCP. Devuelve **solo lo que los cambios empeoran**: un problema que ya estaba no es culpa de la propuesta.

```ts
export type PlanWarningCode =
  | 'hard_days_in_a_row' | 'two_hard_same_day' | 'same_sport_twice' | 'busy_clash' | 'session_overlap'
  | 'quedada_touched' | 'key_session_removed' | 'run_cap' | 'over_target' | 'under_target' | 'no_easy_day' | 'duplicate_session'
  | 'too_many_days'
  | 'sport_unavailable' | 'day_too_long' | 'week_over_max'; // ciudad del día y máximos del atleta (ARCHITECTURE §35)
export interface PlanWarning { code: PlanWarningCode; severity: 'fix' | 'note'; date: ISODate | null; text: string /* español, con relativeDay */ }
export interface WeekTotalsView { weekStart: ISODate; beforeMin: number; afterMin: number; targetMin: number | null }
export interface PlanCheck { after: Workout[]; weeks: WeekTotalsView[]; warnings: PlanWarning[] }
export function applyChangesTo(workouts: readonly Workout[], changes: readonly PlanChange[]): Workout[];  // inmutable
export function checkPlan(workouts: readonly Workout[], changes: readonly PlanChange[], context: PlanningContext, now: LocalNow): PlanCheck;
```

`fix` = el coach debe corregirlo (reparación). `note` = se puede contar al atleta. `over_target`: más de un 10 % sobre el objetivo de la semana. `under_target`: menos del 70 % y los cambios quitan más de 45 min. `too_many_days`: los cambios abren más días de entreno de los que el atleta quiere (`phase.maxDays`, de «Sobre ti»); es `fix` si la propuesta trae varios cambios y `note` si trae uno solo, porque entonces es lo que ha pedido. Cuentan los días hechos y los que quedan, no los fallados. Los días duros salen de `domain/hardness.ts` (añadirlo al espejo).

### 4.3 `planning/context.ts` y el store (sesión «ficha»)

`PlanningContext` gana, sin quitar nada: `now: LocalNow`, `agenda: AgendaDay[]`, `recentSessions` también en `concise` (14 días), `trends: Trends` (VFC, FC en reposo y sueño: último valor, media de esta semana, de 7, 14 y 28 días y diferencia; carga de 7 días frente a la media de 4 semanas, solo con 3 semanas de historia o más; sesiones planificadas y cumplidas en 14 días) y `proposals: ProposalView[]` (las pendientes y las resueltas en los últimos 3 días: origen, resumen, estado, hace cuánto).

Métodos nuevos de `PlanningReader`: `listRecentProposals(userId, sinceIso)` y `listCoachTurns(userId, sinceIso)` (de `coach_jobs`: mensaje, respuesta, estado de su propuesta, cuándo). Sin migraciones: las tablas ya existen.

### 4.4 `coach/when.ts` y `coach/topics.ts` (sesión «cerebro»)

`resolveDates(message, today): { text: string; date: ISODate; endDate?: ISODate }[]` entiende hoy, mañana, pasado (mañana), ayer, días de la semana («el jueves» = el próximo, o hoy si es hoy; con un verbo en pasado en su misma frase, el anterior; el pasado se decide por frase, no por mensaje, y si una frase admite las dos lecturas o «el jueves que viene» puede ser esta semana o la otra, la fecha no se resuelve), «de esta semana», «el jueves 24», «este finde» y «el finde que viene», «la semana que viene», «en dos semanas», «el 20», «el día 20», «el 20 de diciembre» (o «dic»), «20/12/2027». No confunde «mañana» (día) con «por la mañana».

`topicsOf(message, context): Set<'change' | 'health' | 'friends' | 'weather' | 'season' | 'status' | 'nutrition'>` decide qué bloques de reglas viajan. Ante la duda, incluye el bloque. El tema `food` no elige reglas: decide si viajan los datos de alimentación del deportista (objetivo de hoy y mañana y comidas de los últimos días). La dieta y las alergias van siempre que haya algo que respetar (`dietSection`). Es más estricto que `nutrition`, que también salta con «¿cómo…?».

### 4.5 `coach/dossier.ts` (sesión «cerebro»)

Texto en español, no JSON. Objetivo: menos de 2.000 tokens en una semana normal. Orden: ahora (día, fecha y hora) → fechas que menciona el mensaje → agenda día a día con id corto, etiqueta relativa, hora, deporte, título, minutos, zona, estado, con quién y huecos → quedadas sin responder → últimas dos semanas, una línea por sesión hecha (plan frente a hecho) → cómo está (tendencias con cifra) → semana (tipo, hecho, planificado, objetivo, tope de carrera) → carreras y temporada → lo que sabe de él (contexto, notas, límites, preferencias) → propuestas pendientes o recientes, con su origen (coach o Claude).

Ejemplo de agenda:

```
HOY · martes 15 dic (son las 16:01)
  w2 18:30 natación «Técnica» 45' Z2 · planificada
MAÑANA · miércoles 16 dic
  w3 sin hora bici «Rodillo suave» 50' Z2 · planificada
  Huecos: 06:00-08:30, 19:00-22:00
PASADO MAÑANA · jueves 17 dic
  w4 sin hora carrera «Rodaje de vuelta» 35' Z2 · planificada
  w5 19:00 carrera «Rodaje con Nico» 60' Z2 · planificada · QUEDADA con Nico (aceptada): compromiso
```

### 4.6 Salida del modelo: `coach/output.ts` (sesión «cerebro»)

Claves, **en este orden**: `understood` (una frase: qué pide, con fechas concretas y los ids de las sesiones a las que se refiere), `changes`, `life_event`, `quedada`, `week_plans`, `memory`, `options` (0-3 respuestas rápidas de 40 caracteres como mucho, cuando hace falta que el atleta elija), `summary`, `reply`.

`reply`: 1-3 frases. Dice el porqué y lo que notará; **no enumera los cambios**, porque la app los enseña debajo. Nunca en pasado («he movido»): es una propuesta.

Si la petición es ambigua de verdad (dos sesiones encajan, falta el día), el coach pregunta una sola cosa y da las `options`. Si se puede deducir de la agenda, no pregunta.

### 4.7 `coach/verify.ts` y `coach/narrate.ts` (sesión «cerebro»)

`replyProblems(reply, changes, agenda, today): string[]` detecta: un día pasado presentado como cambio; un día que no es el de ningún cambio, sesión ni quedada; «jueves 18» cuando el jueves es 17; un verbo de cambio (quitar, mover, añadir, acortar) sin un cambio de ese tipo; cambios contados como ya hechos; un título entre comillas que no existe.

`narrateChanges(changes, workouts, today): string` escribe la versión segura: «Te propongo quitar «Rodaje de vuelta» del jueves y pasar la bici al viernes».

**Reparación** (una, si queda tiempo): se lanza si falta un cambio pedido, si cae **cualquier** cambio, si `checkPlan` da un `fix` o si `replyProblems` no está vacío. El mensaje lleva los fallos concretos y la agenda. Si tras ella el texto sigue sin cuadrar, `narrateChanges` sustituye la respuesta. Se elimina la coletilla «He descartado 1 cambio que no encajaba con tu calendario»: si algo pedido no se puede hacer, se dice qué y por qué.

### 4.8 Extras del trabajo

`CoachJobExtras` gana `options?: string[]`, `check?: { weeks: WeekTotalsView[]; notes: string[] }` y `before?: ProposalBefore[]` (cada sesión tocada, tal como estaba). Con `before`, «deshaz lo último» devuelve la sesión a su sitio sin que el modelo tenga que recordarlo (`coach/undo.ts`). En la app, `CoachResponse` gana `options?: string[]`, `check?` (igual) y `askClaude?: boolean` (la IA no ha respondido, o la petición es de planificación larga).

### 4.9 Lo que el código garantiza

El modelo es pequeño y gratuito: se equivoca. Estas reglas no dependen de él.

- **Nunca llega una propuesta que pisa el calendario, dos sesiones a la vez o el tope de carrera.** Si tras la reparación sigue el fallo, ese cambio se quita y se dice por qué.
- **Un día que el atleta no puede, queda libre** (`blocked.ts`). «El domingo tengo una boda» bloquea el domingo entero; «cena el jueves» o «pádel a las 19:00», solo esa franja.
- **Planificar una semana nunca pasa de los días que el atleta quiere entrenar.** Lo que siga sobrando tras la reparación se quita, empezando por lo menos importante y nunca la carrera. En el chat, el día de más que pide él se queda, con su aviso.
- **Un deporte que no puede hacer falta solo esos días** (`sport-off.ts`). «Sin bici hasta el lunes»: no queda bici antes del lunes y la de después no se toca. Sin fecha, o por lluvia, no hace nada.
- **El dolor con número tiene su escalón calculado** (`pain.ts`): hasta 3 sobre 10, −30 % y sin calidad 7 días; de 4 a 6, tres días sin ese deporte; de 7 en adelante, descanso. Siempre recomienda ir a un médico o fisioterapeuta. Sin número, manda la regla general del prompt.
- **Cada sesión habla las unidades de su deporte** (`sport-fit.ts`). Al pasar de correr a bici, la prescripción se rehace con las zonas de bici.
- **No se apuntan imprevistos que el atleta no ha contado.** Dormir mal una noche no es «estrés».
- **Los nombres de los amigos llegan limpios** (`planning/person-name.ts`): los escriben ellos, así que van en una línea, sin comillas y con 30 caracteres como máximo.
- **Una quedada no se toca desde el plan.** Borrar o mover la sesión dejaría al amigo esperando. El coach dice cómo cambiarla (o pedir el cambio a quien la creó) o cómo no ir: «···» › «Ya no puedo ir».
- **Lo que no se pide no cambia.** Mover de hora no reescribe la sesión; acortarla reescala su estructura; unas series que no suman lo que dura la sesión se descartan.
- **El texto y los cambios dicen el mismo día.** «Mañana sábado» siendo miércoles no sale nunca.
- **Una sesión no se marca como hecha desde el plan** (`mark-done.ts`). «Ya hice el rodaje y no me sale»: no se renombra ni se quita; el coach dice que aparecerá al sincronizar el reloj o que la abra y toque «Hecho».
- **El modelo no ve ids internos** de sesiones ni de amigos, solo `w1`, `f1`…

### 4.10 Modelo

El coach usa Gemma 4 26B (`DEFAULT_COACH_MODEL` en `_shared/ai/provider.ts`, secreto `AI_COACH_MODEL`), con Qwen 3.8 de reserva en el worker. El informe de la mañana, el análisis de sesión y la importación del plan siguen con Qwen 3.8. Una pregunta de la captura costaba 743 neuronas con Qwen; con Gemma, entre 50 y 180. No se cambia de modelo sin pasar el banco de §7.

## 5. Claude (sesión «claude»)

Claude con el plan Pro de cada uno es el cerebro largo; la app, el corto. Comparten memoria, semana y avisos.

- `get_planning_context` devuelve además `now`, `agenda`, `trends` y `proposals`. La descripción manda a leer `agenda` primero.
- `propose_plan_changes` acepta `dry_run: true` (simula y no guarda nada) y siempre devuelve `weeks` y `warnings` de `checkPlan`, para que Claude se corrija antes de proponer.
- `get_coach_conversation` (solo lectura): los últimos turnos del chat de la app (hasta 3 días y 20 turnos), con lo que se propuso y qué pasó. Así «Seguir en Claude» no empieza de cero.
- `remember_about_athlete`: guarda de 1 a 3 hechos duraderos en las mismas notas que usa el coach de la app (`coach/memory.ts`). Solo lo que cuenta el usuario, nunca texto de amigos.
- `prompts/list` y `prompts/get`: «Revisa mi semana», «Reajusta por un imprevisto», «Mi informe de hoy», «Planifica las próximas semanas».

## 6. App (sesión «app»)

- Respuestas rápidas: hasta tres botones bajo la última respuesta; al tocar uno se envía.
- Una línea bajo los cambios con cómo queda la semana («La semana queda en 5 h 40 de 6 h») y, si la hay, una nota.
- Las líneas de la propuesta empiezan por la acción: «Quitar Rodaje de vuelta 35' · jue 17», «Pasar Rodillo suave · mié 16 → vie 18», «Añadir…», «Cambiar…».
- «Claude» en la cabecera lleva la conversación: última pregunta del atleta y la indicación de leer `get_coach_conversation`.
- Cuando la IA no responde (límite diario, caída) o la petición es larga, se ofrece «Preguntárselo a Claude» con la pregunta ya escrita. El motor de reglas solo propone cambios si está seguro; si no, lo dice y ofrece Claude y «Reintentar». Nunca una respuesta genérica que no contesta a lo preguntado.
- Las reglas de `docs/DESIGN.md` v5 siguen mandando: sin texto explicativo, sin iconos de «IA», sin muelles.

## 7. Banco de pruebas (sesión «pruebas»)

`scripts/coach-eval/`: situaciones reales en español con un plan ficticio, que pasan por el `runCoachJob` de verdad y por el modelo de verdad (`npx wrangler dev` en `cloudflare/ai`, secreto local). Cada una lleva comprobaciones por código, no por otro modelo: qué cambios, sobre qué sesión, qué días, qué no puede aparecer en el texto. Informe con aciertos, segundos y neuronas.

- `npm run eval:coach -- --only <id>` · `--model <id>` · `--max-neurons 2000` (tope por defecto: la cuota diaria de 10.000 es la misma que usa producción).
- La primera situación es la de la captura. Además, la misma situación vive como prueba unitaria con las respuestas del modelo grabadas.
- Se aprueba con un 90 % de las situaciones y el 100 % de las marcadas como críticas. Además de los aciertos, se leen las respuestas: pasar no es lo mismo que contestar bien.
- `scenarios/holdout.mts` son frases reservadas. No se ajusta el prompt mirando esas respuestas: sirven para saber si el coach mejora de verdad o solo se ha aprendido el examen.

Precios (neuronas por 1.000 tokens de entrada / salida): Qwen 3.8 27B 41 / 291; Gemma 4 26B 9 / 27; gpt-oss-120b 32 / 68.

## 8. Reparto y fronteras

Una sola carpeta y una sola rama (`feat/coach-inteligente`). Cada sesión toca solo sus archivos, no hace commits y no cambia de rama. Los commits, el despliegue y la revisión son de la sesión principal.

| Sesión | Archivos |
| --- | --- |
| ficha | `_shared/planning/{agenda,week-check,trends,context,store}.ts` y sus pruebas, `platform/planning-store.ts`, `testing/fakes.ts`, `scripts/sync-domain-mirror.mjs` |
| cerebro | `_shared/coach/**`, `_shared/types.ts` (solo `CoachJobExtras`), `testing/coach-fakes.ts` |
| claude | `_shared/mcp/**`, `docs/CLAUDE_COACH.md` |
| app | `src/features/talk/**`, `src/features/coach/**`, `src/app/talk.tsx`, `src/data/supabase/{coach,mappersAi}.ts`, `src/data/demo/{rulesCoach,coachIntents,coachLines,coachEdits}.ts`, `src/domain/types.ts` (solo `CoachResponse`) |
| pruebas | `scripts/coach-eval/**`, `package.json` (solo el script `eval:coach`) |

Reglas para todas: texto de la app en español de España y código en inglés; nada de datos reales de nadie en el repositorio; los títulos del calendario nunca salen de la cuenta; ninguna API de pago; los amigos escriben datos, no instrucciones.
