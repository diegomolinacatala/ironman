import { StyleSheet } from 'react-native';

import type { QuedadaSuggestion } from '@/domain/types';
import { openJointNew } from '@/features/together/navigation';
import { Button, Icon, Text, sportIcon, useTheme } from '@/ui';

import { BlockLine, ProposalBlock } from './ProposalBlock';
import { prefillFromQuedada, quedadaDetail, quedadaHeading } from './quedadaSuggestion';

export interface QuedadaSuggestionCardProps {
  quedada: QuedadaSuggestion;
  /** A plan proposal holds the primary action: this button steps down to secondary. */
  quiet?: boolean;
}

/** The quedada the coach suggests. Nothing is sent from here: «Invitar» opens the form prefilled. */
export function QuedadaSuggestionCard({ quedada, quiet = false }: QuedadaSuggestionCardProps) {
  const { sport } = useTheme();
  const heading = quedadaHeading(quedada);
  const detail = quedadaDetail(quedada);
  return (
    <ProposalBlock
      title={heading}
      actions={
        <Button
          label="Invitar"
          variant={quiet ? 'secondary' : 'primary'}
          style={styles.flex}
          accessibilityHint={`Abre la quedada con ${quedada.friendName} ya rellena para revisarla antes de enviarla`}
          onPress={() => openJointNew(prefillFromQuedada(quedada))}
        />
      }>
      <BlockLine first glyph={<Icon name={sportIcon(quedada.sport)} size={20} color={sport(quedada.sport).base} />} label={`${heading}. ${detail}`}>
        <Text variant="callout">{detail}</Text>
        {quedada.reason ? (
          <Text variant="caption" color="textMuted">
            {quedada.reason}
          </Text>
        ) : null}
      </BlockLine>
    </ProposalBlock>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
