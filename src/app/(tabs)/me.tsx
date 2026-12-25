import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth, useRepository } from '@/data/context';
import { useIntegrations, useNutritionProfile, useProfile, useTokens } from '@/data/queries';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { AccountActions } from '@/features/account/AccountActions';
import { ProfilePhoto } from '@/features/account/ProfilePhoto';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { coachTitle } from '@/features/buddy/lookModel';
import { claudeConnectionView, calendarConnectionView, watchValue } from '@/features/account/connectionsModel';
import {
  appearanceValue,
  availabilityValue,
  contextValue,
  morningValue,
  nutritionValue,
  placesValue,
  profileValue,
  trainingPrefsValue,
} from '@/features/account/hubModel';
import { noteLines } from '@/features/account/coachNotesModel';
import { showAll } from '@/features/guide/guideModel';
import { updateGuide } from '@/features/guide/guideStore';
import type { Phase } from '@/features/guide/lessons';
import { useInSight } from '@/features/guide/stage';
import { BREATHING_PATH } from '@/features/stress/breathingModel';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { setMyWhooshEnabled, useMyWhooshEnabled } from '@/features/workouts/myWhooshSetting';
import { coachVoiceName, useCoachVoice } from '@/integrations/speech/coachVoice';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { useHealthIntegration } from '@/integrations/hooks';
import { errorMessage } from '@/lib/logger';
import {
  EmptyState,
  ErrorNotice,
  List,
  ListRow,
  Loading,
  Screen,
  Section,
  Text,
  space,
  useAppearancePreference,
  type IconName,
} from '@/ui';

interface Row {
  icon: IconName;
  title: string;
  value?: string;
  href: string;
}

/** What whoever has just signed up meets later, by phases (`features/guide/stage.ts`). The rest is there from the first day. */
const LATER: Readonly<Record<string, Phase>> = {
  Preferencias: 'fit',
  'Sitios y tiempo': 'fit',
  'Importar plan': 'more',
  MyWhoosh: 'more',
  'Rutina de la mañana': 'more',
  Voz: 'more',
  Aspecto: 'more',
  Respiración: 'more',
  Apariencia: 'more',
};

function Group({ title, rows }: { title: string; rows: readonly Row[] }) {
  const inSight = useInSight();
  return (
    <Section title={title}>
      <List inset={54}>
        {rows.filter((row) => inSight(LATER[row.title] ?? 'basics')).map((row) => (
          <ListRow key={row.href} icon={row.icon} title={row.title} value={row.value} onPress={() => router.push(row.href)} />
        ))}
      </List>
    </Section>
  );
}

/** Tú: iOS Settings. Name and username, then every setting as a row with its value at the right (§7). */
export default function MeScreen() {
  const { mode } = useAuth();
  const profile = useProfile();
  const integrations = useIntegrations();
  const tokens = useTokens();
  const isDemo = mode === 'demo';
  const bottomPadding = useTabBottomPadding();
  const contentStyle = { paddingBottom: bottomPadding };
  const refresh = () => {
    void profile.refetch();
    void integrations.refetch();
    void tokens.refetch();
  };

  if (profile.isLoading) {
    return (
      <Screen title="Tú" contentStyle={contentStyle}>
        <Loading label="Cargando tu perfil" />
      </Screen>
    );
  }
  if (!profile.data) {
    return (
      <Screen title="Tú" contentStyle={contentStyle}>
        {profile.isError ? (
          <ErrorNotice message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
        ) : (
          <EmptyState title="Sin perfil" />
        )}
        <AccountActions isDemo={isDemo} />
      </Screen>
    );
  }

  const me = profile.data;
  return (
    <Screen title={me.displayName} onRefresh={refresh} refreshing={profile.isRefetching} contentStyle={contentStyle}>
      <View style={styles.identity}>
        <ProfilePhoto profile={me} />
      </View>
      <TrainingGroup profile={me} />
      <ConnectionsGroup profile={me} tokens={tokens.data} integrations={integrations.data} />
      <CoachGroup profile={me} />
      <AppGroup />
      <ShowAll />
      <AccountActions isDemo={isDemo} />
    </Screen>
  );
}

type Me = NonNullable<ReturnType<typeof useProfile>['data']>;

