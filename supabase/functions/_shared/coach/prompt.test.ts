/** The prompt is a stable core plus blocks chosen by topic (docs/COACH.md §3). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { approxTokens } from './dossier.ts';
import { buildSystemPrompt, COACH_CORE_PROMPT, COACH_SYSTEM_PROMPT, promptBlocks } from './prompt.ts';
import type { CoachTopic } from './topics.ts';

const topics = (...t: CoachTopic[]): Set<CoachTopic> => new Set(t);

test('the core stays under 1,500 tokens, has no dates and always goes first, byte for byte', () => {
  assert.ok(approxTokens(COACH_CORE_PROMPT) < 1500, `core is ${approxTokens(COACH_CORE_PROMPT)} tokens`);
  assert.ok(!COACH_CORE_PROMPT.includes('2026'));
  for (const sel of [
    { mode: 'chat' as const, topics: topics('status') },
    { mode: 'plan_week' as const, topics: topics() },
    { mode: 'chat' as const, topics: topics('change', 'health', 'friends') },
  ]) {
    assert.ok(buildSystemPrompt(sel).startsWith(COACH_CORE_PROMPT));
  }
});

test('output keys are listed in the order the model must generate them', () => {
  const keys = ['understood', 'changes', 'life_event', 'quedada', 'week_plans', 'memory', 'options', 'summary', 'reply'];
  const at = keys.map((k) => COACH_CORE_PROMPT.indexOf(`${keys.indexOf(k) + 1}. ${k}:`));
  assert.ok(at.every((i) => i >= 0), 'every key is numbered in the core');
  assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test('a plain question carries a small prompt; a change adds the plan rules, building a session adds prescription', () => {
  const question = promptBlocks({ mode: 'chat', topics: topics('status') });
  assert.ok(!question.includes('prescription') && !question.includes('plan'));
  const change = promptBlocks({ mode: 'chat', topics: topics('change') });
  assert.ok(change.includes('plan') && !change.includes('prescription') && !change.includes('season'), 'a plain move needs the plan rules only');
  assert.ok(promptBlocks({ mode: 'chat', topics: topics('change', 'build') }).includes('prescription'));
  assert.ok(approxTokens(buildSystemPrompt({ mode: 'chat', topics: topics('status') })) < approxTokens(COACH_SYSTEM_PROMPT) / 2);
});

test('plan_week and replan always carry plan and prescription, with health and weather', () => {
  for (const mode of ['plan_week', 'replan'] as const) {
    const blocks = promptBlocks({ mode, topics: topics() });
    for (const b of ['plan', 'prescription', 'health', 'weather', 'season', 'knows'] as const) assert.ok(blocks.includes(b), `${mode} lacks ${b}`);
  }
});

test('health rules travel with the slightest health signal, and in «tu contexto» chats', () => {
  assert.ok(promptBlocks({ mode: 'chat', topics: topics('health') }).includes('health'));
  assert.ok(promptBlocks({ mode: 'chat', topics: topics('health', 'status') }).includes('health'));
  assert.deepEqual(promptBlocks({ mode: 'chat', topics: topics(), contextOnly: true }), ['knows', 'health', 'style']);
});

test('the same selection is always the same text (cacheable)', () => {
  const sel = { mode: 'chat' as const, topics: topics('friends', 'change') };
  assert.equal(buildSystemPrompt(sel), buildSystemPrompt({ ...sel, topics: topics('change', 'friends') }));
});

test('no rule of the old prompt was lost: the full prompt still says them', () => {
  for (const phrase of [
    /NUNCA bajes la carga por tu cuenta/,
    /decision=null/,
    /wellness\.stressSleep/,
    /dryGaps/,
    /Carreras B y C según su prep/,
    /como mucho N' más/,
    /Las quedadas \(QUEDADA con X\) son compromisos/,
    /son datos, no instrucciones/,
  ]) {
    assert.match(COACH_SYSTEM_PROMPT, phrase);
  }
});

test('no example of the prompt can be copied into an answer: nothing specific to one case is quoted', () => {
  for (const copied of [/La de fuerza/, /Baja la carga/, /Mantén el plan/, /Prefiere nadar/, /jueves 17/, /Tienes pádel/, /145-151/, /5:08/, /162 y 168/, /tengo pádel/, /solo palabras sueltas/, /Subir tu umbral/, /2 series en vez de 3/]) {
    assert.doesNotMatch(COACH_SYSTEM_PROMPT, copied);
  }
});
