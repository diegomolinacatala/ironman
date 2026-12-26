import { useLocalSearchParams } from 'expo-router';

import { NewLive } from '@/features/gym/live/NewLive';
import { WaitingRoom } from '@/features/gym/live/WaitingRoom';

/** /gym/live/new: with whom. /gym/live/<id>: the waiting room of a joint session. */
export default function GymLiveRoute() {
  const { id, workoutId, goal, minutes, place, kg } = useLocalSearchParams<{ id: string; workoutId?: string; goal?: string; minutes?: string; place?: string; kg?: string }>();
  return id === 'new' ? <NewLive workoutId={workoutId} goal={goal} minutes={minutes} place={place} kg={kg} /> : <WaitingRoom key={id} id={id} />;
}
