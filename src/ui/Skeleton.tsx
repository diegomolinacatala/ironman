import type { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';

import { continuous, radius as radii, space, useTheme } from './theme';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Static placeholder block (no shimmer, §4): the content appears over the same space. */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm, style }: SkeletonProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt }, style]}
    />
  );
}

/** What is about to appear: a list, a detail page, a form, a chart or a conversation. */
export type SkeletonShape = 'rows' | 'detail' | 'form' | 'chart' | 'messages';

export interface SkeletonBlocksProps {
  /** Spoken while it loads («Cargando avisos»); nothing is written on screen. */
  label: string;
  shape?: SkeletonShape;
  /** Rows, fields or messages to draw. */
  count?: number;
  style?: StyleProp<ViewStyle>;
}

/** Different widths so the blocks read as text, not as a pattern. */
const TITLE_WIDTHS = ['62%', '48%', '70%', '54%'] as const;
const LINE_WIDTHS = ['40%', '58%', '34%', '46%'] as const;
const GLYPH_SIZE = 32;
const CHART_HEIGHT = 180;
const METRIC_COUNT = 3;
const BAR_HEIGHT = 48;

const DEFAULT_COUNT: Record<SkeletonShape, number> = { rows: 4, detail: 3, form: 3, chart: 2, messages: 3 };

function widthAt(widths: readonly DimensionValue[], index: number): DimensionValue {
  return widths[index % widths.length] ?? '50%';
}

function Rows({ count }: { count: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.list, { backgroundColor: colors.surface }]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={GLYPH_SIZE} height={GLYPH_SIZE} radius={GLYPH_SIZE / 2} />
          <View style={styles.rowText}>
            <Skeleton width={widthAt(TITLE_WIDTHS, i)} />
            <Skeleton width={widthAt(LINE_WIDTHS, i)} height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Detail({ count }: { count: number }) {
  return (
    <View style={styles.block}>
      <Skeleton height={28} width="70%" />
      <View style={styles.metrics}>
        {Array.from({ length: METRIC_COUNT }, (_, i) => (
          <Skeleton key={i} width={72} height={BAR_HEIGHT} radius={radii.md} />
        ))}
      </View>
      <Rows count={count} />
    </View>
  );
}

function Form({ count }: { count: number }) {
  return (
    <View style={styles.form}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.field}>
          <Skeleton width={widthAt(LINE_WIDTHS, i)} height={12} />
          <Skeleton height={BAR_HEIGHT} radius={radii.md} />
        </View>
      ))}
    </View>
  );
}

function Messages({ count }: { count: number }) {
  return (
    <View style={styles.field}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton
          key={i}
          width={widthAt(TITLE_WIDTHS, i)}
          height={BAR_HEIGHT}
          radius={radii.lg}
          style={i % 2 === 1 ? styles.mine : undefined}
        />
      ))}
    </View>
  );
}

function body(shape: SkeletonShape, count: number) {
  switch (shape) {
    case 'rows':
      return <Rows count={count} />;
    case 'detail':
      return <Detail count={count} />;
    case 'form':
      return <Form count={count} />;
    case 'messages':
      return <Messages count={count} />;
    case 'chart':
      return (
        <View style={styles.block}>
          <Skeleton height={CHART_HEIGHT} radius={radii.lg} />
          <Rows count={count} />
        </View>
      );
  }
}

/**
 * The page before its data: blocks with the shape of what is coming, from the first frame (rule 6).
 * Use it wherever we know what will appear; `Loading` (the spinner) is only for moments without a shape.
 */
export function SkeletonBlocks({ label, shape = 'rows', count, style }: SkeletonBlocksProps) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={style}>
      {body(shape, count ?? DEFAULT_COUNT[shape])}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderRadius: radii.lg, ...continuous, overflow: 'hidden', paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.lg },
  rowText: { flex: 1, gap: space.sm },
  block: { gap: space.xl },
  metrics: { flexDirection: 'row', gap: space.lg },
  form: { gap: space.xl },
  field: { gap: space.sm },
  mine: { alignSelf: 'flex-end' },
});
