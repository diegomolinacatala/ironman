/** What goes next to the coach in each step. */
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { MemberId } from '@/domain/gym/pair';
import { type ExplainStep, type RestStep, type SetStep, type SetWork } from '@/domain/gym/session';
import type { Exercise } from '@/domain/gym/types';
import { Text, fonts, space } from '@/ui';

import { ExerciseFigure } from '../figure/ExerciseFigure';
import { doseSpoken, doseText, loadText } from '../table/tableModel';
import { BigButton, Pill, Pills } from './Controls';
import { Countdown, SideLabel, digitSize } from './Countdown';
import type { SessionDriver } from './driver';
import type { Palette } from './palette';
import { canLog, lastSetOf } from './sessionModel';
import { SetLog } from './SetLog';

interface PanelProps {
  driver: SessionDriver;
  /** Members this phone answers for. */
  covered: readonly MemberId[];
  palette: Palette;
  w: number;
  h: number;
}

/** Lower than this, as in a phone lying down, everything goes closer together. */
const LOW = 345;
const LOW_REST = 420;
/** Two lines of what the coach says during a set, and the gap. */
const CHEER = 54;
/** Weight and repetitions go one under the other. */
const NARROW = 376;

const nameOf = (driver: SessionDriver, member: MemberId): string => driver.people[member]?.name || 'Tú';

/** Each one's dose; once when it is the same for everybody. */
function doses(driver: SessionDriver, work: readonly SetWork[], exercise: Exercise | undefined): { text: string; spoken: string }[] {
  const each = work.map((w) => {
    const load = w.kg === null || !exercise ? '' : ` · ${loadText(w.kg, exercise)}`;
    return { name: nameOf(driver, w.member), text: `${doseText(w.item, exercise?.perSide)}${load}`, spoken: `${doseSpoken(w.item, exercise?.perSide)}${load}` };
  });
  if (new Set(each.map((e) => e.text)).size <= 1) return each.slice(0, 1);
  return each.map(({ name, text, spoken }) => ({ text: `${name}: ${text}`, spoken: `${name}: ${spoken}` }));
}

/** The set just done by the ones on this phone, already filled in. With several, one at a time. */
function JustDone({ driver, covered, palette, named = false }: Omit<PanelProps, 'w' | 'h'> & { named?: boolean }) {
  const { env, state, push } = driver;
  const done = env && state ? covered.flatMap((m) => lastSetOf(env.plan, state, m) ?? []).filter((d) => canLog(d, env.exercise(d.item.exerciseId))) : [];
  const [chosen, setChosen] = useState<MemberId | null>(null);
  const target = done.find((d) => d.member === chosen) ?? done[0];
  if (!target) return null;
  const exercise = env?.exercise(target.item.exerciseId);
  return (
    <>
      {done.length > 1 ? (
        <Pills label="De quién">
          {done.map(({ member }) => (
            <Pill key={member} label={nameOf(driver, member)} selected={member === target.member} onPress={() => setChosen(member)} palette={palette} />
          ))}
        </Pills>
      ) : null}
      {named ? (
        <Text variant="callout" align="center" style={{ color: palette.muted }}>
          {exercise?.name}
        </Text>
      ) : null}
      <SetLog key={`${target.member} ${target.slot}`} target={target} kg={target.entry.kg ?? null} exercise={exercise} push={push} palette={palette} />
    </>
  );
}

