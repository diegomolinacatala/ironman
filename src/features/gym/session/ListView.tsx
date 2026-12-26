import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MemberId } from '@/domain/gym/pair';
import type { Step } from '@/domain/gym/session';
import type { Exercise } from '@/domain/gym/types';
import { Icon, PRESS_OPACITY, Text, fonts, gutter, haptics, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

import { ExerciseFigure } from '../figure/ExerciseFigure';
import { doseSpoken, doseText, loadText } from '../table/tableModel';
import { BarButton, BigButton } from './Controls';
import type { SessionDriver } from './driver';
import { themePalette } from './palette';
import { asksFeel, digits, doneEntry, lastSetOf, listOf, tickSet, untickSet, workOf, type ListEntry } from './sessionModel';
import { SetLog } from './SetLog';

/** A second press this soon is the same one. */
const ECHO_MS = 500;
const MORE_SEC = 15;
/** The big drawing would leave the names without room. */
const NARROW = 360;

export interface ListViewProps {
  driver: SessionDriver;
  step: Step | null;
  covered: readonly MemberId[];
  /** The coach also speaks here. */
  voice: boolean;
  onVoice: () => void;
  onCoach: () => void;
  onLeave: () => void;
  onInfo: (exercise: Exercise) => void;
  onFinish: () => void;
}

/** The table with every set to tick, in any order. */
export function ListView({ driver, step, covered, voice, onVoice, onCoach, onLeave, onInfo, onFinish }: ListViewProps) {
  const theme = useTheme();
  const palette = themePalette(theme);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const [open, setOpen] = useState<string | null>(null);
  const { env, state, me } = driver;
  if (!env || !state) return null;
  const work = step && workOf(step);
  const current = work && 'slot' in work ? work.slot : null;
  const side = { paddingLeft: insets.left + gutter, paddingRight: insets.right + gutter };
  return (
    <View style={[styles.root, { backgroundColor: palette.bg, paddingTop: insets.top }]}>
      <View style={[styles.bar, { paddingLeft: insets.left + space.sm, paddingRight: insets.right + space.sm }]}>
        <BarButton icon="close" label="Salir" caption="" onPress={onLeave} palette={palette} />
        <View style={styles.flex} />
        <BarButton icon="speaker" label={voice ? 'Quitar la voz' : 'Con voz'} caption="Voz" off={!voice} onPress={onVoice} palette={palette} />
        <BarButton icon="strength" label="Con mi coach" caption="Coach" onPress={onCoach} palette={palette} />
      </View>
      <ScrollView ref={scroll} contentContainerStyle={[styles.content, side]}>
        {listOf(env.plan, me, covered).map((entry) => {
          const key = `${entry.slot} ${entry.member}`;
          const isCurrent = entry.slot === current;
          return (
            <View
              key={key}
              onLayout={({ nativeEvent }) => {
                // Coming from the coach, the list opens where the session is.
                if (!isCurrent || placed.current) return;
                placed.current = true;
                scroll.current?.scrollTo({ y: Math.max(0, nativeEvent.layout.y - space.md), animated: false });
              }}>
              <ExerciseCard driver={driver} entry={entry} isCurrent={isCurrent} named={covered.length > 1} open={open} onOpen={setOpen} onInfo={onInfo} />
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.footer, width > height && styles.footerRow, side, { backgroundColor: palette.bg, paddingBottom: insets.bottom + space.md }]}>
        <RestStrip driver={driver} covered={covered} />
        <BigButton label="Terminar" onPress={onFinish} palette={palette} style={width > height && styles.flex} />
      </View>
    </View>
  );
}

interface CardProps {
  driver: SessionDriver;
  entry: ListEntry;
  isCurrent: boolean;
  /** Several on this phone: it says whose it is when each does their own. */
  named: boolean;
  open: string | null;
  onOpen: (key: string | null) => void;
  onInfo: (exercise: Exercise) => void;
}

function ExerciseCard({ driver, entry, isCurrent, named, open, onOpen, onInfo }: CardProps) {
  const theme = useTheme();
  const { colors } = theme;
  const { env, state, me, people, now, push } = driver;
  const narrow = useWindowDimensions().width < NARROW;
  const pressed = useRef({ set: -1, at: 0 });
  const { slot, member, item } = entry;
  const exercise = env?.exercise(item.exerciseId);
  const look = people[member]?.look;
  if (!env || !state || !exercise) return null;
  const kg = state.kg[member]?.[slot] ?? item.kg;
  const alone = driver.connection === 'alone';
  const whose = named && member !== me ? people[member]?.name : '';

  const toggle = (set: number, done: boolean) => {
    const at = now();
    if (pressed.current.set === set && at - pressed.current.at < ECHO_MS) return;
    pressed.current = { set, at };
    haptics.impact();
    if (!done) {
      tickSet(env, state, me, entry, set, at).forEach(push);
      onOpen(null);
      return;
    }
    const undo = untickSet(env, state, me, entry, set, at);
    if (undo) push(undo);
    else onOpen(`${slot} ${member} ${set}`);
  };

  const title = whose ? `${whose}: ${exercise.name}` : exercise.name;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.head}>
        {look ? <ExerciseFigure animation={exercise.animation} look={look} width={isCurrent && !narrow ? 112 : 64} playing={isCurrent} calm={state.calm} /> : null}
        <View style={styles.flex}>
          <Text variant="heading" accessibilityRole="header">
            {title}
          </Text>
          <Text variant="callout" color="textMuted" accessibilityLabel={doseSpoken(item, exercise.perSide)}>
            {doseText(item, exercise.perSide)}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${exercise.name}. Cómo se hace`} onPress={() => onInfo(exercise)} style={({ pressed: down }) => [styles.info, down && styles.pressed]}>
          <Icon name="info" size={20} color={colors.accentInk} />
        </Pressable>
      </View>
      {Array.from({ length: item.sets }, (_, set) => {
        const done = doneEntry(state, member, slot, set);
        // Jumping, also to one that was skipped, would take the other phones out of what they are doing.
        const able = alone || (isCurrent && !state.sets[member]?.[`${slot}/${set}`]?.skip);
        const key = `${slot} ${member} ${set}`;
        const weight = done ? (done.kg ?? null) : kg;
        const amount = item.reps === null ? `${done?.sec ?? item.sec} s` : `${done?.reps ?? item.reps.max} rep`;
        const load = exercise.load ? (weight === null ? 'Poner peso' : loadText(weight, exercise)) : '';
        const text = [amount, load].filter(Boolean).join(' · ');
        // The last one stays open until it says how it felt.
        const opened = open === key || (open === null && !done?.feel && asksFeel({ ...entry, set, entry: done }, exercise));
        return (
          <View key={set}>
            <View style={[styles.set, { borderTopColor: colors.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Serie ${set + 1}, ${text}. Cambiar`}
                onPress={() => onOpen(open === key ? null : key)}
                style={({ pressed: down }) => [styles.amount, down && styles.pressed]}>
                <Text variant="callout" color="textMuted" style={styles.number}>
                  {set + 1}
                </Text>
                <Text variant="bodyStrong" style={styles.tabular}>
                  {text}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityLabel={`${title}, serie ${set + 1}, hecha`}
                accessibilityState={{ checked: done !== null, disabled: !able }}
                disabled={!able}
                onPress={() => toggle(set, done !== null)}
                style={styles.check}>
                <View style={[styles.box, done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: able ? colors.textMuted : colors.border }]}>
                  {done ? <Icon name="check" size={18} color={colors.onAccent} /> : null}
                </View>
              </Pressable>
            </View>
            {opened ? (
              <View style={styles.log}>
                <SetLog target={{ member, slot, set, item, entry: done }} kg={weight} exercise={exercise} push={push} palette={themePalette(theme)} />
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** The rest after the last set ticked, by its own clock: the list goes at the athlete's pace. */
function RestStrip({ driver: { env, state, now }, covered }: Pick<ListViewProps, 'driver' | 'covered'>) {
  const { colors } = useTheme();
  const palette = themePalette(useTheme());
  const last = env && state ? covered.flatMap((m) => lastSetOf(env.plan, state, m) ?? []).sort((a, b) => b.entry.at - a.entry.at)[0] : undefined;
  const at = last?.entry.at ?? 0;
  const [extra, setExtra] = useState({ at: 0, sec: 0 });
  const endsAt = at + ((last?.item.restSec ?? 0) + (extra.at === at ? extra.sec : 0)) * 1000;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let before = 0;
    const tick = () => {
      const after = Math.max(0, Math.ceil((endsAt - now()) / 1000));
      setLeft(after);
      if (before > 0 && after === 0) haptics.success();
      before = after;
      return after;
    };
    if (tick() === 0) return undefined;
    const timer = setInterval(() => tick() === 0 && clearInterval(timer), 250);
    return () => clearInterval(timer);
  }, [endsAt, now]);
  if (left === 0) return null;
  const add = (sec: number) => setExtra({ at, sec: (extra.at === at ? extra.sec : 0) + sec });
  return (
    <View style={[styles.rest, { backgroundColor: colors.surface }]}>
      <Text variant="callout" color="textMuted" style={styles.flex}>
        Descanso
      </Text>
      <Text variant="metric" accessibilityRole="timer" accessibilityLabel={`Quedan ${left} segundos de descanso`}>
        {digits(left)}
      </Text>
      <BigButton label="+15 s" quiet accessibilityLabel="15 segundos más" onPress={() => add(MORE_SEC)} palette={palette} />
      <BarButton icon="close" label="Quitar el descanso" onPress={() => add(-left)} palette={palette} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1 },
  content: { gap: space.md, paddingBottom: space.xl },
  footer: { gap: space.md, paddingTop: space.md },
  footerRow: { flexDirection: 'row', alignItems: 'center' },
  card: { borderRadius: radius.lg, ...continuous, paddingBottom: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg, paddingRight: space.xs, paddingVertical: space.md },
  info: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: PRESS_OPACITY },
  set: { flexDirection: 'row', alignItems: 'center', marginLeft: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  amount: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: { width: 20, fontVariant: ['tabular-nums'] },
  tabular: { fontVariant: ['tabular-nums'], fontFamily: fonts.bodySemibold, flexShrink: 1 },
  check: { width: 60, height: 52, alignItems: 'center', justifyContent: 'center' },
  box: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  log: { paddingHorizontal: space.lg, paddingBottom: space.md },
  rest: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.lg, paddingVertical: space.xs, borderRadius: radius.lg, ...continuous },
});
