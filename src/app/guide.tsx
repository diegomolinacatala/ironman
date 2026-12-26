import { router } from 'expo-router';

import { useGuideState } from '@/features/guide/guideStore';
import { LESSONS, NO_FACTS, PHASES, PHASE_TITLE, isLearnt } from '@/features/guide/lessons';
import { startTour } from '@/features/guide/tour';
import { useGuideFacts } from '@/features/guide/useGuide';
import { isTabPath } from '@/features/social/notificationModel';
import { useToday } from '@/lib/useToday';
import { List, ListRow, Screen, Section } from '@/ui';

/** Over the tabs: one of them is gone back to, not stacked on top. */
function go(href: string): void {
  if (isTabPath(href)) router.dismissTo(href);
  else router.push(href);
}

/** Tú › Guía: everything the app can do, by phases; each row opens it. A gesture, which no screen explains, says how. */
export default function GuideScreen() {
  const today = useToday();
  const facts = useGuideFacts(today) ?? NO_FACTS;
  const state = useGuideState();
  return (
    <Screen inSheet>
      <List>
        <ListRow
          title="Tutorial rápido"
          subtitle="Para qué sirve cada pestaña"
          onPress={() => {
            router.dismissTo('/today');
            startTour();
          }}
        />
      </List>
      {PHASES.map((phase) => (
        <Section key={phase} title={PHASE_TITLE[phase]}>
          <List>
            {LESSONS.filter((l) => l.phase === phase).map((lesson) => (
              <ListRow
                key={lesson.id}
                title={lesson.title}
                subtitle={lesson.screen ? undefined : lesson.tip}
                value={state && isLearnt(lesson, facts, state) ? 'Visto' : undefined}
                onPress={lesson.href ? () => go(lesson.href?.(facts) ?? '/today') : undefined}
              />
            ))}
          </List>
        </Section>
      ))}
    </Screen>
  );
}
