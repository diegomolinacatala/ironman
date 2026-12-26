/** What the screens say about a proposed ride. Pure. */
import { formatDistance, formatDuration } from '@/domain/dates';
import { STOPPING, mainRoad, nationalShare, rideName, type RideFit, type RideFitEffort, type RideSession, type RideVerdict } from '@/domain/rideRoutes';
import type { RideEvent, RideEventKind } from '@/domain/types';

export const VERDICT: Readonly<Record<RideVerdict, string>> = { good: 'Encaja', fair: 'Con pegas', poor: 'No encaja' };

const NAMES: Readonly<Record<RideEventKind, readonly [string, string]>> = {
  signal: ['semáforo', 'semáforos'],
  stop: ['stop', 'stops'],
  rail: ['paso a nivel', 'pasos a nivel'],
  yield: ['ceda el paso', 'ceda el paso'],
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
/** Share of the efforts, or of the whole ride, on national and other main roads worth a warning. */
const BUSY = { efforts: 0.5, ride: 0.3 };

const km = (metres: number): string => formatDistance(metres, 'bike');
const isStop = (e: RideEvent): boolean => STOPPING.includes(e.kind);

/** «54,3 km · 1h 59' · 285 m de subida»; the hour and its minutes never on two lines. */
export function rideData(fit: RideFit): string {
  const climb = String(fit.climbM).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${km(fit.distanceM)} · ${formatDuration(fit.seconds / 60).replace(' ', '\u00A0')} · ${climb} m de subida`;
}

/** Name of each ride of a list; the ones called the same also say their road. */
export function rideTitles(fits: readonly RideFit[]): string[] {
  const names = fits.map(rideName);
  return names.map((name, i) => {
    const road = mainRoad(fits[i], 0, fits[i].distanceM);
    return names.indexOf(name) !== names.lastIndexOf(name) && road && road !== name ? `${name} por ${road}` : name;
  });
}

/** Name of each effort: «Bloque», «Serie 2», «Subida 3». */
export function effortName(session: RideSession, index: number): string {
  if (session.efforts.length === 1) return session.climbs ? 'Subida' : 'Bloque';
  return `${session.climbs ? 'Subida' : 'Serie'} ${index + 1}`;
}

/** The efforts do go up a climb: a session of hills without one is said to be so. */
export const onClimb = (fit: RideFit, session: RideSession): boolean => session.climbs && fit.efforts.every((e) => e.grade >= CLIMB);
/** Average slope from which it is a climb (a little less than what the search asks for). */
const CLIMB = 0.028;

function steadyReason(fit: RideFit): string {
  const stops = fit.events.filter(isStop).length;
  if (fit.verdict === 'good') return `${km(fit.clearM)} seguidos sin paradas.`;
  return `${stops} paradas posibles en ${km(fit.distanceM)}. El tramo más largo sin ellas es de ${km(fit.clearM)}.`;
}

function climbReason({ efforts, repeats }: RideFit): string {
  const last = efforts.reduce((a, b) => (b.events.length > a.events.length ? b : a));
  const met = countEvents(last.events);
  const slope = gradeText(efforts.reduce((sum, e) => sum + e.grade, 0) / efforts.length);
  if (efforts.length === 1) return `${formatDuration(efforts[0].seconds / 60)} de subida al ${slope}, ${met ? `con ${met}` : 'sin paradas'}.`;
  if (!repeats?.climb) return `${efforts.length} subidas al ${slope}, ${countEvents(efforts.flatMap((e) => e.events)) || 'sin paradas'}.`;
  return `la misma subida ${efforts.length} veces, al ${slope} y ${met ? `con ${met} cada vez` : 'sin paradas'}. Bajas por donde subes.`;
}

function effortsReason(fit: RideFit, session: RideSession): string {
  const { efforts } = fit;
  const one = efforts.length === 1;
  const events = efforts.flatMap((e) => e.events);
  const met = countEvents(events);
  const block = `el bloque de ${formatDuration(efforts[0].seconds / 60)}`;
  const clean = `${one ? `${block} sale` : `las ${efforts.length} series salen`} sin paradas`;
  if (!met) return `${clean}.`;
  const where = one ? `en ${block}` : `entre las ${efforts.length} series`;
  if (events.some(isStop)) return `${met} ${where}.`;
  return fit.verdict === 'good' ? `${clean}, con ${met}.` : `${met} ${where}, sin paradas.`;
}

/** Whether the ride suits the session and why, then what to know before setting off. */
export function rideReason(fit: RideFit, session: RideSession): string {
  const { efforts, repeats } = fit;
  const climbing = onClimb(fit, session);
  const why = efforts.length === 0 ? steadyReason(fit) : climbing ? climbReason(fit) : session.climbs ? 'no hay ninguna subida adecuada que quepa en el tiempo de la sesión.' : effortsReason(fit, session);
  const out = [`${VERDICT[fit.verdict]}: ${why}`];
  const names = (picked: readonly number[]) => joined(picked.map((i) => effortName(session, i).toLowerCase().replace('serie ', '')));
  const down = session.climbs ? [] : efforts.flatMap((e, i) => (e.grade < DOWNHILL ? [i] : []));
  if (down.length > 0) out.push(efforts.length === 1 ? 'El bloque cae cuesta abajo.' : down.length === 1 ? `La serie ${names(down)} cae cuesta abajo.` : `Las series ${names(down)} caen cuesta abajo.`);
  if (repeats && !climbing) out.push(`Repites un tramo de ${km(repeats.metres)}, ida y vuelta, ${repeats.times > 1 ? `${repeats.times} veces` : 'una vez'}.`);
  const busy = efforts.reduce((sum, e) => sum + nationalShare(fit, e.from, e.to), 0) / (efforts.length || 1);
  if (busy >= BUSY.efforts) out.push(`${efforts.length === 1 ? 'El bloque va' : session.climbs ? 'Las subidas van' : 'Las series van'} por carretera principal, con más tráfico.`);
  else if (nationalShare(fit, 0, fit.distanceM) >= BUSY.ride) out.push('Buena parte va por carretera principal, con más tráfico.');
  const off = Math.round((fit.seconds - session.seconds) / 60);
  if (Math.abs(off) > LATE_MIN) out.push(`Dura ${Math.abs(off)}' ${off > 0 ? 'más' : 'menos'} de lo previsto.`);
  if (session.vague) out.push('La sesión no detalla sus pasos, así que no se han buscado tramos para las series.');
  return out.join(' ');
}

export interface EffortRow {
  title: string;
  subtitle: string;
  value?: string;
}

/** Where each effort falls. The same climb over and over is one row; what a single block meets is already said above. */
export function effortRows(fit: RideFit, session: RideSession): EffortRow[] {
  const at = (m: number) => oneDecimal(m / 1000);
  const { efforts } = fit;
  const place = (e: RideFitEffort) => [mainRoad(fit, e.from, e.to), Math.abs(e.grade) >= STEEP ? gradeText(e.grade) : ''];
  const row = (title: string, parts: readonly string[], value?: string): EffortRow => ({ title, subtitle: parts.filter(Boolean).join(' · '), value });
  const same = efforts.every((e) => e.seconds === efforts[0].seconds);
  if (fit.repeats?.climb && same) return [row(`${efforts.length} × ${formatDuration(efforts[0].seconds / 60)}`, [`desde el km ${at(efforts[0].from)}`, ...place(efforts[0])])];
  return efforts.map((e, i) =>
    efforts.length === 1
      ? row(effortName(session, i), [`km ${at(e.from)} a ${at(e.to)}`, ...place(e)])
      : row(effortName(session, i), [`km ${at(e.from)} a ${at(e.to)}`, ...place(e), countEvents(e.events) || 'sin paradas'], formatDuration(e.seconds / 60)),
  );
}

/** What the whole ride meets; turning round to repeat a stretch is already said in the reason. */
export function rideStops(fit: RideFit): string {
  const met = countEvents(fit.events.filter((e) => !(fit.repeats && e.kind === 'uturn')));
  return met ? `En toda la ruta: ${met}. Puede haber más.` : 'En toda la ruta no consta ninguna parada. Puede haber alguna.';
}

/** Where the efforts are, for who cannot see the profile or the map. */
export function effortsSpoken(fit: RideFit, session: RideSession): string {
  const { efforts } = fit;
  if (efforts.length === 0) return '';
  const range = `van del kilómetro ${oneDecimal(efforts[0].from / 1000)} al ${oneDecimal(efforts[efforts.length - 1].to / 1000)}`;
  return efforts.length === 1 ? `. ${effortName(session, 0) === 'Subida' ? 'La subida' : 'El bloque'} va${range.slice(3)}` : `. Las ${efforts.length} ${session.climbs ? 'subidas' : 'series'} ${range}`;
}
