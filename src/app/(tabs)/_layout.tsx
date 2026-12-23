import { Redirect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { useAuth } from '@/data/context';
import { useGuideVisits } from '@/features/guide/useGuide';
import { useTheme } from '@/ui/theme';

/** A sheet opened from a notification or a widget closes onto Hoy, not onto the first route by name (`me`). */
export const unstable_settings = { anchor: 'today' };

/** Juntos · Plan · Hoy · Progreso · Tú: Hoy sits in the middle, under the thumb, and is where the app opens. */
export default function TabsLayout() {
  const { colors } = useTheme();
  const { session, isLoading } = useAuth();
  useGuideVisits();
  if (!isLoading && !session) return <Redirect href="/" />;
  return (
    <NativeTabs
      backgroundColor={colors.bg}
      tintColor={colors.accent}
      labelStyle={{ selected: { color: colors.accent } }}
      minimizeBehavior="never">
      <NativeTabs.Trigger name="together">
        <NativeTabs.Trigger.Label>Juntos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="week">
        <NativeTabs.Trigger.Label>Plan</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Label>Hoy</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="wb_sunny" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="progress">
        <NativeTabs.Trigger.Label>Progreso</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="monitoring" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="me">
        <NativeTabs.Trigger.Label>Tú</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
