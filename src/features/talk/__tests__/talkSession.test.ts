import { describe, expect, test } from '@jest/globals';

import type { Friend } from '@/domain/types';
import { makeCoachResponse, makeProposal } from '@/features/coach/__tests__/fixtures';
import { MAX_MESSAGE_LENGTH } from '@/features/coach/requests';

import {
  EXAMPLE_PROMPTS,
  MAX_PROPOSAL_NOTE,
  coachHistory,
  initialTalkState,
  openProposal,
  proposalNote,
  resolutionNotice,
  routePrefill,
  talkReducer,
  talkRequest,
  type PendingTurn,
  type TalkState,
  type TalkTurn,
} from '../talkSession';
import { appendDictation, isLive, micCopy, needsSettings, takeFinished } from '../voiceModel';

// 2026-10-27 is a Tuesday: this week starts Monday 2026-10-26.
const TODAY = '2026-10-27';

function pending(id: string, text = 'Me duele la rodilla'): PendingTurn {
  return { id, text, channel: 'voice', request: { mode: 'chat', weekStart: '2026-10-26', message: text, channel: 'voice' } };
}

function turn(id: string, overrides: Partial<TalkTurn> = {}): TalkTurn {
  return { id, text: `pregunta ${id}`, channel: 'text', response: makeCoachResponse({ reply: `respuesta ${id}` }), resolution: null, ...overrides };
}

function sent(state: TalkState, id: string): TalkState {
  return talkReducer(state, { type: 'sent', pending: pending(id) });
}

