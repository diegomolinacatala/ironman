import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { isAiCoachEnabled } from '@/features/coach/aiCoachFlag';
import { formatConsentDate } from '@/features/coach/aiConsent';
import { AiSharedDataList } from '@/features/coach/AiSharedDataList';
import { useAiConsent } from '@/features/coach/useAiConsent';
import { ErrorNotice, List, Text, space } from '@/ui';

import { SwitchRow } from './SwitchRow';

export const AI_CONSENT_TITLE = 'Coach IA: compartir datos con Cloudflare';

/** Grants or withdraws the Coach IA consent (`profile.aiConsentAt`). Renders nothing with the AI coach off. */
export function AiConsentCard() {
  const consent = useAiConsent();
  const [error, setError] = useState<string | null>(null);

  if (!isAiCoachEnabled()) return null;

  if (consent.state === 'not_needed') {
    return (
      <View style={styles.card}>
        <Text variant="heading">{AI_CONSENT_TITLE}</Text>
        <Text variant="caption" color="textMuted">
          En modo demo el coach usa el motor de reglas en tu móvil: no se envía nada a Cloudflare.
        </Text>
      </View>
    );
  }

  const given = consent.state === 'given';
  const date = consent.consentAt ? formatConsentDate(consent.consentAt) : '';
  const toggle = async (next: boolean) => {
    setError(null);
    const failure = next ? await consent.grant() : await consent.revoke();
    if (failure) setError(failure);
  };

  return (
    <View style={styles.card}>
      <List>
        <SwitchRow
          title={AI_CONSENT_TITLE}
          subtitle={given ? `Activado${date ? ` desde el ${date}` : ''}` : undefined}
          value={given}
          disabled={consent.saving}
          onChange={(next) => void toggle(next)}
        />
      </List>
      <View style={styles.details}>
        <Text variant="caption" color="textMuted">
          Con el permiso activado, en cada petición enviamos a Cloudflare (Workers AI), que no lo guarda ni entrena con ello:
        </Text>
        <AiSharedDataList />
      </View>
      {error ? <ErrorNotice message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm },
  details: { gap: space.sm },
});
