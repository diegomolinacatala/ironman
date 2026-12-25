// GENERATED MIRROR of src/domain/season.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * Season overview ("Plan → General"): the weeks from now to the target race at
 * a glance — what each week is for (carga, más volumen, descarga, afinamiento,
 * carrera…), its target hours and the coach's why — without planning
 * individual workouts. Built from `phaseFor` per Monday plus the week-level
 * overrides (`WeekPlan`) set by the athlete, the coach or Claude; the weekly
 * planner honours the same overrides through `applyWeekPlan`.
 *
 * Overrides only apply to prep/base/build weeks without a race: taper, race,
 * transition and post-race weeks always follow the periodization.
 *
 * PURE and mirrored verbatim to supabase/functions/_shared/planning/domain by
 * scripts/sync-domain-mirror.mjs (a test fails when they drift): import only
 * constants, dates, periodization and types here.
 */
import {
  BLOCK_PROGRESSION_21,
  BLOCK_PROGRESSION_31,
  RECOVERY_FACTOR_21,
  RECOVERY_FACTOR_31,
  TRANSITION_FACTOR,
  VOLUME_CURVE,
  type Subphase,
} from './constants.ts';
import { addDays, diffDays, startOfWeek } from './dates.ts';
import { distanceKindOf, phaseFor, racePrepOf, type Phase, type PhaseInfo, type SpecificPrep } from './periodization.ts';
import type { AthleteLevel, ISODate, Race, RaceDistance, RacePrep, WeekPlan, WeekPlanDraft, WeekPlanKind } from './types.ts';

/** What a week is for, in coach words. */
export type SeasonWeekKind = WeekPlanKind | 'taper' | 'race' | 'transition';

export interface SeasonWeek {
  /** Monday. */
  weekStart: ISODate;
  /** 1-based position in the overview. */
  number: number;
  kind: SeasonWeekKind;
  /** "Carga", "Más volumen", "Vuelta a la carga", "Descarga", "Semana libre", "Pico", "Afinamiento", "Carrera"… */
  label: string;
  phase: Phase;
  /** "Base 2", "Construcción 1", "Mantenimiento"… */
  phaseLabel: string;
  /** What the week works on (periodization focus, or the override's). */
  focus: string;
  /** Why the week looks like this. */
  why: string;
  volumeFactor: number;
  /** Target training minutes (multiple of 5). */
  targetMinutes: number;
  /** Change vs the previous week (0.1 = +10 %); null for the first week. */
  trend: number | null;
  /** Race this week (target race, or a B/C race), else null. */
  race: Race | null;
  /** Override applied to this week, if any. */
  plan: WeekPlan | null;
  /** Whether a WeekPlan may change this week. */
  editable: boolean;
  isCurrent: boolean;
}

export interface SeasonOverview {
  targetRace: Race | null;
  weeks: SeasonWeek[];
  /** Distinct periodization warnings (plan too short, races too close…). */
  warnings: string[];
  /** One sentence ("Hasta Valencia: 2 semanas de carga, 1 de afinamiento y la de carrera."). */
  summary: string;
}

export interface SeasonInput {
  today: ISODate;
  races: readonly Race[];
  level?: AthleteLevel;
  /**
   * The athlete's manual weekly hours (a normal week); null = automatic
   * availability (`autoWeeklyHours` for the level and each week's target race).
   */
  weeklyHoursTarget: number | null;
  autoVolume?: AutoVolume;
  weekPlans?: readonly WeekPlan[];
  /** Weeks to show without a target race (default 8). */
  horizonWeeks?: number;
  /**
   * Completed minutes of the weeks before this one (oldest first): a short-notice
   * plan gets base + build when they already cover the base (periodization `PhaseOptions`).
   */
  recentWeeklyMinutes?: readonly number[];
}

/** The part of the athlete's availability that decides the weekly hours (client and server shapes). */
export interface WeeklyHoursSource {
  /** 'manual' = `weeklyHoursTarget`; anything else (absent included) = automatic. */
  mode?: string | null;
  weeklyHoursTarget?: number | null;
}

