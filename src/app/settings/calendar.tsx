import { router } from 'expo-router';

import { useTokens } from '@/data/queries';
import { calendarFeedConnectionView } from '@/features/account/connectionsModel';
import { CalendarCard } from '@/features/settings/CalendarCard';
import { TrainingCalendarCard } from '@/features/settings/TrainingCalendarCard';
import { List, ListRow, Screen } from '@/ui';

/** Tú › Calendario: your trainings in the iPhone calendar, your agenda read as busy time, and the subscription link. */
export default function CalendarSettingsScreen() {
  const tokens = useTokens();
  return (
    <Screen inSheet>
      <TrainingCalendarCard />
      <CalendarCard />
      <List>
        <ListRow
          title="Suscripción"
          value={calendarFeedConnectionView(tokens.data).status}
          onPress={() => router.push('/settings/calendar-feed')}
        />
      </List>
    </Screen>
  );
}
