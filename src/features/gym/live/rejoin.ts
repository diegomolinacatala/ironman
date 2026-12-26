/** Between training with the others and on one's own when they are out of reach, and the copy of the session this phone keeps. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { useAuth } from '@/data/context';
import type { JointPlan, MemberId } from '@/domain/gym/pair';
import { coveredBy, reduce, stepOf, type LiveState, type SessionEnv, type SetEntry } from '@/domain/gym/session';
import { readJson, removeKey, writeJson } from '@/lib/storage';

import type { LiveSyncOptions, SavedLive } from './liveSync';

type Sets = Record<string, SetEntry> | undefined;

const done = (sets: Sets) => Object.fromEntries(Object.entries(sets ?? {}).filter(([, entry]) => !entry.skip));
/** A set that somebody did counts more than one skipped, and the numbers of `own` more than the others'. */
const bothSets = (other: Sets, own: Sets) => ({ ...other, ...own, ...done(other), ...done(own) });

/** The session of this phone without the others: whoever has a phone goes on with theirs, whoever looks at this one stays. */
export function goAlone(env: SessionEnv, state: LiveState, me: MemberId, now: number): LiveState {
  const mine = coveredBy(env.plan, state, me);
  return env.plan.members.filter((m) => !mine.includes(m)).reduce((s, member) => reduce(env, s, { type: 'leave', member }, now), state);
}

/**
 * The session of the others (`latest`) with this phone in it again, and with what was done here meanwhile (`from`, null
 * when it had not been in it): no set is lost, and the phone goes to where the others are or to its first set not done.
 */
export function rejoin(env: SessionEnv, latest: LiveState, me: MemberId, from: LiveState | null, now: number): LiveState {
  const mine = from ? coveredBy(env.plan, from, me) : [];
  const own = (m: MemberId) => m === me;
  const sets = { ...latest.sets };
  const kg = { ...latest.kg };
  for (const m of mine) {
    sets[m] = own(m) ? bothSets(latest.sets[m], from?.sets[m]) : bothSets(from?.sets[m], latest.sets[m]);
    kg[m] = own(m) ? { ...latest.kg[m], ...from?.kg[m] } : { ...from?.kg[m], ...latest.kg[m] };
  }
  const merged: LiveState = { ...latest, sets, kg };
  if (latest.endedAt !== null) return merged;

  const others = latest.phones.filter((p) => p !== me);
  const here = from?.at[me];
  // Nobody else is there: it goes on where this phone is, or ends if it had ended here.
  if (from && here && others.length === 0) {
    const mineOnly: LiveState = { ...merged, phones: [me], at: { [me]: here }, passed: from.passed, pausedAt: from.pausedAt, pausedMs: from.pausedMs, endedAt: from.endedAt };
    const step = stepOf(env, mineOnly, me);
    // Unless somebody who has gone since did that set for it.
    if (step?.kind !== 'set' || step.work.some((w) => !w.done)) return mineOnly;
  }

  // An explanation for everybody that was heard only here is still pending for the others.
  const heard = (from?.passed ?? []).filter((id) => mine.some((m) => id.endsWith(`/${m}`)));
  const at = Object.fromEntries(Object.entries(latest.at).filter(([p]) => p !== me));
  const back = reduce(env, { ...merged, phones: others, at, passed: [...new Set([...latest.passed, ...heard])] }, { type: 'phones', phones: [...others, me] }, now);
  // Who had already finished only brings what they did.
  return from && from.endedAt !== null ? reduce(env, back, { type: 'phones', phones: others }, now) : back;
}

/** A guest without the app is only a name on the host's phone. */
export const GUEST = 'guest:';
/** The members of the plan the server knows. */
export const accountsOf = (plan: JointPlan): MemberId[] => plan.members.filter((m) => !m.startsWith(GUEST));

// --- The copy on this phone --------------------------------------------------------------------

const PREFIX = 'rti.gym.live.v1.';
const watchers = new Set<() => void>();

/** Where `LiveSync` keeps the session until its results are saved: closed, or without coverage, it opens again. */
export function liveStore(me: MemberId, id: string): LiveSyncOptions['store'] {
  const key = `${PREFIX}${me}.${id}`;
  let there = false;
  // One after another: a late write must not bring back what was removed.
  let last = Promise.resolve();
  return {
    read: async () => {
      const saved = await readJson<SavedLive | null>(key, null);
      there = saved !== null;
      return saved;
    },
    write: (saved) => {
      const changed = there !== (saved !== null);
      there = saved !== null;
      last = last.then(() => (saved ? writeJson(key, saved) : removeKey(key))).then(() => changed && watchers.forEach((look) => look())).then(() => undefined);
    },
  };
}

async function latestSaved(me: MemberId): Promise<{ id: string } | null> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(`${PREFIX}${me}.`));
  const lives = (await Promise.all(keys.map((key) => readJson<SavedLive | null>(key, null)))).flatMap((saved) => saved?.live ?? []);
  const [latest] = lives.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return latest ? { id: latest.id } : null;
}

/** This athlete's joint session kept on this phone and not saved to the account yet, whatever the server says of it. */
export function useUnfinishedLive(): { id: string } | null {
  const me = useAuth().session?.userId;
  const [found, setFound] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!me) return undefined;
    let alive = true;
    const look = () => void latestSaved(me).then((live) => alive && setFound(live));
    look();
    watchers.add(look);
    return () => {
      alive = false;
      watchers.delete(look);
    };
  }, [me]);
  return me ? found : null;
}
