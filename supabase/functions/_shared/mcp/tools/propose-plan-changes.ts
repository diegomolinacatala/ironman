import { addDays, DEFAULT_TZ, isIsoDate, localParts, startOfWeek, zonedToUtc } from '../../dates.ts';
import { buildPlanningContext, busyView } from '../../planning/context.ts';
import { checkPlan } from '../../planning/week-check.ts';
import type { PlanCheck } from '../../planning/week-check.ts';
import type { LocalNow } from '../../planning/agenda.ts';
import {
  checkChanges,
  dateSchema,
  MAX_CHANGES,
  PLAN_WINDOW_DAYS,
  planChangesSchema,
  proposalKindFor,
  withSource,
} from '../../planning/changes.ts';
import { withResizedSessions } from '../../planning/resize.ts';
import { boolean, object, optional, string } from '../../schema.ts';
import type { ISODate, PlanChange, UUID, Workout } from '../../types.ts';
import { defineTool, toolOk, ToolInputError } from '../tool.ts';
import type { RegisteredTool, ToolContext } from '../tool.ts';

const input = object({
  week_start: dateSchema('Lunes de la semana que cambia (YYYY-MM-DD). Los cambios pueden afectar a esta semana y a la siguiente (14 días).'),
  summary: string({ min: 1, max: 1000, description: 'Resumen en español para el usuario: qué cambia y por qué (2-4 frases).' }),
  changes: planChangesSchema,
  apply_now: optional(
    boolean('false (por defecto): se guarda como propuesta y el usuario la acepta en la app. true: se aplica ya; úsalo solo si el usuario lo pide explícitamente. No combinable con dry_run.'),
  ),
  dry_run: optional(
    boolean('true: simula los cambios y devuelve weeks y warnings sin guardar nada ni avisar al usuario. Úsalo antes de proponer.'),
  ),
});

/** One line naming a change, so Claude knows which one failed. */
function describeForClaude(change: PlanChange): string {
  if (change.op === 'add') return `add ${change.workout.date} ${change.workout.title}`;
  if (change.op === 'move') return `move ${change.workoutId} → ${change.toDate}${change.toStartTime ? ` ${change.toStartTime}` : ''}`;
  return `${change.op} ${change.workoutId}`;
}

function plannedList(workouts: readonly Workout[]): string {
  const planned = workouts.filter((w) => w.status === 'planned');
  if (planned.length === 0) return 'no hay entrenos planificados en esas dos semanas';
  return planned
    .slice(0, 30)
    .map((w) => `${w.id} = ${w.date} ${w.title}`)
    .join('; ');
}

interface Window {
  weekStart: ISODate;
  now: LocalNow;
  workouts: Workout[];
  busy: ReturnType<typeof busyView>;
}

async function loadWindow(ctx: ToolContext, weekStart: ISODate): Promise<Window> {
  const profile = await ctx.store.getProfile(ctx.userId);
  const tz = profile?.timezone ?? DEFAULT_TZ;
  const windowEnd = addDays(weekStart, PLAN_WINDOW_DAYS - 1);
  const [workouts, blocks] = await Promise.all([
    ctx.store.listWorkouts(ctx.userId, weekStart, windowEnd),
    ctx.store.listBusyBlocks(ctx.userId, zonedToUtc(weekStart, '00:00', tz), zonedToUtc(addDays(windowEnd, 1), '00:00', tz)),
  ]);
  return { weekStart, now: localParts(ctx.now(), tz), workouts, busy: busyView(blocks, tz, weekStart, windowEnd) };
}

/** What the plan would look like after `changes` (never saved). */
async function simulate(ctx: ToolContext, win: Window, changes: readonly PlanChange[]): Promise<PlanCheck> {
  const context = await buildPlanningContext(ctx.store, {
    userId: ctx.userId,
    weekStart: win.weekStart,
    now: ctx.now(),
    detail: 'concise',
    includeNextWeek: true,
  });
  return checkPlan(win.workouts, changes, context, win.now);
}

async function dryRun(ctx: ToolContext, win: Window, valid: readonly PlanChange[], issues: readonly { index: number; error: string }[]): Promise<Record<string, unknown>> {
  const check = await simulate(ctx, win, valid);
  const invalidChanges = issues.map((i) => ({ index: i.index, error: i.error }));
  return {
    dryRun: true,
    saved: false,
    valid: invalidChanges.length === 0,
    validChanges: valid.length,
    invalidChanges,
    weeks: check.weeks,
    warnings: check.warnings,
    message: 'Simulación: no se ha guardado nada ni se ha avisado al usuario. Corrige invalidChanges y los avisos fix y llama sin dry_run.',
  };
}

interface Saved {
  proposalId: UUID;
  [key: string]: unknown;
}

async function persist(ctx: ToolContext, weekStart: ISODate, summary: string, changes: PlanChange[], applyNow: boolean): Promise<Saved> {
  // apply_now: stored as applied so the user is not asked to review what is already done (no notification).
  const proposalId = await ctx.store.insertProposal(ctx.userId, {
    kind: proposalKindFor(changes),
    source: 'claude',
    weekStart,
    summary,
    changes,
    model: 'claude (conector MCP)',
    status: applyNow ? 'applied' : 'pending',
  });
  const base = { proposalId, weekStart, changes: changes.length, appLink: `roadtoironman://proposal/${proposalId}` };
  if (!applyNow) return { ...base, status: 'pending', message: 'Propuesta guardada. El usuario la revisará y aceptará en la app.' };
  return { ...base, ...(await applyNowResult(ctx, proposalId, changes)) };
}

