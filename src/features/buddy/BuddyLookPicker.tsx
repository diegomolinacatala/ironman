import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useWorkouts } from '@/data/queries';
import { sportLabel } from '@/domain/labels';
import type { Sport } from '@/domain/types';
import { useToday } from '@/lib/useToday';
import { Chip, Icon, Section, Text, TextField, haptics, iconSize, readableTextOn, space, useTheme } from '@/ui';

import { setBuddyLook, useBuddyLook } from './buddyLook';
import { buddySport, gearFor } from './buddyModel';
import { CoachFigure } from './CoachFigure';
import { BODIES, COACH_NAME_MAX, HAIR_COLORS, HAIR_STYLES, KIT_COLORS, KIT_SLOTS, SKIN_TONES, coachTitle, kitValue, withBody, type BuddyLook, type HairStyle, type KitSlot, type Option } from './lookModel';

const PREVIEW = 144;
const SWATCH = 44;
const MINI = 52;
/** One sport per kit. */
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

interface FiguresProps {
  title: string;
  /** Kit every figure wears. */
  sport: Sport;
  options: readonly (Option & { look: BuddyLook })[];
  selected: string;
  onSelect: (value: string) => void;
}

/** Each option is the figure itself wearing it. */
function Figures({ title, sport, options, selected, onSelect }: FiguresProps) {
  return (
    <Section title={title}>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.options}>
        {options.map((option) => (
          <Mini key={option.value} label={option.label} sport={sport} look={option.look} checked={option.value === selected} onPress={() => onSelect(option.value)} />
        ))}
      </View>
    </Section>
  );
}

function Mini({ label, sport, look, checked, onPress }: { label: string; sport: Sport; look: BuddyLook; checked: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} style={styles.kit}>
      <View style={[styles.mini, { backgroundColor: theme.sport(sport).tint, borderColor: checked ? theme.colors.accent : 'transparent' }]}>
        <CoachFigure sport={sport} look={look} size={MINI} />
      </View>
      <Text variant="caption" color={checked ? 'text' : 'textMuted'} align="center">
        {label}
      </Text>
    </Pressable>
  );
}

/** Tú › Aspecto (also «Editar» in the chat): name, body, skin, hair and what the coach wears for each sport. */
export function BuddyLookPicker() {
  const theme = useTheme();
  const look = useBuddyLook();
  const today = useToday();
  const [picked, setPicked] = useState<Sport | null>(null);
  const todaySport = buddySport(useWorkouts({ from: today, to: today }).data ?? []);
  const sport = picked ?? KITS.find((kit) => gearFor(kit) === gearFor(todaySport)) ?? 'rest';
  const gear = gearFor(sport);
  const change = (next: BuddyLook) => {
    haptics.tap();
    setBuddyLook(next);
  };
  const wearing = (slot: KitSlot, value: string): BuddyLook => ({ ...look, kit: { ...look.kit, [`${gear}.${slot.id}`]: value } });

  return (
    <>
      <View style={[styles.preview, { backgroundColor: theme.sport(sport).tint }]}>
        <CoachFigure sport={sport} look={look} size={PREVIEW} />
      </View>
      <TextField
        label="Nombre"
        value={look.name}
        placeholder={coachTitle({ ...look, name: '' })}
        maxLength={COACH_NAME_MAX}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        onChangeText={(name) => setBuddyLook({ ...look, name })}
      />
      <Section title="Muñeco">
        <View accessibilityRole="radiogroup" accessibilityLabel="Muñeco" style={styles.options}>
          {BODIES.map((body) => (
            <Chip key={body.value} label={body.label} selected={body.value === look.body} onPress={() => setBuddyLook(withBody(look, body.value))} />
          ))}
        </View>
      </Section>
      <Swatches title="Piel" options={SKIN_TONES} selected={look.skin} onSelect={(skin) => change({ ...look, skin })} />
      <Figures
        title="Peinado"
        // Bare head: strength without headband.
        sport="strength"
        options={HAIR_STYLES[look.body].map((style) => ({ ...style, look: { ...look, hair: style.value, kit: { 'strength.head': 'none', 'strength.hand': 'none' } } }))}
        selected={look.hair}
        onSelect={(hair) => change({ ...look, hair: hair as HairStyle })}
      />
      {look.hair === 'none' ? null : (
        <Swatches title="Color de pelo" options={HAIR_COLORS} selected={look.hairColor} onSelect={(hairColor) => change({ ...look, hairColor })} />
      )}
      <Section title="Ropa y accesorios">
        <View accessibilityRole="radiogroup" accessibilityLabel="Ropa y accesorios" style={styles.kits}>
          {KITS.map((kit) => (
            <Mini key={kit} label={sportLabel(kit)} sport={kit} look={look} checked={kit === sport} onPress={() => setPicked(kit)} />
          ))}
        </View>
      </Section>
      {KIT_SLOTS[gear].filter((slot) => slot.id !== 'headColor' || kitValue(look, gear, 'head') !== 'none' || kitValue(look, gear, 'wrist') === 'wraps').map((slot) =>
        slot.id.endsWith('Color') ? (
          <Swatches
            key={`${gear}.${slot.id}`}
            title={slot.title}
            options={slot.options.map((o) => ({ label: o.label, color: KIT_COLORS.find((c) => c.value === o.value)?.color ?? theme.sport(sport).base }))}
            selected={slot.options.findIndex((o) => o.value === kitValue(look, gear, slot.id))}
            onSelect={(index) => change(wearing(slot, slot.options[index]?.value ?? 'sport'))}
          />
        ) : (
          <Figures
            key={`${gear}.${slot.id}`}
            title={slot.title}
            sport={sport}
            options={slot.options.map((o) => ({ ...o, look: wearing(slot, o.value) }))}
            selected={kitValue(look, gear, slot.id)}
            onSelect={(value) => change(wearing(slot, value))}
          />
        ),
      )}
    </>
  );
}

const FRAME = PREVIEW + space.xl;
const MINI_FRAME = MINI + space.md;

const styles = StyleSheet.create({
  preview: { width: FRAME, height: FRAME, borderRadius: FRAME / 2, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  kits: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  kit: { alignItems: 'center', gap: space.xs, maxWidth: MINI_FRAME + space.md },
  mini: { width: MINI_FRAME, height: MINI_FRAME, borderRadius: MINI_FRAME / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  swatch: { width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  chosen: { borderWidth: 3 },
});
