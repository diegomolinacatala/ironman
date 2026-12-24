import { StyleSheet, View } from 'react-native';

import { planColumnLabel, PLAN_COLUMNS } from '@/domain/planImportTable';
import type { ColumnMapping, PlanColumn, TableParse } from '@/domain/planImportTable';
import { Card, Chip, ErrorNotice, Stack, Text, TextField, WorkSteps, space } from '@/ui';

export function PasteTextStep({ text, error, onText }: { text: string; error: string | null; onText: (text: string) => void }) {
  return (
    <Stack gap="md">
      <TextField
        label="Plan"
        value={text}
        onChangeText={onText}
        multiline
        placeholder={"Semana 1\nLunes: descanso\nMartes: rodaje 45' Z2\nJueves: bici 1h30 con 3x10' Z4\nDomingo: tirada larga 1h15 suave"}
        autoCorrect={false}
        maxLength={20000}
      />
      {error ? <ErrorNotice message={error} /> : null}
    </Stack>
  );
}

export function FeedStep({ url, error, onUrl }: { url: string; error: string | null; onUrl: (url: string) => void }) {
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text variant="callout">1. En trainingpeaks.com abre Settings › Account › Calendar.</Text>
        <Text variant="callout">2. Copia el enlace webcal:// o https://.</Text>
        <Text variant="callout">3. Pégalo aquí.</Text>
        <Text variant="caption" color="textMuted">
          Solo cuentas Premium. El calendario trae unos 5 días atrás y 14 por delante: vuelve a importarlo cuando tu entrenador cargue más semanas.
        </Text>
      </Stack>
      <TextField
        label="Enlace"
        value={url}
        onChangeText={onUrl}
        placeholder="webcal://www.trainingpeaks.com/ical/…"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        hint="Privado: lo usa tu iPhone y no se guarda."
      />
      {error ? <ErrorNotice message={error} /> : null}
    </Stack>
  );
}

export function GarminInfo() {
  return (
    <Stack gap="sm">
      <Text variant="title">Garmin no deja leer su calendario</Text>
      <Text variant="body">La conexión de Garmin solo da tus datos de salud y tus actividades hechas, no los entrenos programados.</Text>
      <Text variant="body">Haz una captura de tu calendario y súbela como foto, o usa el enlace de TrainingPeaks si tu entrenador lo carga allí.</Text>
      <Text variant="caption" color="textMuted">
        Tus actividades de Garmin siguen entrando solas y completan las sesiones del plan importado.
      </Text>
    </Stack>
  );
}

export function ReadingStep({ label, ready }: { label: string; ready: string | null }) {
  return (
    <WorkSteps
      title={label}
      job="planImport"
      steps={[
        ready ? { label: ready, state: 'done' } : { label: 'Descargar el calendario', state: 'active' },
        { label: 'Buscar las sesiones', state: ready ? 'active' : 'pending' },
      ]}
    />
  );
}

const PREVIEW_ROWS = 3;

export function ColumnMappingStep({
  table,
  mapping,
  error,
  onColumn,
}: {
  table: TableParse;
  mapping: ColumnMapping;
  error: string | null;
  onColumn: (index: number, column: PlanColumn) => void;
}) {
  return (
    <Stack gap="lg">
      <Text variant="heading">Qué es cada columna</Text>
      <Text variant="caption" color="textMuted">
        Hace falta la fecha o el día, y el deporte, la sesión o la descripción.
      </Text>
      {error ? <ErrorNotice message={error} /> : null}
      {table.headers.map((header, index) => {
        const sample = table.rows
          .slice(0, PREVIEW_ROWS)
          .map((r) => r[index] ?? '')
          .filter(Boolean)
          .join(' · ');
        return (
          <Card key={`${header}-${index}`}>
            <Stack gap="sm">
              <Text variant="bodyStrong">{header || `Columna ${index + 1}`}</Text>
              {sample ? (
                <Text variant="caption" color="textMuted" numberOfLines={2}>
                  {sample}
                </Text>
              ) : null}
              <View style={styles.chips}>
                {PLAN_COLUMNS.map((column) => (
                  <Chip key={column} label={planColumnLabel(column)} selected={mapping[index] === column} onPress={() => onColumn(index, column)} />
                ))}
              </View>
            </Stack>
          </Card>
        );
      })}
    </Stack>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});
