/**
 * Builds the user-side messages for the coach call: mode instruction, the
 * dossier in text (coach/dossier.ts) with the dates the message mentions
 * already resolved, plus the optional triggering imprevisto, friends' masked
 * weeks, weather and Garmin blocks (only when the topic needs them), the chat
 * history (workout UUIDs shown as short ids) and the athlete's message. In chat,
 * a message that asks to change the plan makes concrete changes mandatory.
 * Always ends with a user turn (no assistant prefill).
 */
import { addDays } from '../dates.ts';
import { dayLabel } from '../planning/agenda.ts';
import type { PlanningContext } from '../planning/context.ts';
import { WIND_RULES } from '../planning/domain/weather.ts';
import type { CoachMode, CoachRequest, Workout } from '../types.ts';
import { buildDossier } from './dossier.ts';
import { mentionsNextWeek, wantsPlanChange, wantsWeekAdjusted } from './intent.ts';
import type { ClaudeMessage } from './ports.ts';
import { shortenUuids, shortIdsFor } from './short-ids.ts';
import type { ShortIds } from './short-ids.ts';
import { friendsBlock } from './friends-block.ts';
import type { FriendWeek } from './friends-block.ts';
import { topicsOf } from './topics.ts';
import type { CoachTopic } from './topics.ts';
import { resolveDates } from './when.ts';
import type { MentionedDate } from './when.ts';

export type { FriendWeek };

const MODE_TASK: Record<CoachMode, (weekStart: string) => string> = {
  plan_week: (w) =>
    `Modo plan_week. Planifica la semana del ${w} al ${addDays(w, 6)}: propone las sesiones que faltan (op add), cada una con steps y su prescripción (objective, keys, success, planB) con las cifras de las zonas de la ficha, cuadrando con el objetivo de minutos de SEMANA y respetando lo ya planificado, la disponibilidad, las ocupaciones y las quedadas. En reply, di qué tipo de semana es y por qué.`,
  replan: (w) =>
    `Modo replan. Replanifica lo que queda de la semana del ${w} (y la siguiente si hace falta) con los cambios mínimos para absorber la situación descrita; las sesiones nuevas o cambiadas llevan su prescripción completa.`,
  chat: (w) =>
    `Modo chat sobre la semana del ${w} (y la siguiente). Responde a lo que dice el atleta. Si te pide cambiar su plan, propón los cambios concretos en changes; si solo pregunta, changes vacío salvo que la seguridad lo exija. Usa week_plans si pide planificar varias semanas por encima.`,
};

/** Chat turn that asks to change the plan: changes are mandatory and must use the agenda ids. */
const CHANGE_TASK =
  'El atleta pide cambiar su plan: DEBES devolver en changes los cambios concretos que lo resuelven (move, update, delete o add), usando los ids cortos de la AGENDA (w1, w2…) y fechas dentro de la ventana, de hoy en adelante. Si de verdad no se puede hacer sin romper sus reglas, changes vacío y explica en reply qué no se puede y por qué, con una alternativa. Nunca digas en reply que ya has cambiado algo: es una propuesta que el atleta acepta.';

const COMPOUND_TASK =
  'Es una petición con varias partes: hazlas todas en changes y mira cómo queda SEMANA tras ellas; si ya cuadra con el objetivo, dilo con la cifra en reply y no inventes más cambios.';

export interface CoachMessageExtras {
  lifeEvent?: Record<string, unknown> | null;
  friends?: FriendWeek[];
  /** Short ids of the context's workouts (computed from the context when missing). */
  ids?: ShortIds;
  /** The coming week's weather in the athlete's city (`weather/prompt.ts`), when they set one. */
  weather?: Record<string, unknown> | null;
  /** When Garmin last synced (`garmin.ts` › garminPromptView); null without a Garmin connection. */
  garmin?: Record<string, unknown> | null;
  /** What the message is about (computed from the message when missing). */
  topics?: ReadonlySet<CoachTopic>;
  /** Dates the message names, resolved (computed from the message when missing). */
  mentioned?: readonly MentionedDate[];
  /** Facts and orders code worked out for this message (ambiguity, illness, past dates, undo): appended to the task. */
  directives?: readonly string[];
  /** Planned + done sessions of the window: the SEMANA line subtracts the run cap with them. */
  workouts?: readonly Workout[];
}

