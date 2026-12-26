/**
 * The athlete sections of the dossier (docs/COACH.md §4.5): who they are,
 * their thresholds and zones with numbers (copied, never invented), their
 * availability, their way of training and what they told the coach. Spanish
 * text, no JSON. Pure.
 */
import type { PlanningContext } from '../planning/context.ts';
import { fields, isRecord, paceText, unit } from './dossier-format.ts';
import type { FieldSpec } from './dossier-format.ts';

const asRecord = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
const list = (v: unknown): string => (Array.isArray(v) ? v.map(String).join(', ') : v === undefined || v === null ? '' : String(v));

const LEVEL_ES: Readonly<Record<string, string>> = { beginner: 'principiante', intermediate: 'intermedio', advanced: 'avanzado' };

const pace = (per: string) => (value: number | string): string => (typeof value === 'number' ? paceText(value, per) : value);

/** Thresholds with their Spanish label and unit: nothing else of the profile record travels. */
const THRESHOLD_FIELDS: readonly FieldSpec[] = [
  { key: 'ftpW', label: 'FTP', show: unit('W') },
  { key: 'runThresholdPaceSecPerKm', label: 'umbral de carrera', show: pace('/km') },
  { key: 'swimCssSecPer100m', label: 'CSS de natación', show: pace('/100 m') },
  { key: 'lthr', label: 'FC de umbral', show: unit('ppm') },
  { key: 'maxHr', label: 'FC máxima', show: unit('ppm') },
  { key: 'restingHr', label: 'FC en reposo', show: unit('ppm') },
];

const FOCUS_ES: Readonly<Record<string, string>> = { less: 'mantener', same: 'como está', more: 'mejorar mucho' };
const FOCUS_SPORT_ES: Readonly<Record<string, string>> = { swim: 'natación', bike: 'bici', run: 'carrera', strength: 'fuerza' };

function focusText(focus: Record<string, unknown>): string {
  return Object.entries(focus)
    .filter(([sport, v]) => sport in FOCUS_SPORT_ES && typeof v === 'string')
    .map(([sport, v]) => `${FOCUS_SPORT_ES[sport]} ${FOCUS_ES[v as string] ?? String(v)}`)
    .join(', ');
}

const SPORT_LABEL: Readonly<Record<string, string>> = { run: 'Carrera', bike: 'Bici', swim: 'Natación' };

function zoneLines(zones: Record<string, unknown>): string[] {
  const lines = (['run', 'bike', 'swim'] as const).flatMap((sport) => {
    const rows = Object.entries(asRecord(zones[sport])).map(([zone, text]) => `${zone} ${String(text)}`);
    return rows.length > 0 ? [`  ${SPORT_LABEL[sport]}: ${rows.join(' · ')}`] : [];
  });
  const missing = list(zones.missing);
  return [...lines, ...(missing ? [`  Le falta medir (usa RPE y sensaciones; sugiere Tú › Perfil): ${missing}`] : [])];
}

function availabilityLine(a: Record<string, unknown>, maxDays: number | null): string {
  const windows = Array.isArray(a.windows) ? a.windows.map((w) => `${String(asRecord(w).day)} ${String(asRecord(w).start)}-${String(asRecord(w).end)}`).join(', ') : '';
  const parts = [
    a.mode === 'auto' ? `automática (${maxDays ? '' : 'entrena lo máximo con cabeza, '}sin horas ni descanso fijados)` : `manual, ${String(a.weeklyHoursTarget ?? '?')} h/semana como máximo`,
    maxDays ? `quiere entrenar ${maxDays} días a la semana como mucho (junta dos sesiones un día antes que abrir otro)` : '',
    a.normalWeekHours !== undefined ? `semana normal ${String(a.normalWeekHours)} h` : '',
    a.restDay ? `descanso ${String(a.restDay)}` : '',
    `días largos ${list(a.longSessionDays) || '—'}`,
    `piscina ${list(a.poolDays) || '—'}`,
    windows ? `franjas ${windows}` : '',
  ].filter(Boolean);
  return `  Disponibilidad: ${parts.join(' · ')}`;
}

function prefsLines(prefs: unknown): string[] {
  if (!isRecord(prefs)) return ['  Forma de entrenar: automática'];
  const fixed = Array.isArray(prefs.fixedSessions)
    ? prefs.fixedSessions.map((f) => `${String(asRecord(f).day)} ${String(asRecord(f).start ?? '')} ${String(asRecord(f).sport)} «${String(asRecord(f).title)}» ${String(asRecord(f).durationMin)}'`)
    : [];
  return [
    `  Forma de entrenar: ${String(prefs.summary ?? '')}`,
    ...(prefs.longRideDays ? [`  Bici larga: ${list(prefs.longRideDays)}`] : []),
    ...(prefs.longRunDays ? [`  Tirada larga: ${list(prefs.longRunDays)}`] : []),
    ...(fixed.length > 0 ? [`  Sesiones fijas de cada semana (ya cuentan en el volumen): ${fixed.join(' | ')}`] : []),
  ];
}

/** «ATLETA»: profile, thresholds, zones (when `withZones`), watch, availability and way of training. */
export function athleteSection(context: PlanningContext, withZones: boolean): string {
  const a = context.athlete;
  const lines = [
    `  ${String(a.name ?? 'Atleta')}, nivel ${LEVEL_ES[String(a.level)] ?? String(a.level ?? '?')}, deportes: ${list(a.sports)}, reloj: ${String(a.watchBrand ?? 'garmin')}`,
    `  Umbrales: ${fields(asRecord(a.thresholds), THRESHOLD_FIELDS) || 'sin medir'}`,
    ...(withZones ? ['  Zonas (copia sus cifras):', ...zoneLines(asRecord(a.zones))] : []),
    availabilityLine(asRecord(a.availability), context.phase.maxDays),
    ...prefsLines(a.trainingPrefs),
  ];
  return `ATLETA:\n${lines.join('\n')}`;
}

/** «LO QUE SABES DE ÉL»: what the athlete told the coach and the notes the coach keeps. */
export function knowsSection(context: PlanningContext): string {
  const ctx = context.athlete.context;
  const notes = typeof context.athlete.coachNotes === 'string' ? context.athlete.coachNotes.trim() : '';
  const lines: string[] = [];
  if (isRecord(ctx)) {
    lines.push(`  Su contexto: ${String(ctx.summary ?? '')}`);
    const focus = asRecord(ctx.sportFocus);
    const focusLine = focusText(focus);
    if (focusLine) lines.push(`  Foco por deporte: ${focusLine}`);
    if (Array.isArray(ctx.periods)) {
      lines.push(...ctx.periods.map((p) => `  Época: ${String(asRecord(p).kind)} ${String(asRecord(p).from)}–${String(asRecord(p).to)} ${String(asRecord(p).label ?? '')}`.trimEnd()));
    }
  }
  if (notes) lines.push(`  Notas (lo que has ido recordando; respétalas y no las repitas en memory):\n${notes.split('\n').map((l) => `    ${l}`).join('\n')}`);
  return lines.length > 0 ? `LO QUE SABES DE ÉL:\n${lines.join('\n')}` : '';
}
