import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { Platform } from 'react-native';

import { confirmAction } from '../confirm';

describe('confirmAction on web', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('without window.confirm it does not confirm a destructive action', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const original = (globalThis as { confirm?: unknown }).confirm;
    delete (globalThis as { confirm?: unknown }).confirm;
    try {
      await expect(confirmAction({ title: 'Bloquear', confirmLabel: 'Bloquear', destructive: true })).resolves.toBe(false);
    } finally {
      (globalThis as { confirm?: unknown }).confirm = original;
    }
  });
});
