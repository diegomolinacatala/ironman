import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { periodRange } from '@/domain/athleteContext';
import { todayISO } from '@/domain/dates';
import type { AthleteContext, ContextPeriod, ISODate } from '@/domain/types';
import { Button, Card, Chip, IconButton, Text, TextField, space } from '@/ui';

import { DateField } from '../settings/DateField';
import {
  NONE,
  examPeriodsAhead,
  initialTimes,
  lessTimeInExams,
  watchPrefills,
  type Answer,
  type ChoiceQuestion,
  type HabitField,
  type PeriodsQuestion,
  type Question,
  type TimesQuestion,
  type WatchSleep,
} from './interviewModel';

/** Periods of each kind (the context keeps 8 in all). */
const MAX_PERIODS = 4;

export interface ContextQuestionProps {
  question: Exclude<Question, { kind: 'free' }>;
  ctx: AthleteContext;
  watch: WatchSleep | null;
  busy: boolean;
  /** The question is the title of the screen (sign-up and the full-screen prompt). */
  large?: boolean;
  onAnswer: (answer: Answer) => void;
  /** Undefined = it cannot be skipped. */
  onSkip?: () => void;
}

/** The coach's current question (bubble) and the controls to answer it: chips, times or periods. */
export function ContextQuestion({ question, ctx, watch, busy, large = false, onAnswer, onSkip }: ContextQuestionProps) {
  return (
    <View style={large ? styles.large : styles.wrap} testID={`context-question-${question.id}`}>
      <Text variant={large ? 'display' : 'title'} accessibilityRole="header">
        {question.kind === 'periods' && question.periodKind === 'busy' && examPeriodsAhead(ctx, todayISO()).length > 0
          ? '¿Tendrás menos tiempo para entrenar en exámenes?'
          : question.prompt}
      </Text>
      {question.kind === 'choice' ? <ChoiceControls key={question.id} question={question} ctx={ctx} busy={busy} onAnswer={onAnswer} /> : null}
      {question.kind === 'times' ? <TimesControls key={question.id} question={question} ctx={ctx} watch={watch} busy={busy} onAnswer={onAnswer} /> : null}
      {question.kind === 'periods' ? <PeriodsControls key={question.id} question={question} ctx={ctx} busy={busy} onAnswer={onAnswer} /> : null}
      {onSkip ? <Button label="Saltar" variant="ghost" size="sm" disabled={busy} onPress={onSkip} /> : null}
    </View>
  );
}

function ChoiceControls({ question, busy, onAnswer }: { question: ChoiceQuestion; ctx: AthleteContext; busy: boolean; onAnswer: (a: Answer) => void }) {
  const [text, setText] = useState('');
  const [choice, setChoice] = useState<string | null>(null);
  if (!question.text) {
    return (
      <View style={styles.chips}>
        {question.options.map((o) => (
          <Chip key={o.value} label={o.label} disabled={busy} onPress={() => onAnswer({ choice: o.value })} />
        ))}
      </View>
    );
  }
  const ready = choice !== null || text.trim().length > 0;
  return (
    <View style={styles.form}>
      <View style={styles.chips}>
        {question.options.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={choice === o.value}
            disabled={busy}
            // «Ninguna» has nothing to write next to it: it answers at once, like the questions without text.
            onPress={() => (o.value === NONE ? onAnswer({ choice: NONE }) : setChoice(choice === o.value ? null : o.value))}
          />
        ))}
      </View>
      <TextField placeholder={question.text.placeholder} value={text} onChangeText={setText} maxLength={300} multiline accessibilityLabel="Tu respuesta" />
      {ready ? <Button label="Seguir" loading={busy} onPress={() => onAnswer({ choice, text })} /> : null}
    </View>
  );
}

function TimesControls({
  question,
  ctx,
  watch,
  busy,
  onAnswer,
}: {
  question: TimesQuestion;
  ctx: AthleteContext;
  watch: WatchSleep | null;
  busy: boolean;
  onAnswer: (a: Answer) => void;
}) {
  const [times, setTimes] = useState<Partial<Record<HabitField, string | null>>>(() => initialTimes(question, ctx, watch));
  const fromWatch = watchPrefills(question, ctx, watch);
  return (
    <View style={styles.form}>
      {fromWatch ? (
        <Text variant="caption" color="textMuted">
          Según tu reloj de las últimas semanas.
        </Text>
      ) : null}
      {question.fields.map((f) => {
        const value = times[f.field] ?? null;
        const presets = value && !f.presets.includes(value) ? [...f.presets, value].sort() : f.presets;
        return (
          <View key={f.field} style={styles.timeRow}>
            <Text variant="callout" color="textMuted">
              {f.label}
            </Text>
            <View style={styles.chips} accessibilityLabel={f.label}>
              {presets.map((t) => (
                <Chip
                  key={t}
                  label={t}
                  selected={value === t}
                  disabled={busy}
                  onPress={() => setTimes({ ...times, [f.field]: value === t ? null : t })}
                />
              ))}
            </View>
          </View>
        );
      })}
      <Button label="Seguir" loading={busy} onPress={() => onAnswer({ times })} />
    </View>
  );
}

