import { Stack } from 'expo-router';
import { useState } from 'react';

import { useAuth } from '@/data/context';
import { useProfile } from '@/data/queries';
import type { CreatedToken } from '@/domain/types';
import { ClaudeConnected, ClaudeConnectPanel } from '@/features/onboarding/claude/ClaudeParts';
import { useClaudeConnect } from '@/features/onboarding/claude/useClaudeConnect';
import { reusableClaudeTokenForSettings } from '@/features/onboarding/connectModel';
import { CorosClaudeCard } from '@/features/settings/CorosClaudeCard';
import { PromptList, claudePrompts } from '@/features/settings/PromptList';
import { TokenList } from '@/features/settings/TokenList';
import { watchBrandOf } from '@/features/settings/watchBrand';
import { Button, Screen, Section } from '@/ui';

/** "Conecta tu Claude": the same connect + live verification as the onboarding step, plus link management. */
export default function ConnectClaudeScreen() {
  const { mode } = useAuth();
  const isDemo = mode === 'demo';
  const brand = watchBrandOf(useProfile().data);
  const [token, setToken] = useState<CreatedToken | null>(null);
  // Never mint a link per visit: wait on the latest unused one; "Crear enlace nuevo" is explicit.
  const claude = useClaudeConnect({ created: token, onCreated: setToken, reuse: reusableClaudeTokenForSettings, active: true });

  return (
    <Screen inSheet>
      <Stack.Screen options={{ title: 'Claude' }} />
      {claude.link === 'connected' ? (
        <>
          <ClaudeConnected lastUsedAt={claude.lastUsedAt} />
          <Section title="Pídeselo así">
            <PromptList prompts={claudePrompts(brand)} />
          </Section>
          <Button label="Conectar otra cuenta" variant="secondary" fullWidth loading={claude.creating} onPress={() => void claude.create()} />
        </>
      ) : (
        <ClaudeConnectPanel claude={claude} isDemo={isDemo} showOpenButton />
      )}
      {/* COROS athletes add COROS's own connector too (HRV, recovery, workouts on the watch). */}
      {brand === 'coros' ? <CorosClaudeCard /> : null}
      <Section title="Enlaces activos">
        <TokenList
          scope="mcp"
          emptyText="Sin enlaces."
          revokeMessage="Tu Claude dejará de poder acceder a Road to Ironman con este enlace. Tendrás que crear otro y cambiarlo en el conector."
        />
      </Section>
    </Screen>
  );
}
