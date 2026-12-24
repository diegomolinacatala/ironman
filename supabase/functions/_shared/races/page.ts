/**
 * What the official page of a race says about its next edition (pure): date, registration state,
 * opening day and registration link. Only facts, and only with explicit evidence: when the page
 * is not clear the state is 'unknown' and the app just links to it. Spanish, Valencian/Catalan
 * and English wording. The page is untrusted text: nothing in it is ever run or stored whole.
 */
import { addDays, diffDays, isISODate, weekdayOf } from '../planning/domain/dates.ts';
import type { ISODate, RegistrationState } from '../types.ts';

const MONTHS = [
  ['enero', 'gener', 'january', 'ene', 'jan'],
  ['febrero', 'febrer', 'february', 'feb'],
  ['marzo', 'marc', 'march', 'mar'],
  ['abril', 'april', 'abr', 'apr'],
  ['mayo', 'maig', 'may'],
  ['junio', 'juny', 'june', 'jun'],
  ['julio', 'juliol', 'july', 'jul'],
  ['agosto', 'agost', 'august', 'ago', 'aug'],
  ['septiembre', 'setiembre', 'setembre', 'september', 'sept', 'sep'],
  ['octubre', 'october', 'oct'],
  ['noviembre', 'novembre', 'november', 'nov'],
  ['diciembre', 'desembre', 'december', 'dic', 'dec', 'des'],
];
const MONTH_OF = new Map(MONTHS.flatMap((names, i) => names.map((n) => [n, i + 1] as const)));
const MONTH = [...MONTH_OF.keys()].sort((a, b) => b.length - a.length).join('|');
/** Day (first of «2-4 abril», «8 y 9 de mayo»), month and optional year; or dd/mm/yyyy. */
const DATE = String.raw`(?:(\d{1,2})(?:\s*(?:-|y|i|al|&)\s*\d{1,2})?(?:st|nd|rd|th)?[\s.\-/]*(?:de\s+|d'|of\s+)?(${MONTH})\b\.?(?:[\s,.\-/]*(?:de\s+|del\s+)?(20\d\d))?|(\d{1,2})[/.-](\d{1,2})(?:[/.-](20\d\d|\d\d)\b)?)`;

export interface PageDate {
  date: ISODate;
  /** The year was written next to it. */
  dated: boolean;
  index: number;
}

const iso = (y: number, m: number, d: number): ISODate | null => {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isISODate(s) ? s : null;
};

