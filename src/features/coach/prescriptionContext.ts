/**
 * What the coach surfaces need to turn a session into concrete targets (the
 * athlete's thresholds and the distance of the target race, which decides
 * "ritmo de carrera"), plus the one-line main target that reminders and
 * widgets show ("Z4 · 162–168 ppm"). Pure.
 */
import { nextRace } from '@/domain/periodization';
import type { ISODate, Race, RaceDistance, Thresholds } from '@/domain/types';

export { mainTargetLine } from '@/domain/prescription';

export interface PrescriptionContext {
  thresholds: Thresholds | null;
  /** Distance of the next target race (A first), null without races. */
  raceDistance: RaceDistance | null;
}

export const NO_PRESCRIPTION_CONTEXT: PrescriptionContext = { thresholds: null, raceDistance: null };

export function prescriptionContext(
  thresholds: Thresholds | null | undefined,
  races: readonly Race[] | null | undefined,
  today: ISODate,
): PrescriptionContext {
  return { thresholds: thresholds ?? null, raceDistance: nextRace(races ?? [], today)?.distance ?? null };
}