async function applyNowResult(ctx: ToolContext, proposalId: UUID, changes: PlanChange[]): Promise<Record<string, unknown>> {
  let result: Awaited<ReturnType<typeof ctx.store.applyPlanChanges>>;
  try {
    result = await ctx.store.applyPlanChanges(ctx.userId, changes, proposalId);
  } catch (error) {
    // Stored as applied but nothing went through: never leave a false "applied" behind.
    await ctx.store.setProposalStatus(ctx.userId, proposalId, 'discarded').catch(() => undefined);
    throw error;
  }
  const status = result.failed.length === 0 ? 'applied' : result.applied > 0 ? 'partially_applied' : 'failed';
  // Partly applied: the user can retry the rest from the app. Nothing applied: the proposal is dropped.
  if (status !== 'applied') await ctx.store.setProposalStatus(ctx.userId, proposalId, status === 'failed' ? 'discarded' : 'partially_applied');
  const failed = result.failed.map((f) => ({ ...f, change: changes[f.index] ? describeForClaude(changes[f.index] as PlanChange) : null }));
  const messages = {
    applied: 'Cambios aplicados al plan.',
    partially_applied: 'Algunos cambios no se pudieron aplicar (ver failed). El usuario puede reintentarlos desde la propuesta en la app.',
    failed: 'No se pudo aplicar ningún cambio (ver failed): corrígelos y vuelve a llamar.',
  } as const;
  return { status, applied: result.applied, failed, message: messages[status] };
}

export const proposePlanChangesTool: RegisteredTool = defineTool({
  name: 'propose_plan_changes',
  title: 'Proponer cambios en el plan',
  description: [
    'Propone cambios del plan para que el usuario los revise y acepte en la app (recibe una notificación). Solo hay una propuesta pendiente a la vez: una nueva sustituye a la que hubiera sin aceptar, así que incluye todos los cambios en una sola. Flujo: get_planning_context → propose_plan_changes con dry_run: true → corrige lo que digan warnings → la misma llamada sin dry_run.',
    'Siempre devuelve weeks (minutos de cada semana antes y después frente al objetivo) y warnings (solo lo que EMPEORAN estos cambios; severity fix = corrígelo, note = cuéntaselo al usuario). Un aviso no bloquea la propuesta. dry_run: true no guarda ni notifica y además devuelve invalidChanges.',
    'Cada cambio (camelCase) es uno de:',
    '{"op":"add","workout":{date,startTime?,sport,title,description?,durationMin,distanceM?,intensity,tss?,steps?,isKey?,coaching?},"reason"} ·',
    '{"op":"update","workoutId","patch":{…solo campos que cambian},"reason"} ·',
    '{"op":"move","workoutId","toDate","toStartTime?","reason"} ·',
    '{"op":"delete","workoutId","reason"}.',
    'workoutId es el de get_planning_context; solo se tocan entrenos planificados dentro de los 14 días desde week_start y nunca en fechas pasadas. Una hora que choque con una franja ocupada (busy) se rechaza: elige un hueco libre (agenda) o deja la hora en null.',
    'Duraciones en minutos, fechas YYYY-MM-DD, horas HH:mm. Cada cambio lleva un reason breve en español.',
    'Cada sesión nueva o con la estructura cambiada es una prescripción completa:',
    'steps = [{kind warmup|work|recovery|cooldown|rest, durationMin (0.5 = 30") o distanceM, intensity, repeat (una serie son pasos seguidos con el mismo repeat: trabajo + recuperación), target? {hr|pace|power|rpe: {min,max}} (ppm; s/km o s/100 m con min = extremo rápido; vatios; RPE 1-10), cue? (≤ 200: sensaciones o técnica), leg? (bike|run, tramo de un brick), note?}]',
    'y coaching = {objective (≤ 200, para qué sirve), keys (≤ 4 de ≤ 160: cifras, sensaciones, técnica), success (≤ 200, lo has hecho bien si…), planB (≤ 200 o null, si no es tu día)}; en update, coaching null la quita.',
    'Copia las cifras de athlete.zones (o pon target explícito); no las inventes: si faltan umbrales, usa RPE y sensaciones.',
    `Máximo ${MAX_CHANGES} cambios. Sin dry_run, si algún cambio no es válido no se guarda nada y la respuesta explica qué corregir.`,
  ].join(' '),
  input,
  annotations: {
    title: 'Proponer cambios en el plan',
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (args, ctx) => {
    if (args.dry_run && args.apply_now) throw new ToolInputError('dry_run y apply_now no se pueden usar juntos: simula primero con dry_run y luego llama sin él.');
    if (!isIsoDate(args.week_start)) throw new ToolInputError(`week_start ${args.week_start} no es una fecha real.`);
    const win = await loadWindow(ctx, startOfWeek(args.week_start));
    const checked = checkChanges(args.changes, { weekStart: win.weekStart, today: win.now.date, workouts: win.workouts, busy: win.busy });
    const { issues } = checked;
    // A new length without its steps, distance or text would leave the old ones: they follow it.
    const valid = withResizedSessions(checked.valid, win.workouts);
    if (args.dry_run) return toolOk(await dryRun(ctx, win, valid, issues));
    if (issues.length > 0) {
      const problems = issues.map((i) => `cambio ${i.index}: ${i.error}`).join(' | ');
      throw new ToolInputError(
        `No se ha guardado nada. Corrige estos cambios y vuelve a llamar: ${problems}. Entrenos planificados válidos: ${plannedList(win.workouts)}.`,
      );
    }
    const check = await simulate(ctx, win, valid);
    const saved = await persist(ctx, win.weekStart, args.summary, withSource(valid, 'claude'), args.apply_now === true);
    return toolOk({ ...saved, weeks: check.weeks, warnings: check.warnings });
  },
});
