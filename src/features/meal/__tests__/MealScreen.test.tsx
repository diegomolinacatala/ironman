import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import MealScreen from '@/app/meal';
import type { MealAnalysis, MealAnalysisInput, NutritionDraft, NutritionLog } from '@/domain/types';
import type { MealPhoto, MealPhotoSource } from '@/integrations/camera/mealPhoto';
import type { VoiceInput } from '@/integrations/speech/useVoiceInput';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockParams: { value: Record<string, string> } = { value: {} };
const mockPhoto: MealPhoto = { uri: 'file:///meal.jpg', base64: 'QUJD', width: 1024, height: 768 };
const mockPick = jest.fn(async (_source: MealPhotoSource): Promise<MealPhoto | null> => mockPhoto);
const mockSavePhoto = jest.fn(async (_id: string, _photo: MealPhoto): Promise<string | null> => 'file:///meals/n1.jpg');
const mockKeep = jest.fn(async (_id: string, _photo: MealPhoto): Promise<void> => undefined);
const mockEnqueue = jest.fn(async (_user: string, _meal: { id: string; date: string; time: string }): Promise<void> => undefined);
const mockConsent = { state: 'given', ready: true, consentAt: null, saving: false, grant: jest.fn(async (): Promise<string | null> => null), revoke: jest.fn() };
const mockAnalyze = jest.fn(
  async (_input: MealAnalysisInput): Promise<MealAnalysis> => ({
    meal: 'lunch',
    description: 'Pasta con atún',
    items: ['Pasta cocida · 250 g', 'Atún · 80 g'],
    kcal: 640,
    carbsG: 95,
    proteinG: 38,
    fatG: 14,
    confidence: 'medium',
    tip: 'Buena recarga para el rodaje de esta tarde.',
    engine: 'ai',
  }),
);
const mockCreate = jest.fn(
  async (draft: NutritionDraft): Promise<NutritionLog> => ({
    id: 'n1',
    userId: 'me',
    date: draft.date,
    meal: draft.meal,
    description: draft.description,
    kcal: draft.kcal ?? null,
    carbsG: draft.carbsG ?? null,
    proteinG: draft.proteinG ?? null,
    fatG: draft.fatG ?? null,
    createdAt: '2026-10-27T12:00:00.000Z',
  }),
);
const mockVoice: VoiceInput = {
  state: 'idle',
  transcript: '',
  level: 0,
  error: null,
  available: false,
  start: jest.fn(async () => undefined),
  stop: jest.fn(),
  cancel: jest.fn(),
  reset: jest.fn(),
};

