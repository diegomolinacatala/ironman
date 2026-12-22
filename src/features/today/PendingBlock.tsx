import { router } from 'expo-router';
import { View } from 'react-native';

import { formatDayLabel, formatTime } from '@/domain/dates';
import { progress, startContext } from '@/features/context/interviewModel';
import { useProfile, useUpdateProfile } from '@/data/queries';
import { QuestionCard, QuietLink, type QuestionLink } from '@/features/weekQuestions/QuestionCard';
import { WeekReliefCard } from '@/features/week/WeekReliefCard';
import { isWeatherOnlyProposal } from '@/features/weather/weatherChecks';
import { Button } from '@/ui';

import { InjuryCheckCard } from '@/features/events/InjuryCheckCard';

import { AdaptNudgeView } from './AdaptNudgeCard';
import type { PendingItem } from './pending';
import { organizerName } from './selectors';
import type { PendingState } from './usePending';

export interface PendingBlockProps {
  item: PendingItem;
  state: PendingState;
  today: string;
  /** «N más»: a quiet last line of the block that opens the rest. */
  more?: QuestionLink | null;
}

/** One pending thing as a single compact block with its own actions (no card inside a card). */
export function PendingBlock({ item, state, today, more = null }: PendingBlockProps) {
  const card = renderCard(item, state, today, more);
  if (item.kind === 'invite' || item.kind === 'proposal' || item.kind === 'injury' || item.kind === 'context' || !more) return card;
  // Blocks owned by other features cannot hold the link inside: it follows right under them.
  return (
    <View>
      {card}
      <QuietLink {...more} />
    </View>
  );
}

function renderCard(item: PendingItem, state: PendingState, today: string, more: QuestionLink | null) {
  switch (item.kind) {
    case 'invite': {
      const { session } = item;
      const time = formatTime(session.startTime);
      return (
        <QuestionCard
          testID="pending-invite"
          title={`${organizerName(session)} te invita`}
          detail={`${session.title} · ${formatDayLabel(session.date, today)}${time ? `, ${time}` : ''}`}
          link={more}
          action={<Button label="Ver" size="sm" onPress={() => router.push(`/joint/${session.id}`)} />}
        />
      );
    }
    case 'proposal': {
      const { proposal } = item;
      const n = proposal.changes.length;
      return (
        <QuestionCard
          testID="pending-proposal"
          title={proposal.summary || (isWeatherOnlyProposal(proposal) ? 'Cambios por el tiempo' : 'Propuesta para tu semana')}
          detail={n === 1 ? '1 cambio' : `${n} cambios`}
          titleLines={2}
          link={more}
          action={<Button label="Revisar" size="sm" onPress={() => router.push(`/proposal/${proposal.id}`)} />}
        />
      );
    }
    case 'injury':
      return <InjuryCheckCard event={item.event} today={today} link={more} />;
    case 'relief':
      return <WeekReliefCard weekStart={state.weekStart} data={state.week} testID="today-week-relief" />;
    case 'adapt':
      return <AdaptNudgeView controller={state.adapt} />;
    case 'question':
      return <>{state.question?.node ?? null}</>;
    case 'context':
      return <ContextBlock more={more} />;
  }
}


/** «Tu contexto»: the guided interview, until it is finished or closed. */
function ContextBlock({ more }: { more: QuestionLink | null }) {
  const profile = useProfile().data;
  const update = useUpdateProfile();
  if (!profile) return null;
  const ctx = startContext(profile.athleteContext);
  const done = progress(ctx, profile.sports);
  const started = ctx.answered.length > 0;
  return (
    <QuestionCard
      testID="context-prompt"
      title="Cuéntale al coach cómo eres"
      detail={started ? `${done.done} de ${done.total} preguntas` : '3 min'}
      dismissLabel="Ahora no"
      link={more}
      action={<Button label={started ? 'Seguir' : 'Empezar'} size="sm" onPress={() => router.push('/settings/context')} />}
      onDismiss={() => void update.mutateAsync({ athleteContext: { ...ctx, promptDismissed: true } }).catch(() => undefined)}
    />
  );
}
