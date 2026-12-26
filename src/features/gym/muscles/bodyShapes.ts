/**
 * The anatomy chart of the muscle map, drawn by hand for RoadTo: the right half of a man's body as points around
 * each shape, in a 176 × 420 box with the middle of the body at x = 0. The left half is its mirror image and the
 * woman's body is the same drawing over other proportions (`WOMAN`), with the shapes that differ of her own.
 */
import type { Figure, Muscle } from '@/domain/gym/types';

export const HALF_WIDTH = 88;
export const HEIGHT = 420;
export type Side = 'front' | 'back';

/** «x y, x y*, …»: a smooth curve through the points; `*` is a corner. */
type Points = string;
type Shapes = Partial<Record<Muscle, readonly Points[]>>;

const HEAD: Points = '0 6, 8.4 7.2, 15.2 12.8, 17.9 21.5, 17.8 30, 17 38, 15 45.4, 10.4 52.4, 5 56.4, 0 57';
const EAR: Points = '17 27.5, 19.4 25.6, 20.8 28, 20 33.5, 18 37.6, 16.4 37';

const TRUNK: Points =
  '0 46, 11.8 46*, 11.4 56, 12.6 64, 19 70.2, 30 75, 42 78.6, 51 82.8, 56.6 91, 58.8 102.6, 59.4 115, 61.6 127, 63.8 138, 65.4 148, ' +
  '69.8 157, 74.4 169, 76.8 183, 78 196, 78.6 205';
const HAND: Points =
  '80.6 210.6, 83.8 217, 85.6 225, 86 233, 84.8 240, 82.4 245, 79.4 245.8, 77.2 242, 76.2 235, 75.2 227.4*, 74.8 232, 72.6 234, 70.2 231.4, 69.4 224, 69.8 216, 71.2 210, 71.6 205';
const ARM_INSIDE: Points =
  '69.4 196, 64.4 184, 58.8 171.6, 55 161, 53 152, 50 141.6, 46.4 130, 43.4 120, 41.6 112*, 41.2 121, 38.8 134, 34.6 148, 31.4 160, 31 169, 32.8 180, 35.8 192';
const LEG_OUTSIDE: Points = '39 208, 41.4 224, 41 242, 38 260, 33.8 277, 31 291, 30.2 301, 31.6 311, 34.4 323, 35 335, 33 350, 29 366, 25.6 381, 25.2 391';
const FOOT: Record<Side, Points> = {
  front: '25.8 397.6, 29.6 403, 33.4 408, 34 411.6, 31.6 413.6, 28.4 414.6, 24.8 415.4, 21 416.2, 17 416.4, 14.6 413.6, 14.6 407, 15.6 400',
  back: '26.4 398, 31.6 404, 32.6 408, 28 409.4, 22.4 411.8, 17 411, 14.8 405.4, 15.4 399',
};
const LEG_INSIDE: Points = '15.8 392, 15.4 382, 12.8 367, 9.2 351, 7.8 336, 8.8 321, 12 309, 12.6 300, 10.2 287, 7 270, 3.8 250, 1.8 231, 0.8 213*, 0 211';