export function ExplainPanel({ driver, covered, palette, h, step, caption, onSkip }: PanelProps & { step: ExplainStep; caption: string; onSkip: () => void }) {
  const exercise = driver.env?.exercise(step.exerciseId);
  const low = h < LOW;
  // It begins by saying the name, which is the title.
  const title = `${exercise?.name.toLowerCase()}.`;
  const written = [title, `ahora, ${title}`].includes(caption.toLowerCase()) ? '' : caption;
  const skip = <BigButton label="Empezar" quiet icon="play" onPress={onSkip} palette={palette} style={low ? undefined : styles.wide} />;
  return (
    <ScrollView contentContainerStyle={[styles.panel, low && styles.tight]} showsVerticalScrollIndicator={false}>
      <View style={low ? styles.beside : styles.stacked}>
        <View style={[styles.heading, low && styles.flex]}>
          <Text variant={low ? 'title' : 'display'} align={low ? 'left' : 'center'} accessibilityRole="header" style={{ color: palette.text }}>
            {exercise?.name ?? 'Ejercicio'}
          </Text>
          {doses(driver, step.work.filter((w) => covered.includes(w.member)), exercise).map(({ text, spoken }) => (
            <Text key={text} variant={low ? 'callout' : 'heading'} align={low ? 'left' : 'center'} accessibilityLabel={spoken} style={{ color: palette.muted }}>
              {text}
            </Text>
          ))}
        </View>
        {low ? skip : null}
      </View>
      <Text variant={low ? 'callout' : 'body'} align={low ? 'left' : 'center'} numberOfLines={3} style={[low ? styles.lowCaption : styles.caption, { color: palette.text }]}>
        {written}
      </Text>
      {/* A long explanation is the whole rest: this is the moment to write down the last set. */}
      <JustDone driver={driver} covered={covered} palette={palette} named />
      {low ? null : skip}
    </ScrollView>
  );
}

