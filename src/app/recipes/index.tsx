import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { mealLabel } from '@/domain/labels';
import { RECIPES } from '@/domain/recipes';
import { rankRecipes } from '@/domain/recipeMatch';
import { MENU_SLOTS, type MenuSlot } from '@/domain/types';
import { recipeLine, searchRecipes } from '@/features/food/foodModel';
import { useFoodPlan } from '@/features/food/useFoodPlan';
import { KeyboardAvoider } from '@/features/settings/KeyboardAvoider';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, Chip, EmptyState, ErrorNotice, List, ListRow, Loading, Screen, TextField, space } from '@/ui';

/** Recetas: only what the athlete can eat, closest to their habits and to today's training first. */
export default function RecipesScreen() {
  const today = useToday();
  const plan = useFoodPlan({ from: today, to: today });
  const [slot, setSlot] = useState<MenuSlot | null>(null);
  const [query, setQuery] = useState('');
  const ranked = plan.ready
    ? rankRecipes({ recipes: RECIPES, profile: plan.profile, slot, affinity: plan.affinity, level: plan.needOf(today).level })
    : [];
  const shown = searchRecipes(ranked, query);

  return (
    <KeyboardAvoider>
      <Screen inSheet>
        <View style={styles.filters}>
          <TextField value={query} onChangeText={setQuery} placeholder="Buscar" accessibilityLabel="Buscar recetas" returnKeyType="search" autoCorrect={false} />
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Momento del día">
            {MENU_SLOTS.map((s) => (
              <Chip key={s} label={mealLabel(s)} selected={slot === s} onPress={() => setSlot(slot === s ? null : s)} />
            ))}
          </View>
        </View>
        {plan.error && !plan.ready ? (
          <ErrorNotice message={errorMessage(plan.error, 'No se han podido cargar tus recetas.')} onRetry={plan.refetch} />
        ) : null}
        {!plan.ready && !plan.error ? <Loading label="Cargando las recetas" /> : null}
        {plan.ready && !plan.hasProfile ? (
          <List>
            <ListRow title="Alergias y dieta" value="Sin rellenar" onPress={() => router.push('/settings/nutrition')} />
          </List>
        ) : null}
        {shown.length > 0 ? (
          <List>
            {shown.map((recipe) => (
              <ListRow
                key={recipe.id}
                title={recipe.title}
                subtitle={recipeLine(recipe)}
                onPress={() => router.push(`/recipes/${recipe.id}${slot ? `?slot=${slot}` : ''}`)}
              />
            ))}
          </List>
        ) : null}
        {plan.ready && shown.length === 0 ? (
          <EmptyState
            title="Ninguna receta encaja."
            action={
              query || slot ? (
                <Button
                  label="Quitar filtros"
                  variant="secondary"
                  onPress={() => {
                    setQuery('');
                    setSlot(null);
                  }}
                />
              ) : (
                <Button label="Revisar" variant="secondary" onPress={() => router.push('/settings/nutrition')} />
              )
            }
          />
        ) : null}
      </Screen>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  filters: { gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
