import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, SectionList, StyleSheet, View } from 'react-native';

import { EQUIPMENT, type Equipment } from '@/domain/gym/types';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { ExerciseFigure } from '@/features/gym/figure/ExerciseFigure';
import { EQUIPMENT_LABEL, equipmentText } from '@/features/gym/settings/gymOptions';
import { Chip, Divider, EmptyState, ListRow, Screen, Text, TextField, gutter, radius, space, titleGap, useTheme, type ScreenProps } from '@/ui';

import { GROUPS, librarySections, type LibraryFilter } from './libraryModel';

type EquipmentFilter = Equipment | 'none';
const EQUIPMENT_FILTERS: { value: EquipmentFilter; label: string }[] = [
  { value: 'none', label: 'Sin material' },
  ...EQUIPMENT.map((value) => ({ value, label: EQUIPMENT_LABEL[value] })),
];
const FIGURE_WIDTH = 64;

export function LibraryScreen() {
  const { colors } = useTheme();
  const look = useBuddyLook();
  const [text, setText] = useState('');
  const [region, setRegion] = useState<LibraryFilter['region']>(null);
  const [equipment, setEquipment] = useState<EquipmentFilter | null>(null);
  const sections = librarySections({ text, region, equipment });

  const renderList: ScreenProps['renderList'] = (props) => (
    <SectionList
      {...props}
      sections={sections}
      keyExtractor={(exercise) => exercise.id}
      stickySectionHeadersEnabled={false}
      initialNumToRender={8}
      windowSize={7}
      renderSectionHeader={({ section }) => (
        <Text variant="heading" accessibilityRole="header" style={styles.title}>
          {section.title}
        </Text>
      )}
      renderItem={({ item, index, section }) => (
        <View style={[{ backgroundColor: colors.surface }, styles.row, index === 0 && styles.first, index === section.data.length - 1 && styles.last]}>
          {index > 0 ? <Divider inset={space.lg * 2 + FIGURE_WIDTH - space.xs} /> : null}
          <ListRow
            title={item.name}
            subtitle={equipmentText(item.equipment)}
            left={<ExerciseFigure animation={item.animation} look={look} width={FIGURE_WIDTH} playing={false} />}
            onPress={() => router.push(`/gym/exercise/${item.id}`)}
          />
        </View>
      )}
      ListEmptyComponent={
        <EmptyState title="Ningún ejercicio así." />
      }
    />
  );

  return (
    <Screen inSheet renderList={renderList} contentStyle={styles.list}>
      <View style={styles.filters}>
        <TextField accessibilityLabel="Buscar ejercicio" placeholder="Buscar" value={text} onChangeText={setText} autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.chips}>
          <Chip label="Todos" selected={region === null} onPress={() => setRegion(null)} />
          <Chip label="Prevención" accessibilityLabel="Prevención de lesiones" selected={region === 'prevention'} onPress={() => setRegion('prevention')} />
          {GROUPS.map((g) => (
            <Chip key={g.region} label={g.title} selected={region === g.region} onPress={() => setRegion(g.region)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.chips}>
          <Chip label="Todo el material" selected={equipment === null} onPress={() => setEquipment(null)} />
          {EQUIPMENT_FILTERS.map((e) => (
            <Chip key={e.value} label={e.label} selected={equipment === e.value} onPress={() => setEquipment(e.value)} />
          ))}
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // The rows of a group go together; each title brings its own air.
  list: { gap: 0 },
  filters: { gap: space.sm },
  bleed: { marginHorizontal: -gutter },
  chips: { gap: space.sm, paddingHorizontal: gutter, paddingVertical: 5 },
  title: { marginTop: space.xl, marginBottom: titleGap },
  row: { overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
});
