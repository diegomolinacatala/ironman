import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, InfoButton, Metric, Row, PRESS_OPACITY, Text, haptics, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

import { meanIn, seriesSentence, spoken, type Focus, type SeriesModel, type Tick } from './streamModel';
import { StreamChart } from './StreamChart';

export interface SeriesCardProps {
  model: SeriesModel;
  at: readonly number[];
  xTicks: readonly Tick[];
  color: string;
  focus: Focus | null;
  /** «km 12,4 · 1:02:11» of the focus. */
  place: string | null;
  ranging: boolean;
  onFocus: (focus: Focus | null) => void;
  /** Time in zones, a note… under the chart. */
  children?: ReactNode;
}

/**
 * A series on `surface`: its name, its figures, the chart. While something is being read, the figures
 * give way to the value there, in the same space, on every card at once.
 */
export function SeriesCard({ model, at, xTicks, color, focus, place, ranging, onFocus, children }: SeriesCardProps) {
  const { colors } = useTheme();
  const value = focus ? meanIn(model.values, focus) : null;
  const reading = value === null ? { value: '–', unit: '' } : model.read(value);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.head}>
        <Row gap="xs">
          <Text variant="heading" accessibilityRole="header">
            {model.title}
          </Text>
          {model.info ? <InfoButton term={model.info} /> : null}
        </Row>
        {focus ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver a las medias"
            hitSlop={14}
            onPress={() => {
              haptics.tap();
              onFocus(null);
            }}
            style={({ pressed }) => pressed && { opacity: PRESS_OPACITY }}>
            <Icon name="close" size={16} color={colors.textMuted} />
          </Pressable>
        ) : (
          <View style={styles.keys} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {model.mean !== null && model.figures[0] ? (
              <View style={styles.key}>
                <View style={[styles.dash, { backgroundColor: colors.textMuted }]} />
                <View style={[styles.dash, { backgroundColor: colors.textMuted }]} />
                <Text variant="caption" color="textMuted">
                  {model.figures[0].label}
                </Text>
              </View>
            ) : null}
            {model.second ? (
              <View style={styles.key}>
                <View style={[styles.stroke, { backgroundColor: colors.textFaint }]} />
                <Text variant="caption" color="textMuted">
                  {model.second.label}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </View>
      <View>
        {/* They keep their place while a value is read, or the chart would move under the finger. */}
        <View
          style={[styles.figures, focus && styles.hidden]}
          pointerEvents={focus ? 'none' : 'auto'}
          accessibilityElementsHidden={focus !== null}
          importantForAccessibility={focus ? 'no-hide-descendants' : 'auto'}>
          {model.figures.map((f) => (
            <Metric key={f.label} value={f.value} unit={f.unit} label={f.label} info={f.info} size="small" />
          ))}
        </View>
        {focus ? (
          <View style={StyleSheet.absoluteFill}>
            <Metric value={reading.value} unit={reading.unit} label={place ?? undefined} size="small" />
          </View>
        ) : null}
      </View>
      <StreamChart
        model={model}
        at={at}
        xTicks={xTicks}
        color={color}
        focus={focus}
        onFocus={onFocus}
        ranging={ranging}
        label={seriesSentence(model)}
        reading={focus ? `${spoken(reading)}, ${place ?? ''}` : undefined}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, ...continuous, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, minHeight: 22 },
  keys: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', columnGap: space.md },
  key: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dash: { width: 6, height: 1.5 },
  stroke: { width: 16, height: 2 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl, rowGap: space.sm },
  hidden: { opacity: 0 },
});
