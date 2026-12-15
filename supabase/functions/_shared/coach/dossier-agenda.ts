/**
 * Time sections of the dossier (docs/COACH.md §4.5): now, the dates the message
 * mentions, the agenda day by day with short ids, quedadas waiting for an answer
 * and the last two weeks. Text in Spanish, one line per session. Pure.
 */
import { dayLabel, relativeDay } from '../planning/agenda.ts';
import type { AgendaDay, AgendaQuedada, AgendaSession, LocalNow } from '../planning/agenda.ts';
import type { WorkoutView } from '../planning/workout-view.ts';
import type { ISODate } from '../types.ts';
import { figure, isRecord, SPORT_ES, STATUS_ES, ZONE_ES } from './dossier-format.ts';
import type { ShortIds } from './short-ids.ts';
import type { MentionedDate } from './when.ts';

const quoted = (title: string): string => `«${title.replace(/[«»\n\r]/g, ' ').trim()}»`;

export function nowSection(now: LocalNow): string {
  return `AHORA: ${dayLabel(now.date)} (son las ${now.time}, hora local del atleta)`;
}

/** What a mentioned day holds, one line per thing: done with its figures, still to come with id, quedadas, busy. */
function dayFacts(date: ISODate, agenda: readonly AgendaDay[], recent: readonly WorkoutView[], ids: ShortIds): string[] {
  const day = agenda.find((d) => d.date === date);
  if (!day) {
    // Before the agenda starts: the done sessions of the last two weeks.
    const done = recent.filter((w) => w.date === date);
    if (done.length === 0) return ['      (sin datos de ese día)'];
    return done.map((w) => `      ${w.status === 'completed' ? 'hecha' : STATUS_ES[w.status]}: ${SPORT_ES[w.sport]} ${quoted(w.title)} ${w.doneSummary ?? `${Math.round(w.durationMin)}'`}`);
  }
  const sessions = day.sessions.map((s) => {
    if (s.status === 'completed') return `      hecha: ${SPORT_ES[s.sport]} ${quoted(s.title)} ${s.doneSummary ?? `${Math.round(s.durationMin)}'`}`;
    if (s.status === 'skipped') return `      saltada: ${SPORT_ES[s.sport]} ${quoted(s.title)}`;
    return `      por venir: ${ids.toShort.get(s.id) ?? '·'} ${s.startTime ?? 'sin hora'} ${SPORT_ES[s.sport]} ${quoted(s.title)} ${Math.round(s.durationMin)}'${withWho(s)}`;
  });
  const quedadas = day.quedadas.map((q) => `      ${quedadaLine(q).trim()}`);
  const busy = day.busy.length > 0 ? [`      ocupado: ${day.busy.map((b) => `${b.start}-${b.end}`).join(', ')}`] : [];
  const all = [...sessions, ...quedadas, ...busy];
  return all.length > 0 ? all : ['      sin sesiones'];
}

/** The dates the message names, already resolved, each with what that day holds (so a past day is never guessed). */
export function mentionsSection(
  mentioned: readonly MentionedDate[],
  today: ISODate,
  agenda: readonly AgendaDay[] = [],
  recent: readonly WorkoutView[] = [],
  ids?: ShortIds,
): string {
  const useful = mentioned.filter((m) => m.endDate !== undefined || m.date !== today);
  if (useful.length === 0) return '';
  const lines = useful.flatMap((m) => {
    const label = m.endDate ? `${dayLabel(m.date)} – ${dayLabel(m.endDate)}` : `${dayLabel(m.date)} (${relativeDay(m.date, today)})`;
    const head = `  «${m.text}» = ${label}`;
    return !m.endDate && ids ? [head, ...dayFacts(m.date, agenda, recent, ids)] : [head];
  });
  return `FECHAS QUE MENCIONA SU MENSAJE (ya resueltas):\n${lines.join('\n')}`;
}

function withWho(s: AgendaSession): string {
  if (s.partners.length === 0 && !s.jointSessionId) return '';
  const who = s.partners.length > 0 ? ` con ${s.partners.join(', ')}` : '';
  return ` · QUEDADA${who}: compromiso`;
}

function sessionLine(s: AgendaSession, ids: ShortIds, past: boolean): string {
  const id = !past && s.status === 'planned' ? ids.toShort.get(s.id) : undefined;
  // `targets` already starts with the zone («Z2 · 145–151 ppm…»).
  const targets = s.status === 'planned' ? s.targets : null;
  const head = [id ?? '·', s.startTime ?? 'sin hora', SPORT_ES[s.sport], quoted(s.title), `${Math.round(s.durationMin)}'`, ...(targets ? [] : [ZONE_ES[s.intensity]])];
  const done = s.status === 'completed' && s.doneSummary ? `hecha: ${s.doneSummary}` : STATUS_ES[s.status];
  const tail = [
    done,
    s.isKey ? 'CLAVE' : '',
    s.imported ? 'plan importado' : '',
    targets ?? (s.status === 'planned' ? '' : (s.planVsDone ?? '')),
  ].filter(Boolean);
  return `  ${head.join(' ')} · ${tail.join(' · ')}${withWho(s)}`;
}

function quedadaLine(q: AgendaQuedada): string {
  const who = q.partners.map((p) => `${p.name} (${p.status})`).join(', ');
  return `  QUEDADA sin entreno tuyo: ${q.startTime ?? 'sin hora'} ${SPORT_ES[q.sport]} ${quoted(q.title)} ${Math.round(q.durationMin)}' con ${who} · tú: ${q.myStatus}`;
}

function dayHeader(day: AgendaDay, now: LocalNow): string {
  const label = day.relative.includes(day.weekday) ? dayLabel(day.date) : `${day.relative.toUpperCase()} · ${dayLabel(day.date)}`;
  return `${label}${day.date === now.date ? ` (son las ${now.time})` : ''}${day.hard ? ' · día duro' : ''}`;
}

const slots = (free: AgendaDay['free']): string => (free.length > 0 ? free.map((f) => `${f.start}-${f.end}`).join(', ') : 'ninguno');

function dayLines(day: AgendaDay, ids: ShortIds, now: LocalNow): string[] {
  const empty = day.sessions.length === 0 && day.quedadas.length === 0;
  // A day with nothing in it is one line.
  if (empty && !day.past && day.busy.length === 0) return [`${dayHeader(day, now)}: sin sesiones · huecos ${slots(day.free)}`];
  const lines = [dayHeader(day, now)];
  day.sessions.forEach((s) => lines.push(sessionLine(s, ids, day.past)));
  day.quedadas.forEach((q) => lines.push(quedadaLine(q)));
  if (empty) lines.push('  (sin sesiones)');
  if (day.past) return lines;
  if (day.busy.length > 0) lines.push(`  Ocupado: ${day.busy.map((b) => `${b.start}-${b.end}`).join(', ')}`);
  lines.push(`  Huecos: ${slots(day.free)}`);
  return lines;
}

/** The 14 days of the window, day by day. Past days of the week come without ids and without free slots. */
export function agendaSection(agenda: readonly AgendaDay[], ids: ShortIds, now: LocalNow): string {
  if (agenda.length === 0) return '';
  return `AGENDA (los ids w1, w2… son los únicos que puedes usar en changes):\n${agenda.flatMap((d) => dayLines(d, ids, now)).join('\n')}`;
}

/** Quedadas the athlete has not answered yet (a friend invited them). */
export function pendingQuedadasSection(agenda: readonly AgendaDay[]): string {
  const pending = agenda.flatMap((d) => d.quedadas.filter((q) => q.myStatus === 'invited').map((q) => `  ${dayLabel(d.date)}: ${quoted(q.title)} con ${q.partners.map((p) => p.name).join(', ')}`));
  return pending.length > 0 ? `QUEDADAS SIN RESPONDER:\n${pending.join('\n')}` : '';
}

function fileFacts(completed: unknown): string[] {
  const file = isRecord(completed) && isRecord(completed.fromFile) ? completed.fromFile : null;
  if (!file) return [];
  const n = (k: string): number | null => (typeof file[k] === 'number' ? (file[k] as number) : null);
  const facts: (string | null)[] = [
    n('decouplingPct') !== null ? `desacople ${figure(n('decouplingPct') as number)} %` : null,
    n('hrDriftBpm') !== null ? `deriva de FC ${figure(n('hrDriftBpm') as number)} ppm` : null,
    n('normalizedPowerW') !== null ? `NP ${figure(n('normalizedPowerW') as number, 0)} W${n('intensityFactor') !== null ? ` (IF ${figure(n('intensityFactor') as number, 2)})` : ''}` : null,
    ...[['bestPower1MinW', "1'"], ['bestPower5MinW', "5'"], ['bestPower20MinW', "20'"], ['bestPower60MinW', "60'"]].map(([k, label]) =>
      n(k) !== null ? `mejor ${label} ${figure(n(k) as number, 0)} W` : null,
    ),
  ];
  return facts.filter((f): f is string => f !== null);
}

function recentLine(w: WorkoutView): string {
  const done = w.status === 'completed' && w.doneSummary ? `hecha: ${w.doneSummary}` : STATUS_ES[w.status];
  const base = `  ${dayLabel(w.date)} ${SPORT_ES[w.sport]} ${quoted(w.title)} plan ${Math.round(w.durationMin)}' ${ZONE_ES[w.intensity]} · ${done}`;
  const extra = [w.planVsDone ?? '', ...fileFacts(w.completed)].filter(Boolean);
  return extra.length > 0 ? `${base} · ${extra.join(' · ')}` : base;
}

/** Done or skipped sessions of the two weeks before, one line each (plan against done). */
export function recentSection(recent: readonly WorkoutView[] | undefined): string {
  if (!recent || recent.length === 0) return '';
  return `ÚLTIMAS DOS SEMANAS (sin id: no se pueden tocar):\n${recent.map(recentLine).join('\n')}`;
}
