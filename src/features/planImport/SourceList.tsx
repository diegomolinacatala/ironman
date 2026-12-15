import { ErrorNotice, List, ListRow, Stack, Text, type IconName } from '@/ui';

export interface SourceListProps {
  error: string | null;
  isDemo: boolean;
  onCamera: () => void;
  onLibrary: () => void;
  onPdf: () => void;
  onSheet: () => void;
  onText: () => void;
  onFeed: () => void;
  onGarmin: () => void;
}

interface SourceRow {
  icon: IconName;
  title: string;
  ai?: boolean;
  onPress: () => void;
}

/** First step: where the plan comes from, one list. */
export function SourceList(props: SourceListProps) {
  const rows: SourceRow[] = [
    { icon: 'camera', title: 'Foto', onPress: props.onCamera, ai: true },
    { icon: 'photo', title: 'Galería', onPress: props.onLibrary, ai: true },
    { icon: 'book', title: 'PDF', onPress: props.onPdf, ai: true },
    { icon: 'week', title: 'Excel o CSV', onPress: props.onSheet },
    { icon: 'clipboard', title: 'Pegar texto', onPress: props.onText },
    { icon: 'link', title: 'TrainingPeaks', onPress: props.onFeed },
    { icon: 'watch', title: 'Garmin Connect', onPress: props.onGarmin },
  ];
  return (
    <Stack gap="md">
      {props.error ? <ErrorNotice message={props.error} /> : null}
      <List>
        {rows.map((row) => (
          <ListRow key={row.title} icon={row.icon} title={row.title} subtitle={row.ai && props.isDemo ? 'Necesita el servidor' : undefined} onPress={row.onPress} />
        ))}
      </List>
      <Text variant="caption" color="textMuted">
        Las fotos y los PDF los lee la IA gratuita del coach (Cloudflare Workers AI). El resto se lee en tu iPhone.
      </Text>
    </Stack>
  );
}