const FRONT: Shapes = {
  neck: ['10.6 54*, 10.4 62, 7 71, 2 78.4*, 2.6 72, 6.6 63'],
  traps: ['12.4 66.4*, 19 72, 28.6 76, 38 78.8*, 27 79.2, 15 77.4, 8.8 75.4*'],
  chest: ['1.4 85*, 11 82, 23 81.6, 34 84*, 39.4 92.6, 43.2 103, 41.2 109.4, 35 115.6, 25 119.2, 12 118.8, 4 115.8, 1.4 112*, 1 100'],
  shoulders: [
    '37 81.4*, 45 83, 48.8 88, 51 97, 52.6 108, 54 120*, 48 111.6, 44 101, 40.2 90.4',
    '47.4 83*, 53 88.2, 56.4 97, 57.6 107, 56 119.4*, 54.2 108, 53 97, 50.8 88.6',
  ],
  biceps: ['44.6 111*, 49 116, 54.4 123.4, 58.6 132, 61 142.6, 60.6 151.4*, 56.2 149, 52 139.6, 48.2 129, 45.2 119'],
  triceps: ['57.2 119.4*, 59.8 127, 62.2 136.6, 63.2 145*, 60.4 135, 57.6 126.6'],
  forearms: [
    '64 148*, 68.6 157, 73.2 169.4, 75.6 183, 76.6 199.4*, 72.6 190, 68.4 178, 64.4 165.6, 62.4 156',
    '54.4 154.6*, 60 159.4, 64.4 170, 68.8 182.6, 73 199.4*, 66.2 186, 60.3 172, 56.2 162',
  ],
  abs: [
    '1 121.4*, 8 121.8, 14.8 123.4*, 15.6 130, 14.8 135*, 8 134, 1 134.8*',
    '1 137.2*, 8 136.4, 14.8 137.4*, 15.8 143.6, 15 149*, 8 148.4, 1 149*',
    '1 151.4*, 8 150.8, 15 151.4*, 15.6 158, 14.8 164.6*, 8 164.4, 1 165*',
    '1 167.4*, 8 166.8, 14.8 167*, 14.4 180, 10.6 193, 4.6 204.4, 1 207*',
  ],
  obliques: [
    '40.2 114.8*, 40.4 120.8*, 36.4 124, 30.4 125.4*, 32 121.4, 35.8 118.2',
    '39.8 123.4*, 38.4 130.6*, 33.6 133.4, 26.6 134*, 28.4 129.6, 33.8 126.8',
    '37.8 133.4*, 35.6 140.8*, 30.8 143, 24.6 142.6*, 26.4 138.6, 31.4 136.6',
    '17.4 123.8*, 24 123.8, 29 121.6*, 27.6 127, 24.2 132.6*, 24.6 137, 21.8 142.6*, 27 145.8, 34.6 144.2*, 32 152, 29.6 160, 29.2 169, 30.8 178*, 25 183.6, 17 187.6*, 17.8 170, 18.2 145',
  ],
  hip_flexors: ['31.6 182*, 33.8 191, 28.6 199.4, 21 207.6, 13.6 217.4*, 8.4 212, 4.8 209*, 11 200.6, 17.6 191, 25.6 186.6'],
  adductors: ['2.4 212.4*, 9.6 216.4, 14 224, 16.4 236, 14.8 250, 12 264, 10.4 279*, 7.8 266, 5 250, 3.2 234, 2.2 222'],
  quads: [
    '27 204.4*, 32 213, 33.8 229, 32 250, 27.4 269, 22.6 284*, 18.6 271, 17.6 252, 17.4 234, 19.4 217',
    '35.8 197*, 38.6 210, 40 226, 39.2 243, 36 261, 31.8 276, 27.4 286*, 26.6 280, 31.2 263, 34.8 244, 35.8 225, 33.4 210',
    '15.4 253*, 16.6 268, 19.4 280, 20.6 289.4, 16.4 292.4, 12.8 288.6, 12.2 278, 13.4 265',
  ],
  calves: [
    '12.6 312*, 16.6 321, 17.6 335, 16 350, 14.6 367*, 11 351, 9.2 336, 9.8 323',
    '20.6 311*, 26 318, 28 332, 26.4 350, 22.8 367, 20.4 384*, 19.4 366, 19.8 348, 19.8 329',
    '29 308*, 32.6 318, 33.8 331, 32.2 346, 28 362, 24 381*, 26 364, 29 347, 30 331, 28.6 318',
  ],
};

