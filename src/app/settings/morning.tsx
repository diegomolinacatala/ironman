import { MorningSettings } from '@/features/account/MorningSettings';
import { ProfileGate } from '@/features/settings/ProfileGate';
import { Screen } from '@/ui';

export default function MorningRoutineScreen() {
  return (
    <ProfileGate>
      {(profile) => (
        <Screen inSheet>
          <MorningSettings profile={profile} />
        </Screen>
      )}
    </ProfileGate>
  );
}
