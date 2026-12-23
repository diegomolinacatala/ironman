import { useGuideState } from '@/features/guide/guideStore';
import { LESSONS, NO_FACTS, PHASE_TITLE, isLearnt, phaseOrder } from '@/features/guide/lessons';
import { openHref, useGuideFacts } from '@/features/guide/useGuide';
import { useToday } from '@/lib/useToday';
import { List, ListRow, Screen, Section } from '@/ui';

/** Tú › Guía: everything the app can do, by phases; each row opens it. A gesture, which no screen explains, says how. */
export default function GuideScreen() {
  const today = useToday();
  const facts = useGuideFacts(today) ?? NO_FACTS;
  const state = useGuideState();
  return (
    <Screen inSheet>
      {phaseOrder(facts.purpose).map((phase) => (
        <Section key={phase} title={PHASE_TITLE[phase]}>
          <List>
            {LESSONS.filter((l) => l.phase === phase).map((lesson) => (
              <ListRow
                key={lesson.id}
                title={lesson.title}
                subtitle={lesson.screen ? undefined : lesson.tip}
                value={state && isLearnt(lesson, facts, state) ? 'Visto' : undefined}
                onPress={lesson.href ? () => openHref(lesson.href?.(facts) ?? '/today') : undefined}
              />
            ))}
          </List>
        </Section>
      ))}
    </Screen>
  );
}