function PeriodsControls({ question, ctx, busy, onAnswer }: { question: PeriodsQuestion; ctx: AthleteContext; busy: boolean; onAnswer: (a: Answer) => void }) {
  const today = todayISO();
  const exams = question.periodKind === 'busy' ? examPeriodsAhead(ctx, today) : [];
  const [periods, setPeriods] = useState<ContextPeriod[]>(() => ctx.periods.filter((p) => p.kind === question.periodKind));
  // With exams already told, the dates are only asked for another period.
  const [adding, setAdding] = useState(exams.length === 0);
  const inExams = (p: ContextPeriod) => exams.some((e) => e.from === p.from && e.to === p.to);
  const marked = exams.length > 0 && periods.some(inExams);
  const [asked, setAsked] = useState(marked || ctx.answered.includes(question.id));
  const [full, setFull] = useState(false);
  const setLessTime = (yes: boolean): void => {
    const rest = periods.filter((p) => !inExams(p));
    if (yes && rest.length + exams.length > MAX_PERIODS) return setFull(true);
    setFull(false);
    setAsked(true);
    setPeriods(yes ? [...exams.map((e) => periods.find((p) => p.from === e.from && p.to === e.to) ?? lessTimeInExams(e)), ...rest] : rest);
  };
  const others = periods.filter((p) => !inExams(p));
  return (
    <View style={styles.form}>
      {exams.length > 0 ? (
        <>
          <Text variant="callout" color="textMuted">
            {exams.map((e) => `${e.label}, ${periodRange(e)}`).join(' · ')}
          </Text>
          <View style={styles.chips}>
            <Chip label="Sí" selected={asked && marked} disabled={busy} onPress={() => setLessTime(true)} />
            <Chip label="No" selected={asked && !marked} disabled={busy} onPress={() => setLessTime(false)} />
          </View>
          {full ? (
            <Text variant="caption" color="danger">
              {`Como mucho ${MAX_PERIODS} épocas: quita alguna de abajo.`}
            </Text>
          ) : null}
        </>
      ) : null}
      {others.map((p, i) => (
        <Card key={`${p.from}-${p.to}-${i}`} padding="md">
          <View style={styles.periodRow}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">{p.label}</Text>
              <Text variant="caption" color="textMuted">
                {periodRange(p)}
              </Text>
            </View>
            <IconButton icon="trash" accessibilityLabel={`Quitar ${p.label}`} onPress={() => setPeriods(periods.filter((x) => x !== p))} />
          </View>
        </Card>
      ))}
      {adding ? (
        <PeriodForm question={question} today={today} busy={busy} full={periods.length >= MAX_PERIODS} onAdd={(p) => setPeriods([...periods, p])} />
      ) : (
        <Button label="Añadir otra época" variant="secondary" disabled={busy} onPress={() => setAdding(true)} />
      )}
      {exams.length === 0 || asked || others.length > 0 ? (
        <Button label={exams.length > 0 || periods.length > 0 ? 'Seguir' : 'No tengo, de momento'} loading={busy} onPress={() => onAnswer({ periods })} />
      ) : null}
    </View>
  );
}

function PeriodForm({ question, today, busy, full, onAdd }: { question: PeriodsQuestion; today: ISODate; busy: boolean; full: boolean; onAdd: (p: ContextPeriod) => void }) {
  const [from, setFrom] = useState<ISODate | null>(null);
  const [to, setTo] = useState<ISODate | null>(null);
  const [label, setLabel] = useState(question.defaultLabel);
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    if (!from || !to) return setError('Elige las dos fechas.');
    if (to < from) return setError('La fecha de fin va después de la de inicio.');
    if (full) return setError(`Como mucho ${MAX_PERIODS} épocas de cada tipo.`);
    setError(null);
    onAdd({ kind: question.periodKind, from, to, label: label.trim() || question.defaultLabel, eventId: null });
    setFrom(null);
    setTo(null);
    setLabel(question.defaultLabel);
  };
  return (
    <Card padding="md">
      <View style={styles.form}>
        <DateField label="Desde" value={from} minimumDate={today} onChange={setFrom} />
        <DateField label="Hasta" value={to} minimumDate={from ?? today} onChange={setTo} />
        <TextField label="Nombre" value={label} maxLength={60} onChangeText={setLabel} />
        {error ? (
          <Text variant="caption" color="danger">
            {error}
          </Text>
        ) : null}
        <Button label="Añadir" variant="secondary" disabled={busy} onPress={add} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  large: { gap: space.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  form: { gap: space.md },
  timeRow: { gap: space.xs },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: space.xxs },
});
