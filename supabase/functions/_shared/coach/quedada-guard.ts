/**
 * A quedada is a commitment with someone (docs/COACH.md §4.6): deleting or moving
 * the athlete's session from the plan leaves the friend waiting while the quedada
 * stays accepted. The database only warns the friend when the quedada is
 * declined (`respond_joint_session`) or cancelled, so the coach never proposes a
 * delete or move on a session linked to one: it says how to do it in the app.
 * Pure.
 */
import { dayLabel, relativeDay } from '../planning/agenda.ts';
import type { JointView, PlanningContext } from '../planning/context.ts';
import type { PlanChange, Workout } from '../types.ts';

const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** The athlete cannot make it: «al final no puedo ir con Nico el jueves», «cancela lo del jueves con Nico». */
const CANNOT_GO_RE = /\b(?:al\s+final\s+no|no\s+(?:puedo|podre|voy\s+a\s+poder|voy|podemos)|no\s+me\s+(?:viene|va)\s+bien|cancel\w*|anul\w*|me\s+(?:ha\s+)?surgid\w*|tengo\s+que\s+(?:cancelar|dejarlo))\b/;

/** What the athlete wants: not to go (leave it) or another hour or day (change it). */
export type JointIntent = 'leave' | 'change';

/** What to do in the app, by what the athlete wants and how they take part. Changing is up to whoever created it; leaving is up to the athlete. */
export function jointHowTo(joint: JointView | undefined, intent: JointIntent = 'leave'): string {
  if (intent === 'change') {
    if (!joint || joint.iOrganize) return 'abre la quedada en Juntos y, en el menú «···», elige «Cambiar»: ahí pones la nueva hora o día y se avisa a quien venía';
    const who = joint.organizerName ?? 'quien la creó';
    return `la hora o el día los cambia quien la creó, no tú; pídele a ${who} que la cambie: Juntos › la quedada › «···» › «Cambiar»`;
  }
  if (!joint || joint.iOrganize) return 'abre la quedada en Juntos y, en el menú «···», elige «Cambiar» (otra hora o día) o «Cancelar quedada»: así se avisa a quien venía';
  if (joint.myStatus === 'invited') return 'abre la invitación en Juntos y pulsa «No»: se quita de tu plan y se avisa';
  return 'abre la quedada en Juntos y, en el menú «···», elige «Ya no puedo ir»: se quita de tu plan y se avisa a quien la creó';
}

const partnersText = (joint: JointView | undefined): string => (joint && joint.partners.length > 0 ? joint.partners.map((p) => p.name).join(' y ') : 'otra persona');

/** Why a delete or move of a linked session is not proposed (null when the change is fine): a delete is «no ir», a move or update is «cambiar». */
export function jointDrop(change: PlanChange, target: Workout | undefined, context: PlanningContext): { reason: string; issue: string } | null {
  if (!target || target.jointSessionId === null || change.op === 'add') return null;
  const moves = change.op === 'move' || (change.op === 'update' && (change.patch.date !== undefined || change.patch.startTime !== undefined || change.patch.durationMin !== undefined));
  if (change.op !== 'delete' && !moves) return null;
  const joint = context.jointSessions.find((j) => j.id === target.jointSessionId);
  const who = partnersText(joint);
  const how = jointHowTo(joint, change.op === 'delete' ? 'leave' : 'change');
  return {
    reason: `es una quedada con ${who} y, si la cambio desde el plan, se queda esperándote; ${how}`,
    issue: `«${target.title}» es una quedada con ${who}: no la quites ni la muevas desde el plan. Explica al atleta que ${how}.`,
  };
}

/** Upcoming quedadas of the athlete with someone the message names, when it says they cannot go. */
function namedQuedadas(message: string, context: PlanningContext): JointView[] {
  const text = fold(message);
  return context.jointSessions.filter((j) => j.date >= context.today && j.myStatus !== 'declined' && j.partners.some((p) => fold(p.name).split(/\s+/).some((part) => part.length >= 3 && new RegExp(`\\b${part}\\b`).test(text))));
}

/** Another hour or day with someone: «Nico me dice de salir el jueves a las 6 en vez de a las 7, cámbialo». */
const CHANGE_RE = /\b(?:cambi\w*|mover|muev\w*|retras\w*|adelant\w*|en\s+vez\s+de|mejor\s+(?:a\s+las|el|ma[nñ]ana)|pasa(?:r|lo|la)?\s+(?:a|al|para)\b|salir\s+(?:a\s+las|el))/;

/** «No puedo ir con Nico» or «cámbiala de hora»: the directive that keeps the coach from touching the session and gives the way in the app. */
export function jointDirective(message: string, context: PlanningContext): string | null {
  const text = fold(message);
  const intent: JointIntent | null = CANNOT_GO_RE.test(text) ? 'leave' : CHANGE_RE.test(text) ? 'change' : null;
  if (!intent) return null;
  const quedadas = namedQuedadas(message, context);
  if (quedadas.length === 0) return null;
  const lines = quedadas.map((j) => `«${j.title}» con ${partnersText(j)} ${relativeDay(j.date, context.today)} (${dayLabel(j.date)}): ${jointHowTo(j, intent)}`);
  const why = intent === 'leave' ? 'el amigo se quedaría esperando con la quedada aceptada' : 'el amigo no se enteraría del cambio';
  const tail = intent === 'leave' ? 'y que a quien venía se le avisa así' : 'y que así se avisa a quien venía';
  return `QUEDADA: ${lines.join(' | ')}. No la quites ni la muevas desde el plan (${why}): changes vacío para esa sesión. En reply dile cómo hacerlo en la app, con esas palabras, ${tail}.`;
}
