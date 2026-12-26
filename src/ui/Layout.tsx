import type { ReactNode } from 'react';
import { Children, isValidElement, useEffect, useState, Fragment } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import type { TermId } from '@/domain/glossary';

import { haptics } from './haptics';
import { Icon, type IconName } from './Icon';
import { InfoButton } from './InfoButton';
import { PRESS_OPACITY, useGlidingFraction } from './motion';
import { Text } from './Text';
import { readableTextOn } from './color';
import { continuous, fonts, gutter, iconSize, radius, space, titleGap, useTheme } from './theme';

/** A spinner that shows up at once would flash on fast loads: it appears after this delay (§4). */
const LOADING_DELAY_MS = 300;

export function Row({ children, gap = 'sm', style }: { children: ReactNode; gap?: keyof typeof space; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space[gap] }, style]}>{children}</View>;
}

export function Stack({ children, gap = 'sm', style }: { children: ReactNode; gap?: keyof typeof space; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap: space[gap] }, style]}>{children}</View>;
}

export interface SectionHeaderProps {
  title: string;
  action?: { label: string; onPress: () => void };
  /** Technical word of the title: adds its «i» (§5). */
  info?: TermId;
}

/** Section title in sentence case (`heading`), with an optional text action in `accentInk`. */
export function SectionHeader({ title, action, info }: SectionHeaderProps) {
  const heading = (
    <Text variant="heading" accessibilityRole="header" style={styles.sectionTitle}>
      {title}
    </Text>
  );
  return (
    <View style={styles.sectionHeader}>
      {info ? (
        <Row gap="xs" style={styles.sectionTitle}>
          {heading}
          <InfoButton term={info} />
        </Row>
      ) : (
        heading
      )}
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }}
          style={({ pressed }) => pressed && styles.pressedText}>
          <Text variant="callout" color="accentInk" style={styles.sectionAction}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface SectionProps {
  title?: string;
  action?: { label: string; onPress: () => void };
  /** Technical word of the title: adds its «i» (§5). */
  info?: TermId;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Title (`heading`) + optional text action, 12 pt, then the content. Sections sit 32 pt apart in `Screen`. */
export function Section({ title, action, info, children, style }: SectionProps) {
  return (
    <View style={[styles.section, style]}>
      {title ? <SectionHeader title={title} action={action} info={info} /> : null}
      {children}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: inset }} />;
}

export interface EmptyStateProps {
  /** Ignored: an empty state is one line and one button (§5). Accepted so old screens compile. */
  icon?: IconName;
  title: string;
  /** Optional second line. Prefer none: the title says it (§5). */
  message?: string;
  action?: ReactNode;
}

/** One line and one button, centred. */
export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <View style={styles.empty}>
      <Text variant="callout" color="textMuted" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="caption" color="textMuted" align="center">
          {message}
        </Text>
      ) : null}
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

/** Spinner that only appears after 300 ms (§4); fast loads never flash. */
export function Loading({ label }: { label?: string }) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.loading} accessibilityLabel={label ?? 'Cargando'} accessibilityRole="progressbar">
      {visible ? (
        <View style={styles.loadingInner}>
          <ActivityIndicator color={colors.textMuted} />
          {label ? (
            <Text variant="caption" color="textMuted">
              {label}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** What failed and «Reintentar». A `surface` row with a red glyph; no border, no animation. */
export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.error, { backgroundColor: colors.surface }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite">
      <Icon name="warning" size={iconSize.sm} color={colors.danger} />
      <Text variant="callout" style={{ flex: 1, color: colors.text }}>
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          hitSlop={12}
          style={({ pressed }) => pressed && styles.pressedText}>
          <Text variant="callout" color="accentInk" style={styles.strong}>
            Reintentar
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export interface ListProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Hairline inset at the left (default 16, or 54 when rows carry a glyph). */
  inset?: number;
}

/** Rows on `surface`, radius 16, hairlines between them, no border. Falsy children are skipped. */
export function List({ children, style, inset = space.lg }: ListProps) {
  const { colors } = useTheme();
  const rows = flatten(children);
  return (
    <View style={[styles.list, { backgroundColor: colors.surface }, style]}>
      {rows.map((row, index) => (
        <View key={isValidElement(row) && row.key != null ? row.key : index}>
          {index > 0 ? <View style={[styles.hairline, { backgroundColor: colors.border, marginLeft: inset }]} /> : null}
          {row}
        </View>
      ))}
    </View>
  );
}

/** Old name of `List`. */
export const GroupedList = List;

function flatten(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      out.push(...flatten(child.props.children));
    } else {
      out.push(child);
    }
  });
  return out;
}

