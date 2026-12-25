/** `POST /races` `{ action: 'sweep' }`, called every hour by pg_cron with the server secret key in `apikey`. */
import { errorResponse, json, methodNotAllowed, readJson } from '../http.ts';
import { errorInfo } from '../log.ts';
import { hasServiceKey } from '../secrets.ts';
import { runRaceSweep } from './sweep.ts';
import type { RaceSweepDeps } from './sweep.ts';

export async function handleRacesHttp(req: Request, deps: RaceSweepDeps & { secretKeys: readonly string[] }): Promise<Response> {
  if (req.method !== 'POST') return methodNotAllowed('POST');
  if (!hasServiceKey(req.headers, deps.secretKeys)) return errorResponse(401, 'unauthorized', 'Clave de servidor no válida.');
  const body = await readJson(req, 1024).catch(() => null);
  if ((body as { action?: unknown } | null)?.action !== 'sweep') return errorResponse(400, 'bad_request', 'Acción no válida: usa {"action":"sweep"}.');
  try {
    const summary = await runRaceSweep(deps);
    deps.logger.info('race sweep', { ...summary });
    return json(summary);
  } catch (error) {
    deps.logger.error('race sweep failed', errorInfo(error));
    return errorResponse(500, 'internal', 'No se pudieron revisar las carreras.');
  }
}
