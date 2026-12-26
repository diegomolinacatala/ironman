import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useUpdateProfile } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import type { Profile } from '@/domain/types';
import { BUDDY_PLACE_STORAGE_KEY } from '@/features/buddy/buddyModel';
import { startGuide } from '@/features/guide/guideStore';
import { claimEntry } from '@/lib/entry';
import { removeKey } from '@/lib/storage';
import { Loading, Screen, haptics } from '@/ui';

import { calmPrefs, emptyProgress, nextStepId, prevStepId, stepIndexOf, visibleSteps, type OnboardingStepId, type StoredProgress } from './onboardingModel';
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
  const [cameBack, setCameBack] = useState(false);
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

  const prepare = useCallback(async () => {
    if (!stateRef.current?.gentle) return;
    // The default level of a profile is higher, and starting too hard puts people off. It is still asked later.
    await updateProfile.mutateAsync({ level: 'beginner' });
    persist({ gentle: false });
  }, [updateProfile, persist]);

  const finish = useCallback(async () => {
    onFinishing();
    // Before the sign-up counts as done: with a guide, iOS is not asked for the alerts out of the blue (AppEffects).
    await startGuide(userId, todayISO());
    // The coach teaches the app: another account may have pushed it aside on this phone, where it says nothing.
    await removeKey(BUDDY_PLACE_STORAGE_KEY);
    await updateProfile.mutateAsync({ onboardedAt: new Date().toISOString(), notificationPrefs: calmPrefs(profile.notificationPrefs, stateRef.current?.morning ?? null) });
    await progress.clear();
    // The coach's question is what this entry asks: Garmin Connect in the middle makes it a new one.
    claimEntry();
    haptics.success();
    router.replace('/today');
  }, [onFinishing, updateProfile, progress, userId, profile.notificationPrefs]);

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
  const go = (to: OnboardingStepId | null, back: boolean, patch: Partial<Pick<StoredProgress, 'gentle'>> = {}) => {
    // An answer still being saved may ask to go on when this step is already behind: the plan would be made twice.
    if (!to || stateRef.current?.step !== step.id) return;
    setCameBack(back);
    persist({ step: to, ...patch });
  };
  const nav: StepNav = {
    step,
    index: stepIndexOf(steps, step.id),
    total: steps.length,
    next: () => go(next, false),
    back: prev ? () => go(prev, true) : undefined,
  };

  switch (step.id) {
    case 'welcome':
      return <WelcomeStep nav={nav} profile={profile} />;
    case 'goal':
      return <GoalStep nav={nav} profile={profile} />;
    case 'context':
      return <ContextStep nav={nav} cameBack={cameBack} onLeave={(knowsLevel) => go(next, false, { gentle: !knowsLevel })} />;
    case 'connect':
      return <ConnectStep nav={nav} profile={profile} morning={state.morning} onMorning={(morning) => persist({ morning })} />;
    case 'plan':
      return (
        <PlanStep
          nav={nav}
          plannedWeeks={state.plannedWeeks}
          onWeekPlanned={(week) => persist({ plannedWeeks: [...(stateRef.current?.plannedWeeks ?? []), week] })}
          prepare={prepare}
          onFinish={finish}
        />
      );
    default:
      return null;
  }
}
