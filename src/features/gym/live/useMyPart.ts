import { useProfile } from '@/data/queries';
import type { TableInput } from '@/domain/gym/generator';
import type { MemberCard } from '@/domain/gym/live';
import type { JointMember } from '@/domain/gym/pair';
import { toneFor } from '@/domain/gym/tone';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { useTableInput } from '@/features/gym/useTableInput';
import { firstName } from '@/features/social/friendModel';

import { athleteMember, cardOf } from './liveModel';

/** This athlete in a joint session: what the plan needs of them and the card that the others see. */
export function useMyPart(me: string) {
  const athlete = useTableInput();
  const profile = useProfile().data;
  const look = useBuddyLook();
  const { settings, unwell } = athlete;
  const context = profile?.athleteContext;
  return {
    ...athlete,
    part: (input: TableInput, sameRoom: boolean, kg: Record<string, number | null> = {}): { member: JointMember; card: MemberCard } => {
      const own = athleteMember(me, input, sameRoom);
      const weights = Object.entries({ ...own.kg, ...kg }).filter((entry): entry is [string, number] => entry[1] !== null);
      const member = { ...own, kg: Object.fromEntries(weights) };
      const tone = toneFor({ purpose: context?.purpose ?? null, aim: context?.aim ?? null, goal: input.goal, settingsTone: settings.tone, unwell });
      return { member, card: cardOf(member, { name: firstName(profile?.displayName ?? ''), look, tone, figure: settings.figure }) };
    },
  };
}
