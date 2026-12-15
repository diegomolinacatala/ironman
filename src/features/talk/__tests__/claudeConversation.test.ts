import { describe, expect, test } from '@jest/globals';

import { CLAUDE_STARTER_PROMPT, MAX_QUESTION_LENGTH, claudeChatUrl, clipQuestion, conversationPrompt } from '../claudeLink';

describe('Claude with the conversation open', () => {
  test('carries the last question and asks Claude to read the conversation', () => {
    const prompt = conversationPrompt('El jueves voy a entrenar con Nico, reajústame la semana');
    expect(prompt).toContain('get_coach_conversation');
    expect(prompt).toContain('«El jueves voy a entrenar con Nico, reajústame la semana»');
    expect(decodeURIComponent(claudeChatUrl(prompt).split('?q=')[1] ?? '')).toBe(prompt);
  });

  test('without a conversation it is the usual starter message', () => {
    expect(conversationPrompt(null)).toBe(CLAUDE_STARTER_PROMPT);
    expect(conversationPrompt('   ')).toBe(CLAUDE_STARTER_PROMPT);
  });

  test('a very long question is clipped at a word and the link stays small, even in the worst case', () => {
    const long = 'Mañana tengo médico y además la quedada con Álvaro, ¿reajustas? '.repeat(40);
    const clipped = clipQuestion(long);
    expect(clipped.length).toBeLessThanOrEqual(MAX_QUESTION_LENGTH);
    expect(clipped.endsWith('…')).toBe(true);
    expect(claudeChatUrl(conversationPrompt(long)).length).toBeLessThan(2000);
    const worst = 'ñ'.repeat(5000);
    expect(claudeChatUrl(conversationPrompt(worst)).length).toBeLessThan(2000);
  });

  test('adds nothing of its own: no health data, only the words of the athlete', () => {
    const prompt = conversationPrompt('¿Qué hago hoy?');
    expect(prompt).not.toMatch(/\d{2,3} ?(ppm|lpm|ms)|VFC|sueño|kg/i);
  });
});
