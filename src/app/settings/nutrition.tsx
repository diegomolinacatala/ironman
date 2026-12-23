import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useNutritionProfile, useSaveNutritionProfile } from '@/data/queries';
import { allergenLabel, dietLabel } from '@/domain/labels';
import { DEFAULT_NUTRITION_PROFILE, unknownDislikes } from '@/domain/recipeMatch';
import { ALLERGENS, DIETS, type Allergen, type NutritionProfile } from '@/domain/types';
import { parseOptionalNumber } from '@/features/nutrition/nutritionModel';
import { LABEL_NOTE } from '@/features/food/foodModel';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, ErrorNotice, Loading, Screen, Section, Text, TextField, haptics, space } from '@/ui';

const TARGET_NOTE =
  'El objetivo es una guía general para adultos sanos que entrenan. Si eres menor de edad, estás embarazada, tienes diabetes u otra enfermedad, o la relación con la comida te preocupa, háblalo con un médico o dietista.';

const PRIVACY_NOTE = 'Tus amigos no ven nada de esto. Si usas la IA del coach, le llegan tu dieta, tus alergias y tu objetivo del día a través de Cloudflare. Tu Claude, si lo conectas, lo lee todo.';

export default function NutritionSettingsScreen() {
  const profile = useNutritionProfile();
  if (profile.data === undefined) {
    return (
      <Screen inSheet>
        {profile.error ? (
          <ErrorNotice message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
        ) : (
          <Loading label="Cargando" />
        )}
      </Screen>
    );
  }
  return <NutritionForm initial={profile.data ?? DEFAULT_NUTRITION_PROFILE} />;
}

/** «cilantro, atún» → ['cilantro', 'atún'] */
function splitFoods(text: string): string[] {
  return [...new Set(text.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean))];
}

function NutritionForm({ initial }: { initial: NutritionProfile }) {
  const save = useSaveNutritionProfile();
  const [weight, setWeight] = useState(initial.weightKg === null ? '' : String(initial.weightKg).replace('.', ','));
  const [diet, setDiet] = useState(initial.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(initial.allergens);
  const [dislikes, setDislikes] = useState(initial.dislikes.join(', '));
  const [error, setError] = useState<string | null>(null);
  const unknown = unknownDislikes(splitFoods(dislikes));

  const toggle = (a: Allergen) => setAllergens((list) => (list.includes(a) ? list.filter((x) => x !== a) : [...list, a]));

  const onSave = async () => {
    const weightKg = parseOptionalNumber(weight);
    if (Number.isNaN(weightKg)) {
      setError('Peso: escribe un número, por ejemplo 68,5.');
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({ weightKg, diet, allergens, dislikes: splitFoods(dislikes) });
      haptics.success();
      router.back();
    } catch (err) {
      logger.warn('save nutrition profile failed', err);
      setError(errorMessage(err, 'No se ha podido guardar.'));
    }
  };

  return (
    <KeyboardAvoider>
      <Screen
        inSheet
        footer={
          <View style={styles.footer}>
            {error ? <ErrorNotice message={error} /> : null}
            <Button label="Guardar" size="lg" fullWidth loading={save.isPending} onPress={() => void onSave()} />
          </View>
        }>
        <View style={styles.block}>
          <TextField label="Peso (kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="70" maxLength={5} />
          <Text variant="caption" color="textMuted">
            {TARGET_NOTE}
          </Text>
        </View>
        <Section title="Dieta">
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Dieta">
            {DIETS.map((d) => (
              <Chip key={d} label={dietLabel(d)} selected={diet === d} onPress={() => setDiet(d)} />
            ))}
          </View>
        </Section>
        <Section title="Alergias e intolerancias">
          <View style={styles.chips}>
            {ALLERGENS.map((a) => (
              <Chip key={a} label={allergenLabel(a)} selected={allergens.includes(a)} onPress={() => toggle(a)} />
            ))}
          </View>
          <Text variant="caption" color="textMuted">
            {LABEL_NOTE}
          </Text>
        </Section>
        <View style={styles.block}>
          <TextField label="No me gusta" value={dislikes} onChangeText={setDislikes} placeholder="Cilantro, atún" maxLength={600} autoCapitalize="none" />
          {unknown.length > 0 ? (
            <Text variant="caption" color="textMuted">
              {`No lo encuentro en ninguna receta: ${unknown.join(', ')}.`}
            </Text>
          ) : null}
          <Text variant="caption" color="textMuted">
            {PRIVACY_NOTE}
          </Text>
        </View>
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  block: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
