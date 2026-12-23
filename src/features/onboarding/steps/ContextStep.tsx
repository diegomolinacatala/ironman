import { useRef } from 'react';

import { useProfile, useUpdateProfile } from '@/data/queries';
import { ContextFlow, type ContextFlowHandle } from '@/features/context/ContextScreen';
import { requiredProgress, startContext } from '@/features/context/interviewModel';
import { claimEntry } from '@/lib/entry';
import { logger } from '@/lib/logger';
import { Button, Loading } from '@/ui';

import { StepLayout, type StepNav } from '../StepLayout';

/** «Sobre ti», before the first plan, which already uses the answers. «Ahora no» = the next time the app is entered. */
export function ContextStep({ nav, cameBack }: { nav: StepNav; cameBack: boolean }) {
  // Not the flow's prop: right after a save it is still the previous profile, and the purpose would be asked twice.
  const profile = useProfile().data;
  const updateProfile = useUpdateProfile();
  const flow = useRef<ContextFlowHandle>(null);
  const back = () => {
    if (!flow.current?.back()) nav.back?.();
  };
  const later = async () => {
    claimEntry();
    // Without a level the first plan is a beginner's: the default of the profile is higher, and starting too hard puts people off.
    if (!flow.current?.knowsLevel()) {
      await updateProfile.mutateAsync({ level: 'beginner' }).catch((error: unknown) => logger.warn('onboarding: level not saved', error));
    }
    nav.next();
  };
  const part = profile ? requiredProgress(startContext(profile.athleteContext), profile.sports) : 0;
  return (
    // No title of its own: each question is one.
    <StepLayout nav={{ ...nav, back, part }} title="" primary={<Button label="Ahora no" variant="ghost" fullWidth onPress={() => void later()} />}>
      {profile ? <ContextFlow profile={profile} onDone={nav.next} reopen={cameBack} flowRef={flow} /> : <Loading />}
    </StepLayout>
  );
}
