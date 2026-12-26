import { useMemo } from 'react';

import { useFriends, useProfile } from '@/data/queries';
import type { FeedPerson, UUID } from '@/domain/types';

import { joinNames } from './feedText';

const NAMED = 3;

export interface People {
  myId: UUID | null;
  /** Someone's profile photo: mine or a friend's, null for anyone else. */
  photoOf: (userId: UUID) => string | null;
  /** «Tú» for me. */
  nameOf: (person: FeedPerson) => string;
  /** «Tú, Nico y 2 más»: me first, at most three by name. */
  namesOf: (list: readonly FeedPerson[], total?: number) => string;
  myName: string | null;
}

/** Names and photos for the feed, whose posts only carry ids and names. */
export function usePeople(): People {
  const me = useProfile().data;
  const friends = useFriends().data;
  return useMemo(() => {
    const photos = new Map((friends ?? []).map((f) => [f.profile.id, f.profile.avatarUrl]));
    if (me) photos.set(me.id, me.avatarUrl);
    const nameOf = (person: FeedPerson) => (person.userId === me?.id ? 'Tú' : person.displayName);
    return {
      myId: me?.id ?? null,
      photoOf: (id) => photos.get(id) ?? null,
      nameOf,
      namesOf: (list, total = list.length) => {
        const names = [...list].sort((a, b) => Number(b.userId === me?.id) - Number(a.userId === me?.id)).slice(0, NAMED).map(nameOf);
        return joinNames(total > names.length ? [...names, `${total - names.length} más`] : names);
      },
      myName: me?.displayName ?? null,
    };
  }, [friends, me]);
}
