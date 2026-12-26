import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useWorkouts } from '@/data/queries';
import { addDays, formatDayLabel, formatDayLong, startOfWeek, todayISO } from '@/domain/dates';
import type { Workout } from '@/domain/types';
import { sessionsThisWeek } from '@/features/today/weekProgress';
import { SessionRow } from '@/features/workouts/SessionRow';
import { errorMessage, logger } from '@/lib/logger';
import { ErrorNotice, List, Loading, Section, Text, haptics, space } from '@/ui';

import { StepLayout, type StepAction, type StepNav } from '../StepLayout';
import { useIsSlow } from '../useIsSlow';
import { usePlanGeneration, type PlanGeneration } from '../usePlanGeneration';

/** Sessions shown while the plan is made: this week and the next, as they are saved. */
const WEEKS_SHOWN = 2;
/** The AI may take minutes: past this the athlete can go in and the plan goes on behind (App Review 2.1a). */
export const SLOW_PLAN_MS = 15_000;

export interface PlanStepProps {
  nav: StepNav;
  /** Mondays already planned (persisted by the flow). */
  plannedWeeks: readonly string[];
  onWeekPlanned: (weekStart: string) => void;
  prepare: () => Promise<void>;
  /** Sets `onboardedAt`, forgets the saved step and goes to Hoy. */
  onFinish: () => Promise<void>;
}

/** Last step: generates and applies the first plan; the week fills in as `SessionRow`s, then «Empezar». */
export function PlanStep({ nav, plannedWeeks, onWeekPlanned, prepare, onFinish }: PlanStepProps) {
  const today = todayISO();
  const plan = usePlanGeneration(today, { plannedWeeks, onWeekPlanned, prepare });
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const isSlow = useIsSlow(plan.phase === 'working', SLOW_PLAN_MS);
  const from = startOfWeek(today);
  const weeks = useWorkouts({ from, to: addDays(from, 7 * WEEKS_SHOWN - 1) });
  const sessions = (weeks.data ?? []).filter((w) => w.sport !== 'rest' && w.date >= today).sort((a, b) => a.date.localeCompare(b.date));

  const finish = async () => {
    setFinishing(true);
    setFinishError(null);
    try {
      await onFinish();
    } catch (err) {
      logger.warn('onboarding: finish failed', err);
      haptics.warning();
      setFinishError(errorMessage(err, 'No hemos podido terminar. Inténtalo de nuevo.'));
      setFinishing(false);
    }
  };

  return (
    <StepLayout
      nav={nav}
      busy
      title={plan.phase === 'done' ? readyTitle(sessions, today) : undefined}
      primary={primaryFor(plan, finishing, finish)}
      secondary={secondaryFor(plan.phase, isSlow, finishing, finish)}>
      <PlannedWeek sessions={sessions} today={today} phase={plan.phase} summary={plan.summary} />
      {plan.phase === 'error' ? <ErrorNotice message={plan.error ?? 'No hemos podido preparar tu plan.'} /> : null}
      {finishError ? <ErrorNotice message={finishError} /> : null}
    </StepLayout>
  );
}

/** What the athlete will find on Hoy: this week's sessions, or the day it starts. */
function readyTitle(sessions: readonly Workout[], today: string): string | undefined {
  const [first] = sessions;
  if (!first) return undefined;
  const now = sessions.filter((w) => w.date <= addDays(startOfWeek(today), 6)).length;
  return now > 0 ? sessionsThisWeek(now) : `Empiezas el ${formatDayLong(first.date).split(' ')[0]}`;
}

function PlannedWeek({ sessions, today, phase, summary }: { sessions: readonly Workout[]; today: string; phase: PlanGeneration['phase']; summary: readonly string[] }) {
  const days = [...new Set(sessions.map((w) => w.date))];
  return (
    <>
      {days.map((day) => (
        <Section key={day} title={formatDayLabel(day, today)}>
          <List inset={50}>
            {sessions
              .filter((w) => w.date === day)
              .map((workout) => (
                <View key={workout.id} style={styles.row}>
                  <SessionRow workout={workout} />
                </View>
              ))}
          </List>
        </Section>
      ))}
      {phase === 'working' ? <Loading label="Organizando tus sesiones" /> : null}
      {phase === 'done' && sessions.length === 0 ? (
        <Text variant="callout" color="textMuted">
          {summary[0] ?? 'Tu semana está lista.'}
        </Text>
      ) : null}
    </>
  );
}

function secondaryFor(phase: PlanGeneration['phase'], isSlow: boolean, finishing: boolean, finish: () => Promise<void>): StepAction | null {
  if (phase === 'error') return { label: 'Empezar sin plan', onPress: () => void finish(), disabled: finishing };
  if (phase === 'working' && isSlow) return { label: 'Entrar mientras se prepara', onPress: () => void finish(), disabled: finishing };
  return null;
}

function primaryFor(plan: PlanGeneration, finishing: boolean, finish: () => Promise<void>): StepAction {
  if (plan.phase === 'working') return { label: 'Preparando…', onPress: () => undefined, loading: true };
  if (plan.phase === 'error') return { label: 'Reintentar', onPress: plan.retry, disabled: finishing };
  return { label: 'Empezar', onPress: () => void finish(), loading: finishing };
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.lg },
});
