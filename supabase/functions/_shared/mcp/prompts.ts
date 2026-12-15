/**
 * MCP prompts: four ready-made starting points (Spanish titles) the athlete can
 * pick in Claude. Each one only tells Claude which tools to read and in what
 * order; the rules live in `instructions.ts` and the tool descriptions.
 */
import { isRecord } from './protocol.ts';

export interface PromptArgument {
  name: string;
  title: string;
  description: string;
  required: boolean;
}

export interface PromptDefinition {
  name: string;
  title: string;
  description: string;
  arguments: readonly PromptArgument[];
  build: (args: Readonly<Record<string, string>>) => string;
}

export interface PromptMessage {
  role: 'user';
  content: { type: 'text'; text: string };
}

export interface PromptResult {
  description: string;
  messages: PromptMessage[];
}

export type PromptLookup = { ok: true; value: PromptResult } | { ok: false; error: string };

const MAX_ARG_CHARS = 500;
const MIN_WEEKS = 1;
const MAX_WEEKS = 8;
const DEFAULT_WEEKS = 4;

const READ_FIRST =
  'Empieza con get_planning_context y lee `agenda` primero (día a día, con la hora de ahora en `now`), luego `trends` y `proposals`.';
const NO_APPLY = 'No apliques nada sin que te lo pida: simula con propose_plan_changes (dry_run: true) y propón solo si no hay avisos que corregir.';

function parseWeeks(raw: string | undefined): number {
  const parsed = raw === undefined ? DEFAULT_WEEKS : Number(raw);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

export const PROMPTS: readonly PromptDefinition[] = [
  {
    name: 'revisar_mi_semana',
    title: 'Revisa mi semana',
    description: 'Cómo va la semana: qué llevo hecho, qué queda y qué ajustarías.',
    arguments: [],
    build: () =>
      `${READ_FIRST} Revisa mi semana: lo hecho frente al plan (planVsDone), lo que queda, mi carga frente a mi media y cómo estoy (sueño, VFC, FC en reposo). Dime en pocas líneas qué está bien y qué cambiarías y por qué. ${NO_APPLY}`,
  },
  {
    name: 'reajustar_por_un_imprevisto',
    title: 'Reajusta por un imprevisto',
    description: 'Reorganiza la semana cuando algo se ha torcido (enfermedad, trabajo, un día perdido…).',
    arguments: [
      {
        name: 'que_ha_pasado',
        title: 'Qué ha pasado',
        description: 'El imprevisto con tus palabras (opcional; si lo dejas vacío te lo preguntaré).',
        required: false,
      },
    ],
    build: (args) => {
      const what = args.que_ha_pasado?.trim();
      const event = what ? `Ha pasado esto: «${what}».` : 'Pregúntame qué ha pasado antes de proponer nada.';
      return `${READ_FIRST} Revisa también get_coach_conversation por si lo hablé con el coach de la app. ${event} Reajusta mi semana con los cambios mínimos, respetando mis quedadas y la sesión clave si se puede. Si es un imprevisto que conviene registrar, ofrécelo con log_life_event. ${NO_APPLY}`;
    },
  },
  {
    name: 'mi_informe_de_hoy',
    title: 'Mi informe de hoy',
    description: 'El informe de la mañana: cómo he dormido, qué toca hoy y qué vigilar.',
    arguments: [],
    build: () =>
      `${READ_FIRST} Si tengo conector de Garmin o COROS, lee lo de anoche y lo de ayer y guárdalo con log_daily_metrics y log_completed_activity. Revisa cómo fue ayer frente al plan, escribe mi informe de hoy y guárdalo con save_briefing. Si hace falta adaptar algo, propónlo en una propuesta aparte; no la apliques.`,
  },
  {
    name: 'planificar_proximas_semanas',
    title: 'Planifica las próximas semanas',
    description: 'El plan general de las próximas semanas (carga, descarga, afinamiento).',
    arguments: [
      {
        name: 'semanas',
        title: 'Número de semanas',
        description: `Cuántas semanas planificar, de ${MIN_WEEKS} a ${MAX_WEEKS} (opcional; por defecto ${DEFAULT_WEEKS}).`,
        required: false,
      },
    ],
    build: (args) => {
      const weeks = parseWeeks(args.semanas);
      return `${READ_FIRST} Mira \`season\` y mis carreras y plantea las próximas ${weeks} semanas por encima (cuáles de carga, más volumen, descarga o libres) explicando el porqué. Enséñamelo y, solo cuando yo lo confirme, guárdalo con set_week_plans; no crees entrenos de semanas futuras.`;
    },
  },
];

export function listPrompts(): Record<string, unknown>[] {
  return PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args }));
}

function checkArguments(def: PromptDefinition, raw: unknown): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  if (raw !== undefined && !isRecord(raw)) return { ok: false, error: 'arguments debe ser un objeto de textos' };
  const given = raw ?? {};
  const known = new Set(def.arguments.map((a) => a.name));
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(given)) {
    if (!known.has(key)) return { ok: false, error: `Argumento desconocido «${key}» en ${def.name}` };
    if (typeof value !== 'string') return { ok: false, error: `El argumento ${key} debe ser un texto` };
    if (value.length > MAX_ARG_CHARS) return { ok: false, error: `El argumento ${key} admite como máximo ${MAX_ARG_CHARS} caracteres` };
    if (value.trim() !== '') values[key] = value;
  }
  const missing = def.arguments.find((a) => a.required && values[a.name] === undefined);
  if (missing) return { ok: false, error: `Falta el argumento ${missing.name}` };
  if (def.name === 'planificar_proximas_semanas') {
    const weeks = parseWeeks(values.semanas);
    if (!Number.isInteger(weeks) || weeks < MIN_WEEKS || weeks > MAX_WEEKS) {
      return { ok: false, error: `semanas debe ser un número entero de ${MIN_WEEKS} a ${MAX_WEEKS}` };
    }
  }
  return { ok: true, value: values };
}

/** Resolves `prompts/get`: validates name and arguments, never throws. */
export function getPrompt(name: unknown, rawArgs: unknown): PromptLookup {
  if (typeof name !== 'string') return { ok: false, error: 'prompts/get requiere params.name' };
  const def = PROMPTS.find((p) => p.name === name);
  if (!def) return { ok: false, error: `Prompt desconocido: ${name}. Disponibles: ${PROMPTS.map((p) => p.name).join(', ')}` };
  const args = checkArguments(def, rawArgs);
  if (!args.ok) return args;
  return {
    ok: true,
    value: { description: def.description, messages: [{ role: 'user', content: { type: 'text', text: def.build(args.value) } }] },
  };
}
