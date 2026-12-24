/**
 * Minimal FIT reader for activity files (Garmin and COROS): the per-second `record`
 * messages, the laps, the lengths of a pool swim, the sets of the gym and the climb of
 * the session, and nothing else. Garmin's Personal API serves the original file inside a ZIP
 * (`/download-service/files/activity/{id}`, the same endpoint camino-703 uses);
 * `fitFromDownload` accepts that ZIP or a bare .fit.
 *
 * Written by hand (no npm dependency in `_shared`, which also runs under
 * `node --test`): file header, definition and data messages, compressed
 * timestamp headers and developer fields (skipped). Invalid values (0xFF…)
 * are dropped. Pure apart from the async inflate (DecompressionStream, in Deno
 * and Node).
 */
import type { ActivityFile, ActivitySample, LapMark, PoolLength, SetMark } from '../planning/domain/activityStreams.ts';

export type { ActivityFile, ActivitySample };

export class FitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FitError';
  }
}

/** Global message numbers of the FIT profile. */
const SESSION = 18;
const LAP = 19;
const RECORD = 20;
const LENGTH = 101;
const SET = 225;
/** Fields read from each message (sampleOf, lapOf, lengthOf, setOf and the totals of the session). */
const WANTED: Partial<Record<number, readonly number[]>> = {
  [SESSION]: [22, 23, 44],
  [LAP]: [2, 7, 8, 9],
  [RECORD]: [0, 1, 2, 3, 4, 5, 6, 7, 13, 53, 73, 78],
  [LENGTH]: [2, 3, 4, 5, 12],
  [SET]: [0, 3, 4, 5, 6, 7],
};
/** A set carries a list of categories (uint16): the first one is read as its field, the second one as this. */
const SET_CATEGORY = 7;
const SET_SECOND_CATEGORY = 1007;
const TIMESTAMP = 253;

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
  /** Bytes from the start of the message. */
  offset: number;
}

interface MessageDef {
  global: number;
  littleEndian: boolean;
  /** Only the fields that are read. */
  fields: FieldDef[];
  /** Bytes of the regular fields, and of the developer ones after them (skipped). */
  size: number;
  devBytes: number;
}

function isFit(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54; // ".FIT"
}

/** sint8, sint16 and sint32 (base type number without the endian flag). */
const SIGNED: ReadonlySet<number> = new Set([1, 3, 5]);

/**
 * Integer of 1, 2 or 4 bytes; undefined when it is the FIT "invalid" value (all ones, or all ones
 * but the sign). The size of the field decides, not its type: COROS writes some uint32 in one byte.
 */
function readInt(view: DataView, offset: number, f: FieldDef, le: boolean): number | undefined {
  const bits = f.size * 8;
  const raw = f.size === 1 ? view.getUint8(offset) : f.size === 2 ? view.getUint16(offset, le) : f.size === 4 ? view.getUint32(offset, le) : null;
  if (raw === null) return undefined;
  const signed = SIGNED.has(f.baseType & 0x1f);
  if (raw === 2 ** (signed ? bits - 1 : bits) - 1) return undefined;
  return signed && raw >= 2 ** (bits - 1) ? raw - 2 ** bits : raw;
}

/** Fields of one message by number; an invalid value is absent. */
type Fields = Record<number, number | undefined>;

/** The FIT profile stores decimals as integers times a scale. */
const scaled = (value: number | undefined, scale: number): number | undefined => (value === undefined ? undefined : value / scale);
const degrees = (semicircles: number): number => (semicircles * 180) / 2 ** 31;

function defined<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as T;
}

/** One of thousands per file: written without `defined`, which is several times slower. */
function sampleOf(t: number, m: Fields): ActivitySample {
  const s: ActivitySample = { t };
  const speed = m[73] ?? m[6];
  const altitude = m[78] ?? m[2];
  if (m[3]) s.hr = m[3];
  if (m[7] !== undefined) s.powerW = m[7];
  if (speed !== undefined) s.speedMps = speed / 1000;
  if (m[5] !== undefined) s.distanceM = m[5] / 100;
  if (altitude !== undefined) s.altitudeM = altitude / 5 - 500;
  if (m[4] !== undefined) s.cadence = m[4] + (m[53] ?? 0) / 128;
  if (m[13] !== undefined) s.tempC = m[13];
  if (m[0] !== undefined && m[1] !== undefined) {
    s.lat = degrees(m[0]);
    s.lng = degrees(m[1]);
  }
  return s;
}

function lapOf(t: number, m: Fields): LapMark | null {
  const startT = m[2];
  if (startT === undefined) return null;
  return defined({ startT, endT: startT + (scaled(m[7], 1000) ?? t - startT), seconds: scaled(m[8], 1000), distanceM: scaled(m[9], 100) });
}

/** A length swum; the rests at the wall come as "idle" lengths. */
function lengthOf(m: Fields): PoolLength | null {
  const seconds = scaled(m[4] ?? m[3], 1000);
  if (m[12] !== 1 || m[2] === undefined || !seconds) return null;
  return defined({ startT: m[2], seconds, strokes: m[5] });
}

/** A set of strength; the rests between sets are messages of their own. */
function setOf(m: Fields): SetMark | null {
  const seconds = scaled(m[0], 1000);
  if (m[5] !== 1 || m[6] === undefined || !seconds) return null;
  return defined({
    startT: m[6],
    seconds,
    // Several categories are the watch's guesses at the exercise; one alone is what the athlete chose.
    exercise: m[SET_SECOND_CATEGORY] === undefined ? m[SET_CATEGORY] : undefined,
    reps: m[3] || undefined,
    weightKg: scaled(m[4] || undefined, 16),
  });
}

