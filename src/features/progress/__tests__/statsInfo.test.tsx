/** The words of the chart screens are explained once, beside the word itself. */
import { expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import type { PmcSeries } from '../pmcModel';
import { StatsForm } from '../StatsForm';
import { StatsWeek } from '../StatsWeek';
import type { VolumeWeek } from '../volumeModel';

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

const infoCount = (title: string) => screen.queryAllByRole('button', { name: `Información sobre ${title}` }).length;

function week(weekStart: string, isCurrent: boolean): VolumeWeek {
  return { weekStart, label: weekStart, isCurrent, plannedMin: 300, completedMin: 240, bySport: [{ sport: 'run', minutes: 240 }], compliancePct: 0.8 };
}

test.each([
  ['beside its figure in the first week', [week('2026-12-21', true)]],
  ['beside the list once there are past weeks', [week('2026-12-14', false), week('2026-12-21', true)]],
])('Cumplimiento is explained once: %s', async (_name, weeks) => {
  await render(<StatsWeek weeks={weeks} />);
  expect(infoCount('Cumplimiento')).toBe(1);
});

test('the three figures of Forma say their name, each with its «i»', async () => {
  const point = { date: '2026-12-24', load: 50, ctl: 48, atl: 58, tsb: -2 };
  const series: PmcSeries = { points: [point], todayIndex: 0, latest: point, projected: point, rampWeek: 0, hasData: true, firstIndex: 0, seeded: false };
  await render(<StatsForm series={series} race={null} />);
  expect(['Forma', 'Fatiga', 'Frescura · Equilibrado'].map((label) => screen.queryAllByText(label).length)).toEqual([1, 1, 1]);
  expect(['Forma física', 'Fatiga', 'Frescura'].map(infoCount)).toEqual([1, 1, 1]);
});