export function SetPanel({ driver, covered, palette, w, h, step, caption, onDone }: PanelProps & { step: SetStep; /** What the coach says, when nobody hears it. */ caption: string | null; onDone: (members?: MemberId[]) => void }) {
  const exercise = driver.env?.exercise(step.exerciseId);
  const work = step.work.filter((x) => covered.includes(x.member));
  const low = h < LOW;
  const width = w - 2 * space.lg;
  const [one] = work;
  const huge = h >= 300;
  const cheer =
    caption === null ? null : (
      <Text variant="callout" align="center" numberOfLines={2} style={[styles.cheer, { color: palette.text }]}>
        {caption}
      </Text>
    );
  // Without room for both, the coach's words take the place of the number of the set, which they begin by saying.
  const instead = cheer !== null && !huge;
  const heading = (
    <View style={styles.heading}>
      <Text variant={low ? 'heading' : 'title'} align="center" numberOfLines={2} accessibilityRole="header" style={{ color: palette.text }}>
        {exercise?.name ?? 'Ejercicio'}
      </Text>
      {instead ? (
        cheer
      ) : step.sets > 1 ? (
        <Text variant="callout" align="center" style={{ color: palette.muted }}>
          {`Serie ${step.set + 1} de ${step.sets}`}
        </Text>
      ) : null}
    </View>
  );
  const room = h - (low ? 60 : 84) - (huge && step.sec === null ? 100 : 64) - space.lg * 2 - (instead ? 21 : cheer ? CHEER : 0);

  if (!one) {
    return (
      <View style={[styles.panel, styles.through]}>
        {heading}
        <Text variant="title" align="center" style={{ color: palette.muted }}>
          Esta la descansas
        </Text>
      </View>
    );
  }
  const load = (x: SetWork) => (x.kg !== null && exercise?.load ? loadText(x.kg, exercise) : '');
  if (step.sec !== null) {
    const extra = [one.reps === null ? '' : `${one.reps} repeticiones`, load(one)].filter(Boolean).join(' · ');
    return (
      <View style={[styles.panel, styles.through]}>
        {heading}
        <Countdown driver={driver} sec={step.sec} w={width} h={Math.min(240, room - (extra ? 24 : 0) - (exercise?.perSide ? 24 : 0))} color={palette.text} />
        {exercise?.perSide ? <SideLabel driver={driver} sec={step.sec} color={palette.muted} /> : null}
        {extra ? (
          <Text variant="heading" align="center" style={{ color: palette.muted }}>
            {extra}
          </Text>
        ) : null}
        {instead ? null : cheer}
        <BigButton label="Hecha" quiet onPress={() => onDone()} palette={palette} style={styles.wide} />
      </View>
    );
  }
  if (work.length === 1) {
    const text = String(one.reps ?? '');
    const size = digitSize(text.length > 1 ? text : '00', width, Math.min(170, room - 26));
    const under = [`repeticiones${exercise?.perSide ? ' por lado' : ''}`, load(one)].filter(Boolean).join(' · ');
    return (
      <View style={[styles.panel, styles.through]}>
        {heading}
        <View accessible accessibilityLabel={`${text} ${under}`} style={styles.reps}>
          <Text maxFontSizeMultiplier={1} style={[styles.digits, { color: palette.text, fontSize: size, lineHeight: Math.round(size * 1.05) }]}>
            {text}
          </Text>
          <Text variant="heading" align="center" style={{ color: palette.muted }}>
            {under}
          </Text>
        </View>
        {instead ? null : cheer}
        <BigButton label="Hecha" huge={huge} onPress={() => onDone()} palette={palette} style={styles.wide} />
      </View>
    );
  }
  return (
    <View style={[styles.panel, styles.through]}>
      {heading}
      {instead ? null : cheer}
      <View style={styles.several}>
        {work.map((x) => (
          <View key={x.member} style={styles.member}>
            <Text variant="heading" align="center" numberOfLines={1} style={{ color: palette.text }}>
              {nameOf(driver, x.member)}
            </Text>
            <Text variant="callout" align="center" style={{ color: palette.muted }}>
              {[`${x.reps ?? x.sec} ${x.reps === null ? 's' : 'rep'}${exercise?.perSide ? ' por lado' : ''}`, load(x)].filter(Boolean).join(' · ')}
            </Text>
            <BigButton
              label={x.done ? 'Vale' : 'Hecha'}
              huge={huge}
              quiet={x.done}
              disabled={x.done}
              accessibilityLabel={x.done ? `${nameOf(driver, x.member)}, hecha` : `Hecha, ${nameOf(driver, x.member)}`}
              onPress={() => onDone([x.member])}
              palette={palette}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

export function RestPanel({ driver, covered, palette, w, h, step, onMore, onSkip }: PanelProps & { step: RestStep; onMore: () => void; onSkip: () => void }) {
  const { env, state } = driver;
  const next = 'slot' in step.next ? env?.exercise(step.next.exerciseId) : undefined;
  const look = driver.people[step.coach]?.look;
  const low = h < LOW_REST;
  const first = 'work' in step.next ? step.next.work.find((x) => covered.includes(x.member)) : undefined;
  const nextLoad = next?.load && first && first.kg !== null ? ` · ${loadText(first.kg, next)}` : '';
  return (
    <ScrollView contentContainerStyle={[styles.panel, low && styles.tight]} showsVerticalScrollIndicator={false}>
      <View style={low ? styles.beside : styles.stacked}>
        <Countdown driver={driver} sec={step.sec} w={low ? w * 0.4 : w - 2 * space.lg} h={low ? (w < NARROW ? 64 : Math.min(110, Math.max(64, h - 200))) : Math.min(150, Math.max(72, h - 320))} color={palette.text} />
        {next ? (
          <View style={styles.next}>
            {look ? <ExerciseFigure animation={next.animation} look={look} width={low ? 66 : 84} playing={false} ink={palette.muted} calm={state?.calm} /> : null}
            <Text variant={low ? 'callout' : 'heading'} style={[styles.shrink, { color: palette.muted }]}>
              {`Después: ${'set' in step.next && step.next.set > 0 ? `serie ${step.next.set + 1} de ${step.next.sets}` : `${next.name}${nextLoad}`}`}
            </Text>
          </View>
        ) : null}
      </View>
      <JustDone driver={driver} covered={covered} palette={palette} />
      <View style={styles.buttons}>
        <BigButton label="+15 s" quiet accessibilityLabel="15 segundos más" onPress={onMore} palette={palette} style={styles.flex} />
        <BigButton label="Seguir" onPress={onSkip} palette={palette} style={styles.flex} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  panel: { flexGrow: 1, justifyContent: 'center', gap: space.md, paddingHorizontal: space.lg },
  tight: { gap: space.sm },
  /** Touches between the buttons go to the stage. */
  through: { pointerEvents: 'box-none' },
  heading: { gap: space.xxs, pointerEvents: 'none' },
  caption: { minHeight: 69 },
  cheer: { minHeight: 42, pointerEvents: 'none' },
  lowCaption: { minHeight: 63 },
  wide: { alignSelf: 'stretch' },
  reps: { alignItems: 'center', pointerEvents: 'none' },
  digits: { fontFamily: fonts.numeric, fontVariant: ['tabular-nums'] },
  several: { flexDirection: 'row', gap: space.md },
  member: { flex: 1, gap: space.sm },
  beside: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stacked: { gap: space.md },
  next: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md, flexShrink: 1 },
  shrink: { flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
});
