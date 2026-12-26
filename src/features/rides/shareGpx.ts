import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

const MIME = 'application/gpx+xml';

/** «Ruta Orpesa» → «ruta-orpesa.gpx» */
export function gpxFileName(name: string): string {
  const slug = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'ruta'}.gpx`;
}

/** Hands the file to the phone's share sheet (Garmin Connect, COROS, Files, Mail…); on the web it is downloaded. */
export async function shareGpx(name: string, gpx: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([gpx], { type: MIME }));
    const link = document.createElement('a');
    link.href = url;
    link.download = gpxFileName(name);
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  const file = new File(Paths.cache, gpxFileName(name));
  file.create({ overwrite: true });
  file.write(gpx);
  await Sharing.shareAsync(file.uri, { mimeType: MIME, UTI: 'com.topografix.gpx' });
}
