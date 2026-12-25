/**
 * State sections of the dossier (docs/COACH.md §4.5): how the athlete is (trends
 * with figures, watch signals, check-in, relief), the week, races and season,
 * the imprevistos and the recent proposals. Spanish text, no JSON. Pure.
 */
import { dayLabel } from '../planning/agenda.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { MetricTrend, ProposalView, Trends } from '../planning/trends.ts';
import { fields, figure, isRecord, minutesText, outOf5, signed, unit } from './dossier-format.ts';
import type { FieldSpec } from './dossier-format.ts';
import { runCapText } from './run-cap.ts';
import { sportLabel } from '../planning/labels.ts';
import { addDays } from '../dates.ts';
import type { ISODate, Workout } from '../types.ts';
import { DIET_LABEL } from '../planning/domain/nutritionTargets.ts';

const CHECKIN_FIELDS: readonly FieldSpec[] = [
  { key: 'sleepQuality', label: 'calidad de sueño', show: outOf5 },
  { key: 'sleepHours', label: 'sueño', show: unit('h', 1) },
  { key: 'fatigue', label: 'fatiga', show: outOf5 },
  { key: 'soreness', label: 'agujetas', show: outOf5 },
  { key: 'stress', label: 'estrés', show: outOf5 },
  { key: 'motivation', label: 'motivación', show: outOf5 },
];

const METRIC_FIELDS: readonly FieldSpec[] = [
  { key: 'hrvMs', label: 'VFC', show: unit('ms') },
  { key: 'restingHr', label: 'FC en reposo', show: unit('ppm') },
  { key: 'sleepHours', label: 'sueño', show: unit('h', 1) },
  { key: 'sleepScore', label: 'puntuación de sueño' },
  { key: 'bodyBattery', label: 'Body Battery' },
  { key: 'trainingReadiness', label: 'disposición para entrenar' },
  { key: 'stressAvg', label: 'estrés medio' },
  { key: 'vo2max', label: 'VO2máx' },
];

/** «Sueño: anoche 6 h · esta semana 6,5 h de media (2 noches) · 7 días 6,6 · 14 días 6,9 (-0,3) · 28 días 7,0». */
function metricLine(label: string, unit: string, t: MetricTrend, today: ISODate, digits = 0, last = 'última'): string | null {
  if (t.last === null) return null;
  // A reading from days ago is dated, and its gap to the 14-day average does not describe today.
  const stale = t.lastDate !== null && t.lastDate < addDays(today, -1);
  const lastText = t.lastDate !== null && (stale || (last === 'anoche' && t.lastDate !== today)) ? `última (${dayLabel(t.lastDate)})` : last;
  const week = t.week ? `esta semana ${figure(t.week.avg, digits)} ${unit} de media (${t.week.nights} ${t.week.nights === 1 ? 'noche' : 'noches'})` : '';
  const parts = [
    `${lastText} ${figure(t.last, digits)} ${unit}`,
    week,
    t.avg7 !== null && t.avg7 !== undefined ? `7 días ${figure(t.avg7, digits)}` : '',
    t.avg14 !== null ? `14 días ${figure(t.avg14, digits)}${t.diff14 !== null && !stale ? ` (${signed(t.diff14, digits)})` : ''}` : '',
    t.avg28 !== null ? `28 días ${figure(t.avg28, digits)}` : '',
  ].filter(Boolean);
  return `  ${label}: ${parts.join(' · ')}`;
}

function trendLines(trends: Trends, today: ISODate): string[] {
  const { load, adherence14: a } = trends;
  const loadLine =
    load.avg4w !== null && load.ratio !== null
      ? `  Carga de 7 días: ${figure(load.last7, 0)} frente a ${figure(load.avg4w, 0)} de media de las 4 semanas anteriores (×${figure(load.ratio, 2)})`
      : null;
  const adherence = a.planned > 0 ? `  Últimos 14 días: ${a.completed} de ${a.planned} sesiones hechas${a.skipped > 0 ? `, ${a.skipped} saltadas` : ''}` : null;
  return [metricLine('VFC', 'ms', trends.hrv, today), metricLine('FC en reposo', 'ppm', trends.restingHr, today), metricLine('Sueño', 'h', trends.sleepHours, today, 1, 'anoche'), loadLine, adherence].filter(
    (l): l is string => l !== null,
  );
}