/**
 * Automatic availability: weekly hours of a normal load week (volume factor
 * 1.0, the last build weeks) per race distance and level — ambitious but
 * sensible for an age grouper training "as much as the calendar allows".
 * The phase scales them (base ≈ 60–85 %, descarga ≈ 60 %, afinamiento…), the
 * ramp cap (plannerSupport `rampCapMinutes`) keeps jumps safe and the planner
 * never asks for more than the calendar's free time.
 */
export const AUTO_PEAK_HOURS: Readonly<Record<RaceDistance | 'none', Readonly<Record<AthleteLevel, number>>>> = {
  sprint: { beginner: 6, intermediate: 8, advanced: 10 },
  olympic: { beginner: 7, intermediate: 10, advanced: 12 },
  half: { beginner: 9, intermediate: 12, advanced: 15 },
  full: { beginner: 11, intermediate: 15, advanced: 18 },
  run_5k: { beginner: 4, intermediate: 6, advanced: 8 },
  run_10k: { beginner: 5, intermediate: 7, advanced: 9 },
  run_half: { beginner: 6, intermediate: 8, advanced: 10 },
  run_marathon: { beginner: 7, intermediate: 9, advanced: 12 },
  other: { beginner: 6, intermediate: 9, advanced: 11 },
  none: { beginner: 6, intermediate: 9, advanced: 11 },
};

/** Automatic weekly hours of a normal week (factor 1.0) for the level and the target race distance. */
export function autoWeeklyHours(level: AthleteLevel | null | undefined, distance: RaceDistance | null | undefined): number {
  const row = AUTO_PEAK_HOURS[distance ?? 'none'] ?? AUTO_PEAK_HOURS.none;
  return row[level ?? 'intermediate'] ?? row.intermediate;
}

/** Automatic target minutes of a week with this volume factor (multiple of 5). */
export function autoWeeklyMinutes(level: AthleteLevel | null | undefined, distance: RaceDistance | null | undefined, volumeFactor: number): number {
  return round5(autoWeeklyHours(level, distance) * 60 * volumeFactor);
}

/** The athlete's manual weekly hours, or null when availability is automatic (the default). */
export function manualWeeklyHours(source: WeeklyHoursSource | null | undefined): number | null {
  if (!source || source.mode !== 'manual') return null;
  const hours = source.weeklyHoursTarget;
  return typeof hours === 'number' && Number.isFinite(hours) && hours >= 0 ? hours : null;
}

/** What the athlete's days a week and aim do to the automatic hours (`autoVolume`, athleteContext.ts); absent = nothing told. */
export interface AutoVolume {
  /** Part of the automatic hours. */
  share: number;
  /** Least minutes of a normal week or a descarga. */
  minMinutes: number;
}

/** Hours of a full load week: the manual maximum, else the automatic ones for the level, the distance and the athlete's days and aim. */
export function weeklyHoursFor(
  manual: number | null | undefined,
  level: AthleteLevel | null | undefined,
  distance: RaceDistance | null | undefined,
  volume?: AutoVolume,
): number {
  if (typeof manual === 'number' && Number.isFinite(manual) && manual >= 0) return manual;
  return Math.round(autoWeeklyHours(level, distance) * (volume?.share ?? 1) * 10) / 10;
}

/** Target minutes of a week (multiple of 5): weekly hours (manual or automatic) × its volume factor. */
export function weeklyTargetMinutes(
  manual: number | null | undefined,
  level: AthleteLevel | null | undefined,
  info: Pick<PhaseInfo, 'volumeFactor' | 'targetRace'>,
): number {
  return round5(weeklyHoursFor(manual, level, info.targetRace?.distance ?? null) * 60 * info.volumeFactor);
}

/** A descarga with automatic availability keeps at least this share of the athlete's habitual volume. [H] */
export const HABITUAL_RECOVERY_SHARE = 0.6;

/** Weeks whose volume follows the race (taper, race, after the race): the habitual volume does not lift them. */
const NO_HABITUAL_FLOOR: readonly Phase[] = ['peak', 'taper', 'race_week', 'recovery', 'transition'];

/** Average completed minutes of the recent weeks (oldest first); null with < 2 weeks or no training. */
export function habitualWeeklyMinutes(recent: readonly number[] | null | undefined): number | null {
  const weeks = (recent ?? []).filter((m) => Number.isFinite(m) && m >= 0);
  if (weeks.length < 2 || weeks.every((m) => m === 0)) return null;
  return weeks.reduce((s, m) => s + m, 0) / weeks.length;
}

