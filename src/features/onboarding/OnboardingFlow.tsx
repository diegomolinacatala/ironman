import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useUpdateProfile } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import type { Profile } from '@/domain/types';
import { startGuide } from '@/features/guide/guideStore';
import { Loading, Screen, haptics } from '@/ui';

import { emptyProgress, nextStepId, prevStepId, stepIndexOf, visibleSteps, type StoredProgress } from './onboardingModel';
import type { StepNav } from './StepLayout';
import { ConnectStep } from './steps/ConnectStep';
import { ContextStep } from './steps/ContextStep';
import { GoalStep } from './steps/GoalStep';
import { PlanStep } from './steps/PlanStep';
import { WelcomeStep } from './steps/WelcomeStep';
import { useOnboardingProgress } from './useOnboardingProgress';

export interface OnboardingFlowProps {
  profile: Profile;
  userId: string;
  isDemo: boolean;
  /** Called right before `onboardedAt` is saved, so the screen does not bounce to Hoy on its own. */
  onFinishing: () => void;
}

/** Step machine host: resumes the saved step, persists every move and renders the current step. */
export function OnboardingFlow({ profile, userId, isDemo, onFinishing }: OnboardingFlowProps) {
  const progress = useOnboardingProgress(userId);
  const updateProfile = useUpdateProfile();
  const [state, setState] = useState<StoredProgress | null>(null);
  const stateRef = useRef<StoredProgress | null>(null);
  const steps = useMemo(() => visibleSteps(Platform.OS, isDemo), [isDemo]);

  useEffect(() => {
    if (stateRef.current || !progress.loaded) return;
    const initial = progress.saved ?? emptyProgress('welcome');
    stateRef.current = initial;
    setState(initial);
  }, [progress.loaded, progress.saved]);

  /** Merges, renders and persists (per user) in one go. */
  const persist = useCallback(
    (patch: Partial<Omit<StoredProgress, 'version'>>) => {
      const base = stateRef.current;
      if (!base) return;
      const next: StoredProgress = { ...base, ...patch };
      stateRef.current = next;
      setState(next);
      progress.save(next);
    },
    [progress],
  );

  const finish = useCallback(async () => {
    onFinishing();
    // Before the sign-up counts as done: with a guide, iOS is not asked for the alerts out of the blue (AppEffects).
    await startGuide(userId, todayISO());
    await updateProfile.mutateAsync({ onboardedAt: new Date().toISOString() });
    await progress.clear();
    haptics.success();
    router.replace('/today');
  }, [onFinishing, updateProfile, progress, userId]);

  if (!state) {
    return (
      <Screen scroll={false}>
        <Loading label="Preparando tu bienvenida" />
      </Screen>
    );
  }

  const step = steps[stepIndexOf(steps, state.step)] ?? steps[0];
  if (!step) return null;
  const next = nextStepId(steps, step.id);
  const prev = prevStepId(steps, step.id);
  const nav: StepNav = {
    step,
    index: stepIndexOf(steps, step.id),
    total: steps.length,
    next: () => (next ? persist({ step: next }) : undefined),
    back: prev ? () => persist({ step: prev }) : undefined,
  };

  switch (step.id) {
    case 'welcome':
      return <WelcomeStep nav={nav} profile={profile} />;
    case 'goal':
      return <GoalStep nav={nav} profile={profile} />;
    case 'context':
      return <ContextStep nav={nav} />;
    case 'connect':
      return <ConnectStep nav={nav} profile={profile} />;
    case 'plan':
      return (
        <PlanStep
          nav={nav}
          plannedWeeks={state.plannedWeeks}
          onWeekPlanned={(week) => persist({ plannedWeeks: [...(stateRef.current?.plannedWeeks ?? []), week] })}
          onFinish={finish}
        />
      );
    default:
      return null;
  }
}
