/**
 * Everything the coach says in a guided session (docs/GYM.md §4), written beforehand: the phone's own voice reads it.
 * Short, natural out loud, neutral towards the athlete. `friend` is also what somebody ill or injured hears, so it never
 * asks for more. Pure.
 */
import { countWords, numberToWords } from '../briefingSpeech';
import { RELAX, type TimedLine } from './meditation';
import type { MemberId } from './pair';
import type { ExplainStep, SetWork } from './session';
import type { CoachTone, Exercise } from './types';

export type Moment = 'hello' | 'before' | 'during' | 'last' | 'end' | 'rest' | 'bye' | 'back';

export const LINES: Readonly<Record<CoachTone, Readonly<Record<Moment, readonly string[]>>>> = {
  tough: {
    hello: [
      'Hoy se trabaja en serio. Empezamos.',
      'Quiero buena técnica de principio a fin.',
      'Fuera excusas. Vamos a trabajar.',
      'Hoy toca sumar. Atención a cada serie.',
      'Tenemos trabajo. Vamos a hacerlo bien.',
      'Cada repetición cuenta. Empezamos.',
    ],
    before: [
      'Empieza con control.',
      'Desde la primera, bien hecha.',
      'Cabeza en lo que haces.',
      'Sin prisa y sin trampas.',
      'Esta la quiero limpia.',
      'Coloca bien el cuerpo y a trabajar.',
    ],
    during: [
      'Sigue. El descanso viene después.',
      'Cuesta porque funciona.',
      'No bajes el ritmo.',
      'Esto es lo que has venido a hacer.',
      'Ahora empieza la parte que cuenta.',
      'Quiero la misma técnica hasta el final.',
      'Aprieta. Todavía queda.',
      'El final vale tanto como el principio.',
      'Control. No regales ni una.',
      'Puedes dar más. Lo sabes.',
      'Que no decida el cansancio.',
      'Aguanta la postura. Ahí está el trabajo.',
      'No negocies. Termina lo que has empezado.',
      'Respira y sigue apretando.',
    ],
    last: [
      'Déjalo todo aquí.',
      'Esta es la que marca la diferencia.',
      'No guardes nada para después.',
      'Quiero que sea la mejor.',
      'Se termina como se empieza, con ganas.',
      'Una serie y está hecho. A por ella.',
    ],
    end: [
      'Bien. Eso es trabajar.',
      'Hecho. Así las quiero todas.',
      'Buena serie. No te conformes.',
      'Eso es. Mantén ese nivel.',
      'Correcto. Seguimos.',
      'Bien trabajado. Queda más.',
    ],
    rest: [
      'Respira. La siguiente va en serio.',
      'Recupera bien, que hace falta.',
      'Suelta los brazos y piensa en la próxima.',
      'Descansar también es parte del trabajo.',
      'Aprovecha la pausa. Aire dentro, aire fuera.',
      'Bebe un sorbo y vuelve a tu sitio.',
    ],
    bye: [
      'Trabajo hecho. Así se mejora.',
      'Has cumplido. Mañana se nota.',
      'Sesión terminada. Ahora, a recuperar.',
      'Buen trabajo. La próxima, un poco mejor.',
      'Esto es lo que suma. Nos vemos pronto.',
      'Terminado. Come bien y descansa.',
    ],
    back: [
      'Se acabó la pausa. Seguimos.',
      'Volvemos al trabajo.',
      'A tu sitio. Queda sesión.',
      'Seguimos donde lo dejamos.',
      'Vamos, que se enfría el cuerpo.',
      'De vuelta. Atención a la técnica.',
    ],
  },
  friend: {
    hello: [
      'Qué bien verte por aquí. Empezamos.',
      'Venga, un rato para ti.',
      'Vamos poco a poco y a disfrutar.',
      'Hoy lo hacemos en equipo. Empezamos.',
      'Me alegro de entrenar contigo.',
      'Sin agobios. Vamos a movernos.',
    ],
    before: [
      'Cuando quieras, a tu ritmo.',
      'Empieza con calma.',
      'Colócate y vamos.',
      'Lo hago contigo.',
      'Tranquilidad y buena postura.',
      'Vamos con esta.',
    ],
    during: [
      'Vas muy bien.',
      'Así, a tu ritmo.',
      'Buen movimiento, sigue así.',
      'Respira, que ya casi está.',
      'Qué bien te está saliendo.',
      'Sin prisa. Lo importante es hacerlo bien.',
      'Estoy aquí contigo.',
      'Suave y con control.',
      'Eso es, muy bien.',
      'Si hace falta, afloja un poco.',
      'Mantén la respiración, así.',
      'Poquito a poco se llega.',
      'Se te da bien esto.',
      'Hombros sueltos y a seguir.',
    ],
    last: [
      'Un poco más y ya está.',
      'Con calma, como las demás.',
      'Ya casi está.',
      'Con esta terminamos el ejercicio.',
      'A tu ritmo, sin correr.',
      'Queda solo esta.',
    ],
    end: [
      'Muy bien.',
      'Genial, ya está.',
      'Eso es. Buen trabajo.',
      'Qué bien ha salido.',
      'Hecho. Vamos muy bien.',
      'Perfecto, suelta un poco.',
    ],
    rest: [
      'Respira con calma.',
      'Bebe un poco de agua.',
      'Sacude brazos y piernas.',
      'Disfruta de la pausa.',
      'Recupera, no hay prisa.',
      'Coge aire, que vamos bien.',
    ],
    bye: [
      'Qué buen rato. Hasta la próxima.',
      'Hecho. Me ha gustado entrenar contigo.',
      'Muy bien hoy. Descansa.',
      'Ya está. Un día más que suma.',
      'Gran sesión. Nos vemos pronto.',
      'Terminamos. Date un buen descanso.',
    ],
    back: [
      'Hola otra vez. Seguimos.',
      'Cuando quieras, continuamos.',
      'Aquí seguimos, sin prisa.',
      'Qué bien que hayas vuelto.',
      'Venga, retomamos con calma.',
      'Vamos por donde estábamos.',
    ],
  },
  calm: {
    hello: [
      'Este rato es para ti.',
      'Vamos despacio, sin ninguna prisa.',
      'Deja fuera el resto del día.',
      'Respira hondo. Empezamos.',
      'Hoy solo toca soltar.',
      'Ponte a gusto. Vamos muy despacio.',
    ],
    before: [
      'Entra despacio en la postura.',
      'Busca una posición cómoda.',
      'Muévete solo hasta donde sea agradable.',
      'Empieza con una respiración larga.',
      'Deja que el cuerpo se coloque.',
      'Sin forzar nada.',
    ],
    during: [
      'Respira despacio.',
      'Suelta los hombros.',
      'Suelta el aire muy despacio.',
      'Afloja la mandíbula.',
      'Nota cómo cede un poco.',
      'No hay que llegar a ningún sitio.',
      'Deja caer el peso.',
      'Suaviza la cara.',
      'Siente el apoyo en el suelo.',
      'Cada vez que sueltes el aire, afloja.',
      'Quédate aquí, sin prisa.',
      'Si tira demasiado, vuelve un poco.',
      'Escucha cómo respira el cuerpo.',
    ],
    last: [
      'Una vez más, muy despacio.',
      'Disfrútala.',
      'Con mucha calma.',
      'Terminamos con esta, sin prisa.',
      'Todavía más suave.',
      'Esta vez, solo respira y suelta.',
    ],
    end: [
      'Sal poco a poco.',
      'Vuelve despacio.',
      'Afloja y descansa.',
      'Muy bien. Suelta.',
      'Deshaz la postura con calma.',
      'Eso es. Nota la diferencia.',
    ],
    rest: [
      'Quédate un momento sin hacer nada.',
      'Deja que la respiración vuelva sola.',
      'Nota el cuerpo más ligero.',
      'Descansa donde estás.',
      'Cierra los ojos si te apetece.',
      'Solo respira.',
    ],
    bye: [
      'Llévate esta calma contigo.',
      'Hemos terminado. Levántate despacio.',
      'Tómate un momento antes de seguir.',
      'Gracias por este rato.',
      'Ya está. Que descanses.',
      'Quédate así un poco más si quieres.',
    ],
    back: [
      'Volvemos, muy despacio.',
      'Respira hondo y seguimos.',
      'Retomamos con calma.',
      'Aquí seguimos, sin prisa.',
      'Vuelve a la postura poco a poco.',
      'Seguimos donde estábamos.',
    ],
  },
};

