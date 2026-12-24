import { describe, expect, test } from '@jest/globals';

import { GLOSSARY, type GlossaryEntry } from '../glossary';

const entries = Object.entries<GlossaryEntry>(GLOSSARY);

describe('glossary', () => {
  test.each(entries)('%s fits a small box: two or three full sentences', (_id, { title, text }) => {
    const sentences = text.split(/(?<=\.)\s+/);
    expect(sentences.length).toBeGreaterThanOrEqual(2);
    expect(sentences.length).toBeLessThanOrEqual(3);
    expect(text).toMatch(/\.$/);
    expect(text.length).toBeLessThanOrEqual(320);
    expect(title.length).toBeLessThanOrEqual(30);
  });

  test.each(entries)('%s follows the copy rules and names no trademark', (_id, { title, text }) => {
    const copy = `${title} ${text}`;
    expect(copy).not.toMatch(/[!¡—–]|\p{Extended_Pictographic}/u);
    expect(copy).not.toMatch(/\b(TSS|CTL|ATL|TSB|IF|NP|normalizad[ao]|Ironman)\b|70[.,]3/i);
  });
});
