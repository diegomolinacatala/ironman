import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Text, space, type IconName } from '@/ui';

import type { StatusTone } from './garminModel';
import { StatusPill } from './StatusPill';

export interface IntegrationCardProps {
  /** Ignored: no icon tiles (§3). Kept so call sites stay readable. */
  icon?: IconName;
  title: string;
  status: { tone: StatusTone; label: string };
  /** Ignored badge text is dropped: the title says it. */
  badge?: string;
  children: ReactNode;
}

/** One connection: its name, its state and what to do about it. */
export function IntegrationCard({ title, status, children }: IntegrationCardProps) {
  return (
    <Card padding="lg">
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <StatusPill tone={status.tone} label={status.label} />
      </View>
      <View style={styles.body}>{children}</View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  body: { marginTop: space.md, gap: space.md },
});
