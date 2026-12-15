/** Workers AI prices: neurons per 1,000 input / output tokens (docs/COACH.md §7). */
export interface Price {
  input: number;
  output: number;
}

const PRICES: { match: RegExp; price: Price }[] = [
  // Nemotron is served by Qwen today (worker alias); its own price is the public one converted to neurons.
  { match: /nemotron/i, price: { input: 45.5, output: 136.4 } },
  { match: /llama-4-scout|llama/i, price: { input: 24.5, output: 77.3 } },
  { match: /qwen/i, price: { input: 41, output: 291 } },
  { match: /gemma/i, price: { input: 9, output: 27 } },
  { match: /gpt-oss/i, price: { input: 32, output: 68 } },
];

/** Qwen when the model is unknown: the dearest, so the budget errs on the safe side. */
const FALLBACK: Price = { input: 41, output: 291 };

export const priceOf = (model: string): Price => PRICES.find((p) => p.match.test(model))?.price ?? FALLBACK;
export const isKnownModel = (model: string): boolean => PRICES.some((p) => p.match.test(model));

export function neurons(model: string, inputTokens: number, outputTokens: number): number {
  const price = priceOf(model);
  return (inputTokens / 1000) * price.input + (outputTokens / 1000) * price.output;
}

/** Spanish JSON and prose: about 3.2 characters per token. */
export const estimateTokens = (chars: number): number => Math.ceil(chars / 3.2);
