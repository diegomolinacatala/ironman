import { Tag } from './Chip';
import { useTheme } from './theme';

export const RECOMMENDED_LABEL = 'Recomendado';

/** Marks the option that comes chosen (rule 9, docs/DESIGN.md §10): one per group, on what suits most people. */
export function RecommendedTag() {
  const { colors } = useTheme();
  return <Tag label={RECOMMENDED_LABEL} color={colors.textMuted} />;
}
