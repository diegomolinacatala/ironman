import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { CheckinDraft, DailyCheckin } from '@/domain/types';
import { checkinToForm } from '@/features/checkin/checkinForm';

import { MorningFlow } from '../MorningFlow';

const TODAY = '2026-12-02';
const mockSave = jest.fn(async (draft: CheckinDraft): Promise<DailyCheckin> => ({ ...draft, userId: 'me' }));
const mockGenerate = jest.fn(async () => null);

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/data/queries', () => ({
  useUpsertCheckin: () => ({ mutateAsync: (draft: CheckinDraft) => mockSave(draft), isPending: false }),
}));
jest.mock('@/features/checkin/useTodayPlan', () => ({
  useTodayPlan: () => ({ workouts: [], prescription: { thresholds: null, raceDistance: null } }),
}));
jest.mock('@/features/checkin/useAdjustToday', () => ({ useAdjustToday: () => ({ run: jest.fn(), busy: false, message: null }) }));
jest.mock('@/features/briefing/useBriefingController', () => ({
  useBriefingController: () => ({
    state: 'empty',
    briefing: null,
    brand: 'garmin',
    watch: 'connected',
    generate: mockGenerate,
    retry: jest.fn(),
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

function renderFlow(onClose = jest.fn()) {
  return render(
    <MorningFlow
      initial={checkinToForm(TODAY, null, 7, ['alcohol', 'niggle'], false)}
      date={TODAY}
      greeting="Buenos días, Diego"
      metrics={[]}
      illness={null}
      onClose={onClose}
    />,
  );
}

describe('morning ritual', () => {
  test('one question per card; a tap answers and moves on; the day is prepared at the end', async () => {
    const onClose = jest.fn();
    await renderFlow(onClose);
    expect(screen.getByText('¿Bebiste alcohol ayer?')).toBeTruthy();
    expect(screen.getByLabelText('Pregunta 1 de 4')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'No' }));
    expect(await screen.findByText('¿Tienes alguna molestia o dolor hoy?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'No' }));
    expect(await screen.findByText('¿Qué tal has dormido?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Bien' }));
    // The last scale can be skipped.
    expect(await screen.findByText('¿Cómo notas las piernas?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Saltar' }));

    expect(await screen.findByText('Tu día, listo')).toBeTruthy();
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({ date: TODAY, habits: { alcohol: false, niggle: false }, sleepQuality: 4, fatigue: null }),
    );
    // The written report starts preparing right away; the athlete never has to wait for it.
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Leyendo tu Garmin…')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Empezar el día' }));
    expect(onClose).toHaveBeenCalled();
  });

  test('«Ahora no» closes without saving; «Atrás» returns to the previous answer', async () => {
    const onClose = jest.fn();
    await renderFlow(onClose);
    await fireEvent.press(screen.getByRole('radio', { name: 'Sí' }));
    await screen.findByText('¿Tienes alguna molestia o dolor hoy?');
    await fireEvent.press(screen.getByRole('button', { name: 'Atrás' }));
    expect(await screen.findByText('¿Bebiste alcohol ayer?')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Sí' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Ahora no' }));
    expect(onClose).toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
