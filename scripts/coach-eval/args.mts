/** Command line of `npm run eval:coach`. */
export interface Options {
  only: string[];
  critical: boolean;
  model: string | null;
  repeat: number;
  maxNeurons: number;
  dry: boolean;
  list: boolean;
  /** Report .json of an earlier run: only the situations that failed there are repeated. */
  retryFailed: string | null;
  /** Spend more than the bench's share of the day (see budget.mts). */
  force: boolean;
}

export const DEFAULT_MAX_NEURONS = 2000;

function numberFlag(name: string, raw: string | undefined, min: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) throw new Error(`${name} needs a number >= ${min}`);
  return value;
}

export function parseArgs(argv: readonly string[]): Options {
  const options: Options = { only: [], critical: false, model: null, repeat: 1, maxNeurons: DEFAULT_MAX_NEURONS, dry: false, list: false, retryFailed: null, force: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const next = (): string | undefined => argv[++i];
    if (flag === '--only') options.only.push(...(next() ?? '').split(',').filter(Boolean));
    else if (flag === '--critical') options.critical = true;
    else if (flag === '--dry') options.dry = true;
    else if (flag === '--list') options.list = true;
    else if (flag === '--force') options.force = true;
    else if (flag === '--retry-failed') options.retryFailed = next() ?? null;
    else if (flag === '--model') options.model = next() ?? null;
    else if (flag === '--repeat') options.repeat = Math.floor(numberFlag('--repeat', next(), 1));
    else if (flag === '--max-neurons') options.maxNeurons = numberFlag('--max-neurons', next(), 1);
    else throw new Error(`Unknown option ${flag}`);
  }
  return options;
}
