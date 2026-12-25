/// <reference types="jest" />
import { parseRideRoutes } from '../supabase/routesApi';
import { resetStorage, signedInRepo } from './demoTestUtils';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(resetStorage);

it('demo: real rides from Castellón, ready at once', async () => {
  const repo = await signedInRepo();
  const routes = await repo.getRideRoutes?.({ date: '2026-10-25', km: 50, hilly: false });
  expect(routes).toMatchObject({ status: 'ready', start: { name: 'Castellón de la Plana' } });
  // The same check the answers of the server go through.
  expect(parseRideRoutes(routes).tracks).toHaveLength(routes?.tracks.length ?? 0);
  await repo.store.dispose();
});

it('server answers: broken rides dropped, an unknown answer is an error', () => {
  expect(parseRideRoutes({ status: 'building', start: { name: 'Vigo', usual: true, habit: true }, tracks: [] })).toEqual({ status: 'building', start: { name: 'Vigo', usual: true, habit: true }, tracks: [] });
  expect(parseRideRoutes({ status: 'ready', start: null, tracks: [{ id: 'x' }, null] }).tracks).toEqual([]);
  expect(() => parseRideRoutes({ forecast: null })).toThrow('No se han podido buscar rutas');
});
