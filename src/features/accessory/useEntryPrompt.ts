import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Screens opened or put off since the app was last entered. In memory on purpose: a new launch asks again. */
const postponed = new Set<string>();

/** «Ahora no»: nothing more until the app is entered again. */
export function postponeEntryPrompt(route: string): void {
  postponed.add(route);
}

/** While `due`, opens `href` over the current screen every time the app is entered (launch, or back from the background). */
export function useEntryPrompt(route: string, href: string, due: boolean, delayMs: number): void {
  const [entry, setEntry] = useState(0);

  useEffect(() => {
    if (!due || postponed.has(route)) return undefined;
    const timer = setTimeout(() => {
      // Hoy is mounted twice when the app starts at «/» (anchor + redirect): the first one opens it.
      if (postponed.has(route)) return;
      postponeEntryPrompt(route);
      router.push(href as Href);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [due, entry, route, href, delayMs]);

  useEffect(() => {
    let left = false;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') left = true;
      if (state !== 'active' || !left) return;
      left = false;
      postponed.delete(route);
      setEntry((n) => n + 1);
    });
    return () => sub.remove();
  }, [route]);
}