/**
 * Automatic availability: a normal prep/base/build week never asks for less
 * than the athlete's habitual volume (the average of the recent weeks) and a
 * descarga never for less than 60 % of it, both capped by the automatic peak
 * hours (`weeklyHours`), nor less than `minMinutes` (`AutoVolume`). 0 = no floor:
 * nothing known, taper/race/post-race weeks, or a week the athlete set to
 * «Semana libre» or to explicit minutes. The planner's ramp cap still applies on top.
 */
export function habitualFloorMinutes(
  info: Pick<PhaseInfo, 'phase' | 'isRecoveryWeek'>,
  weeklyHours: number,
  recent: readonly number[] | null | undefined,
  plan?: Pick<WeekPlan, 'kind' | 'targetMinutes'> | null,
  minMinutes = 0,
): number {
  if (NO_HABITUAL_FLOOR.includes(info.phase)) return 0;
  if (plan && (plan.kind === 'rest' || (typeof plan.targetMinutes === 'number' && Number.isFinite(plan.targetMinutes)))) return 0;
  const habitual = habitualWeeklyMinutes(recent) ?? 0;
  const floor = info.isRecoveryWeek ? habitual * HABITUAL_RECOVERY_SHARE : habitual;
  return Math.max(minMinutes, Math.min(floor, weeklyHours * 60));
}

export interface WeekMinutesInput {
  /** Hours of a normal week (manual or automatic). */
  weeklyHours: number;
  /** The week's phase with its override applied. */
  info: Pick<PhaseInfo, 'phase' | 'isRecoveryWeek' | 'volumeFactor'>;
  /** Automatic availability: the habitual volume sets a floor. */
  auto: boolean;
  /** Completed minutes of the weeks before the current one (oldest first). */
  recentWeeklyMinutes?: readonly number[] | null;
  plan?: Pick<WeekPlan, 'kind' | 'targetMinutes'> | null;
  /** Automatic availability: least minutes of the week (`AutoVolume`). */
  minMinutes?: number;
}

/** Target minutes of a week before rounding: weekly hours × factor, lifted to the habitual floor in automatic mode, never over the athlete's own hours in manual. */
export function weekMinutesFor(input: WeekMinutesInput): number {
  const curve = input.weeklyHours * 60 * input.info.volumeFactor;
  if (!input.auto) {
    // The athlete's hours are a maximum: only minutes set for that very week go over them.
    const explicit = typeof input.plan?.targetMinutes === 'number' && Number.isFinite(input.plan.targetMinutes);
    return explicit ? curve : Math.min(curve, input.weeklyHours * 60);
  }
  return Math.max(curve, habitualFloorMinutes(input.info, input.weeklyHours, input.recentWeeklyMinutes, input.plan, input.minMinutes));
}

/** Labels and help for the override picker. */
export const WEEK_PLAN_OPTIONS: Readonly<Record<WeekPlanKind, { label: string; help: string }>> = {
  load: { label: 'Carga', help: 'Semana normal de entrenamiento.' },
  push: { label: 'Más volumen', help: 'Un 10 % más que una semana de carga.' },
  recovery: { label: 'Descarga', help: 'Alrededor de un 40 % menos para asimilar el trabajo.' },
  rest: { label: 'Semana libre', help: 'Vacaciones, exámenes o viaje: casi sin plan.' },
};

const MAX_WEEKS = 52;
const DEFAULT_HORIZON = 8;
const PUSH_FACTOR = 1.1;
const MAX_FACTOR = 1.6;

const SUBPHASE_LABEL: Readonly<Record<Subphase, string>> = {
  prep: 'Preparación',
  base1: 'Base 1',
  base2: 'Base 2',
  base3: 'Base 3',
  build1: 'Construcción 1',
  build2: 'Construcción 2',
  maintenance: 'Mantenimiento',
};

const PHASE_LABEL: Readonly<Record<Phase, string>> = {
  prep: 'Preparación',
  base: 'Base',
  build: 'Construcción',
  peak: 'Pico',
  taper: 'Afinamiento',
  race_week: 'Semana de carrera',
  recovery: 'Recuperación',
  transition: 'Transición',
};