function wellnessLines(w: PlanningContext['wellness']): string[] {
  const lines: string[] = [];
  const { readiness, illness, stressSleep } = w;
  if (readiness.level !== 'unknown') lines.push(`  Señales del reloj (${readiness.level}): ${readiness.signals.join('; ') || 'sin alertas'}`);
  if (illness) lines.push(`  Posible enfermedad (wellness.illness, ${illness.outcome}): ${illness.message} ${illness.reasons.join('; ')}`.trim());
  if (stressSleep) {
    lines.push(`  Estrés y sueño (wellness.stressSleep, ${stressSleep.level}): ${stressSleep.message} easeDays ${stressSleep.easeDays}; suggestedBedtime ${stressSleep.suggestedBedtime}`);
  }
  const checkin = w.checkins[w.checkins.length - 1];
  if (checkin) {
    const journal = Array.isArray(checkin.journal) ? ` · ${checkin.journal.filter((j): j is string => typeof j === 'string').join('; ')}` : '';
    const when = typeof checkin.date === 'string' ? ` (${dayLabel(checkin.date)})` : '';
    lines.push(`  Último check-in${when}: ${fields(checkin, CHECKIN_FIELDS)}${journal}`);
  }
  const nights = w.metrics.slice(-3).map((m) => `${typeof m.date === 'string' ? dayLabel(m.date) : '?'}: ${fields(m, METRIC_FIELDS)}`);
  if (nights.length > 0) lines.push(`  Métricas del reloj (últimas noches): ${nights.join(' | ')}`);
  return lines;
}

function reliefLines(relief: PlanningContext['relief']): string[] {
  return relief
    .filter((r) => r.reasons.length > 0 || r.decision !== null)
    .map((r) => `  ¿Bajo la carga? semana del ${dayLabel(r.weekStart)}: decision=${r.decision ?? 'null'}${r.reasons.length > 0 ? `; reasons: ${r.reasons.map((x) => `${x.reason} (${x.detail})`).join('; ')}` : ''}`);
}

/** «CÓMO ESTÁ»: trends with figures, watch signals, check-in, relief. */
export function stateSection(context: PlanningContext): string {
  const lines = [...trendLines(context.trends, context.today), ...wellnessLines(context.wellness), ...reliefLines(context.relief)];
  return lines.length > 0 ? `CÓMO ESTÁ:\n${lines.join('\n')}` : '';
}

/** «SEMANA»: type, done, planned, target and the run cap, for this week and the next. */
export function weekSection(context: PlanningContext, workouts?: readonly Workout[]): string {
  const { phase, week, nextWeek } = context;
  const target = phase.targetMinutes !== null ? ` · objetivo ${minutesText(phase.targetMinutes)}` : '';
  const cap = runCapText(workouts, context);
  const race = phase.raceInWeek ? ` · carrera esta semana: ${phase.raceInWeek.name}` : '';
  const lines = [
    `SEMANA del ${dayLabel(context.weekStart)} (${phase.weekLabel}, ${phase.label}${phase.adjusted ? ', ajustada en el plan general' : ''}): foco «${phase.focus}» · hecho ${minutesText(week.totals.completedMin)} · planificado ${minutesText(week.totals.plannedMin)}${target}${cap}${race}`,
  ];
  if (nextWeek) lines.push(`SEMANA SIGUIENTE del ${dayLabel(nextWeek.weekStart)}: planificado ${minutesText(nextWeek.totals.plannedMin)}`);
  return lines.join('\n');
}

function raceLine(r: Record<string, unknown>): string {
  const prep = typeof r.prep === 'string' ? ` · prep ${r.prep}` : '';
  const goal = typeof r.goal === 'string' && r.goal ? ` · objetivo «${r.goal}»` : '';
  return `  ${String(r.name)} · ${String(r.date)} · ${String(r.distanceLabel ?? r.distance)} · ${String(r.priority)} · faltan ${String(r.daysToRace)} días${prep}${goal}`;
}

/** «CARRERAS Y TEMPORADA»; the season rows only when the message or the mode needs them. */
export function seasonSection(context: PlanningContext, withRows: boolean): string {
  const races = context.races.filter(isRecord).map(raceLine);
  const season = context.season;
  const rows = withRows
    ? season.weeks.map((w) => `  ${w.weekStart} ${w.label} (${w.phaseLabel}) ${minutesText(w.targetMinutes)}${w.focus ? ` · ${w.focus}` : ''}${w.adjusted ? ' · ajustada' : ''}${w.fixed ? ' · fija' : ''}${w.race ? ` · ${w.race}` : ''}`)
    : [];
  const head = [season.summary, ...(season.warnings ?? [])].filter(Boolean).join(' ');
  const lines = [...(races.length > 0 ? ['Carreras:', ...races] : []), ...(head ? [`Temporada: ${head}`] : []), ...(rows.length > 0 ? ['Próximas semanas (fija = no admite ajuste):', ...rows] : [])];
  return lines.length > 0 ? `CARRERAS Y TEMPORADA:\n${lines.join('\n')}` : '';
}

/** Recent weeks' volume, only for status and season questions. */
export function loadHistorySection(context: PlanningContext): string {
  // Weeks without any recorded training say nothing: skip them.
  const weeks = context.loadHistory.filter((w) => w.completedMin > 0);
  if (weeks.length === 0) return '';
  const rows = weeks.map((w) => `  ${w.weekStart}: ${minutesText(w.completedMin)} en ${w.completedSessions} sesiones, carga ${figure(w.load, 0)}`);
  return `SEMANAS ANTERIORES:\n${rows.join('\n')}`;
}

