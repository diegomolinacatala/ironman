/**
 * Repository backed by Supabase (Postgres + RLS, RPCs, Edge Functions,
 * Realtime). Each area lives in its own module; this file composes them.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { todayISO } from '@/domain/dates';

import type { Repository } from '../repository';
import { createSupabaseAuth } from './auth';
import { createCtx } from './base';
import { analysisApi } from './analysisApi';
import { briefingApi } from './briefingApi';
import { getSupabaseClient } from './client';
import { createCoachRequester } from './coach';
import { feedApi } from './feedApi';
import { gymApi } from './gymApi';
import { inboxApi } from './inboxApi';
import { integrationsApi } from './integrationsApi';
import { mealApi } from './mealApi';
import { nutritionApi } from './nutritionApi';
import { planImportApi } from './planImportApi';
import { speechApi } from './speechApi';
import { planningApi } from './planningApi';
import { racesNearApi } from './racesNearApi';
import { profileApi } from './profileApi';
import { subscribeRealtime } from './realtime';
import { socialApi } from './socialApi';
import { watchApi } from './watchApi';
import { routesApi } from './routesApi';
import { watchFaceApi } from './watchFaceApi';
import { weatherApi } from './weatherApi';
import { weekPlansApi } from './weekPlansApi';
import { wellnessApi } from './wellnessApi';
import { workoutsApi } from './workoutsApi';

export interface SupabaseRepositoryOptions {
  client?: SupabaseClient;
  now?: () => Date;
}

export function createSupabaseRepository(options: SupabaseRepositoryOptions = {}): Repository {
  const client = options.client ?? getSupabaseClient();
  const now = options.now ?? (() => new Date());
  const ctx = createCtx(client, now);

  const data = {
    ...profileApi(ctx),
    ...workoutsApi(ctx),
    ...planningApi(ctx),
    ...weekPlansApi(ctx),
    ...planImportApi(ctx),
    ...wellnessApi(ctx),
    ...socialApi(ctx),
    ...feedApi(ctx),
    ...inboxApi(ctx),
    ...integrationsApi(ctx),
    ...mealApi(ctx),
    ...nutritionApi(ctx),
    ...analysisApi(ctx),
    ...speechApi(ctx),
    ...weatherApi(ctx),
    ...watchApi(ctx),
    ...racesNearApi(ctx),
    ...routesApi(ctx),
    ...watchFaceApi(ctx),
    ...gymApi(ctx),
  };

  const requestCoach = createCoachRequester({ ctx, repo: data, today: () => todayISO(now()) });

  return {
    mode: 'supabase',
    auth: createSupabaseAuth(client),
    ...data,
    ...briefingApi({ ctx, repo: data }),
    requestCoach,
    subscribe: (onChange) => subscribeRealtime(ctx, onChange),
  };
}
