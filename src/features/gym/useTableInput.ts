/** What the generator needs to know about the athlete today (docs/GYM.md §2), from the data of the rest of the app. */
import { useEffect, useState } from 'react';

import { useAuth } from '@/data/context';
import { useExerciseLogs, useGymSettings, useLifeEvents, useProfile, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek, weekRange } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { TableInput } from '@/domain/gym/generator';
import { recommendLoad } from '@/domain/gym/progression';
import type { ExerciseLog, GymSettings } from '@/domain/gym/types';
import { isHardDay, workoutHardPoints } from '@/domain/hardness';
import type { Readiness } from '@/domain/readiness';
import { NO_RESTRICTION, restrictionsForDates } from '@/domain/restrictions';
import type { ISODate, LifeEvent, Profile, Workout } from '@/domain/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { useReadiness } from '@/features/checkin/useReadiness';
import { LIFE_EVENT_LOOKBACK_DAYS } from '@/features/events/lifeEventLookback';
import { readJson, StorageKeys, writeJson } from '@/lib/storage';
import { useToday } from '@/lib/useToday';

import { defaultGymSettings } from './settings/gymOptions';

interface AthleteToday {
  today: ISODate;
  profile: Pick<Profile, 'level'> | null | undefined;
  settings: GymSettings;
  events: readonly LifeEvent[] | undefined;
  logs: readonly ExerciseLog[] | undefined;
  /** Of today and tomorrow. */
  workouts: readonly Workout[] | undefined;
  readiness: Pick<Readiness, 'level' | 'illness'> | null;
}

const LEG_SPORTS: readonly Workout['sport'][] = ['bike', 'run', 'brick'];

/** What the planner sees in an event on that day: an injury lasts there at least its minimum rest, whatever its end says. */
const restrictionOn = (event: LifeEvent, day: ISODate) => restrictionsForDates([day], [event])[day] ?? NO_RESTRICTION;
/** The rest (a trip, an exam) says nothing about lifting weights. */
const ABOUT_HEALTH = /^(INJURY|ILLNESS|CARDIAC)/;

/** The planner's sentences for an injury say which sport replaces the run: here they would contradict the table under them. */
const RED_INJURY = 'Con una lesión fuerte, hoy descanso. Si no mejora, que la vea un médico o un fisio.';
const PLACED_INJURY = 'Esta tabla no carga la zona de tu lesión. Si algo te duele, para.';

/** A table input that knows whether the day has to be easy, whatever goal is asked for afterwards (`askedFor`). */
export type AthleteInput = TableInput & { easy: boolean };

/** What an injury or an illness asks for today. */
export interface TodayRestriction {
  /** No table and no session, alone or with somebody: the note takes their place. */
  noTraining: boolean;
  note: string;
}

/** Days away after which `recommendLoad` takes the most off. */
const LONG_AWAY = 60;

/** The weights of before `since`, as this athlete would come back to them after two months without lifting. What was lifted later is light already. */
function easedLogs(logs: readonly ExerciseLog[], since: ISODate, today: ISODate): ExerciseLog[] {
  return logs.map((log) => {
    if (log.date >= since) return log;
    const exercise = exerciseById(log.exerciseId);
    const kg = exercise ? recommendLoad(exercise, [{ ...log, date: addDays(today, -LONG_AWAY) }], { today, topReps: log.targetReps, progress: true }).kg : null;
    return kg === null ? log : { ...log, sets: log.sets.map((set) => (set.kg ? { ...set, kg } : set)) };
  });
}

