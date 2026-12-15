import { CoachNotesEditor } from '@/features/account/CoachNotesEditor';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { Screen } from '@/ui';

export default function CoachNotesScreen() {
  return (
    <KeyboardAvoider>
      <ProfileGate>
        {(profile) => (
          <Screen inSheet>
            <CoachNotesEditor notes={profile.coachNotes} />
          </Screen>
        )}
      </ProfileGate>
    </KeyboardAvoider>
  );
}
