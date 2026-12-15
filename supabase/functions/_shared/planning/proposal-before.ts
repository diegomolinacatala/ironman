/**
 * The state of the sessions a coach proposal touched, as the coach job saved
 * it in `coach_jobs.extras.before` (so the app can offer «Deshacer»). The data
 * comes from a jsonb column: its shape is validated entry by entry and damaged
 * entries are dropped, never repaired.
 */
import { isIsoDate, normalizeTime } from '../dates.ts';
import { INTENSITIES, SPORTS } from '../types.ts';
import type { ProposalBefore } from './store.ts';

const MAX_ENTRIES = 40;
const MAX_TITLE = 120;
const MAX_DURATION_MIN = 720;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);

function parseEntry(raw: unknown): ProposalBefore | null {
  if (!isRecord(raw)) return null;
  const { workoutId, date, startTime, sport, title, durationMin, intensity } = raw;
  if (typeof workoutId !== 'string' || workoutId.length === 0) return null;
  if (typeof date !== 'string' || !isIsoDate(date)) return null;
  const time = startTime === null || startTime === undefined ? null : typeof startTime === 'string' ? normalizeTime(startTime) : null;
  if (time === null && startTime !== null && startTime !== undefined) return null;
  if (!oneOf(SPORTS, sport) || !oneOf(INTENSITIES, intensity)) return null;
  if (typeof title !== 'string' || title.trim().length === 0) return null;
  if (typeof durationMin !== 'number' || !Number.isFinite(durationMin) || durationMin < 0 || durationMin > MAX_DURATION_MIN) return null;
  return { workoutId, date, startTime: time, sport, title: title.trim().slice(0, MAX_TITLE), durationMin: Math.round(durationMin), intensity };
}

/** The valid entries of `extras.before` (empty when it is missing, not a list or entirely damaged). */
export function parseProposalBefore(raw: unknown): ProposalBefore[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, MAX_ENTRIES)
    .map(parseEntry)
    .filter((entry): entry is ProposalBefore => entry !== null);
}