export function tableInputFor({ today, profile, settings, events, logs, workouts, readiness }: AthleteToday): { input: AthleteInput; unwell: boolean; restriction: TodayRestriction | null } {
  const active = (events ?? []).map((event) => ({ area: event.bodyArea ?? 'other', since: event.startDate, ...restrictionOn(event, today) })).filter((e) => e.codes.some((code) => ABOUT_HEALTH.test(code)));
  const noTraining = active.some((e) => e.noTraining);
  const easing = active.filter((e) => e.noQuality || e.maxIntensity !== null || [...e.blockedSports, ...e.easyOnlySports].includes('strength'));
  const easy = easing.length > 0;
  const since = easing.reduce((first, e) => (e.since < first ? e.since : first), today);
  // What the check-in says of today, with or without something logged.
  const low = readiness?.level === 'red' || readiness?.illness?.kind === 'possible_illness';
  const injuries = active.filter((e) => e.codes.some((code) => code.startsWith('INJURY')));
  return {
    input: {
      easy,
      goal: easy && settings.goal !== 'mobility' ? 'fit' : settings.goal,
      place: settings.place,
      equipment: settings.equipment,
      minutes: settings.minutes,
      progress: settings.progress && !easy && !low,
      level: profile?.level ?? 'beginner',
      today,
      injured: [...new Set(injuries.map((e) => e.area))],
      legsEasy: easy || (workouts ?? []).some((w) => LEG_SPORTS.includes(w.sport) && w.status !== 'skipped' && (w.isKey || isHardDay(workoutHardPoints(w)))),
      logs: easy ? easedLogs(logs ?? [], since, today) : (logs ?? []),
    },
    // The rule of `buddy/cheer.ts`, and not knowing whether there is an injury counts as one.
    unwell:
      events === undefined || low || active.length > 0,
    // Told to rest, what a smaller problem would allow only confuses.
    restriction: active.length > 0 ? { noTraining, note: [...new Set(active.filter((e) => e.noTraining === noTraining).flatMap((e) => (e.codes.includes('INJURY_RED') ? RED_INJURY : e.area !== 'other' && e.codes.some((code) => code.startsWith('INJURY')) ? PLACED_INJURY : e.notes)))].join(' ') } : null,
  };
}

/** The last complete answer, kept on the phone: opening the app without coverage must not forget an injury. */
interface Known {
  userId: string;
  profile: Pick<Profile, 'level'> | null;
  settings: GymSettings | null;
  events: LifeEvent[];
  logs: ExerciseLog[];
}

export interface TableAthlete {
  input: AthleteInput;
  settings: GymSettings;
  /** Told once in «Fuerza y movilidad»; false = never asked. */
  hasSettings: boolean;
  /** Ill, injured or in the red (or unknown): never pushed. */
  unwell: boolean;
  /** Today's, in the words of `domain/restrictions.ts` except for a severe injury; null = none, or not known (then `incomplete`). */
  restriction: TodayRestriction | null;
  /** Only until it has been ready once: a table being changed must not go away because something is read again. */
  isLoading: boolean;
  /** Something of the athlete could not be read, now or before: the table is a cautious one. */
  incomplete: boolean;
  retry: () => void;
}

export function useTableInput(): TableAthlete {
  const today = useToday();
  const look = useBuddyLook();
  const profile = useProfile();
  const settings = useGymSettings();
  const logs = useExerciseLogs();
  // The range Hoy and Plan already keep loaded: without coverage it is there.
  const week = weekRange(startOfWeek(today));
  const events = useLifeEvents({ from: addDays(week.from, -LIFE_EVENT_LOOKBACK_DAYS), to: week.to });
  const workouts = useWorkouts({ from: today, to: addDays(today, 1) });
  const { readiness, isLoading: readinessLoading } = useReadiness(today);
  const needed = [profile, settings, logs, events];
  const missing = needed.some((q) => q.data === undefined);

  const userId = useAuth().session?.userId;
  /** undefined = not read yet. */
  const [saved, setSaved] = useState<Known | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void readJson<Known | null>(StorageKeys.gymAthlete, null).then((read) => alive && setSaved(read));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!userId || profile.data === undefined || settings.data === undefined || events.data === undefined || logs.data === undefined) return;
    const known: Known = { userId, profile: profile.data && { level: profile.data.level }, settings: settings.data, events: events.data, logs: logs.data };
    void writeJson(StorageKeys.gymAthlete, known);
  }, [userId, profile.data, settings.data, events.data, logs.data]);

  const loading = readinessLoading || [...needed, workouts].some((q) => q.isLoading) || (missing && saved === undefined);
  const [ready, setReady] = useState(false);
  if (!loading && !ready) setReady(true);

  const before = saved?.userId === userId ? saved : null;
  const stored = settings.data === undefined ? before?.settings : settings.data;
  const mine = stored ?? defaultGymSettings(profile.data, look.body);
  return {
    ...tableInputFor({
      today,
      profile: profile.data ?? before?.profile,
      settings: mine,
      events: events.data ?? before?.events,
      logs: logs.data ?? before?.logs,
      workouts: workouts.data,
      readiness,
    }),
    settings: mine,
    hasSettings: stored !== null,
    isLoading: loading && !ready,
    incomplete: missing && !before,
    retry: () => needed.forEach((q) => void (q.data === undefined && q.refetch())),
  };
}