export interface ListRowProps {
  title: string;
  /** Second line: data («1 h · 2.300 m»), not a description. */
  subtitle?: string;
  /** Drawn under the lines of text; `label` is what VoiceOver reads for it. */
  below?: { element: ReactNode; label: string };
  /** Bare glyph, 22 pt (no tile). */
  icon?: IconName;
  /** Glyph colour (default `textMuted`; sports: `sport.base`). */
  iconColor?: string;
  /** Ignored: icon tiles are retired (§3). Accepted so old screens compile. */
  iconTint?: string;
  left?: ReactNode;
  /** Custom element at the right (replaces `value`). */
  right?: ReactNode;
  /** Value at the right in `textMuted`, before the chevron. */
  value?: string;
  onPress?: () => void;
  showChevron?: boolean;
  destructive?: boolean;
  /** A row that is ticked and unticked (shopping list): read as a checkbox. */
  checked?: boolean;
  /** Read instead of title, subtitle and value, when they need more words. */
  accessibilityLabel?: string;
  /** The second line takes the lines it needs instead of two. */
  wrap?: boolean;
}

/** 52 pt minimum. Pressed = `surfacePressed` background. */
export function ListRow({
  title,
  subtitle,
  below,
  icon,
  iconColor,
  left,
  right,
  value,
  onPress,
  showChevron,
  destructive,
  checked,
  accessibilityLabel,
  wrap,
}: ListRowProps) {
  const { colors } = useTheme();
  const glyph = iconColor ?? (destructive ? colors.danger : colors.textMuted);
  const body = (
    <>
      {left ?? (icon ? <Icon name={icon} size={22} color={glyph} /> : null)}
      <View style={styles.rowText}>
        <Text variant="body" style={destructive ? { color: colors.danger } : undefined}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="textMuted" numberOfLines={wrap ? undefined : 2}>
            {subtitle}
          </Text>
        ) : null}
        {below ? <View style={styles.rowBelow}>{below.element}</View> : null}
      </View>
      {right ??
        (value ? (
          <Text variant="body" color="textMuted" numberOfLines={1} style={styles.rowValue}>
            {value}
          </Text>
        ) : null)}
      {(showChevron ?? Boolean(onPress)) ? <Icon name="chevronRight" size={14} color={colors.textFaint} /> : null}
    </>
  );
  const label = accessibilityLabel ?? [title, subtitle, below?.label, value].filter(Boolean).join('. ');
  // Only data: VoiceOver reads the row at once. With a control of its own inside, each part is on its own.
  if (!onPress) return left || right ? <View style={styles.row}>{body}</View> : <View style={styles.row} accessible accessibilityLabel={label}>{body}</View>;
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      accessibilityLabel={label}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      {body}
    </Pressable>
  );
}

export interface MetricProps {
  value: string | number;
  unit?: string;
  /** Small label under the number. */
  label?: string;
  size?: 'large' | 'small';
  align?: 'left' | 'center';
  /** Colour of the number: `text` (default) or `onDeep` (white, for the session hero). */
  tone?: 'text' | 'onDeep';
  /** Technical word of the label: adds its «i» (§5). */
  info?: TermId;
}

const WHITE = '#FFFFFF';

