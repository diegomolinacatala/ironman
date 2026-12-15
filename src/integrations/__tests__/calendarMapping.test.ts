import { describe, expect, test } from '@jest/globals';

import { isBlockingEvent, mapEventsToBusyBlocks, rangeToWindow, type CalendarEventLike } from '../calendar/mapping';

// DST cases below need a zone with a 25 h and a 23 h day.
process.env.TZ = 'Europe/Madrid';

const WINDOW = rangeToWindow({ from: '2026-10-26', to: '2026-11-08' });

function event(overrides: Partial<CalendarEventLike> = {}): CalendarEventLike {
  return {
    id: 'ev-1',
    title: 'Clase de Estadística',
    startDate: new Date(2026, 9, 27, 9, 0),
    endDate: new Date(2026, 9, 27, 11, 0),
    allDay: false,
    availability: 'busy',
    status: 'confirmed',
    ...overrides,
  };
}

describe('rangeToWindow', () => {
  test('covers from 00:00 to the day after `to`', () => {
    expect(WINDOW.start).toEqual(new Date(2026, 9, 26, 0, 0));
    expect(WINDOW.end).toEqual(new Date(2026, 10, 9, 0, 0));
  });
});

describe('mapEventsToBusyBlocks', () => {
  test('maps a timed event to a private busy block (no notes/location/attendees)', () => {
    const blocks = mapEventsToBusyBlocks([{ ...event(), ...{ notes: 'secret', location: 'Aula 3' } } as CalendarEventLike], WINDOW);
    expect(blocks).toEqual([
      {
        start: new Date(2026, 9, 27, 9, 0).toISOString(),
        end: new Date(2026, 9, 27, 11, 0).toISOString(),
        source: 'device_calendar',
        title: 'Clase de Estadística',
        externalId: 'ev-1',
      },
    ]);
    expect(Object.keys(blocks[0] ?? {})).not.toContain('notes');
  });

  test('skips free, cancelled and all-day events not marked busy', () => {
    expect(isBlockingEvent(event({ allDay: true, availability: 'free' }))).toBe(false);
    expect(isBlockingEvent(event({ allDay: true, availability: null }))).toBe(false);
    expect(isBlockingEvent(event({ allDay: true, availability: 'busy', status: 'canceled' }))).toBe(false);
    expect(isBlockingEvent(event({ availability: 'free' }))).toBe(false);
    expect(isBlockingEvent(event({ status: 'canceled' }))).toBe(false);
    expect(isBlockingEvent(event({ availability: 'tentative' }))).toBe(true);
    const blocks = mapEventsToBusyBlocks([event({ allDay: true, availability: 'free' }), event({ id: 'b', availability: 'free' })], WINDOW);
    expect(blocks).toEqual([]);
  });

  test('a busy all-day event (vacation, trip) blocks each whole day inside the window', () => {
    expect(isBlockingEvent(event({ allDay: true, availability: 'busy' }))).toBe(true);
    expect(isBlockingEvent(event({ allDay: true, availability: 'unavailable' }))).toBe(true);
    const trip = event({ id: 'trip', title: 'Viaje', allDay: true, startDate: new Date(2026, 9, 28, 0, 0), endDate: new Date(2026, 9, 29, 23, 59, 59) });
    const blocks = mapEventsToBusyBlocks([trip], WINDOW);
    expect(blocks.map((b) => [b.start, b.end])).toEqual([
      [new Date(2026, 9, 28).toISOString(), new Date(2026, 9, 29).toISOString()],
      [new Date(2026, 9, 29).toISOString(), new Date(2026, 9, 30).toISOString()],
    ]);
    expect(blocks.every((b) => b.externalId === 'trip' && b.source === 'device_calendar')).toBe(true);
  });

  test('splits long timed events per local day and clips them to the window', () => {
    const trip = event({ id: 'trip', startDate: new Date(2026, 10, 7, 8, 0), endDate: new Date(2026, 10, 12, 20, 0) });
    const blocks = mapEventsToBusyBlocks([trip], WINDOW);
    expect(blocks.map((b) => [b.start, b.end])).toEqual([
      [new Date(2026, 10, 7, 8, 0).toISOString(), new Date(2026, 10, 8, 0, 0).toISOString()],
      [new Date(2026, 10, 8, 0, 0).toISOString(), new Date(2026, 10, 9, 0, 0).toISOString()],
    ]);

    const early = event({ id: 'early', startDate: new Date(2026, 9, 25, 22, 0), endDate: new Date(2026, 9, 26, 2, 0) });
    expect(mapEventsToBusyBlocks([early], WINDOW)[0]?.start).toBe(new Date(2026, 9, 26, 0, 0).toISOString());
  });

  test('a Mon 09:00 to Wed 18:00 trip keeps every minute busy', () => {
    const trip = event({ id: 'trip', startDate: new Date(2026, 9, 26, 9, 0), endDate: new Date(2026, 9, 28, 18, 0) });
    const blocks = mapEventsToBusyBlocks([trip], WINDOW);
    expect(blocks[0]?.start).toBe(new Date(2026, 9, 26, 9, 0).toISOString());
    expect(blocks[blocks.length - 1]?.end).toBe(new Date(2026, 9, 28, 18, 0).toISOString());
    blocks.slice(1).forEach((b, i) => expect(b.start).toBe(blocks[i]?.end));
  });
});