const BACK: Shapes = {
  neck: ['1 45.6*, 6 45.6, 10.8 48.6*, 10.4 56, 11 62.4*, 5.8 59.4, 1 58.4*'],
  traps: ['1 61*, 6.4 62, 11.6 66.8, 19 72, 29.6 76.4, 41 80*, 33 86, 24.4 92, 18.6 101, 14 114, 8 129, 1 143*'],
  shoulders: ['43.4 80.8*, 50.8 84.4, 55.8 92, 57.6 104, 56.8 118*, 52 109.4, 45.4 101, 35.6 93.4*, 33.8 88.6, 37.6 84'],
  upper_back: ['31 90.4*, 34 95.6, 43 103, 46 109.4*, 38 107.4, 29 108.4, 20.2 111.4*, 19.8 103, 24 95.6', '18.6 114.4*, 28.6 111, 37 110, 42.4 111.4*, 39.4 115.6, 32.6 117.4, 24.4 119.6, 16.8 119.4*'],
  lats: ['15.8 121.8*, 24.4 122, 33 119.8, 39.8 118.8*, 38.8 126.6, 35.8 137, 31.4 149, 24 161, 17 170*, 12.6 158, 9 144.4*, 12 132.6'],
  triceps: [
    '46.4 113*, 51.2 111.8, 55 120, 57 131, 58 143, 57.6 150*, 53.4 144, 49.4 133, 46.2 122',
    '57.6 120.4*, 60 128, 62.4 138, 63 146.4*, 60.2 149, 59.8 140, 58.6 130',
  ],
  forearms: [
    '64 150*, 68.4 158.6, 72.8 170.6, 75.2 184, 76 198*, 72.2 189, 68.2 177, 64.4 164.6, 62.4 156',
    '55.2 154.6*, 60.4 158.4, 63.8 168.6, 68 181.6, 72 197*, 66.4 185.4, 60.4 171.6, 56.4 162',
  ],
  lower_back: ['1 146.4*, 6.8 144.4*, 10.4 158, 15.4 172.4*, 13.4 180, 8.4 184.6, 1 191*'],
  obliques: ['32.2 151.6*, 30 161, 29.8 170, 31.4 178*, 24.6 177.2, 17.8 172.4*, 25.6 162'],
  glutes: [
    '17.2 175.4*, 25 179.4, 30.8 180.6, 34 192, 36.2 204*, 29.8 194.6, 21.6 187, 13 183.6*',
    '1.4 193.6*, 10.6 186.4, 20.4 189.4, 30 197.6, 37 208.4, 36.6 217.4, 29.8 223, 18 225.6, 7 224.4, 2.6 218.6, 1.8 210',
  ],
  quads: ['39.2 214*, 40.4 226, 39.8 243, 36.8 259, 32.6 274*, 35 256, 37.2 238, 37.2 222.4'],
  adductors: ['2.6 224*, 5.8 226.6, 7.4 238, 9 254, 10.8 271*, 6.8 256, 4.2 240'],
  hamstrings: [
    '8 227.6*, 15 228.4, 19.6 229.6*, 19.8 244, 19 262, 17 280, 14.4 300*, 12 285, 11.8 268, 9.6 248',
    '21.8 229*, 29 227.2, 35.4 224*, 35.6 238, 33.4 256, 30.4 274, 28.4 299*, 25.2 283, 22.6 268, 21.8 248',
  ],
  calves: [
    '14.2 304.6*, 19 306.4, 20.8 317, 20.8 333, 18.4 347, 13.4 351, 10.2 342, 9.4 330, 11.4 316',
    '22.8 306.4*, 27.8 304.4*, 30.8 314, 33.2 326, 32.2 340, 27.8 347.6, 23.6 343, 22.6 330, 22.6 317',
    '12.2 353.6*, 18.6 351, 21.4 346.6*, 27.4 350.6, 31 349*, 27.6 364, 24.2 378, 22.6 391, 19 391, 17.4 378, 14.4 365',
  ],
};

const WOMAN_CHEST: readonly Points[] = ['1.6 87*, 10 82.6, 22 82, 33 85*, 38.8 93.4, 42.8 102, 41 109.4, 35 115, 26.6 118.8, 16.8 119.6, 7.8 116.6, 2.4 109*, 1.2 98'];

/** Neutral relief that belongs to no muscle, so that the joints do not look empty. */
const FINGERS: readonly Points[] = ['78.8 244*, 78.6 236, 78 228*, 79.4 236', '81.4 245*, 81.4 236, 80.2 227.4*, 82.2 236', '84 241.4*, 83.8 234, 82.4 227*, 84.6 234'];
const TOES: readonly Points[] = ['21 415*, 21.2 409.6, 20.4 405*, 22.2 409.6', '25 414.6*, 24.8 409.4, 23.4 405*, 26 409.4', '28.4 414*, 27.8 409.2, 26 405*, 28.8 409', '31.4 413*, 30.6 409, 28.6 405.4*, 31.6 408.8'];
const RELIEF: Record<Side, readonly Points[]> = {
  front: [...FINGERS, '21.8 294, 25.6 295.4, 26.4 300.4, 24.2 305.8, 20.8 307.6, 17.8 305, 17 300, 18.4 295.6', ...TOES],
  back: FINGERS,
};

/**
 * The woman's proportions: at each height, where the edge of the trunk or leg, the inside and the outside of the arm
 * of the man's drawing go. In between, everything moves in proportion.
 */
const WOMAN: readonly { y: number; from: readonly number[]; to: readonly number[] }[] = [
  { y: 6, from: [17.9], to: [16.6] },
  { y: 46, from: [15], to: [12.8] },
  { y: 60, from: [12], to: [8.8] },
  { y: 78, from: [42], to: [34.6] },
  { y: 90, from: [40, 56], to: [34, 45] },
  { y: 104, from: [41, 42, 58.8], to: [35, 35.6, 48] },
  { y: 118, from: [41.4, 42.8, 59.8], to: [34.4, 36.4, 49.4] },
  { y: 134, from: [38.8, 47.6, 63], to: [31, 41.6, 53.2] },
  { y: 152, from: [33.4, 53, 67], to: [27.4, 47.4, 57.8] },
  { y: 164, from: [31, 56, 72.4], to: [26.8, 51, 62.8] },
  { y: 180, from: [32.8, 62.6, 76.2], to: [32, 57, 67] },
  { y: 194, from: [36.2, 68.4, 77.8], to: [38, 62.4, 69.8] },
  { y: 206, from: [38.8, 71.4, 78.8], to: [41, 65.4, 71.6] },
  { y: 224, from: [41.4, 69.8, 85.2], to: [41.6, 64.6, 77] },
  { y: 260, from: [38], to: [36.8] },
  { y: 296, from: [30.6], to: [28.8] },
  { y: 334, from: [35], to: [31.4] },
  { y: 384, from: [25.6], to: [23.2] },
  { y: 420, from: [34], to: [30.6] },
];

