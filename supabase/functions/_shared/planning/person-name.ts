/**
 * A friend's display name as the AI coach and Claude read it. The friend writes
 * it, so it is untrusted: one line, no quotes or markup that could pass for a
 * part of the prompt, and short enough not to carry an instruction. Pure.
 */
const MAX_NAME_CHARS = 30;
const FALLBACK = 'Amigo';

export function personName(raw: string | null | undefined): string {
  const name = (raw ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[«»"“”<>{}[\]()#*`|:;\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(name).slice(0, MAX_NAME_CHARS).join('').trim() || FALLBACK;
}
