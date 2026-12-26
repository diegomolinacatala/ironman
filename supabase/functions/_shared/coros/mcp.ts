/**
 * Minimal client for the official COROS MCP server (https://mcp.coros.com/mcp, regional
 * resource such as https://mcpeu.coros.com/mcp). Verified against the real server: it is
 * stateless (no Mcp-Session-Id) and answers JSON-RPC over plain `application/json`, so a
 * `tools/call` is a single POST. SSE answers are still accepted in case that changes.
 *
 * The tools return prose reports (parsed in parse.ts), never fed to a language model here;
 * `downloadActivityFitFiles` returns the file of an activity.
 */

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export class CorosApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'CorosApiError';
    this.status = status;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface CorosMcp {
  /** Calls one tool and returns its text (a JSON-encoded string literal is unwrapped). */
  callTool(name: string, args: Record<string, unknown>): Promise<string>;
  /** Calls a tool that returns a file; null when the answer brings none. */
  callFile(name: string, args: Record<string, unknown>): Promise<Uint8Array | null>;
}

interface RpcResponse {
  result?: { content?: { type?: string; text?: string }[]; isError?: boolean; structuredContent?: unknown };
  error?: { code?: number; message?: string };
}

/** Last JSON-RPC message of an SSE body (`data: {...}` lines). */
function fromEventStream(body: string): unknown {
  const events = body
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter((data) => data.length > 0);
  for (let i = events.length - 1; i >= 0; i -= 1) {
    try {
      return JSON.parse(events[i]);
    } catch {
      // keep looking
    }
  }
  return null;
}

/** COROS wraps some reports in a JSON string literal ("\"Sport Records…\""). */
export function unwrapText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('"')) return text;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return typeof parsed === 'string' ? parsed : text;
  } catch {
    return text;
  }
}

export function toolText(message: unknown, tool: string): string {
  const rpc = (message ?? {}) as RpcResponse;
  if (rpc.error) throw new CorosApiError(502, `COROS respondió con un error en ${tool}: ${rpc.error.message ?? rpc.error.code ?? 'desconocido'}`);
  const result = rpc.result;
  if (!result) throw new CorosApiError(502, `COROS no devolvió resultado para ${tool}.`);
  const text = (result.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => unwrapText(c.text as string))
    .join('\n');
  if (result.isError) throw new CorosApiError(502, `La herramienta ${tool} de COROS falló: ${text.slice(0, 200)}`);
  if (!text && result.structuredContent !== undefined) return JSON.stringify(result.structuredContent);
  return text;
}

/** How a ZIP and a FIT file (".FIT" from the ninth byte) start in base64. */
const FILE_START = /^(?:UEsDB|[A-Za-z0-9+/]{11}uRklU)/;

/**
 * The first file inside a tool answer. COROS does not document its shape (an MCP embedded resource
 * would carry it in `resource.blob`), so any base64 string that starts like a ZIP or a FIT is taken.
 */
export function fileIn(value: unknown): Uint8Array | null {
  if (typeof value === 'string') {
    const text = unwrapText(value).trim().replace(/^data:[^,]*,/, '');
    if (FILE_START.test(text)) return Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    if (!/^[[{]/.test(text)) return null;
    try {
      return fileIn(JSON.parse(text));
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  for (const child of Object.values(value)) {
    const file = fileIn(child);
    if (file) return file;
  }
  return null;
}

/** The keys and types of an answer, without its values: enough to teach `fileIn` another shape. */
function shapeOf(value: unknown, depth = 0): string {
  if (typeof value === 'string') {
    const text = unwrapText(value).trim();
    if (depth < 10 && /^[[{]/.test(text)) {
      try {
        return `json ${shapeOf(JSON.parse(text), depth + 1)}`;
      } catch {
        // Not JSON after all.
      }
    }
    return `string(${text.length})`;
  }
  if (!value || typeof value !== 'object' || depth >= 10) return typeof value;
  if (Array.isArray(value)) return `[${value.length ? shapeOf(value[0], depth + 1) : ''}]`;
  return `{${Object.entries(value).slice(0, 12).map(([k, v]) => `${k}: ${shapeOf(v, depth + 1)}`).join(', ')}}`;
}

export function createCorosMcp(opts: { resource: string; accessToken: string; fetch: FetchLike; timeoutMs?: number }): CorosMcp {
  let nextId = 1;
  const client = {
    /** One `tools/call`: the JSON-RPC message, not checked yet. */
    async call(name: string, args: Record<string, unknown>): Promise<unknown> {
      const id = nextId++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000);
      let res: Response;
      try {
        res = await opts.fetch(opts.resource, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${opts.accessToken}`,
            accept: 'application/json, text/event-stream',
            'content-type': 'application/json',
            'mcp-protocol-version': MCP_PROTOCOL_VERSION,
          },
          body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
          signal: controller.signal,
        });
      } catch (error) {
        throw new CorosApiError(504, `COROS no respondió a tiempo (${name}): ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        clearTimeout(timer);
      }
      if (res.status === 401 || res.status === 403) throw new CorosApiError(res.status, 'COROS ha rechazado el acceso (token caducado o revocado).');
      if (!res.ok) throw new CorosApiError(res.status, `COROS respondió ${res.status} en ${name}.`);
      const body = await res.text();
      const type = res.headers.get('content-type') ?? '';
      let message: unknown;
      try {
        message = type.includes('text/event-stream') ? fromEventStream(body) : JSON.parse(body);
      } catch {
        throw new CorosApiError(502, `Respuesta de COROS no válida en ${name}.`);
      }
      return message;
    },
  };
  return {
    callTool: async (name, args) => toolText(await client.call(name, args), name),
    async callFile(name, args) {
      const message = await client.call(name, args);
      toolText(message, name); // Same errors as any other tool.
      const file = fileIn((message as RpcResponse).result);
      // Never taken for «this session has no file»: it is asked again, and the log says what came instead.
      if (!file) throw new CorosApiError(502, `COROS no devolvió un fichero en ${name}: ${shapeOf((message as RpcResponse).result)}`);
      return file;
    },
  };
}
