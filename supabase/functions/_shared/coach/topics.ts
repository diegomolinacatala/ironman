/**
 * What the athlete's message is about, decided by code (docs/COACH.md §4.4):
 * only the rule blocks of those topics travel in the system prompt (prompt.ts),
 * so a simple question costs a fraction of the neurons. When in doubt the topic
 * is included: a rule that is not needed costs tokens, a rule that is missing
 * costs a wrong answer. Spanish of Spain, accents optional. Pure.
 */
import { wantsPlanChange, wantsUndo } from './intent.ts';

/**
 * change = the message asks to touch the plan (plan rules); build = it may add or restructure a
 * session (prescription rules); undo = «deshaz lo último» (the inverse changes travel in the dossier).
 */
export type CoachTopic = 'change' | 'build' | 'undo' | 'health' | 'friends' | 'weather' | 'season' | 'status' | 'nutrition' | 'food';

/** The slice of the planning context that tells whether health rules matter even if the message does not say it. */
export interface TopicContext {
  friends: readonly { name: string }[];
  lifeEvents?: readonly unknown[];
  wellness?: { illness?: unknown; stressSleep?: unknown } | null;
  relief?: readonly { decision?: unknown; reasons?: readonly unknown[] }[];
}

const fold = (text: string): string =>
  text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');

const HEALTH_RE =
  /\b(?:dolor\w*|duel\w*|molest\w*|lesi\w*|lesion\w*|tendin\w*|contractur\w*|sobrecarg\w*|rodilla|tobillo|gemelo|aquiles|cadera|espalda|hombro|cuello|pie|periostitis|fisio\w*|medic\w*|enferm\w*|mal[oa]s?|fiebre|febr\w*|resfri\w*|constip\w*|gripe|catarro|tos|garganta|mareo\w*|nausea\w*|palpit\w*|falta\s+de\s+aire|cansad\w*|cansanc\w*|fatig\w*|agotad\w*|reventad\w*|sin\s+energia|sueno|dorm\w*|duerm\w*|insomni\w*|descans\w*|estres\w*|ansied\w*|agobi\w*|examen\w*|oposici\w*|trabajo|viaj\w*|vuelo|padel|tenis|futbol|partido|baloncesto|boda|cena|vfc|hrv|reposo|pulso|bateria|readiness|recuper\w*|lesionad\w*|operacion|cirug\w*|vacuna\w*|sintoma\w*|me\s+encuentro|me\s+siento|no\s+puedo|no\s+me\s+da)\b/;
const FRIENDS_RE = /\b(?:amig\w*|colega\w*|quedada\w*|quedar\w*|quedamos|coincid\w*|juntos|juntas|entren\w*\s+con|invit\w*|acept\w*|compa[nñ]er\w*|grupo|en\s+grupo|nos\s+vemos)\b/;
const WEATHER_RE = /\b(?:llov\w*|lluvi\w*|tiempo|viento|ventos\w*|rachas?|calor|fr[ií]o|helad\w*|nieve|nubl\w*|tormenta\w*|clima\w*|prevision\w*|temperatura\w*|mojad\w*|aire\s+libre|sal(?:go|ir|imos|dre)|rodar|rodillo|cinta)\b/;
const SEASON_RE =
  /\b(?:semanas|(?:pr[oó]xima|siguiente)\s+semana|semana\s+(?:que\s+viene|de\s+(?:descarga|carga)|libre)|tipo\s+de\s+semana|mes(?:es)?|temporada|plan\s+general|periodiz\w*|taper|afin\w*|descarga|volumen|fase|bloque|objetivo\w*|prepar\w*|competi\w*|prueba|triatl\w*|ironman|media\s+distancia|distancia\s+completa|marat\w*|10\s?k|5\s?k|carrera\s+(?:a|b|c|del|de|objetivo)|mi\s+carrera|la\s+carrera|pr[oó]xima\s+carrera|dorsal|fecha\s+de\s+la)\b/;
const STATUS_RE =
  /\b(?:c[oó]mo\s+(?:voy|estoy|va|ha\s+ido|fue|me\s+ha\s+ido|llevo)|qu[eé]\s+tal|resumen|balance|progres\w*|evoluci\w*|forma|carga|sensaci\w*|cumpl\w*|llevo|he\s+hecho|hice|ayer|ritmo|desacople|vatios|pulsaciones|ppm|zona|zonas|umbral|ftp|analiz\w*|valor\w*|revis\w*|feedback|mejor\w*|peor\w*|bien|mal|toca|tocaba|sesi[oó]n|entreno|esta\s+semana)\b/;
