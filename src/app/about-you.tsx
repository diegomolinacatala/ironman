import { useRef } from 'react';

import { useProfile } from '@/data/queries';
import { ContextFlow } from '@/features/context/ContextScreen';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { closeModal } from '@/features/workouts/ModalClose';
import { claimEntry } from '@/lib/entry';
import { Button, Loading, Screen } from '@/ui';

/** /about-you: the required questions of «Sobre ti» still unanswered, full screen on every entry (`useContextPrompt`). */
export default function AboutYouScreen() {
  const profile = useProfile().data;
  const closed = useRef(false);
  const close = () => {
    // «Ahora no» while the last answer is being saved: once stored it would close the screen underneath too.
    if (closed.current) return;
    closed.current = true;
    // Opened from a link: this entry has had its screen too.
    claimEntry();
    closeModal();
  };
  return (
    <KeyboardAvoider>
      <Screen footer={<Button label="Ahora no" variant="ghost" fullWidth onPress={close} />}>
        {profile ? <ContextFlow profile={profile} onDone={close} /> : <Loading />}
      </Screen>
    </KeyboardAvoider>
  );
}
