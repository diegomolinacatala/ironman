import { CARDIAC } from '@/domain/constants';

/**
 * How many days before a window an imprevisto can still restrict it: the cardiac block (up to
 * `blockDaysAfterEnd` after the event ends) plus the easy-only return that follows. Every hook that
 * hands life events to a re-planner loads this far back (the queries return events that overlap).
 */
export const LIFE_EVENT_LOOKBACK_DAYS = CARDIAC.blockDaysAfterEnd + CARDIAC.returnDays;
