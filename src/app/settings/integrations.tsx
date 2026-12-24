import { Stack, useLocalSearchParams } from 'expo-router';

import { useProfile } from '@/data/queries';
import { CorosCard } from '@/features/settings/CorosCard';
import { CorosDirectCard } from '@/features/settings/CorosDirectCard';
import { GarminCard } from '@/features/settings/GarminCard';
import { HealthCard } from '@/features/settings/HealthCard';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { useWatchBrand } from '@/features/settings/useWatchBrand';
import { WatchBrandPicker } from '@/features/settings/WatchBrandPicker';
import { CorosWorkouts, GarminWorkouts } from '@/features/settings/WatchWorkouts';
import { Loading, Screen } from '@/ui';

/** Tú › Reloj: Garmin or COROS, and Apple Salud. */
export default function IntegrationsScreen() {
  const profile = useProfile();
  const watch = useWatchBrand(profile.data);
  const coros = watch.brand === 'coros';
  // roadtoironman://settings/integrations?coros=connected|error&reason=… after the COROS authorization.
  const params = useLocalSearchParams<{ coros?: string; reason?: string }>();
  const corosReturn = params.coros ? `?coros=${params.coros}${params.reason ? `&reason=${params.reason}` : ''}` : null;

  if (profile.isLoading) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Reloj' }} />
        <Loading label="Cargando tus conexiones" />
      </Screen>
    );
  }

  return (
    // The Garmin key field must stay above the keyboard.
    <KeyboardAvoider>
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Reloj' }} />
        <WatchBrandPicker choice={watch} />
        {coros ? (
          <>
            <CorosDirectCard returnUrl={corosReturn} />
            <CorosWorkouts />
            <CorosCard />
          </>
        ) : (
          <>
            <GarminCard />
            <GarminWorkouts />
          </>
        )}
        {/* With COROS, Apple Salud is the watch connection itself (the COROS card). */}
        {coros ? null : <HealthCard />}
      </Screen>
    </KeyboardAvoider>
  );
}
