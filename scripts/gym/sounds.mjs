/**
 * Makes the loops of the relaxing mode (docs/GYM.md §4) from nothing: `node scripts/gym/sounds.mjs [water|rain|music…]`.
 * Needs ffmpeg in the PATH. Everything is computed on a circle (tails wrap round, filters run one lap before
 * recording), so the end runs into the beginning. The encoder gets a few frames more on each side and they are cut
 * afterwards: otherwise it codes the edges against silence and the join clicks.
 */
import { Buffer } from 'node:buffer';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 32000;
const TARGET_LUFS = -23;
const FRAME = 1024;
/** Extra AAC frames on each side while encoding (2 s, so the encoder has settled before the loop starts). */
const LAP = 64;
const OUT = fileURLToPath(new URL('../../assets/sounds/', import.meta.url));
const TAU = 2 * Math.PI;

let seed = 1;
/** Same sound every time the script runs (mulberry32). */
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min, max) => min + (max - min) * random();

const loop = (seconds) => [new Float64Array(seconds * RATE), new Float64Array(seconds * RATE)];

/** Slow drift, -1..1, that repeats exactly once per loop. */
function drift(length, slowest, fastest) {
  const waves = Array.from({ length: 6 }, () => ({ cycles: Math.round(between(slowest, fastest)), phase: between(0, TAU) }));
  return (i) => waves.reduce((sum, { cycles, phase }) => sum + Math.sin((TAU * cycles * i) / length + phase), 0) / 3.5;
}

function noise(length) {
  return Float64Array.from({ length }, () => random() * 2 - 1);
}

/** RBJ biquad, one lap to settle and one to record. */
function filter(input, type, frequency, q = 0.707) {
  const w = (TAU * frequency) / RATE;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const [b0, b1, b2] =
    type === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : type === 'high' ? [(1 + cos) / 2, -1 - cos, (1 + cos) / 2] : [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const out = new Float64Array(input.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < input.length * 2; i += 1) {
    const x = input[i % input.length];
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    out[i % input.length] = y;
  }
  return out;
}

/** Adds `voice(t)` from `start` (s) for `seconds`, wrapping round the end; `pan` -1..1. */
function place([left, right], start, seconds, pan, voice) {
  const first = Math.floor(start * RATE);
  const l = Math.cos(((pan + 1) * Math.PI) / 4);
  const r = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < seconds * RATE; i += 1) {
    const value = voice(i / RATE);
    const at = (first + i) % left.length;
    left[at] += value * l;
    right[at] += value * r;
  }
}

/** One bubble closing in water (van den Doel 2005): a falling ring whose pitch rises a little. `mm` = its radius. */
function bubble(out, start, mm, level, pan) {
  const radius = mm / 1000;
  const pitch = 3 / radius;
  const damping = 0.13 / radius + 0.0072 * radius ** -1.5;
  const rise = between(0, 0.1) * damping;
  place(out, start, Math.min(0.25, 7 / damping), pan, (t) =>
    level * Math.min(1, t * 1500) * Math.sin(TAU * pitch * (1 + rise * t) * t) * Math.exp(-damping * t));
}

/** Eight crossed delays with a dull tail; the second lap already carries the tail of the first. */
function reverb([left, right], decaySeconds, tone) {
  const delays = [1123, 1327, 1559, 1801, 2053, 2269, 2477, 2711];
  const lines = delays.map((size) => new Float64Array(size));
  const gains = delays.map((size) => 10 ** ((-3 * size) / (decaySeconds * RATE)));
  const dull = new Float64Array(8);
  const out = [new Float64Array(left.length), new Float64Array(left.length)];
  for (let i = 0; i < left.length * 2; i += 1) {
    const at = i % left.length;
    let sum = 0;
    for (let k = 0; k < 8; k += 1) {
      dull[k] += tone * (lines[k][i % delays[k]] * gains[k] - dull[k]);
      sum += dull[k];
    }
    out[0][at] = dull[0] + dull[2] - dull[4] + dull[6];
    out[1][at] = dull[1] - dull[3] + dull[5] + dull[7];
    for (let k = 0; k < 8; k += 1) lines[k][i % delays[k]] = (k % 2 ? right[at] : left[at]) * 0.3 + dull[k] - sum / 4;
  }
  return out;
}

