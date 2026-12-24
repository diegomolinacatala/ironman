import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, SportBadge, Text, haptics, space, useTheme } from '@/ui';

import { changeSides } from './changeLine';
import { ChangeDetails, hasDetails, isUrgentWarning } from './ChangeDetails';
import { splitSummary } from './labels';
import type { DiffRow } from './proposalDiff';

export interface ChangeRowProps {
  row: DiffRow;
  /** Undefined = read-only (no check). */
  checked?: boolean;
  onToggle?: () => void;
  /** Error expected (preview) or reported (apply) for this change. */
  error?: string | null;
  /** Read-only after applying: this change was left out. */
  skipped?: boolean;
  /** Partially applied proposal: this change is already in the plan. */
  applied?: boolean;
}

function Check({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.check, { borderColor: checked ? colors.selected : colors.borderStrong, backgroundColor: checked ? colors.selected : 'transparent' }]}>
      {checked ? <Icon name="check" size={14} color={colors.onSelected} weight="bold" /> : null}
    </View>
  );
}

/** Spoken parts as sentences, without doubling full stops. */
function sentences(parts: readonly (string | null | undefined)[]): string {
  return parts
    .map((part) => (part ?? '').trim().replace(/\.+$/, ''))
    .filter(Boolean)
    .join('. ');
}

/** Spoken summary of a row (avoids raw ISO dates of describeChange). */
export function rowLabel(row: DiffRow, skipped: boolean, applied = false): string {
  const { before, after } = changeSides(row);
  return sentences([
    `${row.opLabel} «${row.title}»`,
    skipped ? 'No aplicado' : null,
    applied ? 'Ya aplicado' : null,
    before ? `Antes ${before}` : null,
    `Después ${after}`,
    splitSummary(row.reason).headline,
    ...row.warnings.filter(isUrgentWarning),
  ]);
}

function Side({ label, text, muted }: { label: string; text: string; muted?: boolean }) {
  return (
    <View style={styles.side}>
      <Text variant="caption" color="textMuted" style={styles.sideLabel}>
        {label}
      </Text>
      <Text variant="callout" color={muted ? 'textMuted' : 'text'} style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

function RowMain({ label, checked, onToggle, children }: { label: string; checked?: boolean; onToggle?: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  if (checked === undefined || !onToggle) {
    return (
      <View accessible accessibilityLabel={label} style={styles.main}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      accessibilityHint="Incluye o excluye este cambio"
      onPress={() => {
        haptics.tap();
        onToggle();
      }}
      style={({ pressed }) => [styles.main, { backgroundColor: pressed ? colors.surfacePressed : 'transparent' }]}>
      {children}
    </Pressable>
  );
}

/** One change: sport glyph, title, what it is now and what it becomes, the reason in one sentence. */
export function ChangeRow({ row, checked, onToggle, error, skipped = false, applied = false }: ChangeRowProps) {
  const { colors } = useTheme();
  const { before, after } = changeSides(row);
  const faded = checked === false || skipped || applied ? { opacity: 0.55 } : null;
  const state = skipped ? 'No aplicado' : applied ? 'Ya aplicado' : null;
  return (
    <View style={faded}>
      <RowMain label={rowLabel(row, skipped, applied)} checked={checked} onToggle={onToggle}>
        {checked !== undefined ? <Check checked={checked} /> : null}
        {row.sport ? <SportBadge sport={row.sport} /> : <View style={styles.noGlyph} />}
        <View style={styles.body}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {state ? `${row.title} · ${state}` : row.title}
          </Text>
          {before ? <Side label="Antes" text={before} muted /> : null}
          <Side label={before ? 'Después' : row.op === 'add' ? 'Nueva' : 'Cambio'} text={after} />
          {row.warnings.filter(isUrgentWarning).map((w) => (
            <Text key={w} variant="caption" color="warning">
              {w}
            </Text>
          ))}
          {row.reason ? (
            <Text variant="caption" color="textMuted">
              {splitSummary(row.reason).headline}
            </Text>
          ) : null}
          {error ? (
            <Text variant="caption" color="danger">
              {`No se puede aplicar: ${error}`}
            </Text>
          ) : null}
        </View>
      </RowMain>
      {hasDetails(row) ? (
        <View style={styles.details}>
          <ChangeDetails row={row} />
        </View>
      ) : null}
      <View style={[styles.rule, { backgroundColor: colors.border }]} />
    </View>
  );
}

/** Side of `SportBadge` in a list: the details line up under the text. */
const BADGE = 32;

const styles = StyleSheet.create({
  main: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg },
  body: { flex: 1, gap: 3 },
  side: { flexDirection: 'row', gap: space.sm },
  sideLabel: { width: 64 },
  flex: { flex: 1 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  noGlyph: { width: BADGE },
  details: { paddingLeft: space.lg + BADGE + space.md, paddingRight: space.lg, marginTop: -space.sm, paddingBottom: space.sm },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: space.lg },
});
