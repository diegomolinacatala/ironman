/**
 * Tú (settings hub): the value shown at the right of each row, derived from the profile (pure).
 * A value is data («Garmin», «168 días»), never a description.
 */
import { isAutoAvailability } from '@/domain/availability';
import { dietLabel, levelLabel } from '@/domain/labels';
import type { AthleteContext, Availability, NutritionProfile, Profile, TrainingPrefs } from '@/domain/types';
import { isDefaultTrainingPrefs } from '@/domain/trainingPrefs';

import { formatHours } from '../settings/availabilityModel';
import type { AppearancePreference } from '@/ui';

export function availabilityValue(availability: Availability): string {
  return isAutoAvailability(availability) ? 'Automático' : `Hasta ${formatHours(availability.weeklyHoursTarget)}/sem`;
}

export function trainingPrefsValue(prefs: TrainingPrefs | null | undefined): string {
  return prefs && !isDefaultTrainingPrefs(prefs) ? 'Personalizado' : 'Automático';
}

export function profileValue(profile: Pick<Profile, 'level'>): string {
  return levelLabel(profile.level);
}

export function contextValue(ctx: AthleteContext | null | undefined): string {
  if (!ctx || ctx.answered.length === 0) return 'Empezar';
  return ctx.completedAt ? 'Completo' : 'A medias';
}

/** «De todo», «Vegana»; empty while loading, «Empezar» when never told. */
export function nutritionValue(profile: NutritionProfile | null | undefined): string {
  if (profile === undefined) return '';
  return profile ? dietLabel(profile.diet) : 'Empezar';
}

export function placesValue(profile: Pick<Profile, 'places' | 'weatherPlace'>): string {
  return profile.places?.home.name ?? profile.weatherPlace?.name ?? '';
}

const APPEARANCE_LABEL: Record<AppearancePreference, string> = { system: 'Automático', light: 'Claro', dark: 'Oscuro' };

export function appearanceValue(preference: AppearancePreference): string {
  return APPEARANCE_LABEL[preference];
}

export function morningValue(prefs: Pick<Profile['notificationPrefs'], 'morningSummary' | 'morningTime' | 'morningMode'>): string {
  if (!prefs.morningSummary) return 'No';
  return prefs.morningMode === 'wake' ? 'Al despertar' : prefs.morningTime;
}
