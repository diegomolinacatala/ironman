import { useLocalSearchParams } from 'expo-router';

import { MenuView } from '@/features/food/MenuView';
import { SeasonView } from '@/features/season/SeasonView';
import { WeekView } from '@/features/week/WeekView';
import { parsePlanView } from '@/features/week/weekModel';

/**
 * Plan tab. `?view=general` shows the season overview (Plan → General), `?view=meals` the weekly menu; anything
 * else shows the week, picked with `?week=` (this week by default).
 */
export default function PlanScreen() {
  const params = useLocalSearchParams<{ week?: string; view?: string }>();
  const view = parsePlanView(params.view);
  if (view === 'general') return <SeasonView />;
  return view === 'meals' ? <MenuView /> : <WeekView weekParam={params.week} />;
}