/** Number + unit + small label, tabular (Barlow). */
export function Metric({ value, unit, label, size = 'large', align = 'left', tone = 'text', info }: MetricProps) {
  const center = align === 'center';
  const deep = tone === 'onDeep';
  const spoken = [value, unit, label].filter((part) => part !== undefined && part !== '').join(' ');
  const figure = (
    <View accessible accessibilityLabel={spoken} style={[center && styles.metricCenter, info && styles.metricFigure]}>
      <View style={styles.metricLine}>
        <Text variant={size === 'large' ? 'metric' : 'metricSmall'} style={deep ? { color: WHITE } : undefined}>
          {value}
        </Text>
        {unit ? (
          <Text variant="callout" color="textMuted" style={[styles.metricUnit, deep && { color: WHITE, opacity: 0.8 }]}>
            {unit}
          </Text>
        ) : null}
      </View>
      {label ? (
        <Text variant="caption" color="textMuted" style={deep ? { color: WHITE, opacity: 0.8 } : undefined}>
          {label}
        </Text>
      ) : null}
    </View>
  );
  if (!info) return figure;
  return (
    <Row gap="xs" style={styles.metricInfo}>
      {figure}
      <View style={styles.metricInfoLine}>
        {/* An empty caption line centres the «i» on the label, at any text size. */}
        <Text variant="caption" aria-hidden>
          {'\u200B'}
        </Text>
        <InfoButton term={info} />
      </View>
    </Row>
  );
}

/** Profile photos travel inside `avatarUrl`; anything else (a remote address) is never loaded. */
const PHOTO_PREFIX = 'data:image/jpeg;base64,';

/** The person's photo, or their initials. */
export function Avatar({ name, photo, size = 36, color }: { name: string; photo?: string | null; size?: number; color?: string }) {
  const { colors } = useTheme();
  if (photo?.startsWith(PHOTO_PREFIX)) {
    return <Image source={{ uri: photo }} accessibilityLabel={name} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => Array.from(p)[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <View
      accessibilityLabel={name}
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color ?? colors.accentSoft },
      ]}>
      <Text
        variant="bodyStrong"
        maxFontSizeMultiplier={1}
        style={{ color: color ? readableTextOn(color) : colors.onAccentSoft, fontSize: size * 0.4, lineHeight: size * 0.5 }}>
        {initials || '?'}
      </Text>
    </View>
  );
}

export function ProgressBar({
  value,
  color,
  height = 8,
  accessibilityLabel,
}: {
  value: number;
  color?: string;
  height?: number;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  // The fill glides to its new value (scaleX from the left edge: no layout work per frame).
  const fill = useGlidingFraction(pct);
  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height / 2, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
      <Animated.View
        style={[{ width: '100%', height, borderRadius: height / 2, backgroundColor: color ?? colors.accent, transformOrigin: 'left' }, fill]}
      />
    </View>
  );
}

export function ProgressRing({
  value,
  size = 64,
  stroke = 7,
  color,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.surfaceAlt} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? colors.accent}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md },
  section: { gap: titleGap },
  sectionTitle: { flexShrink: 1 },
  sectionAction: { fontFamily: fonts.bodySemibold },
  pressedText: { opacity: PRESS_OPACITY },
  strong: { fontFamily: fonts.bodySemibold },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xl, paddingHorizontal: gutter },
  emptyAction: {},
  loading: { minHeight: 64, alignItems: 'center', justifyContent: 'center' },
  loadingInner: { alignItems: 'center', gap: space.sm, padding: space.xl },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    ...continuous,
  },
  list: { borderRadius: radius.lg, ...continuous, overflow: 'hidden' },
  hairline: { height: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  rowText: { flex: 1, gap: 2 },
  rowBelow: { paddingTop: space.xs },
  rowValue: { flexShrink: 1, maxWidth: '55%', textAlign: 'right' },
  metricLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  metricCenter: { alignItems: 'center' },
  metricInfo: { alignItems: 'flex-end' },
  metricInfoLine: { flexDirection: 'row', alignItems: 'center' },
  metricFigure: { flexShrink: 1 },
  metricUnit: { fontFamily: fonts.bodyMedium },
  avatar: { alignItems: 'center', justifyContent: 'center' },
});
