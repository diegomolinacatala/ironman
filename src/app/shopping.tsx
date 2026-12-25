import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';

import { useMealPlan, useNutritionProfile, useSaveMealPlan, useSaveNutritionProfile } from '@/data/queries';
import { isISODate, startOfWeek } from '@/domain/dates';
import { SHOP_SECTION_LABEL, fitPlan, shoppingList, shoppingText, toggleBought } from '@/domain/menuPlan';
import { RECIPES } from '@/domain/recipes';
import { DEFAULT_NUTRITION_PROFILE } from '@/domain/recipeMatch';
import { LABEL_NOTE } from '@/features/food/foodModel';
import { errorMessage, logger } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, EmptyState, ErrorNotice, Icon, IconButton, List, ListRow, Loading, Screen, Section, Stepper, Text, space, useTheme } from '@/ui';

const MAX_SERVINGS = 8;

/** Compra: what the menu needs from today on, summed and by supermarket section. */
export default function ShoppingScreen() {
  const params = useLocalSearchParams<{ week?: string }>();
  const today = useToday();
  const { colors } = useTheme();
  const weekStart = startOfWeek(params.week && isISODate(params.week) ? params.week : today);
  const plan = useMealPlan(weekStart);
  const profileQuery = useNutritionProfile();
  const profile = profileQuery.data ?? DEFAULT_NUTRITION_PROFILE;
  const saveProfile = useSaveNutritionProfile();
  const save = useSaveMealPlan();
  // The stepper answers at once; the saved value follows.
  const servings = (saveProfile.isPending ? saveProfile.variables?.servings : undefined) ?? profile.servings;
  const groups = plan.data && profileQuery.data !== undefined ? shoppingList(fitPlan(plan.data, RECIPES, profile), RECIPES, today, servings) : [];
  const text = shoppingText(groups);
  const error = plan.error ?? profileQuery.error;
  const saveError = save.error ?? saveProfile.error;

  const share = () => {
    Share.share({ message: text }).catch((err: unknown) => logger.warn('share shopping list failed', err));
  };

  return (
    <Screen inSheet>
      <Stack.Screen options={{ headerRight: () => (text ? <IconButton icon="share" accessibilityLabel="Compartir la lista" onPress={share} /> : null) }} />
      {plan.isLoading || profileQuery.isLoading ? <Loading label="Cargando la compra" /> : null}
      {error ? (
        <ErrorNotice
          message={errorMessage(error, 'No se ha podido cargar la compra.')}
          onRetry={() => {
            void plan.refetch();
            void profileQuery.refetch();
          }}
        />
      ) : null}
      {saveError ? <ErrorNotice message={errorMessage(saveError, 'No se ha podido guardar.')} /> : null}
      {plan.data !== undefined && profileQuery.data !== undefined && groups.length === 0 ? (
        <EmptyState title="Nada que comprar." action={<Button label="Menú" variant="secondary" onPress={() => router.navigate('/week?view=meals')} />} />
      ) : null}
      {groups.length > 0 ? (
        <>
          <Stepper label="Personas" value={servings} step={1} min={1} max={MAX_SERVINGS} onChange={(next) => saveProfile.mutate({ servings: next })} />
          {groups.map((group) => (
            <Section key={group.section} title={SHOP_SECTION_LABEL[group.section]}>
              <List>
                {group.items.map((item) => (
                  <ListRow
                    key={item.food}
                    title={item.name}
                    value={item.amount}
                    showChevron={false}
                    left={<Icon name={item.bought ? 'checkCircle' : 'add'} size={22} color={item.bought ? colors.success : colors.textMuted} />}
                    checked={item.bought}
                    onPress={() => {
                      if (plan.data) save.mutate(toggleBought(plan.data, item));
                    }}
                  />
                ))}
              </List>
            </Section>
          ))}
          <View style={styles.note}>
            <Text variant="caption" color="textMuted">
              {LABEL_NOTE}
            </Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { paddingTop: space.xs },
});
