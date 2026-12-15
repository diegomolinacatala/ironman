/** Composer of a quedada: return key and button must not post the same message twice. */
import { describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AuthContext, RepositoryContext } from '@/data/context';
import type { Repository } from '@/data/repository';

import { JointComments } from '../JointComments';

import { ME } from './fixtures';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

function makeRepo(resolve: () => Promise<unknown>) {
  return {
    mode: 'demo',
    auth: {},
    listJointComments: jest.fn(async () => []),
    addJointComment: jest.fn(resolve),
    subscribe: jest.fn(() => () => undefined),
  };
}

function wrap(repo: ReturnType<typeof makeRepo>) {
  return function Providers({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return (
      <RepositoryContext.Provider value={repo as unknown as Repository}>
        <AuthContext.Provider value={{ session: { userId: ME, email: null }, isLoading: false }}>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </AuthContext.Provider>
      </RepositoryContext.Provider>
    );
  };
}

describe('JointComments composer', () => {
  test('pressing return twice sends the message once', async () => {
    const repo = makeRepo(() => new Promise((resolve) => setTimeout(() => resolve({}), 50)));
    await render(<JointComments sessionId="j1" myId={ME} canWrite />, { wrapper: wrap(repo) });
    const input = await screen.findByLabelText('Escribe un mensaje');
    await fireEvent.changeText(input, 'Salgo 5 min tarde');
    await fireEvent(input, 'submitEditing');
    await fireEvent(input, 'submitEditing');
    expect(repo.addJointComment).toHaveBeenCalledTimes(1);
  });
});
