import { Linking, StyleSheet, View } from 'react-native';

import { needsSettings } from '@/features/talk/voiceModel';
import { Button, ErrorNotice, List, ListRow, space } from '@/ui';

export interface SourceChooserProps {
  error: string | null;
  onCamera: () => void;
  onLibrary: () => void;
  onDescribe: () => void;
}

/** Cámara / Fotos / Descríbela: where a cancelled or failed picker lands. */
export function SourceChooser({ error, onCamera, onLibrary, onDescribe }: SourceChooserProps) {
  return (
    <View style={styles.root}>
      {error ? <ErrorNotice message={error} /> : null}
      {error && needsSettings(error) ? (
        <Button label="Abrir Ajustes" variant="secondary" size="sm" icon="settings" onPress={() => void Linking.openSettings()} />
      ) : null}
      <List inset={54}>
        <ListRow icon="camera" title="Cámara" onPress={onCamera} />
        <ListRow icon="photo" title="Fotos" onPress={onLibrary} />
        <ListRow icon="edit" title="Descríbela" onPress={onDescribe} />
      </List>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
});
