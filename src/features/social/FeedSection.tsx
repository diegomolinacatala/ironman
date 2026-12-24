import { useState } from 'react';

import type { ISODate, UUID } from '@/domain/types';
import { useFeed, useProfile } from '@/data/queries';
import { errorMessage } from '@/lib/logger';
import { ErrorNotice, List, Section, SkeletonBlocks, Text } from '@/ui';

import { FeedItemRow } from './FeedItemRow';

const FEED_LIMIT = 30;
const VISIBLE = 5;

/** «Actividad»: the latest five entries of my circle, «Ver más» expands in place. Kudos on each. */
export function FeedSection({ myId, today }: { myId: UUID | null; today: ISODate }) {
  const feed = useFeed(FEED_LIMIT);
  const myName = useProfile().data?.displayName ?? null;
  const [expanded, setExpanded] = useState(false);
  const items = feed.data ?? [];
  const shown = expanded ? items : items.slice(0, VISIBLE);
  const more = !expanded && items.length > VISIBLE ? { label: 'Ver más', onPress: () => setExpanded(true) } : undefined;
  return (
    <Section title="Actividad" action={more}>
      {feed.isLoading ? <SkeletonBlocks label="Cargando actividad" /> : null}
      {feed.error ? (
        <ErrorNotice message={errorMessage(feed.error, 'No se ha podido cargar la actividad.')} onRetry={() => void feed.refetch()} />
      ) : null}
      {!feed.isLoading && !feed.error && items.length === 0 ? (
        <Text variant="callout" color="textMuted">
          Aún no hay entrenos
        </Text>
      ) : null}
      {shown.length > 0 ? (
        <List inset={68}>
          {shown.map((item) => (
            <FeedItemRow key={item.id} item={item} myId={myId} today={today} myName={myName} />
          ))}
        </List>
      ) : null}
    </Section>
  );
}
