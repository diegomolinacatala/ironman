/**
 * The repair message (docs/COACH.md §4.7): ONE re-prompt that lists every
 * concrete failure of the first answer (cut, invalid JSON, changes that fell —
 * all or only some —, a requested change that is missing, a week that got
 * worse, a reply that does not match) together with the agenda, and asks for the
 * whole answer again in the same key order.
 */
import { addDays } from '../dates.ts';
import { PLAN_WINDOW_DAYS } from '../planning/changes.ts';
import type { Attempt, Problem } from './attempt.ts';
import { agendaSection } from './dossier-agenda.ts';
import type { Prepared } from './prepare.ts';
import type { ClaudeMessage } from './ports.ts';
import { idLegend } from './short-ids.ts';

const PREVIOUS_ANSWER_MAX = 6000;

const KEY_ORDER = 'understood, changes, life_event, quedada, week_plans, memory, options, summary, reply';

const bullets = (items: readonly string[]): string => items.map((i) => `- ${i}`).join('\n');

function instructionFor(problem: Problem): string {
  switch (problem.kind) {
    case 'bad_json':
      return `Tu respuesta anterior no era un JSON válido con el formato pedido. Repítela SOLO con el objeto JSON (${KEY_ORDER}), sin texto alrededor.`;
    case 'cut':
      return 'Tu respuesta anterior se cortó por larga. Repite la respuesta completa pero más corta: reply de 1-3 frases, como mucho 8 cambios, prescription solo en las sesiones nuevas y con pocos pasos.';
    case 'dropped':
      return `Ninguno de tus cambios era válido: ${problem.details.join('; ')}.`;
    case 'partial':
      return `Parte de tus cambios no se pueden hacer y se descartan:\n${bullets(problem.details)}\nCorrígelos con ids y fechas válidos, o quítalos de changes y di en reply qué no se puede y por qué.`;
    case 'missing':
      return 'El atleta ha pedido un cambio en su plan y no has devuelto ninguno. Devuelve los cambios concretos en changes. Si de verdad no se puede, o falta un dato, deja changes vacío y explícalo en reply (con una sola pregunta y options si es ambiguo), sin decir que has cambiado nada.';
    case 'check':
      return `Con tus cambios la semana queda peor:\n${bullets(problem.details)}\nCorrígelo con el ajuste mínimo.`;
    case 'leak':
      return `Hay que limpiar tu respuesta:\n${bullets(problem.details)}`;
    case 'ambiguous':
      return problem.details.join(' ');
    case 'reply':
      return `Tu reply no cuadra con tus cambios:\n${bullets(problem.details)}\nEscríbelo de nuevo: 1-3 frases, «te propongo…», solo con lo que está en changes y con los días y títulos reales de la agenda.`;
  }
}

/** What the agenda says, so the repair works from facts (the legend of ids when there is no agenda). */
function factsFor(prep: Prepared): string {
  const { context, ids } = prep;
  const agenda = agendaSection(context.agenda, ids, context.now) || `Entrenos que puedes tocar (de hoy en adelante):\n${idLegend(context, ids, context.today) || '(no hay entrenos planificados: usa add)'}`;
  return `${agenda}\nHoy es ${context.today}. Cambios solo entre ${context.today} y ${addDays(context.weekStart, PLAN_WINDOW_DAYS - 1)}.`;
}

export function repairInstruction(attempt: Attempt, prep: Prepared): string {
  const lines = attempt.problems.map(instructionFor);
  const needsFacts = attempt.problems.some((p) => p.kind !== 'bad_json' && p.kind !== 'cut');
  const tail = `El atleta NO ha visto tu respuesta anterior: no pidas perdón ni menciones correcciones, y no escribas ids (w1…) en reply, summary, options ni reason. Repite la respuesta completa (mismo JSON, claves en este orden: ${KEY_ORDER}).`;
  return [...lines, ...(needsFacts ? [factsFor(prep)] : []), tail].join('\n\n');
}

export function repairMessages(prep: Prepared, attempt: Attempt): ClaudeMessage[] {
  const previous = attempt.text.trim().slice(0, PREVIOUS_ANSWER_MAX) || '(respuesta vacía)';
  return [...prep.messages, { role: 'assistant', content: previous }, { role: 'user', content: repairInstruction(attempt, prep) }];
}
