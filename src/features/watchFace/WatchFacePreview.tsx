import { View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import { dayNumber, type WatchFacePlan, type WatchFaceSession } from '@/domain/watchFace';
import { fonts } from '@/ui';

import { DONE, MAIN, SOFT, SPORTS, TRACK } from './faceColors';
import { FaceRing, type RingBlock } from './FaceRing';
import { faceFoot, faceLines, sessionsOn, shorter, type FaceTone } from './watchFaceModel';

/** Sizes and places as fractions of the screen, as in garmin/face/source/FaceView.mc: change both. */
const SMALL = 0.065;
const MEDIUM = 0.082;
const LARGE = 0.1;
const LINE_SIZES = [[MEDIUM, SMALL], [LARGE, MEDIUM, SMALL], [SMALL]];

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const toneColor = (tone: FaceTone): string => (tone === 'main' ? MAIN : tone === 'soft' ? SOFT : tone === 'done' ? DONE : SPORTS[tone][0]);

/** shortcut: Barlow's average widths, SVG has no measure before drawing; measure if a text ever touches the ring. */
function widthOf(text: string, size: number): number {
  return [...text].reduce((sum, c) => sum + (/[ .,:'·ijlI1|]/.test(c) ? 0.28 : /[mwMW]/.test(c) ? 0.82 : 0.56), 0) * size;
}

export function fit(text: string, sizes: readonly number[], y: number, byParts: boolean, ring = 1 / 22): { text: string; size: number } {
  const inner = 0.5 - ring - 1 / 66;
  const room = (size: number) => 2 * Math.sqrt(Math.max(0, inner ** 2 - (Math.abs(y - 0.5) + (size * 1.24) / 3) ** 2));
  const size = sizes.find((s) => widthOf(text, s) <= room(s)) ?? sizes[sizes.length - 1] ?? SMALL;
  let short = text;
  while (short && widthOf(short, size) > room(size)) short = shorter(short, byParts);
  return { text: short, size };
}

function ringBlocks(sessions: readonly WatchFaceSession[], size: number): RingBlock[] {
  const blocks: RingBlock[] = [];
  let from = 0;
  for (const s of sessions) {
    for (const value of s.ring) {
      const degrees = value % 1000;
      blocks.push({ from, degrees, width: (size / 22) * (0.3 + (0.7 * Math.floor(value / 1000)) / 6), color: SPORTS[s.sport][s.done ? 1 : 0] });
      from += degrees;
    }
  }
  return blocks;
}

/** The face as an AMOLED Garmin draws it at `now`, with the athlete's own plan. */
export function WatchFacePreview({ plan, now, size }: { plan: WatchFacePlan; now: Date; size: number }) {
  const day = dayNumber(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const lines = faceLines(plan, day, now.getHours() * 60 + now.getMinutes());
  const foot = faceFoot(plan, day);
  const sessions = sessionsOn(plan, day) ?? [];
  const blocks = ringBlocks(sessions, size);
  const progress = sessions.length > 0 ? `sesiones hechas: ${sessions.filter((s) => s.done).length} de ${sessions.length}` : '';

  const text = (key: string, value: string, y: number, em: number, color: string, fontFamily: string = fonts.title) => (
    // Barlow's capitals are 0.7 em tall: half of that under the middle of the line.
    <SvgText key={key} x={size / 2} y={(y + em * 0.35) * size} fontSize={em * size} fontFamily={fontFamily} fill={color} textAnchor="middle">
      {value}
    </SvgText>
  );

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Esfera de RoadTo: ${[time, ...lines.map((l) => l[0]), foot, progress].filter(Boolean).join(', ')}`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="#000000" />
        {blocks.length > 0 ? <FaceRing size={size} blocks={blocks} /> : <Circle cx={size / 2} cy={size / 2} r={size / 2 - 2} stroke={TRACK} strokeWidth={size / 100} fill="none" />}
        {text('date', `${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]}`, 0.14, SMALL, SOFT)}
        {text('time', time, 0.305, 0.27, MAIN)}
        {lines.map(([value, tone], i) => {
          const y = 0.48 + 0.108 * i;
          const line = fit(value, (i === 1 && tone !== 'main' ? LINE_SIZES[0] : LINE_SIZES[i]) ?? [SMALL], y, true);
          return text(`line${i}`, line.text, y, line.size, toneColor(tone));
        })}
        {lines[0][1] === 'done' ? <Check size={size} x={0.5 - widthOf(lines[0][0], MEDIUM) / 2 - 0.05} y={0.48} /> : null}
        {text('foot', fit(foot, [SMALL], 0.795, false).text, 0.795, SMALL, SOFT)}
      </Svg>
    </View>
  );
}

function Check({ size, x, y }: { size: number; x: number; y: number }) {
  const r = 0.025;
  const points = [
    [x - r, y],
    [x - r / 3, y + (r * 2) / 3],
    [x + r, y - (r * 2) / 3],
  ].map((p) => p.map((v) => (v * size).toFixed(1)).join(' '));
  return <Path d={`M ${points.join(' L ')}`} stroke={DONE} strokeWidth={size / 100} fill="none" />;
}
