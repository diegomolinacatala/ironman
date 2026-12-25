import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, ErrorNotice, Icon, Loading, Text, iconSize, radius, space, useTheme } from '@/ui';

import { formatRelativeTime } from '../../settings/format';
import { NumberedSteps, StatusLine, SuccessHero, type GuideItem } from '../GuideParts';
import type { ClaudeConnect } from './useClaudeConnect';

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

export const CLAUDE_GUIDE: readonly GuideItem[] = [
  { text: 'Abre Claude e inicia sesión' },
  { text: 'Conectores, «Añadir conector personalizado»' },
  { text: 'Nombre «RoadTo» y pega la URL', detail: 'Ya está copiada.' },
  { text: 'En un chat, pulsa «+» y activa RoadTo' },
];

/** Personal link (copied when fresh), the steps in claude.ai and the live verification status. */
export function ClaudeConnectPanel({ claude, isDemo }: { claude: ClaudeConnect; isDemo: boolean }) {
  const { colors } = useTheme();
  if (claude.checking || (claude.creating && !claude.created)) return <Loading label="Preparando tu enlace" />;
  if (!claude.created && !claude.pending) {
    return claude.error ? (
      <ErrorNotice message={claude.error} onRetry={() => void claude.create()} />
    ) : (
      <View style={styles.wrapLg}>
        <Text variant="callout" color="textMuted">
          Claude, de Anthropic, podrá leer tu plan, entrenos, sueño, pulso, comidas, lesiones, horas ocupadas, lo que cuentas en «Sobre ti», tu chat
          con el coach y la semana que tus amigos comparten contigo. Puede proponerte cambios y, si se lo pides, hacerlos, apuntar lo que haces y enviar
          quedadas. Lo desconectas aquí cuando quieras.
        </Text>
        <Button label="Crear mi enlace" icon="link" size="lg" fullWidth onPress={() => void claude.create()} />
      </View>
    );
  }
  return (
    <View style={styles.wrapLg}>
      {claude.created ? <LinkBox claude={claude} /> : <PendingLinkBox claude={claude} />}
      <NumberedSteps items={CLAUDE_GUIDE} />
      <Button label="Abrir Claude" icon="externalLink" size="lg" fullWidth onPress={() => void claude.open()} />
      <StatusLine
        icon="clock"
        busy
        text={isDemo ? 'Demo: simulamos la conexión en unos segundos.' : 'Esperando a Claude'}
      />
      {claude.error ? <ErrorNotice message={claude.error} /> : null}
      {claude.created ? (
        <Pressable accessibilityRole="button" onPress={() => void claude.share()} hitSlop={8} style={styles.link}>
          <Icon name="share" size={16} color={colors.accentInk} />
          <Text variant="callout" color="accentInk">
            Enviarme el enlace
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The personal link sits on a soft brand panel (accentSoft): it is the thing to act on in this step. */
function LinkBox({ claude }: { claude: ClaudeConnect }) {
  const { colors } = useTheme();
  const url = claude.created?.url ?? '';
  return (
    <View style={[styles.linkBox, { backgroundColor: colors.accentSoft }]}>
      <View style={styles.linkHead}>
        <Icon
          name={claude.copied ? 'checkCircle' : 'link'}
          size={iconSize.md}
          color={claude.copied ? colors.success : colors.onAccentSoft}
        />
        <Text variant="bodyStrong" color="onAccentSoft" style={styles.flex} accessibilityLiveRegion="polite">
          {claude.copied ? 'Enlace copiado' : 'Tu enlace'}
        </Text>
      </View>
      <Text selectable numberOfLines={2} style={[styles.mono, { color: colors.accentInk, fontFamily: MONO }]} accessibilityLabel={`Tu enlace: ${url}`}>
        {url}
      </Text>
      <View style={styles.linkActions}>
        <Button label={claude.copied ? 'Copiado' : 'Copiar otra vez'} icon={claude.copied ? 'check' : 'copy'} size="sm" variant="secondary" onPress={() => void claude.copy()} />
      </View>
      <Text variant="caption" color="textMuted">
        Es como una contraseña: no la compartas.
      </Text>
    </View>
  );
}

/** A link created earlier and not used yet: its URL is shown only once, so offer a fresh one. */
function PendingLinkBox({ claude }: { claude: ClaudeConnect }) {
  const { colors } = useTheme();
  const createdAt = claude.pending?.createdAt ?? null;
  return (
    <View style={[styles.linkBox, { backgroundColor: colors.accentSoft }]}>
      <View style={styles.linkHead}>
        <Icon name="link" size={iconSize.md} color={colors.onAccentSoft} />
        <Text variant="bodyStrong" color="onAccentSoft" style={styles.flex}>
          {`Enlace sin estrenar${createdAt ? `, creado ${formatRelativeTime(createdAt)}` : ''}`}
        </Text>
      </View>
      <Text variant="callout" color="textMuted">
        Solo se enseña una vez. Si no lo pegaste, crea uno nuevo.
      </Text>
      <View style={styles.linkActions}>
        <Button label="Crear enlace nuevo" icon="link" size="sm" variant="secondary" loading={claude.creating} onPress={() => void claude.create()} />
      </View>
    </View>
  );
}

/** (c) Verified: Claude has called our endpoint with the link. */
export function ClaudeConnected({ lastUsedAt }: { lastUsedAt: string | null }) {
  return (
    <SuccessHero
      title="Claude conectado"
      message={lastUsedAt ? `Último uso ${formatRelativeTime(lastUsedAt)}` : undefined}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  wrapLg: { gap: space.lg },
  flex: { flex: 1 },
  linkBox: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  linkHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  linkActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  mono: { fontSize: 13, lineHeight: 19 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, alignSelf: 'flex-start' },
});
