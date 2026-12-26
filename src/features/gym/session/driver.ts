/**
 * What the session screen needs from whoever moves the session: this phone alone (`useSoloDriver`) or several phones
 * through the server (`features/gym/live/useLiveDriver`). The screen is the same for both.
 */
import type { MemberId } from '@/domain/gym/pair';
import type { LiveState, SessionAction, SessionEnv } from '@/domain/gym/session';
import type { CoachTone, Figure } from '@/domain/gym/types';
import type { CompletedData, UUID } from '@/domain/types';
import type { BuddyLook } from '@/features/buddy/lookModel';

/** Somebody in the session, with their coach. */
export interface SessionPerson {
  name: string;
  look: BuddyLook;
  tone: Exclude<CoachTone, 'calm'>;
  figure: Figure;
}

/** How this athlete felt it, asked at the end. */
export type Felt = Pick<CompletedData, 'rpe'>;

export interface SessionDriver {
  /** `gone` = there is nothing to run: finished, cancelled or not found. */
  status: 'loading' | 'ready' | 'gone';
  env: SessionEnv | null;
  state: LiveState | null;
  /** This athlete, which is also the name of this phone. */
  me: MemberId;
  people: Readonly<Record<MemberId, SessionPerson>>;
  /** Everybody hears every phone: the coaches take turns, each on the phone that covers its athlete. */
  sameRoom: boolean;
  /** `lost` = the other phones are out of reach; the session goes on here. */
  connection: 'alone' | 'ok' | 'lost';
  /** The clock of the session, ms (the server's when there are several phones). */
  now: () => number;
  push: (action: SessionAction) => void;
  /**
   * Saves what this phone answers for, with how it felt. `shown` = the state on the summary, which is then what gets
   * saved: the session of the others goes on. Resolves with its workout, when it knows it. Rejects when it could not even
   * be queued: it can be called again.
   */
  save: (felt?: Felt, shown?: LiveState) => Promise<UUID | null | void>;
  /** Leaves for good without finishing the others' session. */
  leave: () => Promise<void>;
}
