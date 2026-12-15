/**
 * Pain with a number (docs/COACH.md §4.4): «me molesta un poco el gemelo al
 * correr, un 3 de 10». The health rule says what each level asks for; a small
 * model turned all the runs of two weeks into bike instead of cutting 30 %.
 * Code reads the number and the sport, and gives the tier with the sessions of
 * the next 7 days and their new minutes already calculated. Without a number
 * the rule stays as it was. Pure.
 */
import { addDays } from '../dates.ts';
import { dayLabel } from '../planning/agenda.ts';
import type { AgendaDay, AgendaSession } from '../planning/agenda.ts';
import type { ISODate, Sport } from '../types.ts';
import type { ShortIds } from './short-ids.ts';

export type PainSport = 'run' | 'bike' | 'swim';

export interface PainReport {
  /** 0-10, as the athlete said it. */
  score: number;
  sport: PainSport;
  /** The part of the body, when named («gemelo»). */
  where: string | null;
}

const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const SCORE_RE = /\b(\d{1,2})\s*(?:\/|de|sobre)\s*10\b/g;
/** «8 de 10 series»: a count, not a pain. */
const COUNT_AFTER_RE = /^\s*(?:series|repeticiones|reps|rep|km|kilometros|largos|sesiones|entrenos|dias|veces|minutos|rondas|vueltas|cuestas|bloques)\b/;
/** «RPE 7 de 10», «de energía un 3 de 10»: another scale or a count. */
const OTHER_BEFORE_RE = /\b(?:rpe|esfuerzo|intensidad|sensacion\w*|cansancio|cansad[oa]|fatiga|energia|sueno|dormi\w*|animo|motivacion|estres|dureza|hice|he\s+hecho|complet\w*)\b([^.;!?]{0,25})$/;
/** «Desde el 3/10»: a date. */
const DATE_BEFORE_RE = /\b(?:el|del|desde|dia)\s*$/;
/** The number goes with the pain when they are this close, in the same sentence. */
const NEAR_CHARS = 60;
const PAIN_RE = /\b(?:molest\w*|dolor\w*|duele\w*|duelen|tiron\w*|pinch\w*|lesion\w*|sobrecarg\w*|contractur\w*|punzada\w*)/;
const ZONE_RE = /\b(pie|tobillo|gemelo|gemelos|espinilla|rodilla|talon|aquiles|tibial|planta)\b/;
const SPORT_RES: readonly { sport: PainSport; re: RegExp }[] = [
  { sport: 'bike', re: /\b(?:en\s+(?:la\s+)?bici\w*|pedale\w*|montando|sobre\s+la\s+bici|ciclismo)\b/ },
  { sport: 'swim', re: /\b(?:nadand\w*|al\s+nadar|natacion|en\s+la\s+piscina)\b/ },
  { sport: 'run', re: /\b(?:al\s+correr|corriendo|cuando\s+corro|de\s+correr|en\s+la\s+carrera|al\s+trotar)\b/ },
];
const MAX_SCORE = 10;
const HIGH = 7;
const MEDIUM = 4;
/** The week the tier looks at, and the days a medium pain keeps the sport away. */
const WINDOW_DAYS = 7;
const REST_DAYS = 3;
/** Integer percent: 35 × 70 / 100 is exact where 35 × 0.7 is not. */
const KEEP_PERCENT = 70;
/** One minute of run is 1,3 of bike (the health rule), in tenths. */
const RUN_TO_BIKE_TENTHS = 13;

const NAME: Record<PainSport, string> = { run: 'carrera', bike: 'bici', swim: 'natación' };

/** The number belongs to another thing («RPE 7», «desde el 3/10»); a pain word in between gives it back to the pain. */
function isOtherScale(before: string, score: string): boolean {
  if (score.includes('/') && DATE_BEFORE_RE.test(before)) return true;
  const other = OTHER_BEFORE_RE.exec(before);
  return other !== null && !PAIN_RE.test(other[1]);
}

/** The number the message gives to the pain («un 3 de 10»), not to something else. */
function painScore(text: string): number | null {
  for (const m of text.matchAll(SCORE_RE)) {
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + m[0].length);
    if (Number(m[1]) > MAX_SCORE || COUNT_AFTER_RE.test(after) || isOtherScale(before, m[0])) continue;
    const near = `${before.slice(-NEAR_CHARS).split(/[.;!?\n]/).pop() ?? ''} ${after.slice(0, NEAR_CHARS).split(/[.;!?\n]/)[0]}`;
    if (PAIN_RE.test(near)) return Number(m[1]);
  }
  return null;
}