function TrainingGroup({ profile }: { profile: Me }) {
  const nutrition = useNutritionProfile();
  return (
    <Group
      title="Entrenamiento"
      rows={[
        { icon: 'clock', title: 'Horarios', value: availabilityValue(profile.availability), href: '/settings/availability' },
        { icon: 'target', title: 'Preferencias', value: trainingPrefsValue(profile.trainingPrefs), href: '/settings/training' },
        { icon: 'profile', title: 'Perfil y zonas', value: profileValue(profile), href: '/settings/profile' },
        { icon: 'brain', title: 'Sobre ti', value: contextValue(profile.athleteContext), href: '/settings/context' },
        { icon: 'strength', title: 'Fuerza y movilidad', href: '/gym' },
        { icon: 'food', title: 'Tu alimentación', value: nutritionValue(nutrition.data), href: '/settings/nutrition' },
        { icon: 'location', title: 'Sitios y tiempo', value: placesValue(profile), href: '/settings/places' },
        { icon: 'clipboard', title: 'Importar plan', href: '/plan-import' },
      ]}
    />
  );
}

function ConnectionsGroup({
  profile,
  tokens,
  integrations,
}: {
  profile: Me;
  tokens: ReturnType<typeof useTokens>['data'];
  integrations: ReturnType<typeof useIntegrations>['data'];
}) {
  const calendar = useTrainingCalendar();
  const health = useHealthIntegration();
  const myWhoosh = useMyWhooshEnabled();
  const inSight = useInSight();
  return (
    <Section title="Conexiones">
      <List inset={54}>
        <ListRow icon="watch" title="Reloj" value={watchValue(profile, integrations, health.enabled)} onPress={() => router.push('/settings/integrations')} />
        <ListRow icon="watch" title="Esfera del reloj" onPress={() => router.push('/settings/watch-face')} />
        <ListRow icon="calendarCheck" title="Calendario" value={calendarConnectionView(calendar).status} onPress={() => router.push('/settings/calendar')} />
        <ListRow icon="link" title="Claude" value={claudeConnectionView(tokens).status} onPress={() => router.push('/settings/claude')} />
        {inSight('more') ? <SwitchRow icon="bike" title="MyWhoosh" value={myWhoosh} onChange={(on) => void setMyWhooshEnabled(on)} /> : null}
      </List>
    </Section>
  );
}

function CoachGroup({ profile }: { profile: Me }) {
  const chosen = useCoachVoice();
  const look = useBuddyLook();
  // Demo repository / AI off: the iPhone voice is what plays.
  const voice = useRepository().synthesizeSpeech ? chosen : 'device';
  return (
    <Group
      title="Coach"
      rows={[
        { icon: 'sunrise', title: 'Rutina de la mañana', value: morningValue(profile.notificationPrefs), href: '/settings/morning' },
        { icon: 'speaker', title: 'Voz', value: coachVoiceName(voice), href: '/settings/voice' },
        { icon: 'edit', title: 'Aspecto', value: coachTitle(look), href: '/settings/coach-look' },
        { icon: 'waveform', title: 'Respiración', href: BREATHING_PATH },
        { icon: 'lightbulb', title: 'Notas', value: String(noteLines(profile.coachNotes).length), href: '/settings/coach-notes' },
      ]}
    />
  );
}

function AppGroup() {
  const appearance = useAppearancePreference();
  return (
    <Group
      title="App"
      rows={[
        { icon: 'appearance', title: 'Apariencia', value: appearanceValue(appearance), href: '/settings/appearance' },
        { icon: 'bell', title: 'Notificaciones', href: '/settings/notifications' },
        { icon: 'lock', title: 'Privacidad', href: '/privacy' },
        { icon: 'book', title: 'Guía', href: '/guide' },
      ]}
    />
  );
}

/** «Ver todo»: the rows still to come, in sight for good. */
function ShowAll() {
  const inSight = useInSight();
  const hidden = Object.values(LATER).filter((phase) => !inSight(phase)).length;
  if (hidden === 0) return null;
  return (
    <List inset={54}>
      <ListRow icon="add" title="Ver todo" value={`${hidden} más`} showChevron={false} onPress={() => updateGuide(showAll)} />
    </List>
  );
}

const styles = StyleSheet.create({
  identity: { marginTop: -space.md },
});