/** What the athlete has set for the days ahead («Sitios y tiempo», «Máximo por día»); empty without limits. */
export function dayLimitsSection(context: PlanningContext): string {
  const rows = (context.dayLimits ?? []).map((l) => {
    const place = l.noSports ? `está en ${l.city ?? 'otra ciudad'}: no puede hacer ${l.noSports.map((s) => sportLabel(s).toLowerCase()).join(', ')}` : '';
    const max = l.maxMinutes === undefined ? '' : `máximo ${minutesText(l.maxMinutes)} en total`;
    const trainer = l.onlyTrainer ? `en ${l.city ?? 'esa ciudad'} solo tiene rodillo` : '';
    return `  ${dayLabel(l.date)}: ${[place, trainer, max].filter(Boolean).join(' · ')}`;
  });
  return rows.length > 0 ? `LÍMITES POR DÍA (respétalos):\n${rows.join('\n')}` : '';
}

export function lifeEventsSection(context: PlanningContext): string {
  const rows = context.lifeEvents.filter(isRecord).map((e) => {
    const until = e.endDate && e.endDate !== e.startDate ? `–${String(e.endDate)}` : '';
    const area = e.bodyArea ? `, zona ${String(e.bodyArea)}` : '';
    const notes = e.notes ? ` · ${String(e.notes)}` : '';
    return `  ${String(e.kindLabel ?? e.kind)}: ${String(e.title)} (${String(e.startDate)}${until}), gravedad ${String(e.severity ?? '?')}${area}${notes}`;
  });
  return rows.length > 0 ? `IMPREVISTOS REGISTRADOS:\n${rows.join('\n')}` : '';
}

const SOURCE_ES: Readonly<Record<ProposalView['source'], string>> = { ai_coach: 'tú (coach de la app)', claude: 'Claude', rules: 'el motor de reglas' };
const PROPOSAL_STATUS_ES: Readonly<Record<ProposalView['status'], string>> = {
  pending: 'pendiente',
  applied: 'aceptada',
  partially_applied: 'aceptada en parte',
  discarded: 'descartada',
};

/** Pending and recent proposals with their origin, so the coach does not contradict or repeat them. */
export function proposalsSection(proposals: readonly ProposalView[]): string {
  if (proposals.length === 0) return '';
  const rows = proposals.slice(0, 5).map((p) => `  ${SOURCE_ES[p.source]} · ${p.ago} · ${PROPOSAL_STATUS_ES[p.status]}: ${p.summary || `${p.changes.length} cambios`}`);
  return `PROPUESTAS RECIENTES:\n${rows.join('\n')}`;
}

const rangeText = ({ min, max }: { min: number; max: number }): string => `${min}-${max}`;

/** Diet and allergies alone, in every dossier; nothing when there is nothing to respect. */
export function dietSection({ food }: PlanningContext): string {
  if (!food || (food.allergies.length === 0 && food.diet === DIET_LABEL.omnivore)) return '';
  return `SI HABLÁIS DE COMIDA: dieta ${food.diet}; ALERGIAS E INTOLERANCIAS (nunca recomiendes nada que las lleve): ${food.allergies.join(', ') || 'ninguna indicada'}`;
}

export function nutritionSection(context: PlanningContext): string {
  const meals = (context.nutrition ?? []).slice(-8).map((n) => {
    const figures = [n.kcal ? `${String(n.kcal)} kcal` : '', n.carbsG ? `${String(n.carbsG)} g de hidratos` : '', n.proteinG ? `${String(n.proteinG)} g de proteína` : ''];
    return `  ${String(n.date)} ${String(n.meal)}: ${[String(n.description), ...figures].filter(Boolean).join(' · ')}`;
  });
  const { food } = context;
  const blocks: string[] = [];
  if (food) {
    const rows = [
      `  Dieta: ${food.diet}`,
      `  ALERGIAS E INTOLERANCIAS (nunca recomiendes nada que las lleve): ${food.allergies.join(', ') || 'ninguna indicada'}`,
      ...(food.dislikes.length > 0 ? [`  No le gusta: ${food.dislikes.join(', ')}`] : []),
      ...food.targets
        .slice(0, 2)
        .map((t) => `  Objetivo del ${t.date} (${t.level}): ${rangeText(t.carbsG)} g de hidratos, ${rangeText(t.proteinG)} g de proteína, ${rangeText(t.kcal)} kcal en todo el día`),
    ];
    blocks.push(`SU ALIMENTACIÓN:\n${rows.join('\n')}`);
  }
  if (meals.length > 0) blocks.push(`COMIDAS APUNTADAS (puede faltar alguna):\n${meals.join('\n')}`);
  return blocks.join('\n');
}
