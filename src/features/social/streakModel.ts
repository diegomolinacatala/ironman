/** «1 semana», «6 semanas», null when there is none yet. */
export function streakWeeksText(weeks: number): string | null {
  if (weeks < 1) return null;
  return weeks === 1 ? '1 semana' : `${weeks} semanas`;
}