describe('talk reducer', () => {
  test('starts with the single composer (inputMode kept for compatibility, always text)', () => {
    expect(initialTalkState(true).inputMode).toBe('text');
    expect(initialTalkState(false).inputMode).toBe('text');
  });

  test("hydrate restores today's stored turns before the ones of this visit, without duplicates", () => {
    const visit = { ...initialTalkState(), turns: [turn('t3')] };
    const restored = talkReducer(visit, { type: 'hydrate', turns: [turn('t1'), turn('t2'), turn('t3')] });
    expect(restored.turns.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(talkReducer(visit, { type: 'hydrate', turns: [] })).toBe(visit);
  });

  test('a sent message becomes a turn when its answer arrives', () => {
    const sending = sent({ ...initialTalkState(true), draft: 'x', notice: 'old' }, 't1');
    expect(sending).toMatchObject({ draft: '', notice: null, pending: { id: 't1' } });
    const answered = talkReducer(sending, { type: 'answered', id: 't1', response: makeCoachResponse({ reply: 'Descansa' }) });
    expect(answered.pending).toBeNull();
    expect(answered.turns).toHaveLength(1);
    expect(answered.turns[0]).toMatchObject({ id: 't1', text: 'Me duele la rodilla', channel: 'voice', resolution: null });
    expect(answered.turns[0]?.response.reply).toBe('Descansa');
  });

  test('a cancelled request ignores its late answer and puts the text back in the composer', () => {
    const cancelled = talkReducer(sent(initialTalkState(true), 't1'), { type: 'cancel' });
    expect(cancelled).toMatchObject({ pending: null, inputMode: 'text', draft: 'Me duele la rodilla' });
    expect(talkReducer(cancelled, { type: 'answered', id: 't1', response: makeCoachResponse() })).toBe(cancelled);
    expect(talkReducer(cancelled, { type: 'failed', id: 't1', error: 'x' })).toBe(cancelled);
    expect(talkReducer(initialTalkState(true), { type: 'cancel' })).toEqual(initialTalkState(true));
  });

  test('a failure keeps the request for retry; a new send clears it', () => {
    const failed = talkReducer(sent(initialTalkState(true), 't1'), { type: 'failed', id: 't1', error: 'Sin conexión' });
    expect(failed).toMatchObject({ pending: null, error: 'Sin conexión', failed: { id: 't1' } });
    expect(sent(failed, 't2')).toMatchObject({ error: null, failed: null, pending: { id: 't2' } });
  });

  test('prefill switches to the keyboard and caps the text', () => {
    const state = talkReducer(initialTalkState(true), { type: 'prefill', text: `  ${'a'.repeat(MAX_MESSAGE_LENGTH + 10)}` });
    expect(state.inputMode).toBe('text');
    expect(state.draft).toHaveLength(MAX_MESSAGE_LENGTH);
    expect(talkReducer(state, { type: 'draft', text: 'b'.repeat(MAX_MESSAGE_LENGTH + 1) }).draft).toHaveLength(MAX_MESSAGE_LENGTH);
  });

  test('resolving a proposal records it and shows a confirmation', () => {
    const base = { ...initialTalkState(true), turns: [turn('t1'), turn('t2')] };
    const applied = talkReducer(base, { type: 'resolved', turnId: 't2', resolution: { kind: 'applied', applied: 3, failed: 0 } });
    expect(applied.turns[0]?.resolution).toBeNull();
    expect(applied.turns[1]?.resolution).toEqual({ kind: 'applied', applied: 3, failed: 0 });
    expect(applied.notice).toBe('Hecho: 3 cambios aplicados a tu plan.');
    expect(talkReducer(applied, { type: 'clear_notice' }).notice).toBeNull();
  });

  test('reset starts a new conversation and keeps the input mode', () => {
    const state = { ...initialTalkState(true), inputMode: 'text' as const, turns: [turn('t1')], draft: 'hola' };
    expect(talkReducer(state, { type: 'reset' })).toEqual({ ...initialTalkState(false), inputMode: 'text' });
  });
});

describe('requests and history', () => {
  test('a talk request is a chat for this week with channel and previous turns', () => {
    const prepared = talkRequest('  Mañana no puedo por la tarde ', 'voice', [turn('t1')], TODAY);
    expect(prepared.text).toBe('Mañana no puedo por la tarde');
    expect(prepared.request).toEqual({
      mode: 'chat',
      weekStart: '2026-10-26',
      message: 'Mañana no puedo por la tarde',
      channel: 'voice',
      history: [
        { role: 'user', content: 'pregunta t1' },
        { role: 'assistant', content: 'respuesta t1' },
      ],
    });
    expect(talkRequest('hola', 'text', [], TODAY).request).not.toHaveProperty('history');
  });

  test('friends named in the message (or the previous one) travel as friendIds', () => {
    const david: Friend = {
      friendshipId: 'fs1',
      profile: { id: 'david-id', username: 'davidm', displayName: 'David', avatarUrl: null, sports: [] },
      status: 'accepted',
      direction: 'mutual',
      visibility: 'full',
      createdAt: '2026-10-01T10:00:00.000Z',
    };
    expect(talkRequest('quiero rodar con David', 'voice', [], TODAY, [david]).request.friendIds).toEqual(['david-id']);
    const followUp = talkRequest('¿y el domingo?', 'text', [turn('t1', { text: 'busca hueco con David' })], TODAY, [david]);
    expect(followUp.request.friendIds).toEqual(['david-id']);
    expect(talkRequest('me duele la rodilla', 'text', [], TODAY, [david]).request).not.toHaveProperty('friendIds');
    expect(talkRequest('con David', 'text', [], TODAY).request).not.toHaveProperty('friendIds');
  });

  test('history keeps the newest messages and skips empty ones', () => {
    const turns = Array.from({ length: 8 }, (_, i) => turn(`t${i}`));
    const history = coachHistory(turns);
    expect(history).toHaveLength(10);
    expect(history.at(-1)).toEqual({ role: 'assistant', content: 'respuesta t7' });
    expect(coachHistory([turn('x', { response: makeCoachResponse({ reply: '  ' }) })])).toEqual([{ role: 'user', content: 'pregunta x' }]);
  });

  test('the coach message in the history summarises its proposal and what became of it', () => {
    const proposal = makeProposal({
      changes: [
        { op: 'move', workoutId: 'w-uuid-1', toDate: '2026-10-29', reason: 'Pádel' },
        { op: 'delete', workoutId: 'w-uuid-2', reason: 'Descanso' },
        { op: 'add', workout: { date: '2026-10-30', sport: 'swim', title: 'Técnica', durationMin: 40, intensity: 'recovery' }, reason: 'Piscina' },
        { op: 'update', workoutId: 'w-uuid-3', patch: { title: 'Rodaje suave', durationMin: 40 }, reason: 'Más suave' },
      ],
    });
    const pendingTurn = turn('p', { response: makeCoachResponse({ reply: 'Te propongo esto.', proposal }) });
    const content = coachHistory([pendingTurn])[1]?.content ?? '';
    expect(content).toBe(
      "Te propongo esto.\n\n[Propuesta pendiente: el atleta aún no la ha aceptado: 1) mover w-uuid-1 al jue 29 oct (2026-10-29) — «Pádel»; 2) quitar w-uuid-2 — «Descanso»; 3) añadir «Técnica» el vie 30 oct (2026-10-30) (swim, 40') — «Piscina»; 4) cambiar w-uuid-3 («Rodaje suave», 40') — «Más suave»]",
    );
    const applied = coachHistory([{ ...pendingTurn, resolution: { kind: 'applied', applied: 3, failed: 1 } }])[1]?.content;
    expect(applied).toMatch(/\[Propuesta aplicada en parte \(3 de 4\):/);
    expect(coachHistory([{ ...pendingTurn, resolution: { kind: 'discarded' } }])[1]?.content).toMatch(/Propuesta descartada por el atleta/);
    expect(proposalNote(turn('n'))).toBeNull();
    const many = makeProposal({ changes: Array.from({ length: 40 }, (_, i) => ({ op: 'delete' as const, workoutId: `id-${i}-xxxxxxxxxxxxxxxx`, reason: 'x' })) });
    expect(proposalNote(turn('m', { response: makeCoachResponse({ proposal: many }) }))?.length).toBeLessThanOrEqual(MAX_PROPOSAL_NOTE);
  });

  test('route params: a message prefills, a replan link becomes a request card', () => {
    expect(routePrefill({}, TODAY)).toBeNull();
    expect(routePrefill({ message: '¿Qué ceno?' }, TODAY)).toEqual({ kind: 'draft', text: '¿Qué ceno?' });
    expect(routePrefill({ mode: 'chat' }, TODAY)).toBeNull();
    const replan = routePrefill({ mode: 'replan', lifeEventId: 'e1' }, TODAY);
    expect(replan).toMatchObject({ kind: 'request', prepared: { request: { mode: 'replan', lifeEventId: 'e1' } } });
  });
});

describe('open proposal', () => {
  const proposal = makeProposal({ changes: [{ op: 'delete', workoutId: 'w1', reason: 'Descanso' }] });

  test('only the latest unresolved, pending proposal with changes waits for a decision', () => {
    const withProposal = turn('t2', { response: makeCoachResponse({ proposal }) });
    expect(openProposal({ turns: [turn('t1'), withProposal], pending: null })?.turn.id).toBe('t2');
    expect(openProposal({ turns: [withProposal, turn('t3')], pending: null })).toBeNull();
    expect(openProposal({ turns: [withProposal], pending: pending('t4') })).toBeNull();
    expect(openProposal({ turns: [{ ...withProposal, resolution: { kind: 'discarded' } }], pending: null })).toBeNull();
    const empty = turn('t5', { response: makeCoachResponse({ proposal: makeProposal() }) });
    expect(openProposal({ turns: [empty], pending: null })).toBeNull();
    const applied = turn('t6', { response: makeCoachResponse({ proposal: { ...proposal, status: 'applied' } }) });
    expect(openProposal({ turns: [applied], pending: null })).toBeNull();
  });

  test('confirmation copy', () => {
    expect(resolutionNotice({ kind: 'applied', applied: 1, failed: 0 })).toBe('Hecho: 1 cambio aplicado a tu plan.');
    expect(resolutionNotice({ kind: 'applied', applied: 2, failed: 1 })).toBe('2 cambios aplicados; 1 no se ha podido aplicar.');
    expect(resolutionNotice({ kind: 'applied', applied: 0, failed: 2 })).toMatch(/ningún cambio/);
    expect(resolutionNotice({ kind: 'discarded' })).toMatch(/como estaba/);
    expect(resolutionNotice({ kind: 'reviewed' })).toBe('Propuesta revisada.');
  });
});

describe('copy', () => {
  test('three example prompts', () => {
    expect(EXAMPLE_PROMPTS).toHaveLength(3);
  });
});

describe('voice model', () => {
  test('a take ends when listening (or stopping) goes back to idle', () => {
    expect(takeFinished('listening', 'idle')).toBe(true);
    expect(takeFinished('stopping', 'idle')).toBe(true);
    expect(takeFinished('requesting', 'idle')).toBe(false);
    expect(takeFinished('idle', 'idle')).toBe(false);
    expect(takeFinished('listening', 'error')).toBe(false);
    expect(takeFinished('listening', 'idle', true)).toBe(false);
    expect(isLive('listening')).toBe(true);
    expect(isLive('error')).toBe(false);
  });

  test('the mic announces its state', () => {
    expect(micCopy('idle').label).toBe('Hablar con tu coach');
    expect(micCopy('listening').label).toBe('Terminar de hablar');
    expect(micCopy('error').label).toBe('Hablar con tu coach');
  });

  test('permission errors offer Ajustes; dictation is appended', () => {
    expect(needsSettings('Sin acceso al micrófono. Actívalo en Ajustes.')).toBe(true);
    expect(needsSettings('No te he entendido')).toBe(false);
    expect(needsSettings(null)).toBe(false);
    expect(appendDictation('Pasta', ' con atún ')).toBe('Pasta con atún');
    expect(appendDictation('', 'Yogur')).toBe('Yogur');
    expect(appendDictation('Pasta', '  ')).toBe('Pasta');
  });
});

describe('the history tells what was offered and what happened', () => {
  test('quick replies and an unanswered question travel with the coach message', () => {
    const asked = turn('q', { response: makeCoachResponse({ reply: '¿Cuál de las dos?', options: ['La de natación', 'La de carrera'] }) });
    expect(coachHistory([asked])[1]?.content).toBe('¿Cuál de las dos?\n\n[Opciones que ofrecí: La de natación | La de carrera]');
    const failed = turn('f', { response: makeCoachResponse({ reply: 'Hoy ya has usado todas las respuestas del coach.', retry: true, askClaude: true }) });
    expect(coachHistory([failed])[1]?.content).toMatch(/\[No pude responder a esto; no hay ninguna propuesta\]$/);
  });

  test('days are readable and exact, and the reasons say which session each change was', () => {
    const proposal = makeProposal({ changes: [{ op: 'delete', workoutId: 'w-1', reason: 'Quito «Rodaje de vuelta» del jueves' }] });
    const content = coachHistory([turn('p', { response: makeCoachResponse({ reply: 'Vale.', proposal }) })])[1]?.content ?? '';
    expect(content).toContain('quitar w-1 — «Quito «Rodaje de vuelta» del jueves»');
    const moved = makeProposal({ changes: [{ op: 'move', workoutId: 'w-2', toDate: '2026-12-18', reason: '' }] });
    expect(coachHistory([turn('m', { response: makeCoachResponse({ proposal: moved }) })])[1]?.content).toContain('mover w-2 al vie 18 dic (2026-12-18)');
  });
});
