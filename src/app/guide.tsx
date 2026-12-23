import { router } from 'expo-router';

import { useGuideState } from '@/features/guide/guideStore';
import { PHASE_TITLE, isPast, lessonsFor, type Phase } from '@/features/guide/lessons';
import { useGuideFacts } from '@/features/guide/useGuide';
import { useToday } from '@/lib/useToday';
import { List, ListRow, Loading, Screen, Section } from '@/ui';

/** Tú › Guía: everything the app can do, by phases; each row opens it. The ones already learnt say so while the guide lasts. */
export default function GuideScreen() {
  const facts = useGuideFacts(useToday());
  const state = useGuideState();
  if (!facts) {
    return (
      <Screen inSheet>
        <Loading />
      </Screen>
    );
  }
  const lessons = lessonsFor(facts.purpose);
  const phases = [...new Set(lessons.map((l) => l.phase))] satisfies Phase[];
  return (
    <Screen inSheet>
      {phases.map((phase) => (
        <Section key={phase} title={PHASE_TITLE[phase]}>
          <List>
            {lessons
              .filter((l) => l.phase === phase)
              .map((lesson) => (
                <ListRow
                  key={lesson.id}
                  title={lesson.title}
                  subtitle={lesson.tip}
                  value={state && isPast(lesson, facts, state.past) ? 'Visto' : undefined}
                  onPress={() => router.push(lesson.href(facts))}
                />
              ))}
          </List>
        </Section>
      ))}
    </Screen>
  );
}
