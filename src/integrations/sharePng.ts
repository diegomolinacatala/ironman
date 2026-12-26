import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/** Opens the share sheet with a PNG (base64, no prefix); on web it downloads it. */
export async function sharePng(base64: string, name: string): Promise<void> {
  if (Platform.OS === 'web') {
    const link = document.createElement('a');
    link.href = `data:image/png;base64,${base64}`;
    link.download = name;
    link.click();
    return;
  }
  const file = new File(Paths.cache, name);
  await file.write(base64.replace(/\s/g, ''), { encoding: 'base64' });
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
  } finally {
    if (file.exists) file.delete();
  }
}