/** Cheers during a set: those of the exercise in between the general ones. */
export function cheersFor(exercise: Exercise | undefined, tone: CoachTone): string[] {
  const general = LINES[tone].during;
  const own = exercise?.cheers ?? [];
  return general.flatMap((line, i) => [...own.slice(i, i + 1), line]).concat(own.slice(general.length));
}

/** The line said longest ago, never said first: nothing repeats until the pool is used up. '' with an empty pool. */
export function pickLine(pool: readonly string[], history: readonly string[]): string {
  return pool.reduce((best, line) => (history.lastIndexOf(line) < history.lastIndexOf(best) ? line : best), pool[0] ?? '');
}

/** The history the caller keeps (device memory), oldest first. Each line once, so it never outgrows the lines there are. */
export function remember(history: readonly string[], said: readonly string[]): string[] {
  const last = new Set(said);
  return [...history.filter((line) => !last.has(line)), ...last];
}

/** «Ana, respira y sigue.» */
export const withName = (line: string, name: string | null): string => (name ? `${name}, ${line.charAt(0).toLowerCase()}${line.slice(1)}` : line);

// --- Numbers out loud --------------------------------------------------------------------------

const FRACTIONS: Readonly<Record<number, string>> = { 25: 'cuarto', 50: 'medio', 75: 'tres cuartos' };

