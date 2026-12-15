import { Icon, List, ListRow, Screen, setAppearancePreference, useAppearancePreference, useTheme, type AppearancePreference } from '@/ui';

const OPTIONS: { value: AppearancePreference; label: string }[] = [
  { value: 'system', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

/** Tú › Apariencia: follow the iPhone, or force light or dark (saved on this device). */
export default function AppearanceScreen() {
  const { colors } = useTheme();
  const preference = useAppearancePreference();
  return (
    <Screen inSheet>
      <List>
        {OPTIONS.map((option) => (
          <ListRow
            key={option.value}
            title={option.label}
            showChevron={false}
            right={preference === option.value ? <Icon name="check" size={18} color={colors.text} /> : undefined}
            onPress={() => void setAppearancePreference(option.value)}
          />
        ))}
      </List>
    </Screen>
  );
}
