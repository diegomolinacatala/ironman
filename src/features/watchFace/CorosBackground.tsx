import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useRef, useState } from 'react';
import { PixelRatio, Platform, StyleSheet, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

import { formatDayMedium } from '@/domain/dates';
import { nextRace, raceShortName } from '@/domain/periodization';
import type { ISODate, Race, Sport } from '@/domain/types';
import { logger } from '@/lib/logger';
import { Button, ErrorNotice, fonts, space } from '@/ui';

import { FaceRing } from './FaceRing';
import { MAIN, SOFT, SPORTS } from './faceColors';

const FILE = 'roadto-esfera.png';
/** Side of the drawing, and of the saved image in pixels: above any COROS screen. */
const SIDE = 800;
const DISCIPLINES: Sport[] = ['swim', 'bike', 'run'];

async function save(base64: string): Promise<void> {
  if (Platform.OS === 'web') {
    const link = document.createElement('a');
    link.href = `data:image/png;base64,${base64}`;
    link.download = FILE;
    link.click();
    return;
  }
  const file = new File(Paths.cache, FILE);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  if (!(await isAvailableAsync())) throw new Error('sharing unavailable');
  await shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
}

/** The background for a COROS face: the watch draws the time and its data over the dark centre. Only what stays true. */
export function CorosBackground({ races, sports, today, size }: { races: readonly Race[]; sports: readonly Sport[]; today: ISODate; size: number }) {
  const svg = useRef<Svg>(null);
  const [failed, setFailed] = useState(false);
  const race = nextRace(races, today);
  const own = DISCIPLINES.filter((s) => sports.includes(s));
  const ring = own.length > 0 ? own : DISCIPLINES;
  const label = race ? `${raceShortName(race.name)} · ${formatDayMedium(race.date)}` : 'RoadTo';

  const onSave = () => {
    setFailed(false);
    // iOS multiplies by the pixels of its screen; the web does not.
    const side = Platform.OS === 'web' ? SIDE : SIDE / PixelRatio.get();
    svg.current?.toDataURL(
      (base64) => {
        save(base64).catch((error: unknown) => {
          logger.warn('watch face: could not save the background', error);
          setFailed(true);
        });
      },
      { width: side, height: side },
    );
  };

  return (
    <View style={styles.wrap}>
      <View accessible accessibilityRole="image" accessibilityLabel={`Fondo de RoadTo para COROS: ${label}`} style={[styles.round, { width: size, height: size, borderRadius: size / 2 }]}>
        <Svg ref={svg} width={size} height={size} viewBox={`0 0 ${SIDE} ${SIDE}`}>
          <Rect width={SIDE} height={SIDE} fill="#000000" />
          <FaceRing size={SIDE} blocks={ring.map((sport, i) => ({ from: (i * 360) / ring.length, degrees: 360 / ring.length, width: 18, color: SPORTS[sport][0] }))} />
          <SvgText x={SIDE / 2} y={SIDE * 0.9} fontSize={34} fontFamily={fonts.title} fill={race ? MAIN : SOFT} textAnchor="middle">
            {label}
          </SvgText>
        </Svg>
      </View>
      <Button label="Guardar imagen" onPress={onSave} />
      {failed ? <ErrorNotice message="No hemos podido guardar la imagen." onRetry={onSave} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.lg },
  round: { overflow: 'hidden' },
});