type Point = { x: number; y: number; corner: boolean };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where `x` goes at one row of `WOMAN`. Beyond the last edge it keeps its proportion. */
function across({ from, to }: (typeof WOMAN)[number], x: number): number {
  const i = from.findIndex((edge) => x <= edge);
  if (i <= 0) return i === 0 ? (x * to[0]!) / from[0]! : (x * to.at(-1)!) / from.at(-1)!;
  return mix(to[i - 1]!, to[i]!, (x - from[i - 1]!) / (from[i]! - from[i - 1]!));
}

function reshape(p: Point): Point {
  const next = WOMAN.findIndex((row) => p.y <= row.y);
  if (next <= 0) return { ...p, x: across(next === 0 ? WOMAN[0]! : WOMAN.at(-1)!, p.x) };
  const [a, b] = [WOMAN[next - 1]!, WOMAN[next]!];
  return { ...p, x: mix(across(a, p.x), across(b, p.x), (p.y - a.y) / (b.y - a.y)) };
}

function parse(points: Points, figure: Figure): Point[] {
  const list = points.split(',').map((text) => {
    const [x, y] = text.replace('*', '').trim().split(' ').map(Number);
    return { x: x!, y: y!, corner: text.includes('*') };
  });
  return figure === 'woman' ? list.map(reshape) : list;
}

/** Closed curve through the points: each handle is a third of its stretch, so uneven points never make it loop. */
function curve(points: readonly Point[]): string {
  const n = points.length;
  const handle = (i: number, towards: 1 | -1) => {
    const p = points[i]!;
    const next = points[(i + 1) % n]!;
    const previous = points[(i + n - 1) % n]!;
    const other = towards === 1 ? next : previous;
    const [dx, dy] = p.corner ? [other.x - p.x, other.y - p.y] : [(next.x - previous.x) * towards, (next.y - previous.y) * towards];
    const reach = Math.hypot(other.x - p.x, other.y - p.y) / 3 / (Math.hypot(dx, dy) || 1);
    return `${(p.x + dx * reach).toFixed(1)} ${(p.y + dy * reach).toFixed(1)}`;
  };
  const to = points.map((_, i) => {
    const j = (i + 1) % n;
    return `C${handle(i, 1)} ${handle(j, -1)} ${points[j]!.x.toFixed(1)} ${points[j]!.y.toFixed(1)}`;
  });
  return `M${points[0]!.x.toFixed(1)} ${points[0]!.y.toFixed(1)}${to.join('')}Z`;
}

const flip = (points: readonly Point[]) => points.map((p) => ({ ...p, x: -p.x })).reverse();

/** A shape of one half and its mirror image. */
const pair = (points: Points, figure: Figure) => {
  const half = parse(points, figure);
  return curve(half) + curve(flip(half));
};

/** A shape that crosses the middle: it starts and ends at x = 0. */
const whole = (points: Points, figure: Figure) => {
  const half = parse(points, figure);
  return curve([...half, ...flip(half).slice(1, -1)]);
};

interface BodyDrawing {
  /** Silhouette, one path for each part. */
  body: readonly string[];
  relief: string;
  /** One path for each muscle, both sides together. */
  muscles: readonly (readonly [Muscle, string])[];
}

function draw(figure: Figure, side: Side): BodyDrawing {
  const shapes = side === 'back' ? BACK : figure === 'woman' ? { ...FRONT, chest: WOMAN_CHEST } : FRONT;
  return {
    body: [
      whole([TRUNK, HAND, ARM_INSIDE, LEG_OUTSIDE, FOOT[side], LEG_INSIDE].join(', '), figure),
      pair(EAR, figure),
      whole(HEAD, figure),
    ],
    relief: RELIEF[side].map((p) => pair(p, figure)).join(''),
    muscles: (Object.entries(shapes) as [Muscle, readonly Points[]][]).map(([muscle, list]) => [muscle, list.map((p) => pair(p, figure)).join('')]),
  };
}

export const BODY: Record<Figure, Record<Side, BodyDrawing>> = {
  man: { front: draw('man', 'front'), back: draw('man', 'back') },
  woman: { front: draw('woman', 'front'), back: draw('woman', 'back') },
};
