import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { mealLabel } from '@/domain/labels';
import { MEAL_SLOTS, type ISODate, type MealSlot, type NutritionDraft, type NutritionLog } from '@/domain/types';
import { Button, Chip, ErrorNotice, TextField, space } from '@/ui';

import { defaultSlot, emptyNutritionForm, formFromMeal, parseOptionalNumber, recentMeals, validateNutritionForm, type NutritionFormState, type RecentMeal } from './nutritionModel';

export interface NutritionEntryFormProps {
  date: ISODate;
  /** The last weeks: what they usually have, to tap instead of write. */
  history: readonly NutritionLog[];
  saving: boolean;
  /** Resolves true when saved (the form then resets). */
  onSubmit: (draft: NutritionDraft) => Promise<boolean>;
}

type MacroKey = 'kcal' | 'carbsG' | 'proteinG' | 'fatG';
const MACROS: readonly { key: MacroKey; label: string; placeholder: string }[] = [
  { key: 'kcal', label: 'kcal', placeholder: '450' },
  { key: 'carbsG', label: 'Hidratos (g)', placeholder: '60' },
  { key: 'proteinG', label: 'Proteína (g)', placeholder: '25' },
  { key: 'fatG', label: 'Grasa (g)', placeholder: '12' },
];

/** Room for the unit («1.250 kcal»), which is read and dropped. */
const MACRO_MAX_LENGTH = 10;

function macroError(text: string): string | null {
  return Number.isNaN(parseOptionalNumber(text.trim().replace(/[.,]$/, ''))) ? 'Escribe un número' : null;
}

/** «Añadir comida» form (inside a sheet): slot chips, description, optional macros. */
export function NutritionEntryForm({ date, history, saving, onSubmit }: NutritionEntryFormProps) {
  const [form, setForm] = useState<NutritionFormState>(() => emptyNutritionForm(defaultSlot(new Date().getHours())));
  const [showMacros, setShowMacros] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof NutritionFormState>(key: K, value: NutritionFormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  // Recognising is easier than remembering: only while the field is empty, so it never covers what is being written.
  const recent = form.description.trim() ? [] : recentMeals(history, form.meal);

  const pickRecent = (meal: RecentMeal) => {
    setForm(formFromMeal(form.meal, meal));
    setShowMacros(MACROS.some((m) => meal[m.key] !== null));
  };

  const submit = async () => {
    const result = validateNutritionForm(form, date);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    if (await onSubmit(result.draft)) setForm(emptyNutritionForm(form.meal));
  };

  return (
    <View style={styles.card}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {MEAL_SLOTS.map((slot: MealSlot) => (
          <Chip key={slot} label={mealLabel(slot)} selected={form.meal === slot} onPress={() => set('meal', slot)} />
        ))}
      </ScrollView>
      <TextField
        value={form.description}
        onChangeText={(v) => set('description', v)}
        placeholder="Avena con plátano y café…"
        accessibilityLabel="Qué has comido"
        maxLength={200}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
      />
      {recent.length > 0 ? (
        <View style={styles.recent} accessibilityLabel="Lo que sueles comer">
          {recent.map((meal) => (
            <Chip key={meal.id} label={meal.description} onPress={() => pickRecent(meal)} />
          ))}
        </View>
      ) : null}
      {showMacros ? (
        <View style={styles.macros}>
          {MACROS.map((m) => (
            <View key={m.key} style={styles.macro}>
              <TextField
                label={m.label}
                value={form[m.key]}
                onChangeText={(v) => set(m.key, v)}
                placeholder={m.placeholder}
                accessibilityLabel={m.label}
                keyboardType="decimal-pad"
                maxLength={MACRO_MAX_LENGTH}
                error={macroError(form[m.key])}
              />
            </View>
          ))}
        </View>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
      <View style={styles.actions}>
        <Button
          label={showMacros ? 'Ocultar macros' : 'Añadir macros'}
          variant="ghost"
          size="sm"
          onPress={() => setShowMacros((v) => !v)}
        />
        <Button label="Guardar" icon="add" size="sm" loading={saving} onPress={() => void submit()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md },
  chips: { gap: space.xs },
  recent: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  macro: { flexBasis: '47%', flexGrow: 1 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