jest.mock('expo-router', () => ({
  useFocusEffect: () => undefined,
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams.value,
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useAnalyzeMeal: () => ({ mutateAsync: mockAnalyze, isPending: false }),
  useCreateNutrition: () => ({ mutateAsync: mockCreate, isPending: false }),
}));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'me' } }) }));
jest.mock('@/features/coach/useAiConsent', () => ({ useAiConsent: () => mockConsent }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'photo-1' }));
jest.mock('@/features/meal/mealQueue', () => ({
  enqueueMeal: (user: string, meal: { id: string; date: string; time: string }) => mockEnqueue(user, meal),
}));
jest.mock('@/integrations/camera/mealPhoto', () => ({
  keepMealPhoto: (id: string, photo: MealPhoto) => mockKeep(id, photo),
  pickMealPhoto: (source: MealPhotoSource) => mockPick(source),
  saveMealPhoto: (id: string, photo: MealPhoto) => mockSavePhoto(id, photo),
}));
jest.mock('@/integrations/speech/useVoiceInput', () => ({ useVoiceInput: () => ({ ...mockVoice }) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.value = {};
  mockConsent.state = 'given';
  Object.assign(mockVoice, { state: 'idle', transcript: '', error: null, available: false });
});

describe('Meal — photo', () => {
  test.each(['camera', 'library'] as const)('%s: the photo is kept and queued and the screen closes, with nothing to confirm', async (source) => {
    mockParams.value = { source, date: '2026-10-26' };
    await render(<MealScreen />);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(mockPick).toHaveBeenCalledWith(source);
    expect(mockKeep).toHaveBeenCalledWith('photo-1', mockPhoto);
    expect(mockEnqueue).toHaveBeenCalledWith('me', { id: 'photo-1', date: '2026-10-26', time: expect.stringMatching(/^\d{2}:\d{2}$/) });
    expect(mockAnalyze).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('the first photo asks for the AI permission before leaving the phone', async () => {
    mockParams.value = { source: 'camera' };
    mockConsent.state = 'needed';
    await render(<MealScreen />);
    const accept = await screen.findByRole('button', { name: 'Aceptar y continuar' });
    expect(mockEnqueue).not.toHaveBeenCalled();
    await fireEvent.press(accept);
    await waitFor(() => expect(mockEnqueue).toHaveBeenCalledTimes(1));
    expect(mockConsent.grant).toHaveBeenCalledTimes(1);
  });

  test('without the permission the photo stays on the phone and the athlete writes the meal', async () => {
    mockParams.value = { source: 'camera' };
    mockConsent.state = 'needed';
    await render(<MealScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Seguir sin IA (motor de reglas)' }));
    expect(screen.getByLabelText('Foto de tu comida')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Pasta con atún');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(mockEnqueue).not.toHaveBeenCalled();
    expect(mockAnalyze).not.toHaveBeenCalled();
    expect(mockSavePhoto).toHaveBeenCalledWith('n1', mockPhoto);
  });

  test('a cancelled camera shows the chooser', async () => {
    mockParams.value = { source: 'camera' };
    mockPick.mockResolvedValueOnce(null);
    await render(<MealScreen />);
    expect(await screen.findByRole('button', { name: /^Cámara/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Fotos/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Descríbela/ })).toBeTruthy();
    expect(mockAnalyze).not.toHaveBeenCalled();
  });

  test('a permission error explains and offers Ajustes', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    mockParams.value = { source: 'camera' };
    mockPick.mockRejectedValueOnce(new Error('Sin acceso a la cámara. Actívalo en Ajustes.'));
    await render(<MealScreen />);
    expect(await screen.findByText('Sin acceso a la cámara. Actívalo en Ajustes.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir Ajustes' }));
    expect(openSettings).toHaveBeenCalled();
  });

  test('low confidence and the rules engine are flagged', async () => {
    mockParams.value = { source: 'text' };
    mockAnalyze.mockResolvedValueOnce({
      meal: 'snack',
      description: 'Algo de picar',
      items: [],
      kcal: null,
      carbsG: null,
      proteinG: null,
      fatG: null,
      confidence: 'low',
      tip: null,
      engine: 'rules',
    });
    await render(<MealScreen />);
    await fireEvent.changeText(screen.getByLabelText('Tu comida'), 'Algo de picar');
    await fireEvent.press(screen.getByRole('button', { name: 'Analizar' }));
    expect(await screen.findByText(/Estimación aproximada/)).toBeTruthy();
    expect(screen.getByText('Estimación automática (sin IA)')).toBeTruthy();
  });
});

describe('Meal — description and manual entry', () => {
  test('a described meal is analysed as text; a failed analysis opens the manual form', async () => {
    mockParams.value = { source: 'text' };
    mockAnalyze.mockRejectedValueOnce(new Error('ai_unavailable'));
    await render(<MealScreen />);
    expect(screen.getByRole('button', { name: 'Analizar' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('Tu comida'), 'Lentejas con chorizo');
    await fireEvent.press(screen.getByRole('button', { name: 'Analizar' }));

    expect(await screen.findByText(/No he podido analizarla/)).toBeTruthy();
    expect(mockAnalyze.mock.calls[0]?.[0]).toMatchObject({ text: 'Lentejas con chorizo' });
    expect(mockAnalyze.mock.calls[0]?.[0]).not.toHaveProperty('imageBase64');
    expect(screen.getByLabelText('Descripción').props.value).toBe('Lentejas con chorizo');

    await fireEvent.changeText(screen.getByLabelText('Proteína en gramos'), '30');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({ description: 'Lentejas con chorizo', proteinG: 30, kcal: null });
    expect(mockSavePhoto).not.toHaveBeenCalled();
  });

  test('the dictate button ignores taps while a take is starting or stopping', async () => {
    mockParams.value = { source: 'text' };
    Object.assign(mockVoice, { available: true, state: 'requesting' });
    const view = await render(<MealScreen />);
    expect(screen.getByRole('button', { name: 'Dictar la comida' })).toBeDisabled();
    await view.unmount();

    Object.assign(mockVoice, { state: 'idle' });
    await render(<MealScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dictar la comida' }));
    expect(mockVoice.start).toHaveBeenCalledTimes(1);
  });

  test('saving an empty description shows the validation error instead of closing', async () => {
    mockParams.value = { source: 'text' };
    await render(<MealScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Apuntar sin analizar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Describe lo que has comido.')).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