/** The request may create or restructure a session: add, replace, soften, plan, or an injury/trip/illness to plan around. */
const BUILD_RE =
  /\b(?:a[nñ]ad\w*|agreg\w*|m[eé]t(?:e|eme|er|elo|ela)|pon(?:me|er)?\s+(?:un|una|otro|otra|algo)|sustitu\w*|reemplaz\w*|cambia\w*\s+(?:\w+\s+){1,5}por|suaviz\w*|mas\s+(?:suave|facil|ligero|tranquilo)|nuev[oa]s?|planific\w*|prepar\w*|organiz\w*|genera\w*|dise[nñ]a\w*|lesi\w*|duele\w*|dolor\w*|molest\w*|viaj\w*|vuelo|enferm\w*|fiebre|fatal|gripe|resfri\w*)\b/;
const NUTRITION_RE =
  /\b(?:com(?:er|o|ida|idas|i|ido)|nutri\w*|hidrat\w*|beb(?:er|o|e)|agua|desayun\w*|almuerz\w*|cen(?:a|ar|o)|merend\w*|gel(?:es)?|carbohidr\w*|proteina\w*|dieta|calori\w*|peso|ayun\w*|suplement\w*|cafe\w*|cafeina|sales|isoton\w*|barrita\w*|ingesta|energia)\b/;

const FOOD_RE = /\b(?:recetas?|menus?|cen\w+|merien\w*|almuerz\w*|snacks?|pic(?:ar|oteo)|batidos?|alergi\w*|intoleran\w*|(?:que|puedo|me) tom(?:o|ar)|nevera|compra|cocin\w*)\b/;

/**
 * Really about eating, not just a «¿cómo voy?» (which folds to «como»): only then do the athlete's meals,
 * weight and targets travel to the AI (diet and allergies always do, dossier.ts). The looser `nutrition` topic keeps choosing the prompt's rules.
 */
function asksAboutFood(folded: string): boolean {
  return /\b(?:que|cuanto) (?:\w+ )?como\b/.test(folded) || FOOD_RE.test(folded) || NUTRITION_RE.test(folded.replace(/\bcomo\b/g, ' '));
}

function mentionsFriend(folded: string, friends: readonly { name: string }[]): boolean {
  return friends.some((f) => {
    const first = fold(f.name).split(/\s+/)[0] ?? '';
    return first.length >= 3 && new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(folded);
  });
}

/** True when the context carries a health signal (injury or illness logged, illness or stress-sleep flag, relief to ask). */
function healthSignal(context: TopicContext): boolean {
  const events = context.lifeEvents?.length ?? 0;
  const relief = (context.relief ?? []).some((r) => (r.reasons?.length ?? 0) > 0);
  return events > 0 || Boolean(context.wellness?.illness) || Boolean(context.wellness?.stressSleep) || relief;
}

/** The topics of a chat message. Never empty for a non-empty message: a vague one is treated as a «cómo voy». */
export function topicsOf(message: string | undefined, context: TopicContext): Set<CoachTopic> {
  const topics = new Set<CoachTopic>();
  const text = (message ?? '').trim();
  if (!text) return topics;
  const folded = fold(text);
  if (wantsPlanChange(text)) topics.add('change');
  if (wantsUndo(text)) topics.add('undo');
  if (BUILD_RE.test(folded)) topics.add('build');
  if (HEALTH_RE.test(folded)) topics.add('health');
  if (FRIENDS_RE.test(folded) || mentionsFriend(folded, context.friends)) topics.add('friends');
  if (WEATHER_RE.test(folded)) topics.add('weather');
  if (SEASON_RE.test(folded)) topics.add('season');
  if (STATUS_RE.test(folded)) topics.add('status');
  if (NUTRITION_RE.test(folded)) topics.add('nutrition');
  if (asksAboutFood(folded)) topics.add('food');
  if (topics.size === 0) topics.add('status');
  // A health signal in the data (injury logged, illness flag, relief to ask) always brings the health rules.
  if (healthSignal(context)) topics.add('health');
  return topics;
}
