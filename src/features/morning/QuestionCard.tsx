import { Pressable, StyleSheet, View } from 'react-native';

import { HABITS, type HabitGroup } from '@/domain/habitCatalog';
import { ILLNESS_ANSWER_LABELS, illnessQuestion, type IllnessSignal } from '@/domain/illness';
import { ILLNESS_ANSWERS, type IllnessAnswer, type Score5 } from '@/domain/types';
import { Icon, Text, haptics, radius, space, useTheme, type IconName } from '@/ui';

import { SCALES, type MorningStep, type StepAnswer } from './morningModel';

const GROUP_ICON: Record<HabitGroup, IconName> = { sleep: 'sleep', nutrition: 'food', body: 'heart', life: 'briefcase' };

export interface QuestionCardProps {
  step: MorningStep;
  value: StepAnswer | null;
  illness: Pick<IllnessSignal, 'level' | 'breathingUp' | 'pulseUp' | 'reasons'> | null;
  onAnswer: (value: StepAnswer) => void;
}

interface Head {
  icon: IconName;
  question: string;
  note: string | null;
}

function headFor(step: MorningStep, illness: QuestionCardProps['illness']): Head {
  if (step.kind === 'habit') {
    const habit = HABITS[step.id];
    return { icon: GROUP_ICON[habit.group], question: habit.question, note: null };
  }
  if (step.kind === 'scale') {
    return { icon: step.key === 'sleepQuality' ? 'moon' : 'bolt', question: SCALES[step.key].question, note: null };
  }
  const up = illness && illness.level !== 'none' ? illness : null;
  return {
    icon: 'illness',
    question: up ? illnessQuestion(up) : '¿Cómo te encuentras hoy?',
    note: up && up.reasons.length > 0 ? up.reasons.join(' · ') : null,
  };
}

/** One morning question, big and centred: a single tap answers it and moves on. */
export function QuestionCard({ step, value, illness, onAnswer }: QuestionCardProps) {
  const { colors } = useTheme();
  const head = headFor(step, illness);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.tile, { backgroundColor: colors.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no">
        <Icon name={head.icon} size={24} color={colors.onAccentSoft} />
      </View>
      <Text variant="display" accessibilityRole="header" style={styles.question}>
        {head.question}
      </Text>
      {head.note ? (
        <Text variant="callout" color="textMuted">
          {head.note}
        </Text>
      ) : null}
      <View style={styles.answers} accessibilityRole="radiogroup" accessibilityLabel={head.question}>
        {step.kind === 'habit' ? <YesNo value={value} onAnswer={onAnswer} /> : null}
        {step.kind === 'scale'
          ? SCALES[step.key].options.map((label, i) => {
              const score = (i + 1) as Score5;
              return <Option key={label} label={label} selected={value === score} onPress={() => onAnswer(score)} />;
            })
          : null}
        {step.kind === 'illness'
          ? ILLNESS_ANSWERS.map((answer: IllnessAnswer) => (
              <Option key={answer} label={ILLNESS_ANSWER_LABELS[answer]} selected={value === answer} onPress={() => onAnswer(answer)} />
            ))
          : null}
      </View>
    </View>
  );
}

function YesNo({ value, onAnswer }: { value: StepAnswer | null; onAnswer: (value: boolean) => void }) {
  return (
    <View style={styles.yesNo}>
      <Option label="Sí" selected={value === true} onPress={() => onAnswer(true)} big />
      <Option label="No" selected={value === false} onPress={() => onAnswer(false)} big />
    </View>
  );
}

interface OptionProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Yes / No: two tall buttons side by side. */
  big?: boolean;
}

function Option({ label, selected, onPress, big = false }: OptionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [
        big ? styles.big : styles.option,
        {
          backgroundColor: selected ? colors.accent : pressed ? colors.surfacePressed : colors.surfaceAlt,
          borderColor: selected ? colors.accent : colors.border,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}>
      <Text variant={big ? 'heading' : 'bodyStrong'} style={{ color: selected ? colors.onAccent : colors.text }} align={big ? 'center' : undefined}>
        {label}
      </Text>
      {selected && !big ? <Icon name="check" size={16} color={colors.onAccent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.lg },
  tile: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  question: { marginBottom: space.xs },
  answers: { gap: space.sm },
  yesNo: { flexDirection: 'row', gap: space.md },
  big: { flex: 1, minHeight: 64, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  option: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
});
