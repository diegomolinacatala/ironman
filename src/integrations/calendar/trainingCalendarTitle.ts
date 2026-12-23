/** Name of the device calendar where the app writes the workouts (pure, no native imports). */
export const TRAINING_CALENDAR_TITLE = 'RoadTo';

/** Names it had before a rename: still ours when found on a device, and renamed on the next sync. */
const LEGACY_TITLES: readonly string[] = ['Road to Ironman'];

const normalize = (title: string) => title.trim().toLowerCase();

export function isLegacyTrainingCalendarTitle(title: string): boolean {
  return LEGACY_TITLES.some((legacy) => normalize(legacy) === normalize(title));
}

/** Our training calendar, under its current name or an earlier one. */
export function isTrainingCalendarTitle(title: string): boolean {
  return normalize(title) === normalize(TRAINING_CALENDAR_TITLE) || isLegacyTrainingCalendarTitle(title);
}
