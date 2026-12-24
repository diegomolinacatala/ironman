import { router } from 'expo-router';
import { useRef, useState } from 'react';

import type { SeasonWeek } from '@/domain/season';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { PlanViewSwitch } from '@/features/week/PlanViewSwitch';
import { errorMessage } from '@/lib/logger';
import { Button, ColorScreen, EmptyState, ErrorNotice, Section, SkeletonBlocks } from '@/ui';

import { AdjustWeekSheet, type AdjustRequest } from './AdjustWeekSheet';
import { initialWeekIndex } from './chartModel';
import { SeasonChart } from './SeasonChart';
import { SeasonRace } from './SeasonRace';
import { SeasonWeekDetail } from './SeasonWeekDetail';
import { SeasonWeekList } from './SeasonWeekList';
import { useSeasonData, type SeasonData } from './useSeasonData';

const COACH_MESSAGE = 'Explícame cómo organizamos las próximas semanas hasta la carrera';
const COACH_MESSAGE_NO_RACE = 'Explícame cómo organizamos las próximas semanas';
const NO_KEY_SESSIONS: readonly string[] = [];

/** Opens the coach with the question prefilled (nothing is sent without a tap). */
export function coachHref(hasRace: boolean): string {
  return `/coach?mode=chat&message=${encodeURIComponent(hasRace ? COACH_MESSAGE : COACH_MESSAGE_NO_RACE)}`;
}

/** Plan → Temporada: race and days, the weekly hours chart coloured by phase, the selected week. */
export function SeasonView() {
  const data = useSeasonData();
  const bottomPadding = useTabBottomPadding();
  const opens = useRef(0);
  const [adjust, setAdjust] = useState<AdjustRequest | null>(null);
  const openAdjust = (week: SeasonWeek) => {
    opens.current += 1;
    setAdjust({ week, key: opens.current });
  };

  return (
    <ColorScreen
      title="Plan"
      tone="bike"
      header={
        <>
          <PlanViewSwitch value="general" />
          {data.season ? <SeasonRace season={data.season} today={data.today} /> : null}
        </>
      }
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={bottomPadding != null ? { paddingBottom: bottomPadding } : undefined}>
      <SeasonBody data={data} onAdjust={openAdjust} />
      <AdjustWeekSheet request={adjust} context={data.adjustContext} onClose={() => setAdjust(null)} />
    </ColorScreen>
  );
}

function openWeek(week: SeasonWeek): void {
  router.setParams({ view: 'week', week: week.weekStart });
}

function SeasonBody({ data, onAdjust }: { data: SeasonData; onAdjust: (week: SeasonWeek) => void }) {
  const { season } = data;
  const [picked, setPicked] = useState<number | null>(null);
  if (data.isLoading && !season) return <SkeletonBlocks label="Cargando la temporada" shape="chart" />;
  const error = data.error ? (
    <ErrorNotice message={errorMessage(data.error, 'No hemos podido cargar tu plan general.')} onRetry={() => void data.refresh()} />
  ) : null;
  if (data.missingProfile) {
    return <EmptyState title="Falta tu perfil" action={<Button label="Completar" variant="secondary" onPress={() => router.push('/settings/profile')} />} />;
  }
  if (!season) return error;
  const selected = Math.min(picked ?? initialWeekIndex(season.weeks), Math.max(0, season.weeks.length - 1));
  const week = season.weeks[selected];
  return (
    <>
      {error}
      <SeasonChart weeks={season.weeks} selected={selected} onSelect={setPicked} />
      {week ? (
        <SeasonWeekDetail week={week} keySessions={data.keySessions[week.weekStart] ?? NO_KEY_SESSIONS} onOpen={openWeek} onAdjust={onAdjust} />
      ) : null}
      <Section title="Semanas">
        <SeasonWeekList weeks={season.weeks} selected={selected} onSelect={setPicked} />
      </Section>
      <Button label="Hablar del plan" variant="ghost" onPress={() => router.push(coachHref(season.targetRace !== null))} />
    </>
  );
}
