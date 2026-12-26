import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import type { ISODate } from '@/domain/types';
import { placeKeyOn, type PlaceKey } from '@/domain/whereabouts';
import { useProfile, useUpdateProfile } from '@/data/queries';
import { showNotice } from '@/features/social/confirm';
import { usePlacesReplan } from '@/features/weekQuestions/usePlacesReplan';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { errorMessage } from '@/lib/logger';
import { Icon, Text, haptics, space, useTheme } from '@/ui';

/**
 * Hoy, only with a second city: which one counts now (weather and what can be trained there).
 * Choosing the other one opens a proposal with the sessions that do not fit it.
 */
export function CityPicker({ today }: { today: ISODate }) {
  const { colors } = useTheme();
  const profile = useProfile().data;
  const update = useUpdateProfile();
  const replan = usePlacesReplan(today);
  const sheet = useActionSheet();
  const places = profile?.places;
  if (!profile || !places?.away) return null;
  const current = placeKeyOn(profile, today);
  const name: Record<PlaceKey, string> = { home: places.home.name, away: places.away.name };

  const choose = async (key: PlaceKey) => {
    if (key === current) return;
    haptics.tap();
    try {
      const saved = await update.mutateAsync({ places: { ...places, here: { key, since: today } } });
      const proposal = await replan.run(saved);
      if (proposal) router.push(`/proposal/${proposal}`);
    } catch (error) {
      showNotice('No se ha cambiado la ciudad', errorMessage(error));
    }
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Estás en ${name[current]}. Cambiar de ciudad`}
        disabled={update.isPending}
        hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
        onPress={() =>
          sheet.open({ title: '¿Dónde estás?', actions: (['home', 'away'] as const).map((key) => ({ label: name[key], icon: key === current ? 'check' : 'location', onPress: () => void choose(key) })) })
        }
        style={({ pressed }) => [styles.row, (pressed || update.isPending) && styles.pressed]}>
        <Icon name="location" size={16} color={colors.textMuted} />
        <Text variant="callout" color="textMuted">
          {name[current]}
        </Text>
        <Icon name="chevronDown" size={14} color={colors.textMuted} />
      </Pressable>
      {sheet.element}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.xs },
  pressed: { opacity: 0.6 },
});
