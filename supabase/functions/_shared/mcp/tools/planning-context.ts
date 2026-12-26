import { buildPlanningContext } from '../../planning/context.ts';
import { dateSchema } from '../../planning/changes.ts';
import { boolean, enumOf, object, optional } from '../../schema.ts';
import { defineTool, READ_ONLY, toolOk } from '../tool.ts';
import type { RegisteredTool } from '../tool.ts';

const input = object({
  week_start: optional(
    dateSchema('Cualquier día de la semana a consultar (se normaliza al lunes). Por defecto, la semana actual.'),
  ),
  detail: optional(
    enumOf(
      ['concise', 'detailed'],
      'concise (por defecto): lo necesario para planificar (8 semanas de season), con la dieta, las alergias y el objetivo de comida (food). detailed: añade la prescripción completa y los pasos de cada entreno, 16 semanas de season, 14 días de bienestar, sesiones recientes con plan frente a hecho y nutrición de los últimos 3 días.',
    ),
  ),
  include_next_week: optional(
    boolean('true (por defecto) incluye también la semana siguiente: propose_plan_changes trabaja con 14 días. false para ver solo esta semana.'),
  ),
});

export const getPlanningContextTool: RegisteredTool = defineTool({
  name: 'get_planning_context',
  title: 'Contexto para planificar la semana',
  description: [
    'Primera llamada para planificar o replanificar: devuelve todo lo necesario en una sola. LEE `agenda` PRIMERO: los 14 días uno a uno (ayer, hoy, mañana…) con cada sesión (id, hora, deporte, minutos, zona, estado, con quién), quedadas sin entreno enlazado, franjas ocupadas y huecos libres; es la semana tal como la ve la app.',
    '`now` es la fecha y la hora locales del usuario: «hoy», «ayer» y «mañana» se cuentan desde ahí. `trends` trae VFC, FC en reposo y sueño (último valor frente a su media de 14 y 28 días), la carga de 7 días frente a su media y cuántas sesiones de las últimas dos semanas hizo. `proposals` son las propuestas pendientes o resueltas hace poco (de la app o de Claude): mira si ya hay una pendiente antes de proponer otra.',
    'Después: perfil (nivel, deportes, umbrales, reloj en athlete.watchBrand: garmin o coros), zonas con cifras (athlete.zones por deporte; missing = umbrales que faltan), disponibilidad, su forma de entrenar (athlete.trainingPrefs; respétala; "automático" si no ha elegido), su contexto y notas (athlete.context, athlete.coachNotes; "sin contar" si falta) y carreras objetivo (prioridad A/B/C, días que faltan).',
    'La semana como la ve la app: phase (fase, weekLabel Carga/Más volumen/Descarga…, targetMinutes, runMaxMinutes = tope de carrera a pie, maxDays = días de entreno como mucho, focus) y season (próximas semanas; fixed = no admite ajuste).',
    'Entrenos con id (UUID), fecha, hora, estado (planned/completed/skipped), targets, prescripción (objective/coaching), planVsDone de los completados, completed.fromFile si se analizó el fichero del reloj (desacople aeróbico decouplingPct, deriva de FC hrDriftBpm, potencia normalizada, IF, mejores vatios de 1/5/20/60 min), isKey y quedadas (jointSessionId, partners); también totales planificado/hecho, imprevistos, franjas ocupadas (solo horas), check-ins, métricas del reloj o de Apple Salud con señales de fatiga, carga de las 6 semanas anteriores y amigos.',
    'Los ids de entreno son los workoutId de propose_plan_changes.',
  ].join(' '),
  input,
  annotations: { title: 'Contexto para planificar la semana', ...READ_ONLY },
  handler: async (args, ctx) => {
    const context = await buildPlanningContext(ctx.store, {
      userId: ctx.userId,
      weekStart: args.week_start,
      now: ctx.now(),
      detail: args.detail ?? 'concise',
      // Proposals span 14 days: Claude needs the ids and busy blocks of both weeks.
      includeNextWeek: args.include_next_week ?? true,
    });
    return toolOk({ ...context });
  },
});
