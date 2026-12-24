import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, Text, radius, space, useTheme } from '@/ui';

import { openMealCamera, openTalk } from './coachActions';

export const TALK_LABEL = 'Habla con tu coach';
const HEIGHT = 56;
const TARGET = 44;

/** One line that looks like a text field: tap to talk, with the meal camera and the mic at the right. */
export function CoachBar() {
  const { colors, sport } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={TALK_LABEL}
        onPress={openTalk}
        style={({ pressed }) => [styles.talk, pressed && styles.pressed]}>
        <Text variant="body" color="textFaint" numberOfLines={1}>
          {TALK_LABEL}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Foto de tu comida"
        onPress={openMealCamera}
        style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
        <Icon name="camera" size={22} color={colors.textMuted} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Hablar con el micrófono"
        onPress={openTalk}
        style={({ pressed }) => [styles.target, styles.mic, { backgroundColor: sport('bike').fill }, pressed && styles.pressed]}>
        <Icon name="mic" size={22} color={colors.onFill} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: HEIGHT,
    borderRadius: radius.pill,
    paddingLeft: space.xl - 4,
    paddingRight: space.sm - 2,
  },
  talk: { flex: 1, height: HEIGHT, justifyContent: 'center' },
  target: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  mic: { borderRadius: TARGET / 2 },
  pressed: { opacity: 0.6 },
});
