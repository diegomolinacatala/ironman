/** What the screens say about a proposed ride. Pure. */
import { formatDistance, formatDuration } from '@/domain/dates';
import { STOPPING, mainRoad, type RideFit, type RideFitEffort, type RideSession, type RideVerdict } from '@/domain/rideRoutes';
import type { RideEvent, RideEventKind } from '@/domain/types';

export const VERDICT: Readonly<Record<RideVerdict, string>> = { good: 'Encaja', fair: 'Con pegas', poor: 'No encaja' };

const NAMES: Readonly<Record<RideEventKind, readonly [string, string]>> = {
  signal: ['semáforo', 'semáforos'],
  stop: ['stop', 'stops'],
  rail: ['paso a nivel', 'pasos a nivel'],
  yield: ['ceda el paso', 'cedas el paso'],
  crossing: ['cruce', 'cruces'],
  uturn: ['media vuelta', 'medias vueltas'],
  roundabout: ['rotonda', 'rotondas'],
  turn: ['giro', 'giros'],
};
const ORDER = Object.keys(NAMES) as RideEventKind[];

const joined = (items: readonly string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : (items[0] ?? ''));

/** «2 semáforos, 1 cruce y 3 giros»; empty without any. What stops goes first. */
export function countEvents(events: readonly RideEvent[]): string {
  return joined(
    ORDER.flatMap((kind) => {
      const n = events.filter((e) => e.kind === kind).length;
      return n > 0 ? [`${n} ${NAMES[kind][n > 1 ? 1 : 0]}`] : [];
    }),
  );
}

const oneDecimal = (n: number): string => (Math.round(n * 10) / 10).toFixed(1).replace('.', ',').replace('-', '−');
export const gradeText = (grade: number): string => `${oneDecimal(grade * 100)} %`;
const STEEP = 0.015;
const DOWNHILL = -0.025;
/** Below this a difference with the plan is not worth a sentence. */
const LATE_MIN = 5;

/** «54,3 km · 285 m · 1h 59'» */
export function rideData(fit: RideFit): string {
  return `${formatDistance(fit.distanceM, 'bike')} · ${fit.climbM} m · ${formatDuration(fit.seconds / 60)}`;
}

/** Name of each effort: «Bloque», «Serie 2», «Subida 3». */
export function effortName(session: RideSession, index: number): string {
  if (session.efforts.length === 1) return session.climbs ? 'Subida' : 'Bloque';
  return `${session.climbs ? 'Subida' : 'Serie'} ${index + 1}`;
}

/** Why this ride: how the efforts come out, then what the athlete should know before setting off. */
export function rideReason(fit: RideFit, session: RideSession): string {
  const { efforts } = fit;
  const out: string[] = [];
  if (efforts.length === 0) {
    out.push(`${formatDistance(fit.clearM, 'bike')} seguidos sin parar.`);
  } else {
    const met = countEvents(efforts.flatMap((e) => e.events));
    const one = efforts.length === 1;
    const length = formatDuration(efforts[0].seconds / 60);
    const slope = efforts.reduce((sum, e) => sum + e.grade, 0) / efforts.length;
    if (session.climbs && fit.verdict !== 'poor') {
      out.push(`${one ? `${length} de subida` : `${efforts.length} subidas`} al ${gradeText(slope)}${met ? ` con ${met}` : ' sin cortes'}.`);
    } else {
      const subject = one ? `El bloque de ${length}` : `Las ${efforts.length} series`;
      const stops = efforts.some((e) => e.events.some((v) => STOPPING.includes(v.kind)));
      if (stops) out.push(`${subject} ${one ? 'tiene' : 'tienen'} ${met}.`);
      else out.push(`${subject} ${one ? 'sale' : 'salen'} sin paradas${met ? `, con ${met}` : ''}.`);
      if (session.climbs) out.push('No hay una subida que dure lo que piden.');
      const down = efforts.flatMap((e, i) => (e.grade < DOWNHILL ? [effortName(session, i).toLowerCase()] : []));
      if (down.length > 0) out.push(`Cuesta abajo: ${joined(down)}.`);
    }
  }
  const off = Math.round((fit.seconds - session.seconds) / 60);
  if (Math.abs(off) > LATE_MIN) out.push(`Dura ${Math.abs(off)}' ${off > 0 ? 'más' : 'menos'} de lo previsto.`);
  return out.join(' ');
}

/** «km 10,4 a 38,6 · N-340 · 3 giros» */
export function effortData(fit: RideFit, effort: RideFitEffort): string {
  const km = (m: number) => oneDecimal(m / 1000);
  return [`km ${km(effort.from)} a ${km(effort.to)}`, mainRoad(fit, effort.from, effort.to), Math.abs(effort.grade) >= STEEP ? gradeText(effort.grade) : '', countEvents(effort.events) || 'sin cortes']
    .filter(Boolean)
    .join(' · ');
}

/** What the whole ride meets, town included. */
export function rideStops(fit: RideFit): string {
  const met = countEvents(fit.events.filter((e) => STOPPING.includes(e.kind) || e.kind === 'roundabout'));
  return met ? `En toda la ruta: ${met}.` : '';
}
