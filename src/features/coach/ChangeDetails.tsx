import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text, haptics, space } from '@/ui';

import type { DiffRow } from './proposalDiff';
import type { SessionPreview } from './sessionPreview';
import { SessionSteps } from './SessionSteps';

/** A quedada involves someone else: that warning stays on the row, the rest wait here. */
export function isUrgentWarning(warning: string): boolean {
  return warning.startsWith('Quedada');
}

export function hasDetails(row: DiffRow): boolean {
  return row.details.length > 0 || row.session !== null || row.warnings.some((w) => !isUrgentWarning(w));
}

function SessionSummary({ session }: { session: SessionPreview }) {
  return (
    <View style={styles.session}>
      {session.objective ? <Text variant="callout">{session.objective}</Text> : null}
      {session.target ? (
        <Text variant="caption" color="textMuted" style={styles.target}>
          {session.target}
        </Text>
      ) : null}
    </View>
  );
}

/** «Ver detalles»: changed notes and structure, what the session asks, its steps and secondary warnings. */
export function ChangeDetails({ row }: { row: DiffRow }) {
  const [open, setOpen] = useState(false);
  if (!hasDetails(row)) return null;
  const steps = row.session?.steps ?? [];
  const extra = row.warnings.filter((w) => !isUrgentWarning(w));
  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? 'Ocultar detalles' : `Ver detalles de «${row.title}»`}
        hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => {
          haptics.tap();
          setOpen((value) => !value);
        }}
        style={({ pressed }) => [styles.toggle, pressed && { opacity: 0.6 }]}>
        <Text variant="caption" color="accentInk">
          {open ? 'Ocultar' : 'Detalles'}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.body}>
          {row.details.map((f) => (
            <Text key={f.label} variant="caption" color="textMuted">
              {`${f.label}: ${f.before} → ${f.after}`}
            </Text>
          ))}
          {row.session ? <SessionSummary session={row.session} /> : null}
          {steps.length > 0 ? <SessionSteps lines={steps} initiallyOpen /> : null}
          {extra.map((w) => (
            <Text key={w} variant="caption" color="textMuted">
              {w}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  toggle: { minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' },
  body: { gap: space.sm },
  session: { gap: space.xs },
  target: { fontVariant: ['tabular-nums'] },
});
