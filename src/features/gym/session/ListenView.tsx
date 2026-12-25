import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MemberId } from '@/domain/gym/pair';
import type { Step } from '@/domain/gym/session';
import { Text, haptics, space } from '@/ui';

import { BarButton } from './Controls';
import { Countdown } from './Countdown';
import type { SessionDriver } from './driver';
import { DARK } from './palette';
import { workOf } from './sessionModel';

export interface ListenViewProps {
  driver: SessionDriver;
  step: Step;
  covered: readonly MemberId[];
  notice: string | null;
  onDone: () => void;
  onLeave: () => void;
  onCoach: () => void;
  onList: () => void;
}

/** «Solo escuchar»: a dark screen that is one button. */
export function ListenView({ driver, step, covered, notice, onDone, onLeave, onCoach, onList }: ListenViewProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { env, state, push } = driver;
  const paused = state?.pausedAt !== null;
  const work = workOf(step);
  const byReps = step.kind === 'set' && step.sec === null;
  const mine = step.kind === 'set' ? step.work.filter((w) => covered.includes(w.member)) : [];
  const does = paused ? 'Seguir' : byReps && mine.length > 0 ? 'Hecha' : 'Pausa';
  const press = () => {
    haptics.impact();
    if (paused) push({ type: 'resume' });
    else if (does === 'Hecha') onDone();
    else push({ type: 'pause' });
  };
  return (
    <View style={[styles.root, { backgroundColor: DARK.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.bar}>
        <BarButton icon="close" label="Salir" caption="" onPress={onLeave} palette={DARK} />
        <View style={styles.flex} />
        <BarButton icon="list" label="Lista" caption="Lista" onPress={onList} palette={DARK} />
        <BarButton icon="strength" label="Ver a mi coach" caption="Coach" onPress={onCoach} palette={DARK} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={does} onPress={press} style={({ pressed }) => [styles.button, pressed && { backgroundColor: DARK.panel }]}>
        {notice ? (
          <Text variant="callout" align="center" style={{ color: DARK.muted }}>
            {notice}
          </Text>
        ) : null}
        <Text variant="heading" align="center" numberOfLines={2} style={{ color: DARK.muted }}>
          {step.kind === 'rest' ? 'Descanso' : 'slot' in work ? env?.exercise(work.exerciseId)?.name : ' '}
        </Text>
        {step.kind !== 'explain' && step.sec !== null && 'slot' in work ? <Countdown key={step.id} driver={driver} sec={step.sec} w={width * 0.6} h={Math.min(120, height * 0.3)} color={DARK.muted} /> : null}
        <Text variant="hero" align="center" maxFontSizeMultiplier={1.2} style={{ color: DARK.text }}>
          {does}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: { flexDirection: 'row', paddingHorizontal: space.sm },
  flex: { flex: 1 },
  button: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
});
