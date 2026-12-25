/**
 * How the coach figure looks (Tú › Aspecto): name, body, skin, hair and the clothes and accessories of each kit.
 * Pure data and validation; the drawing is `CoachFigure.tsx`.
 */
import { BUDDY_GEARS, type BuddyGear } from './buddyModel';

export const SKIN_TONES = [
  { label: 'Muy clara', color: '#F6D3B3' },
  { label: 'Clara', color: '#E9B98F' },
  { label: 'Media', color: '#C98F62' },
  { label: 'Morena', color: '#9A643F' },
  { label: 'Oscura', color: '#6B4530' },
] as const;

export const HAIR_COLORS = [
  { label: 'Negro', color: '#221C1A' },
  { label: 'Castaño', color: '#5A3B22' },
  { label: 'Rubio', color: '#D9A441' },
  { label: 'Pelirrojo', color: '#A8432A' },
  { label: 'Gris', color: '#A3A3A3' },
] as const;

export const BODIES = [
  { value: 'man', label: 'Hombre' },
  { value: 'woman', label: 'Mujer' },
] as const;
export type Body = (typeof BODIES)[number]['value'];

/** The first one of each list is the default of that body. */
export const HAIR_STYLES = {
  man: [
    { value: 'short', label: 'Corto' },
    { value: 'fade', label: 'Degradado' },
    { value: 'quiff', label: 'Tupé' },
    { value: 'side', label: 'Raya al lado' },
    { value: 'curly', label: 'Rizado' },
    { value: 'mane', label: 'Melena' },
    { value: 'topknot', label: 'Moño' },
    { value: 'buzz', label: 'Rapado' },
    { value: 'none', label: 'Sin pelo' },
  ],
  woman: [
    { value: 'long', label: 'Largo' },
    { value: 'bob', label: 'Media melena' },
    { value: 'ponytail', label: 'Coleta' },
    { value: 'bun', label: 'Moño' },
    { value: 'braids', label: 'Trenzas' },
    { value: 'curls', label: 'Rizado' },
    { value: 'pixie', label: 'Corto' },
    { value: 'none', label: 'Sin pelo' },
  ],
} as const;
export type HairStyle = (typeof HAIR_STYLES)[Body][number]['value'];

export interface Option {
  value: string;
  label: string;
}

/** Colours of clothes and accessories; `sport` = the colour of the day's sport. */
export const KIT_COLORS: readonly (Option & { color: string | null })[] = [
  { value: 'sport', label: 'Del deporte', color: null },
  { value: 'black', label: 'Negro', color: '#1D1F24' },
  { value: 'white', label: 'Blanco', color: '#F4F4F2' },
  { value: 'sand', label: 'Arena', color: '#DCC39B' },
  { value: 'red', label: 'Rojo', color: '#C93A35' },
  { value: 'orange', label: 'Naranja', color: '#E8792B' },
  { value: 'yellow', label: 'Amarillo', color: '#F0C52E' },
  { value: 'green', label: 'Verde', color: '#3C9A5F' },
  { value: 'blue', label: 'Azul', color: '#2F6FD0' },
  { value: 'pink', label: 'Rosa', color: '#E27BA8' },
];

export interface KitSlot {
  id: string;
  title: string;
  /** The first one is the default. */
  options: readonly Option[];
}

const colorSlot = (id: string, title: string, first = 'sport'): KitSlot => ({
  id,
  title,
  options: [...KIT_COLORS].sort((a, b) => Number(b.value === first) - Number(a.value === first)),
});

const NOTHING: Option = { value: 'none', label: 'Nada' };
const SHADES: readonly Option[] = [
  { value: 'sport', label: 'Deportivas' },
  { value: 'mirror', label: 'De espejo' },
];
const NO_SHADES: Option = { value: 'none', label: 'Sin gafas' };
const WATCH: Option = { value: 'watch', label: 'Reloj' };

