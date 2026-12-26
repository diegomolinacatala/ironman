import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ISODate, NutritionDraft } from '@/domain/types';
import { MealResultForm } from '@/features/meal/MealResultForm';
import { Button, Chip, ErrorNotice, Sheet, Text, space } from '@/ui';

import { parseOptionalNumber, validateNutritionForm, type NutritionFormState } from './nutritionModel';

const PORTIONS: readonly { label: string; factor: number }[] = [
  { label: 'Media', factor: 0.5 },
  { label: 'Una', factor: 1 },
  { label: 'Una y media', factor: 1.5 },
  { label: 'Doble', factor: 2 },
];

/** The estimate for another amount of the same plate; empty fields stay empty. */
export function scaleForm(form: NutritionFormState, factor: number): Pick<NutritionFormState, 'kcal' | 'carbsG' | 'proteinG' | 'fatG'> {
  const scale = (text: string): string => {
    const n = parseOptionalNumber(text);
    return n === null || Number.isNaN(n) ? text : String(Math.round(n * factor));
  };
  return { kcal: scale(form.kcal), carbsG: scale(form.carbsG), proteinG: scale(form.proteinG), fatG: scale(form.fatG) };
}

export interface MealEditSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Mount with a new `key` for each meal: the form starts from this. */
  initial: NutritionFormState;
  date: ISODate;
  /** Why the athlete has to finish it, if so. */
  hint?: string;
  saving: boolean;
  /** Resolves to an error message, or null when saved. */
  onSave: (draft: NutritionDraft) => Promise<string | null>;
  onDelete: () => void;
  /** Quiet second action («Repetir hoy», «Reintentar»). */
  extra?: { label: string; onPress: () => void };
}

/** Fix a saved meal: how much of it (one tap), what it was, its numbers. */
export function MealEditSheet({ visible, onClose, title, initial, date, hint, saving, onSave, onDelete, extra }: MealEditSheetProps) {
  const [form, setForm] = useState(initial);
  const [portion, setPortion] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const hasNumbers = [initial.kcal, initial.carbsG, initial.proteinG, initial.fatG].some((v) => v !== '');

  const save = async () => {
    const result = validateNutritionForm(form, date);
    setError(result.ok ? await onSave(result.draft) : result.error);
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={
        <View style={styles.footer}>
          {error ? <ErrorNotice message={error} /> : null}
          <Button label="Guardar" size="lg" fullWidth loading={saving} onPress={() => void save()} />
        </View>
      }>
      <View style={styles.body}>
        {hint ? (
          <Text variant="callout" color="textMuted">
            {hint}
          </Text>
        ) : null}
        {hasNumbers ? (
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Ración">
            {PORTIONS.map((p) => (
              <Chip
                key={p.factor}
                label={p.label}
                selected={portion === p.factor}
                onPress={() => {
                  setPortion(p.factor);
                  setForm((f) => ({ ...f, ...scaleForm(initial, p.factor) }));
                }}
              />
            ))}
          </View>
        ) : null}
        <MealResultForm form={form} analysis={null} manualReason={null} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
        <View style={styles.actions}>
          {extra ? <Button label={extra.label} variant="secondary" onPress={extra.onPress} /> : null}
          <Button label="Borrar" icon="trash" variant="danger" onPress={onDelete} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.lg },
  footer: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  actions: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
});
