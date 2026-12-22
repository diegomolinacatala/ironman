import { Pressable, StyleSheet, View } from 'react-native';

import { useWorkouts } from '@/data/queries';
import { sportLabel } from '@/domain/labels';
import type { Sport } from '@/domain/types';
import { useToday } from '@/lib/useToday';
import { Chip, Icon, Section, Text, haptics, iconSize, readableTextOn, space, useTheme } from '@/ui';

import { setBuddyLook, useBuddyLook } from './buddyLook';
import { BODIES, HAIR_COLORS, HAIR_STYLES, SKIN_TONES, buddySport, type BuddyLook } from './buddyModel';
import { CoachFigure } from './CoachFigure';

const PREVIEW = 144;
const SWATCH = 44;
const MINI = 52;
/** One sport per kit, so the athlete sees the chosen look in all of them. */
const KITS: readonly Sport[] = ['swim', 'bike', 'run', 'strength', 'rest'];

interface SwatchesProps {
  title: string;
  options: readonly { label: string; color: string }[];
  selected: number;
  onSelect: (index: number) => void;
}

function Swatches({ title, options, selected, onSelect }: SwatchesProps) {
  const { colors } = useTheme();
  return (
    <Section title={title}>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.options}>
        {options.map((option, index) => (
          <Pressable
            key={option.label}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: index === selected }}
            onPress={() => onSelect(index)}
            style={[styles.swatch, { backgroundColor: option.color, borderColor: index === selected ? colors.accent : colors.borderStrong }, index === selected && styles.chosen]}>
            {index === selected ? <Icon name="check" size={iconSize.md} color={readableTextOn(option.color)} /> : null}
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

/** Tú › Aspecto: make the floating coach figure yours (man or woman, skin, hair). */
export function BuddyLookPicker() {
  const theme = useTheme();
  const look = useBuddyLook();
  const today = useToday();
  const sport = buddySport(useWorkouts({ from: today, to: today }).data ?? []);
  const change = (patch: Partial<BuddyLook>) => {
    haptics.tap();
    setBuddyLook({ ...look, ...patch });
  };

  return (
    <>
      <View style={[styles.preview, { backgroundColor: theme.sport(sport).tint }]}>
        <CoachFigure sport={sport} look={look} size={PREVIEW} alive />
      </View>
      <View style={styles.kits}>
        {KITS.map((kit) => (
          <View key={kit} style={styles.kit}>
            <View style={[styles.mini, { backgroundColor: theme.sport(kit).tint }]}>
              <CoachFigure sport={kit} look={look} size={MINI} />
            </View>
            <Text variant="caption" color="textMuted">
              {sportLabel(kit)}
            </Text>
          </View>
        ))}
      </View>
      <Section title="Muñeco">
        <View accessibilityRole="radiogroup" accessibilityLabel="Muñeco" style={styles.options}>
          {BODIES.map((body) => (
            <Chip key={body.value} label={body.label} selected={body.value === look.body} onPress={() => change({ body: body.value })} />
          ))}
        </View>
      </Section>
      <Swatches title="Piel" options={SKIN_TONES} selected={look.skin} onSelect={(skin) => change({ skin })} />
      <Section title="Peinado">
        <View accessibilityRole="radiogroup" accessibilityLabel="Peinado" style={styles.options}>
          {HAIR_STYLES.map((style) => (
            <Chip key={style.value} label={style.label} selected={style.value === look.hair} onPress={() => change({ hair: style.value })} />
          ))}
        </View>
      </Section>
      {look.hair === 'none' ? null : (
        <Swatches title="Color de pelo" options={HAIR_COLORS} selected={look.hairColor} onSelect={(hairColor) => change({ hairColor })} />
      )}
    </>
  );
}

const FRAME = PREVIEW + space.xl;
const MINI_FRAME = MINI + space.sm;

const styles = StyleSheet.create({
  preview: { width: FRAME, height: FRAME, borderRadius: FRAME / 2, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  kits: { flexDirection: 'row', justifyContent: 'space-between' },
  kit: { alignItems: 'center', gap: space.xs },
  mini: { width: MINI_FRAME, height: MINI_FRAME, borderRadius: MINI_FRAME / 2, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  chosen: { borderWidth: 3 },
});
