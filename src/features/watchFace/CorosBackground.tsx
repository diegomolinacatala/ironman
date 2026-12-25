import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { useRef, useState } from 'react';
import { PixelRatio, Platform, StyleSheet, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';

import { formatDayMedium } from '@/domain/dates';
import { nextRace } from '@/domain/periodization';
import type { ISODate, Race, Sport } from '@/domain/types';
import { raceLabel } from '@/domain/watchFace';
import { logger } from '@/lib/logger';
import { Button, ErrorNotice, fonts, space } from '@/ui';

import { FaceRing } from './FaceRing';
import { MAIN, SOFT, SPORTS } from './faceColors';
import { shorter } from './watchFaceModel';
import { fit } from './WatchFacePreview';

const FILE = 'roadto-esfera.png';
/** Side of the drawing, and of the saved image in pixels: above any COROS screen. */
const SIDE = 800;
const RING = 18;
const DISCIPLINES: Sport[] = ['swim', 'bike', 'run'];

const LABEL_Y = 0.83;

/** Cuts the name of the race, never its date. */
function fitLabel(name: string, date: string): { text: string; size: number } {
  for (let short = name; short; short = shorter(short, false)) {
    const line = fit(short + date, [0.068, 0.054], LABEL_Y, false, RING / SIDE);
    if (line.text === short + date) return line;
  }
  return fit(date.slice(3), [0.054], LABEL_Y, false, RING / SIDE);
}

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
  // «10 jun»: without the weekday, the name of the race has room.
  const date = race ? ` · ${formatDayMedium(race.date).split(' ').slice(1).join(' ')}` : '';
  const name = race ? raceLabel(race.name) : 'RoadTo';
  const line = fitLabel(name, date);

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
      <View accessible accessibilityRole="image" accessibilityLabel={`Fondo de RoadTo para COROS: ${name}${date}`} style={[styles.round, { width: size, height: size, borderRadius: size / 2 }]}>
        <Svg ref={svg} width={size} height={size} viewBox={`0 0 ${SIDE} ${SIDE}`}>
          <Rect width={SIDE} height={SIDE} fill="#000000" />
          <FaceRing size={SIDE} blocks={ring.map((sport, i) => ({ from: (i * 360) / ring.length, degrees: 360 / ring.length, width: RING, color: SPORTS[sport][0] }))} />
          <SvgText x={SIDE / 2} y={SIDE * (LABEL_Y + line.size * 0.35)} fontSize={line.size * SIDE} fontFamily={fonts.title} fill={race ? MAIN : SOFT} textAnchor="middle">
            {line.text}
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
