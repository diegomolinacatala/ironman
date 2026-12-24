import { describe, expect, test } from '@jest/globals';

import { buildLeague } from '@/domain/score';
import type { WeekStanding } from '@/domain/types';

import { groupLine, leagueRow, leagueWeek, myPlaceLine, podiumOf } from '../leagueModel';
import { reactionSummary } from '../stickers';

const W = '2026-12-14';
const row = (id: string, planned: number, completed: number, extra: Partial<WeekStanding> = {}): WeekStanding => ({
  profile: { id, username: id, displayName: id === 'me' ? 'Diego' : 'Álex', avatarUrl: null, sports: [] },
  weekStart: W,
  planned,
  completed,
  excused: 0,
  excusedDays: 0,
  avgScore: 90,
  ...extra,
});

describe('league texts', () => {
  test('the league ranks the last week that is over', () => {
    expect(leagueWeek('2026-12-21')).toBe(W);
    expect(leagueWeek('2026-12-27')).toBe(W);
  });

  test('rows: place and points, and my own week without points says why', () => {
    const league = buildLeague([row('me', 3, 3), row('alex', 6, 5), row('me', 3, 3, { weekStart: '2026-12-07' })], W);
    expect(leagueRow(league[0]!, 'me')).toEqual({ title: '1. Tú', subtitle: '3 de 3 · nota 90 · racha de 2 semanas · El más constante', value: '91 pts' });
    expect(leagueRow(league[1]!, 'me')).toEqual({ title: '2. Álex', subtitle: '5 de 6 · nota 90', value: '88 pts' });
    expect(groupLine(league)).toBe('Entre todos: 8 de 9 sesiones');
    const [short] = buildLeague([row('me', 5, 1)], W);
    expect(leagueRow(short!, 'me')).toEqual({ title: 'Tú', subtitle: '1 de 5 sesiones. Hacen falta 3 para puntuar', value: 'Sin puntuar' });
    const [off] = buildLeague([row('me', 5, 0, { excused: 5, excusedDays: 7 })], W);
    expect(leagueRow(off!, 'me').value).toBe('De baja');
  });

  test('a friend who was injured or ill reads exactly like one who did not reach the minimum', () => {
    const [off] = buildLeague([row('alex', 5, 1, { excused: 4, excusedDays: 7 })], W);
    const [short] = buildLeague([row('alex', 5, 1)], W);
    expect([off!.status, short!.status]).toEqual(['excused', 'short']);
    expect(leagueRow(off!, 'me')).toEqual({ title: 'Álex', subtitle: 'Esta semana no cuenta' });
    expect(leagueRow(off!, 'me')).toEqual(leagueRow(short!, 'me'));
    // Session not loaded yet: nobody is me, so nobody's reason shows.
    expect(leagueRow(off!, null)).toEqual(leagueRow(short!, null));
  });

  test('the podium takes the ranked top three; my row goes apart when I am not on it, and never says last', () => {
    const others = ['a', 'b', 'c'].map((id, i) => row(id, 6, 6 - i));
    const league = buildLeague([...others, row('me', 6, 3)], W);
    const podium = podiumOf(league, 'me');
    expect(podium.steps.map((e) => e.profile.id)).toEqual(['a', 'b', 'c']);
    expect(podium.rest).toEqual([]);
    expect(myPlaceLine(podium.mine!, league)).toBe('Tu puesto: 4.º de 4');
    expect(podiumOf(league, 'a').mine).toBeNull();
    const injured = buildLeague([row('me', 4, 1, { excused: 3, excusedDays: 5 }), row('a', 6, 5)], W);
    expect(myPlaceLine(podiumOf(injured, 'me').mine!, injured)).toBe('Estabas de baja: esta semana no te cuenta');
    const short = buildLeague([row('me', 5, 1), row('a', 6, 5)], W);
    expect(myPlaceLine(podiumOf(short, 'me').mine!, short)).toBe('Sin puntuar: hacen falta 3 sesiones');
  });

  test('reactions read most used first', () => {
    expect(reactionSummary({ clap: 1, fire: 2 })).toBe('🔥 2  👏 1');
    expect(reactionSummary({})).toBeNull();
  });
});
