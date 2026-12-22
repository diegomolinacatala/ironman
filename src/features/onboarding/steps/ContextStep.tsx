import { useRef } from 'react';

import { useProfile } from '@/data/queries';
import { ContextFlow } from '@/features/context/ContextScreen';
import { postponeContext } from '@/features/context/useContextPrompt';
import { Button, Loading } from '@/ui';

import { StepLayout, type StepNav } from '../StepLayout';

/** «Sobre ti», right before the first plan, which already uses the answers. «Ahora no» = the next time the app is entered. */
export function ContextStep({ nav }: { nav: StepNav }) {
  // Not the flow's prop: right after a save it is still the previous profile, and the purpose would be asked twice.
  const profile = useProfile().data;
  const flowBack = useRef<() => boolean>(null);
  const back = () => {
    if (!flowBack.current?.()) nav.back?.();
  };
  const later = () => {
    postponeContext();
    nav.next();
  };
  return (
    // No title of its own: each question is one.
    <StepLayout nav={{ ...nav, back }} title="" primary={<Button label="Ahora no" variant="ghost" fullWidth onPress={later} />}>
      {profile ? <ContextFlow profile={profile} onDone={nav.next} backRef={flowBack} /> : <Loading />}
    </StepLayout>
  );
}
