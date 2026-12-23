import { useRef } from 'react';

import { useProfile } from '@/data/queries';
import { ContextFlow, type ContextFlowHandle } from '@/features/context/ContextScreen';
import { requiredProgress, startContext } from '@/features/context/interviewModel';
import { claimEntry } from '@/lib/entry';
import { Button, Loading } from '@/ui';

import { StepLayout, type StepNav } from '../StepLayout';

export interface ContextStepProps {
  nav: StepNav;
  /** Back from a later step: opens on the last answer. */
  cameBack: boolean;
  onLeave: (knowsLevel: boolean) => void;
}

/** «Sobre ti», before the first plan, which already uses the answers. «Ahora no» = the next time the app is entered. */
export function ContextStep({ nav, cameBack, onLeave }: ContextStepProps) {
  // Not the flow's prop: right after a save it is still the previous profile, and the purpose would be asked twice.
  const profile = useProfile().data;
  const flow = useRef<ContextFlowHandle>(null);
  const back = () => {
    if (!flow.current?.back()) nav.back?.();
  };
  const later = () => {
    claimEntry();
    onLeave(flow.current?.knowsLevel() ?? false);
  };
  const part = profile ? requiredProgress(startContext(profile.athleteContext), profile.sports) : 0;
  return (
    // No title of its own: each question is one.
    <StepLayout nav={{ ...nav, back, part }} title="" primary={<Button label="Ahora no" variant="ghost" fullWidth onPress={later} />}>
      {profile ? <ContextFlow profile={profile} onDone={() => onLeave(true)} reopen={cameBack} flowRef={flow} /> : <Loading />}
    </StepLayout>
  );
}
