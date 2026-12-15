import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { Workout } from '@/domain/types';
import { SessionWeatherLine } from '@/features/weather/SessionWeatherLine';
import type { SessionWeatherView } from '@/features/weather/weatherModel';
import { Disclosure, Section, Text, space, useTheme } from '@/ui';

import { FuelingHint } from '../FuelingHint';
import { needsHrHint } from '../targets';
import type { AthleteTargets } from '../useAthleteTargets';
import { MyWhooshNote } from './MyWhooshNote';
import { StepsSection } from './StepsSection';
import { ThresholdsHint } from './ThresholdsHint';

export interface PlanBlocksProps {
  workout: Workout;
  athlete: AthleteTargets;
  weather: SessionWeatherView | null;
  /** Planned for today or later: shows plan B. */
  upcoming: boolean;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Keys of the session as a short list, then how to know it went well. */
function Keys({ keys, success }: { keys: readonly string[]; success: string }) {
  const { colors } = useTheme();
  if (keys.length === 0 && !success) return null;
  return (
    <Section title="Claves">
      <View style={styles.keys}>
        {keys.map((key, index) => (
          <View key={`${index}-${key}`} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: colors.textFaint }]} />
            <Text variant="body" style={styles.flex}>
              {key}
            </Text>
          </View>
        ))}
        {success ? (
          <Text variant="callout" color="textMuted">
            {`Bien hecho si ${lowerFirst(success.replace(/^lo has hecho bien si\s*/i, '').replace(/^…\s*/, ''))}`}
          </Text>
        ) : null}
      </View>
    </Section>
  );
}

/** What the coach prescribed, in reading order: objective, steps, keys, then one line each for weather and fuel. */
export function PlanBlocks({ workout, athlete, weather, upcoming }: PlanBlocksProps) {
  const { thresholds, raceDistance } = athlete;
  const coaching = workout.coaching ?? null;
  const objective = coaching?.objective?.trim() ?? '';
  const keys = (coaching?.keys ?? []).map((k) => k.trim()).filter(Boolean);
  const success = coaching?.success?.trim() ?? '';
  const planB = upcoming && workout.sport !== 'rest' ? (coaching?.planB?.trim() ?? '') : '';
  const training = workout.sport !== 'rest';
  return (
    <>
      {objective ? <Text variant="body">{objective}</Text> : null}
      {workout.description && !objective ? <Text variant="body">{workout.description}</Text> : null}
      <StepsSection workout={workout} thresholds={thresholds} raceDistance={raceDistance} />
      <Keys keys={keys} success={success} />
      {weather ? <SessionWeatherLine view={weather} /> : null}
      {training && workout.durationMin >= 45 ? <FuelingHint workout={workout} /> : null}
      <MyWhooshNote workout={workout} thresholds={thresholds} raceDistance={raceDistance} />
      {athlete.profileLoaded && needsHrHint(workout, thresholds) ? (
        <ThresholdsHint onPress={() => router.push('/settings/profile')} />
      ) : null}
      {planB ? (
        <Disclosure variant="plain" title="Plan B">
          <Text variant="body">{planB}</Text>
        </Disclosure>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  keys: { gap: space.sm },
  key: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 10 },
  flex: { flex: 1 },
});
