import { useLocalSearchParams } from 'expo-router';

import type { TableParams } from '@/features/gym/table/tableModel';
import { TableScreen } from '@/features/gym/table/TableScreen';

export default function GymTableRoute() {
  return <TableScreen {...useLocalSearchParams<Record<keyof TableParams, string>>()} />;
}