const sum = (values: readonly (number | undefined)[]): number | undefined => {
  const present = values.filter((v) => v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) : undefined;
};

/** Decodes a FIT activity file. Throws FitError when it is not one. */
export function decodeFit(bytes: Uint8Array): ActivityFile {
  if (!isFit(bytes)) throw new FitError('No es un fichero FIT.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0];
  const dataSize = view.getUint32(4, true);
  const end = Math.min(bytes.length, headerSize + dataSize);
  const defs = new Map<number, MessageDef>();
  const samples: ActivitySample[] = [];
  const laps: LapMark[] = [];
  const lengths: PoolLength[] = [];
  const sets: SetMark[] = [];
  /** One per sport in a multisport file. */
  const sessions: Fields[] = [];
  let lastTimestamp = 0;
  let pos = headerSize;

  while (pos < end) {
    const header = bytes[pos];
    pos += 1;
    if ((header & 0x80) === 0 && (header & 0x40) !== 0) {
      // Definition message.
      if (pos + 5 > end) break;
      const local = header & 0x0f;
      const littleEndian = bytes[pos + 1] === 0;
      const global = view.getUint16(pos + 2, littleEndian);
      const count = bytes[pos + 4];
      pos += 5;
      const wanted = WANTED[global] ?? [];
      const fields: FieldDef[] = [];
      let size = 0;
      for (let i = 0; i < count; i += 1) {
        const field = { num: bytes[pos], size: bytes[pos + 1], baseType: bytes[pos + 2], offset: size };
        if (global === SET && field.num === SET_CATEGORY && field.size >= 4) {
          fields.push({ ...field, size: 2 }, { ...field, num: SET_SECOND_CATEGORY, size: 2, offset: size + 2 });
        } else if (field.num === TIMESTAMP || wanted.includes(field.num)) fields.push(field);
        size += field.size;
        pos += 3;
      }
      let devBytes = 0;
      if ((header & 0x20) !== 0) {
        const devCount = bytes[pos];
        pos += 1;
        for (let i = 0; i < devCount; i += 1) {
          devBytes += bytes[pos + 1];
          pos += 3;
        }
      }
      defs.set(local, { global, littleEndian, fields, size, devBytes });
      continue;
    }

    const compressed = (header & 0x80) !== 0;
    const local = compressed ? (header >> 5) & 0x03 : header & 0x0f;
    const def = defs.get(local);
    if (!def) throw new FitError('Mensaje FIT sin definición.');
    let timestamp: number | null = null;
    if (compressed) {
      const offset = header & 0x1f;
      timestamp = (lastTimestamp & ~0x1f) + offset;
      if (offset < (lastTimestamp & 0x1f)) timestamp += 0x20;
    }
    if (pos + def.size > end) throw new FitError('Fichero FIT truncado.');
    const values: Fields = {};
    for (const f of def.fields) values[f.num] = readInt(view, pos + f.offset, f, def.littleEndian);
    pos += def.size + def.devBytes;
    timestamp = values[TIMESTAMP] ?? timestamp;
    if (timestamp !== null) lastTimestamp = timestamp;
    // Its time is not in the usual field.
    if (def.global === SET) sets.push(...[setOf(values)].filter((s) => s !== null));
    if (!WANTED[def.global] || def.global === SET || timestamp === null) continue;
    if (def.global === RECORD) samples.push(sampleOf(timestamp, values));
    else if (def.global === SESSION) sessions.push(values);
    else if (def.global === LAP) laps.push(...[lapOf(timestamp, values)].filter((l) => l !== null));
    else lengths.push(...[lengthOf(values)].filter((l) => l !== null));
  }
  return defined({
    samples,
    laps,
    lengths,
    sets,
    poolLengthM: scaled(sessions.find((s) => s[44])?.[44], 100),
    ascentM: sum(sessions.map((s) => s[22])),
    descentM: sum(sessions.map((s) => s[23])),
  });
}

/** A long day at one reading per second is under 5 MB. */
const MAX_FILE_BYTES = 30_000_000;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const part of new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')) as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > MAX_FILE_BYTES) throw new FitError('El fichero de actividad es demasiado grande.');
      parts.push(part);
    }
  } catch (error) {
    throw error instanceof FitError ? error : new FitError('El ZIP está dañado.');
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** The first .fit entry of a ZIP (central directory, so data descriptors are fine). */
async function fitFromZip(bytes: Uint8Array): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new FitError('La descarga no es un ZIP válido.');
  const entries = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < entries; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!name.toLowerCase().endsWith('.fit')) continue;
    const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = bytes.subarray(start, start + compressedSize);
    if (method === 0) return data;
    if (method === 8) return inflateRaw(data);
    throw new FitError('Compresión del ZIP no soportada.');
  }
  throw new FitError('El ZIP no trae ningún .fit.');
}

/** The activity file from a download (ZIP with the .fit, or the .fit itself). */
export async function fitFromDownload(bytes: Uint8Array): Promise<ActivityFile> {
  if (isFit(bytes)) return decodeFit(bytes);
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) return decodeFit(await fitFromZip(bytes));
  throw new FitError('La descarga no es un fichero de actividad.');
}
