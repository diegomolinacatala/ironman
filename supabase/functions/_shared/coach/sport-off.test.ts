import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sportsOff } from './sport-off.ts';

/** Tuesday. */
const TODAY = '2026-12-15';
const said = (message: string): string => sportsOff(message, TODAY).map((o) => `${o.sport} ${o.from} ${o.to}`).join(' | ');

const CASES: readonly [string, string][] = [
  ['se me ha roto la bici y no la tengo hasta el lunes', 'bike 2026-12-15 2026-12-21'],
  ['la piscina esta cerrada hasta el domingo', 'swim 2026-12-15 2026-12-20'],
  ['tengo la bici en el taller este finde, que hago', 'bike 2026-12-19 2026-12-21'],
  ['este finde me voy a la sierra con la familia y no puedo llevar la bici, que hago con la salida larga del sabado', 'bike 2026-12-19 2026-12-21'],
  ['mañana no hay piscina', 'swim 2026-12-16 2026-12-17'],
  ['esta semana no tengo bici', 'bike 2026-12-15 2026-12-21'],
  // Not a loss of the sport, or no date.
  ['no tengo tiempo para la bici el sabado, acortala', ''],
  ['no tengo ganas de piscina mañana', ''],
  ['no puedo salir con la bici el sabado, va a llover', ''],
  ['se me ha roto la bici', ''],
  ['el sabado hago bici', ''],
];

for (const [message, expected] of CASES) {
  test(`sport off: ${message}`, () => assert.equal(said(message), expected));
}
