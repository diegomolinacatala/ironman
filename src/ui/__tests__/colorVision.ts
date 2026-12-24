/**
 * How far apart two colours look, also for colour-blind eyes: Machado et al. 2009 (severity 1)
 * over linear sRGB, distance in OKLab × 100. Only the palette tests need it.
 */
export const VISIONS = ['normal', 'protan', 'deutan', 'tritan'] as const;
export type Vision = (typeof VISIONS)[number];

type Vec = readonly [number, number, number];
type Matrix = readonly [Vec, Vec, Vec];

const SIMULATION: Readonly<Record<Vision, Matrix>> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const TO_LMS: Matrix = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]];
const TO_LAB: Matrix = [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]];

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const apply = (m: Matrix, v: Vec): Vec => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
const map = (v: Vec, fn: (x: number) => number): Vec => [fn(v[0]), fn(v[1]), fn(v[2])];

function linearRgb(hex: string): Vec {
  const channel = (at: number): number => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [channel(1), channel(3), channel(5)];
}

function oklab(hex: string, vision: Vision): Vec {
  const seen = map(apply(SIMULATION[vision], linearRgb(hex)), (x) => Math.min(1, Math.max(0, x)));
  return apply(TO_LAB, map(apply(TO_LMS, seen), Math.cbrt));
}

/** OKLab distance × 100: under 8 two marks are easy to mix up. */
export function distance(a: string, b: string, vision: Vision = 'normal'): number {
  const p = oklab(a, vision);
  const q = oklab(b, vision);
  return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
