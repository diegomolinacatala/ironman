import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useMetrics } from '@/data/queries';
import { addDays, todayISO } from '@/domain/dates';
import { useHealthIntegration } from '@/integrations/hooks';
import { Button, Text, space } from '@/ui';

import { NumberedSteps, StatusLine } from '../onboarding/GuideParts';
import { ConnectorPermissions, CustomConnector } from './CorosClaudeCard';
import { COROS_BACKFILL_PROMPT, COROS_CLAUDE_STEPS, COROS_DAILY_PROMPT, COROS_HEALTH_STEPS } from './corosContent';
import { CorosGuideMore } from './CorosGuideMore';
import { openCorosApp } from './corosLinks';
import { corosStatusView } from './corosModel';
import { PromptList } from './PromptList';
import { StepCard } from './StepCard';

/** Days back in which a COROS row saved by Claude means "Claude + COROS is working". */
const CLAUDE_COROS_LOOKBACK_DAYS = 14;

/**
 * "Conectar COROS": the complete guide (docs/V4.md §6). Two free paths that add up:
 * Apple Salud (automatic) and the COROS connector in the athlete's Claude; then
 * workouts on the watch, the same thresholds in both apps and what to do if it fails.
 */
export function CorosGuide() {
  return (
    <View style={styles.wrap}>
      <HealthSection />
      <ClaudeSection />
      <CorosGuideMore />
    </View>
  );
}

function HealthSection() {
  const health = useHealthIntegration();
  const view = corosStatusView(health);
  return (
    <StepCard title="Apple Salud" done={view.state === 'connected'}>
      <NumberedSteps items={COROS_HEALTH_STEPS} />
      <Text variant="caption" color="textMuted">
        Llegan entrenos, sueño, pulso en reposo y pasos. La VFC llega por tu Claude.
      </Text>
      <StatusLine icon={view.state === 'connected' ? 'checkCircle' : 'info'} tone={view.state === 'connected' ? 'success' : 'muted'} text={`${view.label}: ${view.detail}`} />
      <View style={styles.actions}>
        <Button label="Abrir la app COROS" variant="secondary" size="sm" icon="externalLink" onPress={() => void openCorosApp()} />
        <Button label="Ir a Conexiones" variant="ghost" size="sm" onPress={() => router.push('/settings/integrations')} />
      </View>
    </StepCard>
  );
}

function ClaudeSection() {
  const today = todayISO();
  const range = useMemo(() => ({ from: addDays(today, -CLAUDE_COROS_LOOKBACK_DAYS), to: today }), [today]);
  const metrics = useMetrics(range);
  const seen = (metrics.data ?? []).some((m) => m.source === 'coros');
  return (
    <StepCard title="Tu Claude" done={seen}>
      <NumberedSteps items={COROS_CLAUDE_STEPS} />
      <CustomConnector />
      <ConnectorPermissions />
      <View style={styles.block}>
        <Text variant="bodyStrong">La primera vez</Text>
        <Text variant="caption" color="textMuted">
          COROS no pasa a Salud lo antiguo: tu Claude trae tus dos últimas semanas.
        </Text>
        <PromptList prompts={[COROS_BACKFILL_PROMPT]} />
      </View>
      <View style={styles.block}>
        <Text variant="bodyStrong">Cada mañana</Text>
        <PromptList prompts={[COROS_DAILY_PROMPT]} />
      </View>
      {seen ? <StatusLine icon="checkCircle" tone="success" text="Tu Claude ya ha guardado datos de COROS." /> : null}
      <Button label="Conecta tu Claude" variant="ghost" size="sm" icon="coach" onPress={() => router.push('/settings/claude')} />
    </StepCard>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  block: { gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
