import { router } from 'expo-router';
import { useState } from 'react';

import type { ISODate, Profile, WeekAnswers, Workout } from '@/domain/types';
import { answersFor, asksAboutRide, weekendOf } from '@/domain/weekQuestions';
import { openJointNew } from '@/features/together/navigation';
import { Button, Chip, Text } from '@/ui';

import { AnswerChips, QuestionCard, SaveFailed } from './QuestionCard';
import { markRideAsked } from './rideAskStore';
import type { FriendOption } from './friendOptions';

type Save = (patch: Partial<Omit<WeekAnswers, 'weekStart'>>) => Promise<Profile | null>;
type Step = 'away' | 'ride' | 'who';

/** Where the Wednesday question is, from what is already stored. */
export function wednesdayStep(profile: Profile, weekStart: ISODate): Step {
  const a = answersFor(profile, weekStart);
  if (a?.awayWeekend === undefined) return 'away';
  if (a.awayWeekend && asksAboutRide(profile) && a.awayRide === undefined) return 'ride';
  return 'who';
}

/** The planned ride of the weekend (outside or on the rodillo), if any: the quedada is prefilled with it. */
export function weekendRide(workouts: readonly Workout[], weekStart: ISODate): Workout | null {
  const weekend = weekendOf(weekStart);
  return workouts.find((w) => w.status === 'planned' && w.sport === 'bike' && weekend.includes(w.date) && w.jointSessionId === null) ?? null;
}

/**
 * «Tu fin de semana» (Wednesday, also Thursday; only with a second place): «¿Vuelves a
 * Castellón?» → the weekend's sessions follow the gear there (a proposal to review) → when
 * the road bike is there and not at home, «¿Quieres salir en bici?» → «¿Con quién?», which
 * prefills a quedada (nothing is sent until the athlete confirms it).
 */
export function WednesdayCard({
  profile,
  weekStart,
  workouts,
  friends,
  onSave,
  onAnswered,
}: {
  profile: Profile;
  weekStart: ISODate;
  workouts: readonly Workout[];
  friends: readonly FriendOption[];
  onSave: Save;
  /** Where the weekend is: fit its sessions to what can be trained there (gets the saved profile). */
  onAnswered: (saved: Profile) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const away = profile.places?.away?.name ?? 'tu otra ciudad';
  const step = wednesdayStep(profile, weekStart);
  const save = async (patch: Partial<Omit<WeekAnswers, 'weekStart'>>) => {
    setBusy(true);
    setFailed(false);
    const saved = await onSave(patch);
    setBusy(false);
    setFailed(!saved);
    return saved;
  };
  const dismiss = () => void save({ wednesdayDone: true });

  if (step === 'away') {
    const yes = async () => {
      const saved = await save({ awayWeekend: true, ...(asksAboutRide(profile) ? {} : { wednesdayDone: true }) });
      if (saved) onAnswered(saved);
    };
    const no = async () => {
      const saved = await save({ awayWeekend: false, wednesdayDone: true });
      if (saved) onAnswered(saved);
    };
    return (
      <QuestionCard testID="week-question-wednesday" title="Tu fin de semana" detail={`¿Este fin de semana vuelves a ${away}?`} onDismiss={dismiss}>
        <AnswerChips>
          <Chip label={`Sí, a ${away}`} disabled={busy} onPress={() => void yes()} />
          <Chip label="No, me quedo" disabled={busy} onPress={() => void no()} />
        </AnswerChips>
        {failed ? <SaveFailed /> : null}
      </QuestionCard>
    );
  }

  if (step === 'ride') {
    return (
      <QuestionCard testID="week-question-wednesday" title={`Finde en ${away}`} detail="¿Sales en bici?" onDismiss={dismiss}>
        <AnswerChips>
          <Chip label="Sí, salgo" disabled={busy} onPress={() => void save({ awayRide: true })} />
          <Chip label="Esta vez no" disabled={busy} onPress={() => void save({ awayRide: false, wednesdayDone: true })} />
        </AnswerChips>
        {failed ? <SaveFailed /> : null}
      </QuestionCard>
    );
  }

  const ride = weekendRide(workouts, weekStart);
  const withFriend = (friend: FriendOption) => {
    const [saturday] = weekendOf(weekStart);
    openJointNew(
      ride
        ? { friendId: friend.id, fromWorkoutId: ride.id, date: ride.date, sport: 'bike', durationMin: ride.durationMin, title: ride.title, intensity: ride.intensity, ...(ride.startTime ? { startTime: ride.startTime } : {}) }
        : { friendId: friend.id, date: saturday, sport: 'bike', durationMin: 120, title: 'Salida en bici juntos' },
    );
    if (ride) void markRideAsked(ride.id);
    void save({ wednesdayDone: true });
  };
  return (
    <QuestionCard testID="week-question-wednesday" title="¿Con quién?" detail={ride ? ride.title : `Bici en ${away}`} onDismiss={dismiss}>
      {friends.length === 0 ? (
        <Text variant="callout" color="textMuted">
          Aún no tienes amigos en la app.
        </Text>
      ) : null}
      <AnswerChips>
        {friends.map((f) => (
          <Chip key={f.id} label={f.name} icon="profile" disabled={busy} onPress={() => withFriend(f)} />
        ))}
        <Chip label="Solo" disabled={busy} onPress={dismiss} />
      </AnswerChips>
      {friends.length === 0 ? <Button label="Añadir amigos" size="sm" variant="ghost" onPress={() => router.push('/friends/add')} /> : null}
      {failed ? <SaveFailed /> : null}
    </QuestionCard>
  );
}
