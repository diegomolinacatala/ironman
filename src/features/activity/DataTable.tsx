import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Button, Icon, List, Text, fonts, haptics, space, useTheme } from '@/ui';

import type { TableModel, TableRow } from './tableModel';

/** Rows shown before «Ver los N». */
const FIRST_ROWS = 10;
/** With larger text the bar gives its room to the figures. */
const BAR_MAX_SCALE = 1.15;
/** A cell is one line: with the largest text it shrinks a little before a word or a figure breaks in two. */
const ONE_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.55 } as const;

export interface DataTableProps {
  table: TableModel;
  /** Fill of the bars (the sport's colour). */
  color?: string;
  selectedKey?: string | null;
  onPress?: (row: TableRow) => void;
}

/** A table on `surface`: headings, a row per item, its bar in the second column. */
export function DataTable({ table, color, selectedKey, onPress }: DataTableProps) {
  const { colors } = useTheme();
  const withBars = useWindowDimensions().fontScale <= BAR_MAX_SCALE;
  const [all, setAll] = useState(false);
  const { rows } = table;
  const barred = rows.some((r) => r.bar !== undefined);
  const columns = table.columns.map((c, i) => (i === 1 && barred && !withBars ? { ...c, flex: 1.2 } : c));
  // One row more than the limit is not worth a button.
  const shown = all || rows.length <= FIRST_ROWS + 1 ? rows : rows.slice(0, FIRST_ROWS);
  /** The rows that open nothing keep the room of the chevron: the columns stay in line. */
  const chevron = (row?: TableRow) => (rows.some((r) => r.workoutId) ? <View style={styles.chevron}>{row?.workoutId ? <Icon name="chevronRight" size={12} color={colors.textFaint} /> : null}</View> : null);
  const cell = (row: TableRow, col: number) => (
    <Text
      key={columns[col].title || col}
      {...ONE_LINE}
      variant="caption"
      color={col === 0 || row.strong ? 'text' : 'textMuted'}
      style={[styles.number, row.strong && styles.strong, col > 0 && styles.right, { flex: columns[col].flex }]}>
      {row.cells[col]}
    </Text>
  );
  const body = (row: TableRow) => (
    <>
      {columns.map((column, col) =>
        col === 1 && row.bar !== undefined && withBars ? (
          <View key={column.title} style={[styles.barCell, { flex: column.flex }]}>
            <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
              <View style={[styles.bar, { backgroundColor: color ?? colors.text, width: `${Math.round(row.bar * 100)}%` }]} />
            </View>
            <Text {...ONE_LINE} variant="caption" style={[styles.number, row.strong && styles.strong]}>
              {row.cells[col]}
            </Text>
          </View>
        ) : (
          cell(row, col)
        ),
      )}
    </>
  );
  const label = (row: TableRow) => [...columns.map((c, i) => [c.title, row.cells[i]].filter(Boolean).join(' ')), row.said].filter(Boolean).join(', ');
  return (
    <View style={styles.table}>
      <List>
        <View style={[styles.row, styles.head]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {columns.map((c, i) => (
            <Text key={c.title || i} {...ONE_LINE} variant="caption" color="textMuted" style={[i > 0 && styles.right, { flex: c.flex }]}>
              {c.title}
            </Text>
          ))}
          {chevron()}
        </View>
        {shown.map((row) => {
          const target = onPress && (row.focus || row.workoutId);
          const selected = selectedKey === row.key;
          if (!target) {
            return (
              <View key={row.key} style={styles.row} accessible accessibilityLabel={label(row)}>
                {body(row)}
                {chevron(row)}
              </View>
            );
          }
          return (
            <Pressable
              key={row.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={label(row)}
              onPress={() => {
                haptics.tap();
                onPress(row);
              }}
              style={({ pressed }) => [styles.row, (pressed || selected) && { backgroundColor: colors.surfacePressed }]}>
              {body(row)}
              {chevron(row)}
            </Pressable>
          );
        })}
      </List>
      {shown.length < rows.length ? <Button label={`Ver los ${rows.length}`} variant="ghost" size="sm" onPress={() => setAll(true)} style={styles.more} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  table: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.lg, paddingVertical: space.sm },
  head: { minHeight: 0 },
  number: { fontVariant: ['tabular-nums'] },
  strong: { fontFamily: fonts.bodyBold },
  right: { textAlign: 'right' },
  chevron: { width: 12 },
  barCell: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
  more: { alignSelf: 'flex-start', marginLeft: -space.md },
});