const LOAD_WHY: Readonly<Record<Subphase, string>> = {
  prep: 'Vuelta a la rutina: fondo suave, técnica y fuerza general.',
  base1: 'Base: volumen en zona 2 y técnica; la intensidad, mínima.',
  base2: 'Base: más horas en zona 2 y aparece el tempo.',
  base3: 'Base: el volumen más alto de la base, con algo de umbral.',
  build1: 'Construcción: ritmo de carrera, series al umbral y bricks. Son las semanas que más pesan.',
  build2: 'Construcción: lo más específico del plan, al ritmo de tu carrera.',
  maintenance: 'Sin carrera a la vista: mantienes la forma con descargas cada pocas semanas.',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round5(n: number): number {
  return Math.max(0, Math.round(n / 5) * 5);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Whether a WeekPlan may change this week: prep/base/build weeks without a race. */
export function canOverride(info: PhaseInfo): boolean {
  return (info.phase === 'prep' || info.phase === 'base' || info.phase === 'build') && info.raceInWeek === null;
}

/** Volume factor the week would have as a normal load week. */
function loadFactorOf(info: PhaseInfo): number {
  if (!info.isRecoveryWeek) return info.volumeFactor;
  const distance = info.targetRace?.distance ?? null;
  const curve = VOLUME_CURVE[distance === 'full' ? 'full' : distanceKindOf(distance)];
  const subphase = info.subphase ?? 'maintenance';
  if (subphase !== 'maintenance' || !info.targetRace) return curve[subphase];
  const firstLoad = (info.cadence === '3:1' ? BLOCK_PROGRESSION_31 : BLOCK_PROGRESSION_21)[0];
  return Math.min(curve.maintenance, curve.base1 * firstLoad);
}

function overrideOf(info: PhaseInfo, kind: WeekPlanKind): Pick<PhaseInfo, 'isRecoveryWeek' | 'volumeFactor' | 'focus'> {
  const load = loadFactorOf(info);
  const recovery = info.cadence === '3:1' ? RECOVERY_FACTOR_31 : RECOVERY_FACTOR_21;
  switch (kind) {
    case 'load':
      return {
        isRecoveryWeek: false,
        volumeFactor: load,
        focus: info.isRecoveryWeek ? 'Semana de carga en lugar de descarga: sigue construyendo, pero vigila el cansancio.' : info.focus,
      };
    case 'push':
      return { isRecoveryWeek: false, volumeFactor: load * PUSH_FACTOR, focus: 'Semana de más volumen: subimos un 10 % y mantenemos la intensidad.' };
    case 'recovery':
      return { isRecoveryWeek: true, volumeFactor: load * recovery, focus: 'Semana de descarga: asimilamos el trabajo.' };
    case 'rest':
      return { isRecoveryWeek: true, volumeFactor: TRANSITION_FACTOR, focus: 'Semana libre: actividad suave, sin estructura.' };
  }
}

/**
 * The week's phase info with the athlete's override applied (volume, descarga
 * flag, focus). Unchanged without a plan or when the week cannot be overridden.
 */
export function applyWeekPlan(info: PhaseInfo, plan: WeekPlan | WeekPlanDraft | null | undefined, weeklyHoursTarget: number): PhaseInfo {
  if (!plan || !canOverride(info)) return info;
  const next = overrideOf(info, plan.kind);
  const minutes = plan.targetMinutes;
  const factor = typeof minutes === 'number' && Number.isFinite(minutes) && weeklyHoursTarget > 0 ? minutes / (weeklyHoursTarget * 60) : next.volumeFactor;
  const note = plan.note?.trim();
  return {
    ...info,
    ...next,
    volumeFactor: round2(clamp(factor, 0, MAX_FACTOR)),
    focus: note ? `${next.focus} ${note}` : next.focus,
  };
}

function kindOf(info: PhaseInfo, plan: WeekPlan | null): SeasonWeekKind {
  if (plan && canOverride(info)) return plan.kind;
  if (info.phase === 'race_week' || info.raceInWeek !== null) return 'race';
  if (info.phase === 'taper' || info.phase === 'peak') return 'taper';
  if (info.phase === 'transition') return 'transition';
  if (info.phase === 'recovery' || info.isRecoveryWeek) return 'recovery';
  return 'load';
}

function raceLabel(info: PhaseInfo): string {
  const race = info.raceInWeek;
  return race && race.id !== info.targetRace?.id ? `Carrera ${race.priority}` : 'Carrera';
}

function labelOf(kind: SeasonWeekKind, info: PhaseInfo, trend: number | null, prev: SeasonWeekKind | null): string {
  switch (kind) {
    case 'race':
      return raceLabel(info);
    case 'taper':
      return info.phase === 'peak' ? 'Pico' : 'Afinamiento';
    case 'transition':
      return 'Transición';
    case 'recovery':
      return info.phase === 'recovery' ? 'Recuperación' : 'Descarga';
    case 'rest':
      return 'Semana libre';
    case 'push':
      return 'Más volumen';
    case 'load':
      if (prev === 'recovery' || prev === 'rest' || prev === 'transition') return 'Vuelta a la carga';
      return trend !== null && trend >= 0.04 ? 'Más volumen' : 'Carga';
  }
}

/** Why the week of a B/C race looks like it does, by how the athlete prepares it. */
const MINOR_RACE_WHY: Readonly<Record<RacePrep, (priority: string) => string>> = {
  training: (p) => `Carrera ${p}: la haces como un entreno de calidad, sin afinar; como mucho, el día antes suave.`,
  taper: (p) => `Carrera ${p}: mini-afinamiento de 3–5 días para llegar fresco sin perder el hilo del plan.`,
  specific: (p) => `Carrera ${p}: mini-afinamiento de 3–5 días tras dos semanas con sesiones a su ritmo; luego, a por tu carrera A.`,
};

function raceWhy(info: PhaseInfo): string {
  const race = info.raceInWeek ?? info.targetRace;
  const prep = race && race.id !== info.targetRace?.id ? racePrepOf(race) : null;
  if (race && prep) return MINOR_RACE_WHY[prep](race.priority);
  return 'Activaciones cortas, descanso y confianza: el trabajo ya está hecho.';
}

/** "Preparación específica para Olímpico de Madrid: 2 sesiones a su ritmo; tu carrera A sigue mandando." */
function specificWhy(prep: SpecificPrep): string {
  const sessions = prep.sessions === 1 ? '1 sesión' : `${prep.sessions} sesiones`;
  return `Preparación específica para ${prep.race.name}: ${sessions} a su ritmo; tu carrera A sigue mandando.`;
}

function whyOf(kind: SeasonWeekKind, info: PhaseInfo): string {
  // A semana libre has no structure, so no race-pace sessions either.
  if (info.specificPrep && (kind === 'load' || kind === 'push' || kind === 'recovery')) return specificWhy(info.specificPrep);
  switch (kind) {
    case 'race':
      return raceWhy(info);
    case 'taper':
      return 'Bajamos volumen y mantenemos la intensidad para llegar fresco a la carrera.';
    case 'transition':
      return 'Después de la carrera: recupera cuerpo y cabeza antes de volver a construir.';
    case 'recovery':
      return info.phase === 'recovery'
        ? 'Tras la carrera: unos días suaves antes de retomar.'
        : 'Bajamos alrededor de un 40 % el volumen para asimilar lo trabajado: vuelves más fuerte a la carga.';
    case 'rest':
      return 'Semana libre: muévete si te apetece, sin plan. Volvemos con energía.';
    case 'push':
      return 'Subimos un 10 % para estimular más adaptación; si el cuerpo protesta, vuelve a la carga normal.';
    case 'load': {
      const subphase = info.subphase ?? 'maintenance';
      if (subphase === 'maintenance' && info.targetRace) return 'Base de mantenimiento: sostienes la forma hasta que empiece el plan hacia tu carrera.';
      return LOAD_WHY[subphase];
    }
  }
}

function weekCount(current: ISODate, target: Race | null, horizon: number | undefined): number {
  if (!target) return clamp(Math.round(horizon ?? DEFAULT_HORIZON), 1, MAX_WEEKS);
  const weeks = Math.round(diffDays(startOfWeek(target.date), current) / 7) + 1;
  return clamp(weeks, 1, MAX_WEEKS);
}

function joinEs(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

function countOf(weeks: readonly SeasonWeek[], kinds: readonly SeasonWeekKind[]): number {
  return weeks.filter((w) => kinds.includes(w.kind)).length;
}

function summaryOf(weeks: readonly SeasonWeek[], target: Race | null): string {
  if (weeks.length === 0) return '';
  const lastIsTargetRace = target !== null && weeks[weeks.length - 1]?.race?.id === target.id;
  const otherRaces = countOf(weeks, ['race']) - (lastIsTargetRace ? 1 : 0);
  const rest = countOf(weeks, ['rest']);
  const counts: [number, string][] = [
    [countOf(weeks, ['load', 'push']), 'de carga'],
    [countOf(weeks, ['recovery']), 'de descarga'],
    [rest, rest === 1 ? 'libre' : 'libres'],
    [countOf(weeks, ['taper']), 'de afinamiento'],
    [countOf(weeks, ['transition']), 'de transición'],
    [otherRaces, 'con otra carrera'],
  ];
  const parts = counts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  if (lastIsTargetRace) parts.push('la de carrera');
  if (!target) return `Sin carrera a la vista. Próximas ${weeks.length} semana${weeks.length === 1 ? '' : 's'}: ${joinEs(parts)}.`;
  // No total here: the hero already says how many weeks are left (race week excluded), and two
  // different counts in one card read as a contradiction.
  const [first, ...others] = parts;
  if (!first || first === 'la de carrera') return `Esta es tu semana de carrera: ${target.name}.`;
  const lead = first.replace(/^(\d+) /, (_m, n: string) => `${n} semana${n === '1' ? '' : 's'} `);
  return `Hasta ${target.name}: ${joinEs([lead, ...others])}.`;
}

/** Week-by-week overview from this week to the target race (or the next `horizonWeeks`). */
export function buildSeason(input: SeasonInput): SeasonOverview {
  const current = startOfWeek(input.today);
  const plans = new Map((input.weekPlans ?? []).map((p) => [p.weekStart, p] as const));
  const opts = { level: input.level, recentWeeklyMinutes: input.recentWeeklyMinutes };
  const first = phaseFor(current, input.races, opts);
  const target = first.targetRace;
  const count = weekCount(current, target, input.horizonWeeks);
  const weeks: SeasonWeek[] = [];
  const warnings = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const weekStart = addDays(current, i * 7);
    const raw = i === 0 ? first : phaseFor(weekStart, input.races, opts);
    raw.warnings.forEach((w) => warnings.add(w));
    const editable = canOverride(raw);
    const plan = editable ? (plans.get(weekStart) ?? null) : null;
    const hours = weeklyHoursFor(input.weeklyHoursTarget, input.level, raw.targetRace?.distance ?? null, input.autoVolume);
    const info = applyWeekPlan(raw, plan, hours);
    const targetMinutes = round5(
      weekMinutesFor({
        weeklyHours: hours,
        info,
        auto: input.weeklyHoursTarget === null,
        recentWeeklyMinutes: input.recentWeeklyMinutes,
        plan,
        minMinutes: input.autoVolume?.minMinutes,
      }),
    );
    const prev = weeks[weeks.length - 1] ?? null;
    const trend = prev && prev.targetMinutes > 0 ? round2((targetMinutes - prev.targetMinutes) / prev.targetMinutes) : null;
    const kind = kindOf(raw, plan);
    weeks.push({
      weekStart,
      number: i + 1,
      kind,
      label: labelOf(kind, raw, trend, prev?.kind ?? null),
      phase: raw.phase,
      phaseLabel: raw.subphase ? SUBPHASE_LABEL[raw.subphase] : PHASE_LABEL[raw.phase],
      focus: info.focus,
      why: whyOf(kind, raw),
      volumeFactor: info.volumeFactor,
      targetMinutes,
      trend,
      race: raw.phase === 'race_week' ? (raw.raceInWeek ?? raw.targetRace) : raw.raceInWeek,
      plan,
      editable,
      isCurrent: i === 0,
    });
  }
  return { targetRace: target, weeks, warnings: [...warnings], summary: summaryOf(weeks, target) };
}