/** A stream: thousands of bubbles, more or fewer as the current changes, over a soft bed. */
function water() {
  const seconds = 72;
  const out = loop(seconds);
  const length = out[0].length;
  const flow = drift(length, 3, 22);
  for (let n = 0; n < seconds * 320; n += 1) {
    const start = between(0, seconds);
    if (random() > 0.62 + 0.38 * flow(start * RATE)) continue;
    const mm = 7.5 ** (random() ** 1.7);
    bubble(out, start, mm, 0.05 * mm ** 0.35 * random() ** 3, between(-0.75, 0.75));
  }
  const near = drift(length, 4, 30);
  const deep = drift(length, 2, 12);
  for (const side of out) {
    const source = noise(length);
    const body = filter(filter(source, 'band', 520, 0.6), 'low', 1400);
    const spray = filter(filter(source, 'high', 1500), 'low', 3200, 0.5);
    const low = filter(filter(source, 'low', 240), 'high', 70);
    for (let i = 0; i < length; i += 1) {
      side[i] += 0.075 * (1 + 0.35 * near(i)) * body[i] + 0.016 * (1 + 0.5 * flow(i)) * spray[i] + 0.09 * (1 + 0.4 * deep(i)) * low[i];
    }
  }
  return out.map((side) => filter(side, 'low', 6500));
}

/** Rain on leaves: a fine even fall, drops on the leaves near by and a little wind far away. */
function rain() {
  const seconds = 64;
  const out = loop(seconds);
  const length = out[0].length;
  const shower = drift(length, 2, 14);
  for (let n = 0; n < seconds * 420; n += 1) {
    const start = between(0, seconds);
    if (random() > 0.7 + 0.3 * shower(start * RATE)) continue;
    bubble(out, start, between(0.5, 1.4), 0.045 * random() ** 3, between(-0.9, 0.9));
  }
  for (let n = 0; n < seconds * 9; n += 1) {
    // A drop on a leaf: a short dull knock.
    const pitch = between(320, 1100);
    const fall = between(70, 170);
    const level = 0.07 * random() ** 2;
    place(out, between(0, seconds), 6 / fall, between(-0.8, 0.8), (t) => level * Math.min(1, t * 900) * Math.sin(TAU * pitch * t) * Math.exp(-fall * t));
  }
  const gust = drift(length, 2, 9);
  for (const side of out) {
    const source = noise(length);
    const fine = filter(filter(source, 'high', 700, 0.5), 'low', 3000, 0.5);
    const wind = filter(filter(source, 'low', 320), 'high', 60);
    for (let i = 0; i < length; i += 1) {
      side[i] += 0.026 * (1 + 0.28 * shower(i)) * fine[i] + 0.05 * (1 + 0.6 * gust(i)) * wind[i];
    }
  }
  return out.map((side) => filter(side, 'low', 7000));
}