/** The pain the message gives with a number and the sport it belongs to; null without number, without pain words or when the sport cannot be told. */
export function painReport(message: string): PainReport | null {
  const text = fold(message);
  const score = painScore(text);
  if (score === null) return null;
  const zone = ZONE_RE.exec(text)?.[1] ?? null;
  const sport = SPORT_RES.find((s) => s.re.test(text))?.sport ?? (zone ? 'run' : null);
  return sport ? { score, sport, where: zone } : null;
}

const SPORT_OF: Record<PainSport, readonly Sport[]> = { run: ['run'], bike: ['bike'], swim: ['swim'] };

function sessionsOf(sport: PainSport, agenda: readonly AgendaDay[], today: ISODate): { s: AgendaSession; date: ISODate }[] {
  const last = addDays(today, WINDOW_DAYS - 1);
  return agenda.filter((d) => d.date >= today && d.date <= last).flatMap((d) => d.sessions.filter((s) => s.status === 'planned' && s.jointSessionId === null && SPORT_OF[sport].includes(s.sport)).map((s) => ({ s, date: d.date })));
}

const cut = (minutes: number): number => Math.round((minutes * KEEP_PERCENT) / 100);
const asBike = (minutes: number): number => Math.round((minutes * RUN_TO_BIKE_TENTHS) / 10);

function tierLine(report: PainReport, sessions: readonly { s: AgendaSession; date: ISODate }[], ids: ShortIds, today: ISODate): string {
  const label = (s: AgendaSession): string => `${ids.toShort.get(s.id) ?? s.id} «${s.title}» ${s.durationMin}'`;
  const name = NAME[report.sport];
  if (report.score >= HIGH) {
    return `Dolor fuerte: descanso de ${name}, sin intensidad. Quita (delete) todas: ${sessions.map(({ s }) => label(s)).join(', ')}.`;
  }
  if (report.score >= MEDIUM) {
    const rest = sessions.filter(({ date }) => date < addDays(today, REST_DAYS));
    const swap = report.sport === 'run' ? 'por bici en Z1-Z2 (1 min de carrera = 1,3 de bici)' : 'por otro deporte que no cargue la zona, en Z1-Z2';
    const lines = rest.map(({ s }) => `${label(s)} → ${report.sport === 'run' ? `bici ${asBike(s.durationMin)}'` : 'otro deporte'}`);
    return `Dolor medio: ${name} parada al menos ${REST_DAYS} días y sustitúyela ${swap}. Update de sport, durationMin e intensity endurance en: ${lines.join(', ') || 'ninguna de esos días'}. Las de después no se tocan: que vuelva a decirte cómo va.`;
  }
  const lines = sessions.map(({ s }) => `${ids.toShort.get(s.id) ?? s.id} «${s.title}» ${s.durationMin}' → ${cut(s.durationMin)}'${s.hard ? ' y a Z2 (sin calidad)' : ''}`);
  return `Dolor leve que no empeora: -30 % de volumen de ${name} y sin calidad una semana. Update de durationMin (y intensity endurance si era de calidad) en estas sesiones de los próximos ${WINDOW_DAYS} días: ${lines.join(', ')}. No cambies de deporte ni toques las de después: dile que vuelva a decirte cómo va.`;
}

/** The order for a pain with a number: the tier, the sessions and their new minutes, and the advice that always goes. */
export function painDirective(report: PainReport, agenda: readonly AgendaDay[], ids: ShortIds, today: ISODate): string {
  const sessions = sessionsOf(report.sport, agenda, today);
  const head = `DOLOR ${report.score}/10 en ${NAME[report.sport]}${report.where ? ` (${report.where})` : ''} (${dayLabel(today)}).`;
  const body = sessions.length > 0 ? tierLine(report, sessions, ids, today) : `No hay sesiones de ${NAME[report.sport]} en los próximos ${WINDOW_DAYS} días: no cambies nada y dile que vuelva a decirte cómo va.`;
  return `${head} ${body} Las quedadas con amigos no se tocan desde el plan. En reply recomienda ver a un médico o fisioterapeuta y di que esto no es un diagnóstico.`;
}