/** 20 → «veinte kilos», 12.5 → «doce kilos y medio», 0.5 → «medio kilo», 7.3 → «siete coma tres kilos». */
export function kgWords(kg: number): string {
  const cents = Math.round(kg * 100);
  const whole = Math.floor(cents / 100);
  const part = cents % 100;
  if (part === 0) return countWords(whole, 'kilo', 'kilos', 'masculine');
  const fraction = FRACTIONS[part];
  if (!fraction) return `${numberToWords(whole)} coma ${part < 10 ? 'cero ' : ''}${numberToWords(part % 10 === 0 ? part / 10 : part)} kilos`;
  if (whole > 0) return `${countWords(whole, 'kilo', 'kilos', 'masculine')} y ${part === 25 ? 'un cuarto' : fraction}`;
  return part === 50 ? 'medio kilo' : `${part === 25 ? 'un cuarto' : fraction} de kilo`;
}

/** 45 → «cuarenta y cinco segundos», 60 → «un minuto», 90 → «un minuto y medio», 75 → «un minuto y quince segundos». */
export function secWords(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const seconds = countWords(rest, 'segundo', 'segundos', 'masculine');
  if (minutes === 0) return seconds;
  const text = countWords(minutes, 'minuto', 'minutos', 'masculine');
  return rest === 0 ? text : `${text} y ${rest === 30 ? 'medio' : seconds}`;
}

const ORDINALS = ['Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta', 'Sexta', 'Séptima', 'Octava', 'Novena', 'Décima'];
/** «Primera serie» (from 0). */
export const ordinalSet = (index: number): string => (ORDINALS[index] ? `${ORDINALS[index]} serie` : `Serie ${numberToWords(index + 1)}`);

/** How long the phone's voice takes, on the long side so that two lines never overlap. */
export function speechMs(text: string, calm = false): number {
  return Math.round((350 + text.length * 70) * (calm ? 1.3 : 1));
}

