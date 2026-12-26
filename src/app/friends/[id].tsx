/**
 * "Tú y Álex": both agendas side by side, on the same hour axis, one day at a time (the day
 * strip shows the whole week at a glance). Tap one of your friend's sessions to propose doing it
 * together (the invite and its notification go out at once), one of yours to invite them, or a
 * "Libres los dos" band to propose a quedada there. Opportunities follow below; their next races, on top.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useFriends, useMutedFriends, useMuteFriend, useProfile, useRemoveFriend } from '@/data/queries';
import { startOfWeek, todayISO } from '@/domain/dates';
import type { Friend, ISODate, ISOTime, UUID } from '@/domain/types';
import { confirmAction, showActionMenu, showNotice } from '@/features/social/confirm';
import { findAcceptedFriend, firstName } from '@/features/social/friendModel';
import { SharedStreakSection } from '@/features/social/SharedStreakSection';
import { useModeration } from '@/features/social/useModeration';
import { defaultCompareWeek } from '@/features/together/compareModel';
import { DayStrip } from '@/features/together/DayStrip';
import { DualDayTimeline } from '@/features/together/DualDayTimeline';
import { canInviteToMine, canProposeFriendEntry, defaultDay } from '@/features/together/dualDayModel';
import { prefillFromOpportunity, prefillFromSlot } from '@/features/together/jointForm';
import { FriendRacesSection } from '@/features/together/JuntosSections';
import { openJointNew, openWorkout, returnToTogether } from '@/features/together/navigation';
import { OpportunityRow } from '@/features/together/OpportunityRow';
import { ProposeSheet, type ProposeTarget } from '@/features/together/ProposeSheet';
import { useTogetherWeek, type TogetherWeek } from '@/features/together/useTogetherWeek';
import { VisibilityNotice } from '@/features/together/VisibilityNotice';
import { WeekSwitcher } from '@/features/together/WeekSwitcher';
import { errorMessage, logger } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, List, Loading, Screen, Section, useSheetTarget } from '@/ui';

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Current local time as HH:mm (today's sessions that already started cannot be proposed). */
function nowTime(): ISOTime {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function resolveWeek(raw: string | undefined, today: ISODate): ISODate {
  const current = startOfWeek(today);
  if (!raw || !WEEK_RE.test(raw)) return defaultCompareWeek(today);
  const week = startOfWeek(raw);
  return week < current ? current : week;
}

function useRemoveFlow(friend: Friend | null) {
  const remove = useRemoveFriend();
  return async () => {
    if (!friend) return;
    const name = friend.profile.displayName;
    const ok = await confirmAction({
      title: `¿Eliminar a ${name}?`,
      message: 'Dejaréis de ver vuestros calendarios y huecos. Las quedadas ya creadas se mantienen.',
      confirmLabel: 'Eliminar',
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(friend.friendshipId);
      returnToTogether();
    } catch (error) {
      logger.warn('remove friend failed', error);
      showNotice('No se ha podido eliminar', errorMessage(error));
    }
  };
}

interface WeekContentProps {
  data: TogetherWeek;
  friendId: UUID;
  friendName: string;
  myName: string | null;
  myPhoto?: string | null;
  friendPhoto?: string | null;
  today: ISODate;
  weekStart: ISODate;
}

function WeekContent({ data, friendId, friendName, myName, myPhoto, friendPhoto, today, weekStart }: WeekContentProps) {
  const [picked, setPicked] = useState<{ week: ISODate; date: ISODate } | null>(null);
  const proposing = useSheetTarget<ProposeTarget>();
  // A new week opens on its own default day (today, or the first day you both have free time).
  const selected = picked?.week === weekStart ? picked.date : defaultDay(data.days);
  const day = data.days.find((d) => d.date === selected) ?? data.days[0];
  const me = myName ? firstName(myName) : 'Tú';

  return (
    <>
      <DayStrip days={data.days} selected={day?.date ?? null} friendName={friendName} onSelect={(date) => setPicked({ week: weekStart, date })} />
      {day ? (
        <DualDayTimeline
          day={day}
          myName={me}
          myPhoto={myPhoto}
          friendPhoto={friendPhoto}
          friendName={friendName}
          isActionable={(entry, owner) =>
            owner === 'friend' ? canProposeFriendEntry(entry, day.date, today, nowTime()) : entry.workout !== null
          }
          onFriendEntry={(entry) => proposing.open({ entry, date: day.date, owner: 'friend' })}
          onMyEntry={(entry) => {
            if (canInviteToMine(entry, day.date, today, nowTime())) proposing.open({ entry, date: day.date, owner: 'me' });
            else if (entry.workout) openWorkout(entry.workout.id);
          }}
          onSlot={(slot) => openJointNew(prefillFromSlot(slot, friendId))}
        />
      ) : null}
      {data.opportunities.length > 0 ? (
        <Section title="Encajáis">
          <List>
            {data.opportunities.map((opportunity) => (
              <OpportunityRow
                key={opportunity.id}
                opportunity={opportunity}
                today={today}
                onPropose={() => openJointNew(prefillFromOpportunity(opportunity, friendId))}
              />
            ))}
          </List>
        </Section>
      ) : null}
      <ProposeSheet
        key={proposing.key}
        target={proposing.value}
        visible={proposing.visible}
        friendId={friendId}
        friendName={friendName}
        today={today}
        mine={day?.mine ?? []}
        onClose={proposing.close}
        onCustomize={(prefill) => openJointNew(prefill)}
      />
    </>
  );
}

export default function FriendWeekScreen() {
  const params = useLocalSearchParams<{ id: string; week?: string }>();
  const today = todayISO();
  const weekStart = resolveWeek(params.week, today);
  const friends = useFriends();
  const profile = useProfile();
  const friend = findAcceptedFriend(friends.data, params.id);
  const name = friend ? firstName(friend.profile.displayName) : 'Tu amigo';
  const data = useTogetherWeek(friend?.profile.id, weekStart, today);
  const confirmRemove = useRemoveFlow(friend);
  const moderation = useModeration();
  const muted = useMutedFriends().data?.includes(params.id) ?? false;
  const mute = useMuteFriend();

  const headerOptions = {
    title: friend ? friend.profile.displayName : 'Juntos',
    headerRight: friend
      ? () => (
          <IconButton
            icon="more"
            accessibilityLabel="Opciones de amistad"
            onPress={() =>
              showActionMenu(friend.profile.displayName, [
                { label: 'Eliminar amigo', destructive: true, onSelect: () => void confirmRemove() },
                {
                  label: muted ? 'Dejar de silenciar' : 'Silenciar en Juntos',
                  onSelect: () =>
                    mute.mutate(
                      { friendId: friend.profile.id, muted: !muted },
                      { onError: (error) => showNotice('No se ha podido guardar', errorMessage(error)) },
                    ),
                },
                ...moderation.actions({ userId: friend.profile.id, displayName: friend.profile.displayName }, 'profile', {
                  onBlocked: returnToTogether,
                }),
              ])
            }
          />
        )
      : undefined,
  };

  if (friends.isLoading) {
    return (
      <Screen inSheet>
        <Stack.Screen options={headerOptions} />
        <Loading label="Cargando" />
      </Screen>
    );
  }
  if (friends.error || !friend) {
    return (
      <Screen inSheet>
        <Stack.Screen options={headerOptions} />
        {friends.error ? (
          <ErrorNotice message={errorMessage(friends.error, 'No se han podido cargar tus amigos.')} onRetry={() => void friends.refetch()} />
        ) : (
          <EmptyState
            icon="together"
            title="No es tu amigo todavía"
            action={<Button label="Añadir amigo" icon="add" onPress={() => router.replace('/friends/add')} />}
          />
        )}
      </Screen>
    );
  }

  const friendId = friend.profile.id;
  return (
    <Screen
      inSheet
      onRefresh={data.refetch}
      refreshing={data.isRefetching}
      footer={
        <Button
          label="Proponer quedada"
          fullWidth
          size="lg"
          onPress={() => openJointNew({ friendId, date: weekStart > today ? weekStart : today })}
        />
      }>
      <Stack.Screen options={headerOptions} />
      <SharedStreakSection friendId={friendId} friendName={name} />
      <FriendRacesSection friendId={friendId} today={today} />
      <WeekSwitcher weekStart={weekStart} today={today} onChange={(week) => router.setParams({ week })} />
      <VisibilityNotice friendName={name} visibility={data.visibility} />
      {data.isLoading ? <Loading label={`Comparando con ${name}`} /> : null}
      {data.error ? (
        <ErrorNotice message={errorMessage(data.error, `No se ha podido cargar la semana de ${name}.`)} onRetry={data.refetch} />
      ) : null}

      {!data.isLoading && !data.error ? (
        <WeekContent
          data={data}
          friendId={friendId}
          friendName={name}
          myName={profile.data?.displayName ?? null}
          myPhoto={profile.data?.avatarUrl}
          friendPhoto={friend?.profile.avatarUrl}
          today={today}
          weekStart={weekStart}
        />
      ) : null}
    </Screen>
  );
}
