import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, ErrorNotice, Text, TextField, space, useTheme } from '@/ui';

import { NumberedSteps, StatusLine, type GuideItem } from '../GuideParts';
import type { GarminConnect } from './useGarminConnect';

export const GARMIN_GUIDE: readonly GuideItem[] = [
  { text: 'Inicia sesión en Garmin Connect' },
  { text: 'Pulsa «Crear clave» y elige 1 año' },
  { text: 'Pulsa «Copiar» y vuelve aquí' },
];

/** Only on iOS 16+: pastes without the "Allow paste?" prompt. */
const NATIVE_PASTE = Platform.OS === 'ios' && Clipboard.isPasteButtonAvailable;
const PASTE_HEIGHT = 56;

export function GarminGuide() {
  return (
    <View style={styles.wrap}>
      <NumberedSteps items={GARMIN_GUIDE} />
      <StatusLine icon="lock" text="Conexión oficial de Garmin. Solo leemos tus datos; la clave se guarda cifrada." />
    </View>
  );
}

/** The one big paste action: the native iOS paste control, or a "Pegar clave" button. */
export function GarminPasteControl({ garmin }: { garmin: GarminConnect }) {
  const { colors } = useTheme();
  if (NATIVE_PASTE) {
    return (
      <Clipboard.ClipboardPasteButton
        accessibilityLabel="Pegar la clave de Garmin"
        acceptedContentTypes={['plain-text']}
        displayMode="iconAndLabel"
        cornerStyle="capsule"
        backgroundColor={colors.accent}
        foregroundColor={colors.onAccent}
        style={styles.nativePaste}
        onPress={(data) => {
          if (data.type === 'text') void garmin.submit(data.text);
        }}
      />
    );
  }
  return <Button label="Pegar clave" icon="clipboard" size="lg" fullWidth onPress={() => void garmin.pasteFromClipboard()} />;
}

/** Paste phase body: what to do now, errors, and a manual fallback. */
export function GarminPastePanel({ garmin, showPasteControl = false }: { garmin: GarminConnect; showPasteControl?: boolean }) {
  const [manual, setManual] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text variant="body">{NATIVE_PASTE ? 'Pulsa «Pegar» con la clave copiada.' : 'Pulsa «Pegar clave» con la clave copiada.'}</Text>
      {showPasteControl ? <GarminPasteControl garmin={garmin} /> : null}
      {garmin.error ? <ErrorNotice message={garmin.error} /> : null}
      {manual ? (
        <View style={styles.wrap}>
          <TextField
            label="Clave de Garmin"
            value={garmin.keyText}
            onChangeText={garmin.setKeyText}
            placeholder="Pega aquí tu clave"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="none"
            returnKeyType="go"
            onSubmitEditing={() => void garmin.submit(garmin.keyText)}
          />
          <Button
            label="Conectar"
            icon="link"
            variant="secondary"
            fullWidth
            disabled={!garmin.keyText.trim()}
            onPress={() => void garmin.submit(garmin.keyText)}
          />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setManual(true)} hitSlop={8} style={styles.link}>
          <Text variant="callout" color="accentInk">
            ¿No se pega? Escríbela a mano
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  nativePaste: { height: PASTE_HEIGHT, width: '100%' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