// --- Explanations ------------------------------------------------------------------------------

export const GAP_MS = 350;
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** «zancada atrás», but «Y, T y W» and «TRX» stay as they are. */
export const lower = (text: string): string => (text.charAt(1) === text.charAt(1).toUpperCase() ? text : text.charAt(0).toLowerCase() + text.slice(1));

/** One after the other from `atMs`. */
export function chain(texts: readonly string[], atMs: number, calm: boolean): TimedLine[] {
  let at = atMs;
  return texts.map((text) => {
    const line = { atMs: at, text };
    at += speechMs(text, calm) + (calm ? RELAX.gapMs : GAP_MS);
    return line;
  });
}

/** «doce repeticiones por lado con veinte kilos». */
export function doseWords({ reps, sec, kg }: SetWork, exercise: Exercise | undefined): string {
  const amount = reps === null ? secWords(sec ?? 0) : countWords(reps, 'repetición', 'repeticiones', 'feminine');
  return `${amount}${exercise?.perSide ? ' por lado' : ''}${kg ? ` con ${kgWords(kg)}${exercise?.load === 'each' ? ' en cada mano' : ''}` : ''}`;
}

/** The same for everybody once; otherwise each with their name. */
export function forEach(work: readonly SetWork[], name: NameOf, say: (w: SetWork) => string): string {
  const texts = work.map(say);
  if (new Set(texts).size <= 1) return texts[0] ?? '';
  return work.map((w, i) => `${name(w.member) ?? 'Tú'}, ${texts[i]}`).join('. ');
}

/** The exercise explained, for the first time or when asked for with the «i». */
export function explanationLines(exercise: Exercise): string[] {
  return [`${exercise.name}.`, exercise.setup, ...exercise.steps, exercise.care].filter(Boolean);
}

export const explainAgain = (exercise: Exercise, calm = false): TimedLine[] => chain(explanationLines(exercise), 0, calm);

type NameOf = (member: MemberId) => string | null;
type Explained = Pick<ExplainStep, 'full' | 'work' | 'sets'> & { exercise: Exercise | undefined };

const BUILD_UP = 'Antes, una o dos series con la mitad del peso.';
/** So few repetitions are only asked for with the weights of the strength goal. */
const HEAVY_REPS = 6;
const isHeavy = ({ item, reps, kg }: SetWork): boolean => item.block === 'main' && reps !== null && reps <= HEAVY_REPS && !!kg;

export function explainTexts({ full, work, exercise }: Explained, name: NameOf): string[] {
  const asked = forEach(work, name, (w) => (w.item.sets > 1 ? `${countWords(w.item.sets, 'serie', 'series', 'feminine')} de ` : '') + doseWords(w, exercise));
  const heavy = work.filter(isHeavy);
  return [
    ...(exercise ? (full ? explanationLines(exercise) : [`Ahora, ${lower(exercise.name)}.`]) : []),
    ...(asked ? [`${capital(asked)}.`] : []),
    ...(exercise?.load && work.some((w) => w.kg === null) ? ['Empieza con poco peso.'] : []),
    ...(heavy.length === work.length ? heavy.slice(0, 1).map(() => BUILD_UP) : heavy.map((w) => withName(BUILD_UP, name(w.member)))),
  ];
}

export const YOUR_TURN = 'Ahora te toca a ti.';
export const GET_READY = 'Prepárate.';
/** From «Prepárate» to the start. */
export const READY_MS = 2_500;

/** Seconds an explanation takes, with room for the names (any phone must reach the same number). */
export function explanationSec(about: Explained, calm: boolean): number {
  const texts = [withName(YOUR_TURN, 'Fernando'), ...explainTexts(about, () => 'Fernando')];
  const last = chain([...texts, ''], 500, calm).at(-1)!;
  return Math.ceil((last.atMs + READY_MS) / 1000);
}
