#!/usr/bin/env node
/**
 * What the server would read today on the official page of each race of site/carreras.json
 * (docs/ARCHITECTURE.md §41), with the server's own code: robots.txt, date, registration and link.
 * Run it after adding races, and now and then to find pages that moved. Writes nothing.
 *
 *   node scripts/race-catalogue.mjs [part of an id or city]
 */
import { readFileSync } from 'node:fs';

import { estimatedDate } from '../supabase/functions/_shared/planning/domain/raceFit.ts';
import { createPageReader } from '../supabase/functions/_shared/races/fetch.ts';
import { readRacePage } from '../supabase/functions/_shared/races/page.ts';
import { nextState } from '../supabase/functions/_shared/races/state.ts';

const filter = (process.argv[2] ?? '').toLowerCase();
const today = new Date().toISOString().slice(0, 10);
const { races } = JSON.parse(readFileSync(new URL('../site/carreras.json', import.meta.url), 'utf8'));
const read = createPageReader((input, init) => fetch(input, init));
const rows = races.filter((r) => r.web && `${r.id} ${r.city}`.toLowerCase().includes(filter));
const totals = {};

const queue = rows.values();
await Promise.all(
  Array.from({ length: 16 }, async () => {
    for (const race of queue) {
      const usual = race.nextDate ?? estimatedDate(race.lastDate, today);
      const page = await read(race.web).catch(() => null);
      const facts = page && readRacePage(page.html, page.url, today, usual, { name: race.name, city: race.city, date: race.nextDate });
      const row = { usualDate: race.lastDate ?? race.nextDate, date: race.nextDate, registration: 'unknown', opensOn: race.opens ?? null, entry: null, lastEntry: null, seen: true, openedAt: null };
      const seenDate = facts?.date ?? null;
      const state = facts ? nextState(row, facts, today, today) : null;
      const same = !state ? 'sin leer' : !race.nextDate ? (state.date ? 'fecha nueva' : 'sin fecha') : seenDate === race.nextDate ? 'fecha igual' : seenDate ? 'FECHA DISTINTA' : 'fecha no leída';
      totals[same] = (totals[same] ?? 0) + 1;
      totals[state?.registration ?? '-'] = (totals[state?.registration ?? '-'] ?? 0) + 1;
      process.stdout.write(`${race.id} | ${same} ${race.nextDate ?? ''} → ${seenDate ?? ''} | ${state?.registration ?? ''} ${state?.opensOn ?? ''} | ${state?.entry ?? ''}\n`);
    }
  }),
);
process.stdout.write(`${rows.length} páginas: ${JSON.stringify(totals)}\n`);
