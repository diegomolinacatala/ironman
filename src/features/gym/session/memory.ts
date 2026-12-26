/** What this phone remembers between sessions: exercises already explained to each athlete, and lines the coach has said. */
import { readJson, writeJson } from '@/lib/storage';

const EXPLAINED_KEY = 'rti.gym.explained.v1';
const SAID_KEY = 'rti.gym.said.v1';

const readAll = () => readJson<Record<string, string[]>>(EXPLAINED_KEY, {});

export const readExplained = async (userId: string): Promise<string[]> => (await readAll())[userId] ?? [];

export async function rememberExplained(userId: string, exerciseId: string): Promise<void> {
  const all = await readAll();
  const mine = all[userId] ?? [];
  if (!mine.includes(exerciseId)) await writeJson(EXPLAINED_KEY, { ...all, [userId]: [...mine, exerciseId] });
}

export const readSaid = (): Promise<string[]> => readJson<string[]>(SAID_KEY, []);
export const saveSaid = (lines: readonly string[]): Promise<void> => writeJson(SAID_KEY, lines);
