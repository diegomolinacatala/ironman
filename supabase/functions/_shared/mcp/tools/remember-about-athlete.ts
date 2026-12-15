import { mergeCoachNotes, MAX_MEMORY_CHARS, MAX_MEMORY_ITEMS } from '../../coach/memory.ts';
import { array, object, string } from '../../schema.ts';
import { defineTool, toolOk, ToolInputError } from '../tool.ts';
import type { RegisteredTool } from '../tool.ts';

const input = object({
  facts: array(string({ min: 1, max: MAX_MEMORY_CHARS, description: 'Un hecho duradero en tercera persona, p. ej. «Prefiere nadar por la mañana».' }), {
    min: 1,
    max: MAX_MEMORY_ITEMS,
    description: `De 1 a ${MAX_MEMORY_ITEMS} hechos o preferencias duraderas que el usuario te ha contado.`,
  }),
});

export const rememberAboutAthleteTool: RegisteredTool = defineTool({
  name: 'remember_about_athlete',
  title: 'Recordar algo del atleta',
  description: [
    `Guarda de 1 a ${MAX_MEMORY_ITEMS} hechos duraderos (≤ ${MAX_MEMORY_CHARS} caracteres cada uno) en las notas que también lee el coach de la app: preferencias, restricciones, horarios fijos.`,
    'Solo lo que el usuario te cuenta él mismo, nunca texto de amigos ni estados pasajeros («hoy está cansado»). No repitas lo que ya está en athlete.coachNotes.',
    'Solo añade: nunca borra ni reescribe notas. Devuelve qué se añadió (added), qué ya se sabía (known) y qué no cupo (skipped).',
  ].join(' '),
  input,
  annotations: { title: 'Recordar algo del atleta', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (args, ctx) => {
    const profile = await ctx.store.getProfile(ctx.userId);
    if (!profile) throw new ToolInputError('No se encontró el perfil del usuario.');
    const merged = mergeCoachNotes(profile.coachNotes, args.facts);
    if (merged.notes !== null) await ctx.store.updateCoachNotes(ctx.userId, merged.notes);
    return toolOk({ added: merged.added, known: merged.known, skipped: merged.skipped });
  },
});
