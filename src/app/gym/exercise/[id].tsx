import { useLocalSearchParams } from 'expo-router';

import { ExerciseScreen } from '@/features/gym/library/ExerciseScreen';

export default function GymExerciseRoute() {
  return <ExerciseScreen id={useLocalSearchParams<{ id: string }>().id} />;
}