/** `from`: first day of the year a date without year belongs to. */
function toDate(match: RegExpMatchArray, at: number, from: ISODate): PageDate | null {
  const [d1, name, y1, d2, m2, y2] = match.slice(at, at + 6);
  const day = Number(d1 ?? d2);
  const month = name ? (MONTH_OF.get(name) ?? 0) : Number(m2);
  const written = y1 ?? y2;
  if (written) {
    const date = iso(written.length === 2 ? 2000 + Number(written) : Number(written), month, day);
    return date ? { date, dated: true, index: match.index ?? 0 } : null;
  }
  const year = Number(from.slice(0, 4));
  const same = iso(year, month, day);
  const date = same && same < from ? iso(year + 1, month, day) : same;
  return date ? { date, dated: false, index: match.index ?? 0 } : null;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', agrave: 'à', egrave: 'è', ograve: 'ò', ordf: 'ª', ordm: 'º', middot: '·' };
const decode = (s: string): string =>
  s.replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]{2,8}));/gi, (all, dec, hex, name) => {
    if (name) return ENTITIES[String(name).toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
/** Lower case, no accents, single spaces: what every pattern below expects. */
const plain = (s: string): string => decode(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’`´]/g, "'").replace(/\s+/g, ' ').trim();
const tagless = (html: string): string => html.replace(/<[^<>]{0,2000}>/g, ' ');

/** Drops every `open … close` block in one pass (a lazy regex would be quadratic on a hostile page). */
function dropBlocks(html: string, open: string, close: string): string {
  const lower = html.toLowerCase();
  let out = '';
  let at = 0;
  for (let from = lower.indexOf(open); from >= 0; from = lower.indexOf(open, at)) {
    out += `${html.slice(at, from)} `;
    const to = lower.indexOf(close, from + open.length);
    if (to < 0) return out;
    at = to + close.length;
  }
  return out + html.slice(at);
}

/** No race page has more text; a crafted one could still take seconds of CPU. */
const TEXT_MAX = 200_000;

export function pageText(html: string): string {
  const body = ['script', 'style', 'noscript', 'svg', 'template'].reduce((h, tag) => dropBlocks(h, `<${tag}`, `</${tag}>`), dropBlocks(html, '<!--', '-->'));
  // A word of thousands of letters would make the patterns below quadratic; no real one is this long.
  return plain(tagless(body)).replace(/\w{40,}/g, ' ').slice(0, TEXT_MAX);
}

/** Start dates of the schema.org events of the page. */
function structuredDates(html: string): ISODate[] {
  const blocks = html.split(/<script\b/i).slice(1).filter((b) => b.slice(0, 300).toLowerCase().includes('application/ld+json'));
  const out: ISODate[] = [];
  const visit = (node: unknown, depth: number): void => {
    if (depth > 6 || typeof node !== 'object' || node === null) return;
    if (Array.isArray(node)) return node.slice(0, 50).forEach((n) => visit(n, depth + 1));
    const r = node as Record<string, unknown>;
    if (/event/i.test(String(r['@type'] ?? '')) && typeof r.startDate === 'string' && isISODate(r.startDate.slice(0, 10))) out.push(r.startDate.slice(0, 10));
    for (const value of Object.values(r)) visit(value, depth + 1);
  };
  for (const block of blocks.slice(0, 10)) {
    try {
      visit(JSON.parse(block.slice(block.indexOf('>') + 1).split(/<\/script/i)[0] ?? ''), 0);
    } catch {
      // Broken JSON-LD is common: the text of the page is read anyway.
    }
  }
  return out;
}

/** A date next to these words is about something else than race day. */
const NOT_RACE_DAY = /(hasta|recogida|entrega|plazo|cierre|limite|inscri\w*|dorsal\w*|apertura|abr\w+|publicad\w*|actualizad\w*|del?|desde|a partir|tarifa|precio|euros?|€|fins|until|celebrad\w*|disputad\w*|pasad\w*)[^.;|]{0,30}$/;
/** «el día 14…», «se celebrará el …»: the page says that this is the day. */
const RACE_DAY = /(se (?:celebrara|disputara|correra|celebra|disputa|corre)n?|tendra lugar|fecha|se celebrara|save the date|sera el|dia de la (?:carrera|prueba))[^.;|]{0,60}$/;
/** How far from the anniversary of the last edition a race usually moves. */
const DRIFT_DAYS = 45;

/** `known`: day already published; while the page keeps showing it, other days are side events. */
function raceDate(html: string, text: string, today: ISODate, usual: ISODate, known: ISODate | null): ISODate | null {
  const near = (d: ISODate) => d >= today && Math.abs(diffDays(d, usual)) <= DRIFT_DAYS;
  const structured = structuredDates(html).find(near);
  if (structured) return structured;
  const votes = new Map<ISODate, number>();
  for (const match of text.matchAll(new RegExp(DATE, 'g'))) {
    const found = toDate(match, 1, today);
    if (!found || !near(found.date)) continue;
    const before = text.slice(Math.max(0, found.index - 80), found.index);
    const says = RACE_DAY.test(before);
    if (!says && NOT_RACE_DAY.test(before)) continue;
    // Without a year it only counts on the usual weekday and right after the year of the edition.
    if (!found.dated && !(weekdayOf(found.date) === weekdayOf(usual) && text.slice(Math.max(0, found.index - 160), found.index + 160).includes(usual.slice(0, 4)))) continue;
    votes.set(found.date, (votes.get(found.date) ?? 0) + (says ? 3 : 1) + (weekdayOf(found.date) === weekdayOf(usual) ? 1 : 0));
  }
  if (known && votes.has(known)) return known;
  return [...votes].sort((a, b) => b[1] - a[1] || Math.abs(diffDays(a[0], usual)) - Math.abs(diffDays(b[0], usual)))[0]?.[0] ?? null;
}

const ENTRIES = String.raw`(?:inscripci\w+|inscribir\w*|dorsal\w*|registrations?|entries)`;
const OPEN = new RegExp(String.raw`${ENTRIES}(?: \d{4})? (?:ya )?(?:esta[n]? )?(?:ya |ja |now |is |are )*(?:abiert|obert|open\b)|(?:abiert[ao]s?|obert\w*) (?:ya |ja )?(?:las |les |el plazo de |el periodo de )?inscripci|ya (?:te )?(?:puedes|podeis|se puede) (?:inscribir|apuntar)|ja (?:et )?(?:pots|podeu|es pot) inscriure`);
const CLOSED = new RegExp(String.raw`${ENTRIES}(?: \d{4})? (?:ya |ja )?(?:esta[n]? )?(?:cerrad|tancad|closed|finalizad)|(?:cerrad[ao]s?|tancad\w*) (?:las |les |el plazo de )?inscripci|plazo (?:de inscripcion )?(?:cerrado|finalizado)`);
const SOLD_OUT = /(?:dorsales|inscripciones|plazas|entradas) (?:ya )?(?:estan )?agotad|agotad[ao]s? (?:todos |todas )?(?:los |las )?(?:dorsales|inscripciones|plazas)|\bsold ?out\b|(?:dorsals|places|inscripcions) (?:ja )?exhaurid/;
const SOON = new RegExp(String.raw`${ENTRIES}(?: \d{4})?[ :·.-]{1,4}(?:muy pronto|pronto|proximamente|properament|coming soon)|(?:muy pronto|proximamente|properament|coming soon)[ :·.-]{1,4}(?:apertura de |abriremos |se abren |obertura d')?(?:las |les )?inscripci`);
/** «inscripciones abiertas a partir del 15 de septiembre»: clear even with a price in the same sentence. */
const OPEN_FROM = new RegExp(String.raw`${ENTRIES}[^.;|]{0,30}?(?:abiertas|obertes) (?:a partir del?|desde el|des del?|del) (?:proxim[oa]? )?(?:dia )?[^.;|\d]{0,12}?${DATE}`);
const OPENS_ON = [
  OPEN_FROM,
  new RegExp(String.raw`\b${DATE},? (?:se abren|abrimos|abriremos|se abriran|s'obrin|s'obriran|obrim)\b[^.;|]{0,20}?${ENTRIES}`),
  new RegExp(String.raw`(?:abri(?:mos|ran|ra|remos|r)|(?:se )?abren?|apertura|obrim|obrin|obriran|obertura|opens?)\b[^.;|]{0,40}?${ENTRIES}[^.;|]{0,60}?\b${DATE}`),
  new RegExp(String.raw`${ENTRIES}[^.;|]{0,30}?\b(?:se )?(?:abri(?:ran|ra|remos)|abren?|apertura|obrin|obriran|opens?|(?:abiertas|obertes) (?:a partir del?|desde el))\b[^.;|\d]{0,40}?${DATE}`),
  new RegExp(String.raw`(?:plazo|periodo|termini) d(?:e |')inscripci\w*[^.;|\d]{0,20}? (?:a partir del?|desde el|des del) (?:dia )?${DATE}`),
];
/** Bib pickup, prices, changes and deadlines have dates of their own in the same sentences. */
const NOT_OPENING = /recogida|recollida|entrega|cambi|canvi|cesion|devoluc|precio|preu|tarifa|euros?\b|€|hasta|fins|until|cierr|cierre|limite|segund|tercer|ultim/;
/** «A partir del 1 de enero: 18 €» under a heading: a price step. */
const PRICE_NEXT = /^[: ]{0,3}\d+(?:[.,]\d+)? ?(?:€|euros?)/;
const PICKUP = /recogida|recollida|entrega/;
/** Closer to the race than this, an «opening» is something else that opens (the fair, the bib pickup). */
const OPENING_MIN_DAYS = 10;
/** «del 16/09/2026 al 31/10/2026» in the price table: a registration period with its two ends. */
const PERIOD = new RegExp(String.raw`\bdel? (?:dia )?${DATE} (?:al?|hasta el?) (?:dia )?${DATE}`, 'g');
/** Registrations open at most this long before the race: an older announcement is of another edition. */
const OPENING_MAX_DAYS = 364;

/** `sure`: the day of the race is published. If not, an opening without year may be last year's. */
function openingDay(text: string, race: ISODate, sure: boolean): ISODate | null {
  for (const pattern of OPENS_ON) {
    const first = addDays(race, -OPENING_MAX_DAYS);
    const last = addDays(race, -OPENING_MIN_DAYS);
    for (const match of text.matchAll(new RegExp(pattern, 'g'))) {
      const sentence = text.slice(Math.max(0, match.index - 60), match.index).split(/[.;|]/).pop() + match[0];
      if ((pattern === OPEN_FROM ? PICKUP : NOT_OPENING).test(sentence) || PRICE_NEXT.test(text.slice(match.index + match[0].length, match.index + match[0].length + 20))) continue;
      const found = toDate(match, 1, first);
      if (found && (found.dated || sure) && found.date >= first && found.date <= last) return found.date;
    }
  }
  return null;
}

function inPeriod(text: string, today: ISODate): boolean {
  for (const match of text.matchAll(PERIOD)) {
    const around = text.slice(Math.max(0, (match.index ?? 0) - 400), match.index);
    const from = toDate(match, 1, today);
    const to = toDate(match, 7, today);
    if (from?.dated && to?.dated && from.date <= today && today <= to.date && /inscripci/.test(around)) return true;
  }
  return false;
}

const LINK_TEXT = /inscri|dorsal|apuntate|register|registration|sign ?up/;
/** Menu labels and buttons are short; a longer link is a news headline. */
const LINK_LABEL_MAX = 45;
const LINK_NOT = /recogida|recollida|comprova|comproba|consulta|listad|condicion|normativa|reglament|entrenamiento|volunta|newsletter|boletin|gestiona|cambi|cesion|anula|cancel|privad|mis inscripciones|preinscri/;
const LINK_HREF_NOT = /my-registration|recollida|recogida|infantil|\bkids|family|breakfast|(?:^|[/-])mini-|docs\.google|forms\.gle|\.(?:pdf|jpe?g|png|docx?)(?:$|\?)|mailto:|tel:|javascript:|(?:facebook|instagram|twitter|youtube|whatsapp|t\.me)\b/i;
const PLATFORM = /rockthesport|sportmaniacs|njuko|eventrid|avaibook|deporticket|runedia|trackingsport|cronochip|chiplevante|inscripciones|inscription|evento|event\//i;

/** Organisers with several races link to all of them from every page. */
const PLACES = 'coruna|albacete|burriana|peniscola|gandia|benicassim|benidorm|alicante|almeria|badajoz|barcelona|bilbao|burgos|caceres|cadiz|castello|cordoba|cuenca|girona|granada|guadalajara|huelva|huesca|jaen|leon|lleida|logrono|madrid|malaga|murcia|oviedo|palencia|palma|pamplona|salamanca|santander|segovia|sevilla|soria|tarragona|tenerife|teruel|toledo|valencia|valladolid|vitoria|zamora|zaragoza'.split('|');
const COMMON = new Set(['carrera', 'media', 'mitja', 'maraton', 'marato', 'trail', 'popular', 'triatlon', 'triathlon', 'duatlon', 'cursa', 'volta', 'travesia', 'inscripcion', 'inscripciones', 'evento']);
const words = (s: string): string[] => plain(s).split(/[^a-z0-9]+/).filter(Boolean);

/** The registration link of the page for this race and edition; null when it could be another race's. */
function entryLink(html: string, base: string, year: string, race: Pick<RaceIdentity, 'name' | 'city'>): string | null {
  const city = words(race.city).filter((w) => w.length > 3);
  const own = new Set([...words(race.name), ...city].filter((w) => w.length > 3 && !COMMON.has(w)));
  const isDuathlon = /duatl/.test(plain(race.name));
  let best: { href: string; score: number; slug: string; city: boolean; tied: boolean } | null = null;
  for (const piece of html.split(/<a(?=\s)/i).slice(1)) {
    const end = piece.indexOf('>');
    if (end < 0 || end > 2000) continue;
    const attrs = piece.slice(0, end);
    const inner = piece.slice(end + 1, end + 1500).split(/<\/a/i)[0];
    const raw = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    const label = plain(tagless(`${inner} ${/\b(?:title|aria-label)\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? ''}`));
    const target = decode((raw?.[1] ?? raw?.[2] ?? '').trim());
    if (!target || target.startsWith('#') || label.length > LINK_LABEL_MAX || !LINK_TEXT.test(label) || LINK_NOT.test(label) || LINK_HREF_NOT.test(target)) continue;
    let url: URL;
    try {
      url = new URL(target, base);
    } catch {
      continue;
    }
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:' || url.href.length > 300) continue;
    // Last year's registration page, or another race's.
    if (/20\d\d/.test(url.pathname) && !url.pathname.includes(year)) continue;
    const slug = words(url.pathname).filter((w) => !/^\d+k?$/.test(w));
    if (slug.some((w) => PLACES.includes(w) && !own.has(w)) || (slug.includes('duatlon') && !isDuathlon)) continue;
    const mine = new Set([...slug, ...words(label)].filter((w) => own.has(w))).size;
    const score = 1 + (url.href.includes(year) || label.includes(year) ? 4 : 0) + (PLATFORM.test(url.href) ? 2 : 0) + 2 * mine;
    const next = { href: url.href, score, slug: slug.join('-'), city: city.some((w) => slug.includes(w)), tied: false };
    if (!best || score > best.score) best = next;
    else if (score === best.score && next.slug !== best.slug && url.href.includes(year)) best.tied = true;
  }
  return best && !(best.tied && !best.city) ? best.href : null;
}

export interface PageFacts {
  date: ISODate | null;
  says: RegistrationState;
  opensOn: ISODate | null;
  entry: string | null;
}

export interface RaceIdentity {
  name: string;
  city: string;
  /** Published day of the next edition, if known. */
  date: ISODate | null;
}

/** `usual`: the expected day of the next edition (published, or estimated from the last one). */
export function readRacePage(rawHtml: string, url: string, today: ISODate, usual: ISODate, race: RaceIdentity): PageFacts {
  const html = dropBlocks(rawHtml, '<!--', '-->');
  const text = pageText(html);
  const date = raceDate(html, text, today, usual, race.date);
  const day = date ?? race.date;
  const opensOn = openingDay(text, day ?? usual, day !== null);
  const open = OPEN.test(text) || inPeriod(text, today);
  const sold = SOLD_OUT.test(text);
  let says: RegistrationState = 'unknown';
  // The day itself, only once the page says so: nobody publishes the hour in a readable way.
  if (opensOn && (opensOn > today || (opensOn === today && !open))) says = 'soon';
  // «Agotado» for one distance and «abiertas» for another: not clear, so nothing is said.
  else if (sold) says = open ? 'unknown' : 'sold_out';
  else if (open || opensOn) says = 'open';
  else if (CLOSED.test(text)) says = 'closed';
  else if (SOON.test(text)) says = 'soon';
  return { date, says, opensOn, entry: entryLink(html, url, (day ?? usual).slice(0, 4), race) };
}