function garminBlock(garmin: Record<string, unknown> | null | undefined): string {
  if (!garmin) return '';
  return `\n\nGarmin (lastSync = última vez que la app trajo sus datos de Garmin, en su hora local; refreshedNow = se acaba de sincronizar antes de contestarte; lastAttemptFailed = el último intento de sincronizar falló; keyExpired = su clave de Garmin caducó):\n${JSON.stringify(garmin)}`;
}

function weatherBlock(weather: Record<string, unknown> | null | undefined): string {
  if (!weather) return '';
  return `\n\nEl tiempo en su ciudad (MET Norway; dryGaps = tramos secos de al menos 1 h 30 entre las 07:00 y las 22:00; windMaxKmh = viento medio máximo y gustMaxKmh = rachas, en km/h; strongWindHours = horas con viento fuerte para la bici, ≥ ${WIND_RULES.bike.strongKmh} km/h o rachas ≥ ${WIND_RULES.bike.strongGustKmh}: para correr molesta pero solo es un problema desde ${WIND_RULES.run.strongKmh} km/h o rachas de ${WIND_RULES.run.strongGustKmh}; approx = previsión por bloques de 6 h, menos precisa):\n${JSON.stringify(weather)}`;
}

/** «Tu contexto» › «¿Algo más que deba saber?»: listen, remember, ask; never touch the plan. */
export const CONTEXT_TASK =
  'Modo chat de «Tu contexto»: el atleta te cuenta cosas de su vida para que le conozcas (deporte, estudios o trabajo, hábitos, ' +
  'familia, lesiones…). No propongas cambios: changes [], life_event null, quedada null y week_plans null. Guarda en memory de 0 a 3 hechos ' +
  'duraderos que sirvan para entrenar mejor (sin repetir lo que ya está en las notas ni en su contexto). En reply, 1-3 frases: ' +
  'agradece lo concreto, di en una frase cómo lo tendrás en cuenta en el plan y, si te falta algo importante, hazle una sola pregunta.';

function taskText(request: CoachRequest): string {
  if (request.topic === 'context') return CONTEXT_TASK;
  const base = MODE_TASK[request.mode](request.weekStart);
  if (request.mode !== 'chat') return base;
  const nextWeek = mentionsNextWeek(request.message)
    ? ` Habla de la semana que viene: del ${addDays(request.weekStart, 7)} al ${addDays(request.weekStart, 13)}.`
    : '';
  const change = wantsPlanChange(request.message) ? ` ${CHANGE_TASK}${wantsWeekAdjusted(request.message) ? ` ${COMPOUND_TASK}` : ''}` : '';
  return `${base}${nextWeek}${change}`;
}

function finalText(request: CoachRequest): string {
  const message = request.message?.trim();
  if (!message) return 'Sin mensaje adicional del atleta: aplica el modo indicado.';
  return request.channel === 'voice'
    ? `Mensaje del atleta (dictado por voz: transcripción automática, puede tener errores de reconocimiento): ${message}`
    : `Mensaje del atleta: ${message}`;
}

export function buildCoachMessages(request: CoachRequest, context: PlanningContext, extras: CoachMessageExtras): ClaudeMessage[] {
  const ids = extras.ids ?? shortIdsFor(context);
  const topics = extras.topics ?? topicsOf(request.message, context);
  const mentioned = extras.mentioned ?? resolveDates(request.message, context.today);
  const contextOnly = request.topic === 'context';
  const planning = request.mode !== 'chat';
  const dossier = buildDossier({ context, ids, mentioned, topics, mode: request.mode, contextOnly, workouts: extras.workouts, history: request.history });
  const parts = [
    taskText(request),
    ...(extras.directives ?? []).map((d) => `\n${d}`),
    extras.lifeEvent ? `\n\nImprevisto que motiva el cambio:\n${JSON.stringify(extras.lifeEvent)}` : '',
    `\n\nFicha del atleta:\n${dossier}`,
    friendsBlock(extras.friends ?? [], dayLabel),
    planning || topics.has('weather') ? weatherBlock(extras.weather) : '',
    garminBlock(extras.garmin),
  ];
  const contextMessage: ClaudeMessage = { role: 'user', content: parts.join('') };
  const history = (request.history ?? []).map((m) => ({ role: m.role, content: shortenUuids(m.content, ids) }));
  return [contextMessage, ...history, { role: 'user', content: finalText(request) }];
}