/** What can be chosen in each kit. Colours have the id `headColor` / `topColor`. */
export const KIT_SLOTS: Record<BuddyGear, readonly KitSlot[]> = {
  swim: [
    { id: 'head', title: 'Gorro', options: [{ value: 'cap', label: 'Con gorro' }, { value: 'none', label: 'Sin gorro' }] },
    { id: 'eyes', title: 'Gafas', options: [{ value: 'clear', label: 'Claras' }, { value: 'mirror', label: 'De espejo' }, { value: 'mask', label: 'Máscara' }, NO_SHADES] },
    { id: 'top', title: 'Bañador', options: [{ value: 'short', label: 'Corto' }, { value: 'long', label: 'Largo' }, { value: 'wetsuit', label: 'Neopreno' }] },
    colorSlot('headColor', 'Color del gorro'),
    colorSlot('topColor', 'Color del bañador'),
  ],
  bike: [
    { id: 'head', title: 'Casco', options: [{ value: 'road', label: 'De ruta' }, { value: 'aero', label: 'Aero' }, { value: 'cap', label: 'Gorra ciclista' }] },
    { id: 'eyes', title: 'Gafas', options: [...SHADES, NO_SHADES] },
    { id: 'wrist', title: 'Manos', options: [NOTHING, { value: 'gloves', label: 'Guantes' }, WATCH] },
    colorSlot('headColor', 'Color del casco'),
    colorSlot('topColor', 'Color del maillot'),
  ],
  run: [
    { id: 'head', title: 'Cabeza', options: [{ value: 'band', label: 'Cinta' }, { value: 'cap', label: 'Gorra' }, { value: 'visor', label: 'Visera' }, { value: 'headphones', label: 'Cascos' }, NOTHING] },
    { id: 'eyes', title: 'Gafas', options: [NO_SHADES, ...SHADES] },
    { id: 'wrist', title: 'Muñeca', options: [NOTHING, WATCH] },
    { id: 'extra', title: 'Dorsal', options: [{ value: 'none', label: 'Sin dorsal' }, { value: 'bib', label: 'Con dorsal' }] },
    colorSlot('headColor', 'Color de la cabeza'),
    colorSlot('topColor', 'Color de la camiseta'),
  ],
  strength: [
    { id: 'head', title: 'Cabeza', options: [{ value: 'band', label: 'Cinta' }, { value: 'cap', label: 'Gorra al revés' }, { value: 'headphones', label: 'Cascos' }, NOTHING] },
    { id: 'hand', title: 'En la mano', options: [{ value: 'dumbbell', label: 'Mancuerna' }, { value: 'kettlebell', label: 'Pesa rusa' }, NOTHING] },
    { id: 'wrist', title: 'Muñecas', options: [NOTHING, { value: 'wraps', label: 'Muñequeras' }, WATCH] },
    colorSlot('headColor', 'Color de la cabeza'),
    colorSlot('topColor', 'Color de la camiseta'),
  ],
  rest: [
    { id: 'head', title: 'Cabeza', options: [NOTHING, { value: 'beanie', label: 'Gorro de lana' }, { value: 'cap', label: 'Gorra' }, { value: 'headphones', label: 'Cascos' }] },
    { id: 'top', title: 'Ropa', options: [{ value: 'hoodie', label: 'Sudadera' }, { value: 'tee', label: 'Camiseta' }] },
    { id: 'hand', title: 'En la mano', options: [{ value: 'mug', label: 'Taza' }, { value: 'book', label: 'Libro' }, NOTHING] },
    colorSlot('headColor', 'Color de la cabeza', 'orange'),
    colorSlot('topColor', 'Color de la ropa', 'sand'),
  ],
};

export const COACH_NAME_MAX = 20;

export interface BuddyLook {
  /** '' = no name: «el coach» / «la coach». */
  name: string;
  body: Body;
  /** Index in `SKIN_TONES`. */
  skin: number;
  hair: HairStyle;
  /** Index in `HAIR_COLORS`. */
  hairColor: number;
  /** What was chosen, by `<kit>.<slot>`; anything else wears the default. */
  kit: Readonly<Record<string, string>>;
}

export const DEFAULT_LOOK: BuddyLook = { name: '', body: 'man', skin: 1, hair: 'short', hairColor: 1, kit: {} };

/** «el coach», «la coach», «el coach Adrián», «la coach Marta». */
export function coachName(look: Pick<BuddyLook, 'name' | 'body'>): string {
  const base = look.body === 'woman' ? 'la coach' : 'el coach';
  const name = look.name.trim();
  return name ? `${base} ${name}` : base;
}

/** The same at the start of a sentence or as a title. */
export function coachTitle(look: Pick<BuddyLook, 'name' | 'body'>): string {
  const name = coachName(look);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The other body keeps everything but a hairstyle it does not have. */
export function withBody(look: BuddyLook, body: Body): BuddyLook {
  return { ...look, body, hair: hairOf(body, look.hair) };
}

function hairOf(body: Body, hair: unknown): HairStyle {
  return HAIR_STYLES[body].find((style) => style.value === hair)?.value ?? HAIR_STYLES[body][0].value;
}

export function kitValue(look: Pick<BuddyLook, 'kit'>, gear: BuddyGear, id: string): string {
  const slot = KIT_SLOTS[gear].find((s) => s.id === id);
  if (!slot) return 'none';
  const chosen = look.kit[`${gear}.${id}`];
  return (slot.options.find((o) => o.value === chosen) ?? slot.options[0])?.value ?? 'none';
}

/** The colour of a piece (`topColor`, `headColor`) as every drawing of the coach wears it. */
export const kitColor = (look: Pick<BuddyLook, 'kit'>, gear: BuddyGear, id: string, sportColor: string): string =>
  KIT_COLORS.find((c) => c.value === kitValue(look, gear, id))?.color ?? sportColor;

const validIndex = (value: unknown, length: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length;

/** Hairstyles saved before each body had its own. */
const OLD_HAIR: Record<Body, Partial<Record<string, HairStyle>>> = {
  man: { long: 'mane', ponytail: 'topknot', bun: 'topknot' },
  woman: { short: 'pixie' },
};

export function parseBuddyLook(raw: string | null): BuddyLook {
  try {
    const value = JSON.parse(raw ?? '') as Record<string, unknown> | null;
    if (!value || typeof value !== 'object') return DEFAULT_LOOK;
    const body = BODIES.find((b) => b.value === value.body)?.value ?? DEFAULT_LOOK.body;
    const hair = typeof value.hair === 'string' ? value.hair : '';
    const stored = value.kit && typeof value.kit === 'object' ? (value.kit as Record<string, unknown>) : {};
    const kit: Record<string, string> = {};
    for (const gear of BUDDY_GEARS) {
      for (const slot of KIT_SLOTS[gear]) {
        const option = slot.options.find((o) => o.value === stored[`${gear}.${slot.id}`]);
        if (option) kit[`${gear}.${slot.id}`] = option.value;
      }
    }
    return {
      name: typeof value.name === 'string' ? value.name.slice(0, COACH_NAME_MAX) : '',
      body,
      skin: validIndex(value.skin, SKIN_TONES.length) ? value.skin : DEFAULT_LOOK.skin,
      hair: hairOf(body, OLD_HAIR[body][hair] ?? hair),
      hairColor: validIndex(value.hairColor, HAIR_COLORS.length) ? value.hairColor : DEFAULT_LOOK.hairColor,
      kit,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}
