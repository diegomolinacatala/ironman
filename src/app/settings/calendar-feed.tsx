import { useState } from 'react';
import { Stack } from 'expo-router';
import { Linking } from 'react-native';

import { useAuth } from '@/data/context';
import { useTokens } from '@/data/queries';
import { DemoBanner } from '@/features/account/DemoBanner';
import { toWebcalUrl } from '@/features/settings/format';
import { SecretUrlBox } from '@/features/settings/SecretUrlBox';
import { StepCard } from '@/features/settings/StepCard';
import { TokenList } from '@/features/settings/TokenList';
import { MAX_ACTIVE_TOKENS, useTokenGenerator } from '@/features/settings/useTokenGenerator';
import { logger } from '@/lib/logger';
import { Button, ErrorNotice, Screen, Section, Text } from '@/ui';

export default function CalendarFeedScreen() {
  const { mode } = useAuth();
  const generator = useTokenGenerator('ics', 'Calendario');
  const [openError, setOpenError] = useState<string | null>(null);
  const tokens = useTokens();
  // Revoked below: the URL no longer works, so it is not offered any more.
  const revoked = Boolean(generator.created && tokens.data?.find((t) => t.id === generator.created?.token.id)?.revokedAt);
  const webcal = generator.created && !revoked ? toWebcalUrl(generator.created.url) : null;

  const addToCalendar = async (url: string) => {
    setOpenError(null);
    try {
      await Linking.openURL(url);
    } catch (err) {
      logger.warn('open webcal failed', err);
      setOpenError('No se pudo abrir Calendario. Copia la URL y añádela en Ajustes → Calendario → Cuentas → Añadir calendario suscrito.');
    }
  };

  return (
    <Screen inSheet>
      <Stack.Screen options={{ title: 'Suscripción' }} />
      {mode === 'demo' ? (
        <DemoBanner message="En la demo la URL es de ejemplo y no funciona." />
      ) : null}
      <StepCard number={1} title="Genera el enlace" done={Boolean(webcal)}>
        {webcal ? (
          <SecretUrlBox
            label="URL de suscripción"
            url={webcal}
            warning="Quien tenga esta URL ve tus entrenos. Solo la verás ahora; si la compartes, revócala abajo.">
            <Button label="Añadir a Calendario" variant="secondary" onPress={() => void addToCalendar(webcal)} />
          </SecretUrlBox>
        ) : (
          <Button
            label="Generar enlace"
            size="lg"
            fullWidth
            loading={generator.generating}
            disabled={generator.limitReached}
            onPress={() => void generator.generate()}
          />
        )}
        {generator.limitReached && !webcal ? (
          <Text variant="caption" color="textMuted">
            Ya tienes {MAX_ACTIVE_TOKENS} enlaces activos: revoca uno para crear otro.
          </Text>
        ) : null}
        {generator.error ? <ErrorNotice message={generator.error} /> : null}
        {openError ? <ErrorNotice message={openError} /> : null}
      </StepCard>
      <StepCard number={2} title="Suscríbete">
        <Text variant="callout" color="textMuted">
          Pulsa «Añadir a Calendario» y confirma «Suscribirse». Es de solo lectura.
        </Text>
      </StepCard>
      <Section title="Enlaces activos">
        <TokenList
          scope="ics"
          emptyText="Sin enlaces."
          revokeMessage="El calendario suscrito dejará de actualizarse. Bórralo también en el iPhone."
        />
      </Section>
    </Screen>
  );
}
