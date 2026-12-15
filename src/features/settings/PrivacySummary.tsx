import { StyleSheet, View } from 'react-native';

import { Card, Section, Text, space } from '@/ui';

import type { PrivacySectionContent } from './privacyPolicy';

/** One block of the in-app privacy summary: a title and its points, no glyphs. */
export function PrivacySummarySection({ section }: { section: PrivacySectionContent }) {
  return (
    <Section title={section.title}>
      <Card padding="lg" style={styles.card}>
        {section.points.map((point) => (
          <View key={point.title} style={styles.text}>
            <Text variant="bodyStrong">{point.title}</Text>
            <Text variant="callout" color="textMuted">
              {point.text}
            </Text>
          </View>
        ))}
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.lg },
  text: { gap: 2 },
});
