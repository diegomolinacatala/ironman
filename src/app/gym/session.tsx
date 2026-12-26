import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import type { SessionMode } from '@/features/gym/currentSession';
import { useLiveDriver } from '@/features/gym/live/useLiveDriver';
import { SessionScreen } from '@/features/gym/session/SessionScreen';
import { useSoloDriver } from '@/features/gym/session/useSoloDriver';

/** /gym/session: the session left ready by `prepareSession`. /gym/session?live=<id>: a joint one, moved by several phones. `save=1`: only to save it. */
export default function GymSessionRoute() {
  const { live, save } = useLocalSearchParams<{ live?: string; save?: string }>();
  return live ? <LiveRun id={live} toSave={save === '1'} /> : <SoloRun toSave={save === '1'} />;
}

function SoloRun({ toSave }: { toSave: boolean }) {
  const driver = useSoloDriver();
  return <SessionScreen driver={driver} mode={driver.mode} onMode={driver.setMode} sessionId={driver.sessionId ?? ''} pending={driver.pending} toSave={toSave} />;
}

function LiveRun({ id, toSave }: { id: string; toSave: boolean }) {
  const [mode, setMode] = useState<SessionMode>('coach');
  return <SessionScreen driver={useLiveDriver(id)} mode={mode} onMode={setMode} sessionId={id} toSave={toSave} />;
}
