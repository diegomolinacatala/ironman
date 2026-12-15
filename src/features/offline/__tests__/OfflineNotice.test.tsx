import { beforeEach, describe, expect, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { getLostOffline, recordLostOffline, resetOfflineQueueForTests, type OfflineItem } from '@/data/offline/offlineQueue';

import { OFFLINE_LOST_TEXT, OfflineNotice } from '../OfflineNotice';

const LOST: OfflineItem = { id: 'a', key: 'complete:w1', kind: 'complete', queuedAt: '2026-11-26T10:00:00.000Z', workoutId: 'w1', data: { durationMin: 40 } };

beforeEach(() => resetOfflineQueueForTests());

describe('OfflineNotice (what the phone gave up on)', () => {
  test('says once that something saved offline could not be sent, until «Entendido»', async () => {
    await render(<OfflineNotice />);
    expect(screen.queryByText(OFFLINE_LOST_TEXT)).toBeNull();
    await act(async () => recordLostOffline(LOST));
    expect(screen.getByText(OFFLINE_LOST_TEXT)).toBeTruthy();
    await fireEvent.press(screen.getByText('Entendido'));
    expect(screen.queryByText(OFFLINE_LOST_TEXT)).toBeNull();
    expect(getLostOffline()).toEqual([]);
  });

  test('a notice tied to one session or day does not carry it', async () => {
    await act(async () => recordLostOffline(LOST));
    await render(<OfflineNotice pendingKey="complete:w2" />);
    expect(screen.queryByText(OFFLINE_LOST_TEXT)).toBeNull();
  });
});