describe('mapEventsToBusyBlocks across DST days', () => {
  const MAX = 24 * 3_600_000;
  const span = (b: { start: string; end: string }) => Date.parse(b.end) - Date.parse(b.start);
  const covered = (blocks: { start: string; end: string }[]) => blocks.reduce((sum, b) => sum + span(b), 0);

  test('busy all-day event over the 25 h fall-back day never yields a block above 24 h', () => {
    const window = rangeToWindow({ from: '2026-10-20', to: '2026-10-31' });
    const trip = event({ id: 'trip', allDay: true, startDate: new Date(2026, 9, 24), endDate: new Date(2026, 9, 26, 23, 59, 59) });
    const blocks = mapEventsToBusyBlocks([trip], window);
    expect(blocks.every((b) => span(b) <= MAX)).toBe(true);
    expect(covered(blocks)).toBe(new Date(2026, 9, 27).getTime() - new Date(2026, 9, 24).getTime());
  });

  test('timed event across the 25 h and the 23 h days keeps all minutes and every block <= 24 h', () => {
    const fallRange = [new Date(2026, 9, 24, 20, 0), new Date(2026, 9, 26, 10, 0)] as const;
    const springRange = [new Date(2027, 2, 27, 20, 0), new Date(2027, 2, 29, 10, 0)] as const;
    const fall = event({ id: 'f', startDate: fallRange[0], endDate: fallRange[1] });
    const spring = event({ id: 's', startDate: springRange[0], endDate: springRange[1] });
    const wFall = rangeToWindow({ from: '2026-10-20', to: '2026-10-31' });
    const wSpring = rangeToWindow({ from: '2027-03-20', to: '2027-03-31' });
    const a = mapEventsToBusyBlocks([fall], wFall);
    const b = mapEventsToBusyBlocks([spring], wSpring);
    for (const blocks of [a, b]) expect(blocks.every((x) => span(x) <= MAX)).toBe(true);
    expect(covered(a)).toBe(fallRange[1].getTime() - fallRange[0].getTime());
    expect(covered(b)).toBe(springRange[1].getTime() - springRange[0].getTime());
  });
});

describe('mapEventsToBusyBlocks misc', () => {
  test('accepts ISO strings, drops invalid ranges and duplicates, sorts by start', () => {
    const later = event({ id: 'later', startDate: new Date(2026, 9, 29, 16, 0).toISOString(), endDate: new Date(2026, 9, 29, 17, 0).toISOString() });
    const invalid = event({ id: 'bad', startDate: 'nope', endDate: 'nope' });
    const inverted = event({ id: 'inv', startDate: new Date(2026, 9, 28, 12, 0), endDate: new Date(2026, 9, 28, 11, 0) });
    const blocks = mapEventsToBusyBlocks([later, event(), event(), invalid, inverted], WINDOW);
    expect(blocks.map((b) => b.externalId)).toEqual(['ev-1', 'later']);
  });

  test('empty titles become null and long ones are truncated to 200 chars', () => {
    expect(mapEventsToBusyBlocks([event({ title: '   ' })], WINDOW)[0]?.title).toBeNull();
    expect(mapEventsToBusyBlocks([event({ title: 'x'.repeat(300) })], WINDOW)[0]?.title).toHaveLength(200);
  });
});