const note = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Five wide chords of 16 s that melt into each other, and a few soft notes of the C pentatonic scale. */
function music() {
  const each = 16;
  const chords = [
    [48, 55, 62, 64],
    [45, 52, 60, 67],
    [41, 53, 57, 67],
    [40, 55, 60, 62],
    [43, 50, 57, 62],
  ];
  const seconds = each * chords.length;
  const dry = loop(seconds);
  const bells = loop(seconds);
  chords.forEach((chord, index) => {
    chord.forEach((midi, voice) => {
      for (const side of [-1, 1]) {
        // Two slightly out of tune copies, one per side: the slow beat between them is the movement.
        const pitch = note(midi) * (1 + side * 0.0011);
        const phase = between(0, TAU);
        const sway = between(0.05, 0.11);
        // The bass stays below the rest: a phone speaker cannot play it and it would only eat the volume.
        const level = [0.055, 0.075, 0.07, 0.055][voice];
        const length = each + 7;
        place(dry, index * each, length, side * 0.55, (t) => {
          const envelope = Math.sin((Math.PI / 2) * Math.min(1, t / 7)) ** 2 * Math.cos((Math.PI / 2) * Math.min(1, Math.max(0, (t - each + 1) / 8))) ** 2;
          const a = TAU * pitch * t + phase;
          const bright = 0.6 + 0.4 * Math.sin(TAU * sway * t + phase);
          return level * envelope * (Math.sin(a) + 0.32 * bright * Math.sin(2 * a) + 0.12 * bright * Math.sin(3 * a) + 0.04 * Math.sin(4 * a));
        });
      }
    });
  });
  const scale = [64, 67, 69, 72, 74, 76, 79];
  let step = 3;
  for (let at = 2.5; at < seconds - 1; at += between(1.8, 4.6)) {
    step = Math.max(0, Math.min(scale.length - 1, step + Math.round(between(-2.4, 2.4))));
    const pitch = note(scale[step]);
    const level = between(0.035, 0.075);
    place(bells, at, 6, between(-0.5, 0.5), (t) =>
      level * Math.min(1, t / 0.025) * (Math.sin(TAU * pitch * t) * Math.exp(-t * 0.95) + 0.22 * Math.sin(TAU * 2 * pitch * t) * Math.exp(-t * 2.2) + 0.05 * Math.sin(TAU * 3 * pitch * t) * Math.exp(-t * 5)));
  }
  const wet = reverb(dry.map((side, k) => side.map((value, i) => value * 0.5 + bells[k][i])), 4.5, 0.32);
  return dry.map((side, k) => filter(side.map((value, i) => value + 0.75 * bells[k][i] + 0.55 * wet[k][i]), 'low', 4200));
}

/** The loop with the end of the previous lap before it and the start of the next one after it. */
function wav([left, right]) {
  const peak = left.reduce((max, value, i) => Math.max(max, Math.abs(value), Math.abs(right[i])), 0);
  const lap = LAP * FRAME;
  const body = new Float32Array((left.length + 2 * lap) * 2);
  for (let i = 0; i < left.length + 2 * lap; i += 1) {
    const from = (i - lap + left.length) % left.length;
    body[2 * i] = (left[from] / peak) * 0.9;
    body[2 * i + 1] = (right[from] / peak) * 0.9;
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + body.byteLength, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 8, 28);
  head.writeUInt16LE(8, 32);
  head.writeUInt16LE(32, 34);
  head.write('data', 36);
  head.writeUInt32LE(body.byteLength, 40);
  return Buffer.concat([head, Buffer.from(body.buffer)]);
}

function loudness(file) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const found = [...stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1);
  if (!found) throw new Error(`no loudness for ${file}\n${stderr}`);
  return Number(found[1]);
}

const SOUNDS = { water: [water, '72k'], rain: [rain, '80k'], music: [music, '64k'] };
const wanted = process.argv.slice(2);
const folder = mkdtempSync(path.join(tmpdir(), 'roadto-sounds-'));
for (const [name, [make, bitrate]] of Object.entries(SOUNDS)) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  seed = name.length * 7919;
  const raw = path.join(folder, `${name}.wav`);
  const file = path.join(OUT, `${name}.m4a`);
  const lapped = path.join(folder, `${name}.m4a`);
  const sound = make();
  writeFileSync(raw, wav(sound));
  const gain = (TARGET_LUFS - loudness(raw)).toFixed(2);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', `volume=${gain}dB`, '-c:a', 'aac', '-aac_coder', 'fast', '-b:a', bitrate, lapped]);
  // Keeps one frame before the loop as the encoder delay every AAC file has (players skip it).
  const frame = FRAME / RATE;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String((LAP - 1) * frame), '-i', lapped, '-t', String(sound[0].length / RATE + frame), '-c', 'copy', '-avoid_negative_ts', 'disabled', '-output_ts_offset', String(-frame), '-movflags', '+faststart', '-map_metadata', '-1', file]);
  console.log(`${name}: ${Math.round(statSync(file).size / 1024)} KB, ${loudness(file)} LUFS`);
}
rmSync(folder, { recursive: true, force: true });
