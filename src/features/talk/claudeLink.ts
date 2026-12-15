/**
 * "Háblalo con tu Claude": opens a new chat in the athlete's own Claude (their Pro plan), which
 * reaches Road to Ironman through the personal connector. Long reviews and multi-week planning
 * go there; the in-app coach stays for quick questions.
 *
 * With a conversation open, the link carries the athlete's last question (only what they wrote,
 * clipped) and asks Claude to read `get_coach_conversation`, so it does not start from zero.
 */
import { Linking } from 'react-native';

import { logger } from '@/lib/logger';

export const CLAUDE_NEW_CHAT_URL = 'https://claude.ai/new';
export const CLAUDE_STARTER_PROMPT = 'Usa Road to Ironman: revisa cómo voy esta semana frente al plan y dime qué ajustarías y por qué.';
/** Longest piece of the athlete's own words that travels in the link (the whole URL stays well under 2.000 characters). */
export const MAX_QUESTION_LENGTH = 280;

/** The athlete's words, one line, clipped at a word with «…». */
export function clipQuestion(text: string, max: number = MAX_QUESTION_LENGTH): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Prompt for the open conversation: the last question and the tool that holds the rest. */
export function conversationPrompt(lastQuestion: string | null | undefined): string {
  const question = clipQuestion(lastQuestion ?? '');
  if (!question) return CLAUDE_STARTER_PROMPT;
  return `Usa Road to Ironman. Lee get_coach_conversation para ver lo que hablé con mi coach de la app. Mi última pregunta: «${question}»`;
}

/** New-chat link with the prompt prefilled (`q`). */
export function claudeChatUrl(prompt: string = CLAUDE_STARTER_PROMPT): string {
  return `${CLAUDE_NEW_CHAT_URL}?q=${encodeURIComponent(prompt)}`;
}

/** Opens Claude (the app when installed, the web otherwise). Never throws. */
export async function openClaudeChat(prompt?: string): Promise<boolean> {
  try {
    await Linking.openURL(claudeChatUrl(prompt));
    return true;
  } catch (error) {
    logger.warn('could not open Claude', error);
    return false;
  }
}
