import { Stack } from 'expo-router';
import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useProfile, useRaces, useWatchFaces, useWorkouts } from '@/data/queries';
import { addDays } from '@/domain/dates';
import { buildWatchFace } from '@/domain/watchFace';
import { DemoBanner } from '@/features/account/DemoBanner';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { StepCard } from '@/features/settings/StepCard';
import { useWatchBrand } from '@/features/settings/useWatchBrand';
import { WatchBrandPicker } from '@/features/settings/WatchBrandPicker';
import { CorosBackground } from '@/features/watchFace/CorosBackground';
import { LinkedWatches, LinkWatchForm } from '@/features/watchFace/LinkedWatches';
import { WATCH_FACE_STORE_URL } from '@/features/watchFace/watchFaceModel';
import { WatchFacePreview } from '@/features/watchFace/WatchFacePreview';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, ErrorNotice, Loading, Screen, Text } from '@/ui';

const SIZE = 260;

/** Tú › Esfera del reloj: the RoadTo face for Garmin and the background for COROS (docs/ARCHITECTURE.md §40). */
export default function WatchFaceScreen() {
  const { mode } = useAuth();
  const today = useToday();
  const profile = useProfile();
  const races = useRaces();
  const workouts = useWorkouts(useMemo(() => ({ from: addDays(today, -1), to: addDays(today, 6) }), [today]));
  const watch = useWatchBrand(profile.data);
  const failed = [profile, races, workouts].find((q) => q.isError);

  const body = () => {
    if (failed) return <ErrorNotice message={errorMessage(failed.error)} onRetry={() => void failed.refetch()} />;
    if (!profile.data || !races.data || !workouts.data) return <Loading label="Cargando tu esfera" />;
    if (watch.brand === 'coros') {
      return (
        <>
          <CorosBackground races={races.data} sports={profile.data.sports} today={today} size={SIZE} />
          <CorosSteps />
        </>
      );
    }
    return (
      <>
        <View style={styles.preview}>
          <WatchFacePreview plan={buildWatchFace({ today, workouts: workouts.data, races: races.data, thresholds: profile.data.thresholds })} now={new Date()} size={SIZE} />
        </View>
        <GarminSteps />
        {mode === 'demo' ? <DemoBanner message="En la demo vale cualquier código." /> : null}
        <LinkedWatches />
      </>
    );
  };

  return (
    // The code field must stay above the keyboard.
    <KeyboardAvoider>
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Esfera del reloj' }} />
        {profile.data ? <WatchBrandPicker choice={watch} /> : null}
        {body()}
      </Screen>
    </KeyboardAvoider>
  );
}

function GarminSteps() {
  const url = WATCH_FACE_STORE_URL;
  const linked = Boolean(useWatchFaces().data?.length);
  return (
    <>
      <StepCard number={1} title="Instálala">
        {url ? <Button label="Instalar" variant="secondary" icon="externalLink" onPress={() => void Linking.openURL(url)} /> : <Text color="textMuted">Aún no está en la tienda de Garmin.</Text>}
      </StepCard>
      <StepCard number={2} title="Ponla en el reloj">
        <Text color="textMuted">Mantén pulsado UP, o la pantalla si es táctil › Pantalla para el reloj › RoadTo › Aplicar.</Text>
      </StepCard>
      <StepCard number={3} title="Escribe el código del reloj" done={linked}>
        <Text color="textMuted">Solo el de tu propio reloj: quien lo lleve verá tus entrenos.</Text>
        <LinkWatchForm />
      </StepCard>
    </>
  );
}

function CorosSteps() {
  return (
    <>
      <StepCard title="Ponla en el reloj">
        <Text color="textMuted">En la app COROS: Perfil › tu reloj › Esferas del reloj › Personalizar › crea la tuya con esta imagen de fondo.</Text>
      </StepCard>
      <StepCard title="Tu entreno de hoy">
        <Text color="textMuted">COROS no admite esferas de otras apps. Desde la esfera, desliza hasta el widget del plan de entrenamiento: sale lo que tengas hoy en tu calendario de COROS.</Text>
      </StepCard>
    </>
  );
}

const styles = StyleSheet.create({ preview: { alignItems: 'center' } });
