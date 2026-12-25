/**
 * Pure choice of the text-to-speech voice (expo-speech `Voice`), unit-tested.
 *
 * expo-speech 58 reports `quality` as "Enhanced" or "Default" only: iOS Premium voices come
 * back as "Default", so the tier is read from the identifier too
 * ("com.apple.voice.premium.es-ES.Monica", "….enhanced.…", "….compact.…").
 * Eloquence / novelty voices (Eddy, Grandma, Bahh…) sound robotic: last resort only.
 */

export interface VoiceLike {
  identifier: string;
  name: string;
  quality: string;
  language: string;
}

export type VoiceTier = 0 | 1 | 2 | 3;

/** Natural Spanish (Spain) voices, preferred in this order at equal quality. */
const PREFERRED_NAMES = ['mónica', 'monica', 'marisol', 'jorge', 'paulina'];

function normaliseLanguage(language: string): string {
  return language.replace('_', '-').toLowerCase();
}

/** 3 = premium, 2 = enhanced, 1 = default/compact, 0 = robotic (eloquence / novelty). */
export function voiceTier(voice: VoiceLike): VoiceTier {
  const id = voice.identifier.toLowerCase();
  if (id.includes('eloquence') || id.includes('speech.synthesis.voice')) return 0;
  if (id.includes('.premium.')) return 3;
  if (voice.quality === 'Enhanced' || id.includes('.enhanced.')) return 2;
  return 1;
}

/** 2 = es-ES, 1 = another Spanish, 0 = not Spanish. */
function languageScore(voice: VoiceLike): number {
  const language = normaliseLanguage(voice.language);
  if (language === 'es-es') return 2;
  return language === 'es' || language.startsWith('es-') ? 1 : 0;
}

function nameScore(voice: VoiceLike): number {
  const name = voice.name.toLowerCase();
  const index = PREFERRED_NAMES.findIndex((preferred) => name.startsWith(preferred));
  return index === -1 ? 0 : PREFERRED_NAMES.length - index;
}

function score(voice: VoiceLike): number {
  const tier = voiceTier(voice);
  // A natural voice from another Spanish locale sounds better than a robotic es-ES one.
  if (tier === 0) return languageScore(voice);
  return languageScore(voice) * 1000 + tier * 100 + nameScore(voice);
}

/** Spanish voices, best first (es-ES before other Spanish; premium > enhanced > default; robotic last). */
export function rankSpanishVoices<T extends VoiceLike>(voices: readonly T[]): T[] {
  return voices
    .filter((voice) => languageScore(voice) > 0)
    .map((voice) => ({ voice, score: score(voice) }))
    .sort((a, b) => b.score - a.score || a.voice.name.localeCompare(b.voice.name, 'es'))
    .map(({ voice }) => voice);
}

export function pickSpanishVoice<T extends VoiceLike>(voices: readonly T[]): T | null {
  return rankSpanishVoices(voices)[0] ?? null;
}

/** expo-speech does not say the gender of a voice: the names of the Spanish ones of iOS, Android (web) and Windows do. */
const VOICE_NAMES = {
  man: ['jorge', 'juan', 'diego', 'carlos', 'pablo', 'raúl', 'raul', 'álvaro', 'alvaro', 'enrique', 'andrés', 'andres', 'eddy', 'reed', 'rocko', 'grandpa', 'abuelo'],
  woman: [
    'mónica', 'monica', 'marisol', 'paulina', 'angélica', 'angelica', 'isabela', 'francisca', 'soledad', 'jimena', 'ximena', 'paloma',
    'helena', 'laura', 'sabina', 'elvira', 'conchita', 'lucía', 'lucia', 'flo', 'sandy', 'shelley', 'grandma', 'abuela',
  ],
} as const;

export type VoiceBody = keyof typeof VOICE_NAMES;

/** Null when the name does not tell. */
function voiceBody(voice: VoiceLike): VoiceBody | null {
  const words = voice.name.toLowerCase().split(/[^\p{L}]+/u);
  const has = (body: VoiceBody) => VOICE_NAMES[body].some((name) => words.includes(name));
  return has('man') ? 'man' : has('woman') ? 'woman' : null;
}

/** Pitch that takes a voice (`from`) towards the other body. Unknown = the usual Spanish default, a woman. */
const PITCH: Record<VoiceBody, Record<VoiceBody, number>> = { man: { man: 1, woman: 0.78 }, woman: { woman: 1, man: 1.3 } };

export interface BodyVoice<T extends VoiceLike> {
  /** Null = the system's own Spanish voice. */
  voice: T | null;
  pitch: number;
}

/** How much a coach who has to share a voice moves away from it: the second lower, the third higher. */
const SHARED = [1, 0.86, 1.14, 0.76];
const firstName = (voice: VoiceLike): string => voice.name.toLowerCase().split(/[^\p{L}]+/u)[0] ?? '';

/**
 * The best Spanish voice of a man or a woman. Without a natural one of that body, the best of the
 * other with its pitch changed: it sounds better than a robotic one, and two coaches still differ.
 * `nth`: how many coaches of that body come before this one. Each gets another voice of that body, or
 * the same with another pitch when there are not enough.
 */
export function pickBodyVoice<T extends VoiceLike>(voices: readonly T[], body: VoiceBody, nth = 0): BodyVoice<T> {
  const ranked = rankSpanishVoices(voices);
  const natural = ranked.filter((voice) => voiceTier(voice) > 0);
  // The same person in another quality is not another voice.
  const own = (list: readonly T[]) => list.filter((voice, i) => voiceBody(voice) === body && list.findIndex((v) => firstName(v) === firstName(voice)) === i);
  const mine = own(natural);
  const voice = mine[nth % Math.max(1, mine.length)] ?? natural[0] ?? own(ranked)[0] ?? ranked[0] ?? null;
  const shared = SHARED[Math.floor(nth / Math.max(1, mine.length)) % SHARED.length] ?? 1;
  return { voice, pitch: PITCH[body][(voice && voiceBody(voice)) ?? 'woman'] * shared };
}

/** "Mónica (mejorada)", "Marisol (prémium)", "Jorge". */
export function voiceDisplayName(voice: VoiceLike): string {
  const tier = voiceTier(voice);
  if (tier === 3) return `${voice.name} (prémium)`;
  if (tier === 2) return `${voice.name} (mejorada)`;
  return voice.name;
}

/** Approximate progress 0..1 from a word-boundary event. */
export function speechProgress(charIndex: number, charLength: number, textLength: number): number {
  if (!Number.isFinite(charIndex) || textLength <= 0) return 0;
  const spoken = charIndex + (Number.isFinite(charLength) ? Math.max(0, charLength) : 0);
  return Math.max(0, Math.min(1, spoken / textLength));
}
