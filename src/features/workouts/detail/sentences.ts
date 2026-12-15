/** First sentence of a coach text (the rest goes behind «Leer más»). */
export function firstSentence(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  const match = /^.*?[.!?](?=\s|$)/.exec(clean);
  return (match ? match[0] : clean).trim();
}

/** What follows the first sentence, '' when there is nothing more. */
export function afterFirstSentence(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.slice(firstSentence(clean).length).trim();
}

/** «3×8'» → «3 × 8'». */
export function spacedAmount(amount: string): string {
  return amount.replace(/\s*×\s*/g, ' × ');
}
