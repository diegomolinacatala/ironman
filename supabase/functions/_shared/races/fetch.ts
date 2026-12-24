/**
 * Reads the official page of a race, politely: identified by name, robots.txt respected, https
 * only, few redirects, bounded size and time. Nothing about any athlete travels in the request.
 */
import { WEATHER_USER_AGENT as USER_AGENT } from '../weather/ports.ts';

const TIMEOUT_MS = 8_000;
/** With all its redirects and their robots.txt: one slow site never eats the whole sweep. */
const PAGE_MS = 20_000;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** https, a real host name (no IP address, no local name) and the default port. */
export function safeUrl(value: string, base?: string): URL | null {
  try {
    const url = new URL(value, base);
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    return /^(?=.*\.[a-z][a-z0-9-]+$)[a-z0-9.-]+$/i.test(host) && !/\.(?:local|localhost|internal|home|lan|arpa)$/i.test(host) ? url : null;
  } catch {
    return null;
  }
}

async function readText(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  if (size >= MAX_BYTES) await reader.cancel().catch(() => undefined);
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  const charset = /charset=["']?([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? /<meta[^>]{0,80}charset=["']?([\w-]+)/i.exec(new TextDecoder('latin1').decode(all.slice(0, 2048)))?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(all);
  } catch {
    return new TextDecoder().decode(all);
  }
}

/** GET with every hop checked; null when it does not answer with a readable page. */
async function get(fetcher: Fetch, from: URL, allowed: (url: URL) => Promise<boolean>, total: AbortSignal): Promise<{ status: number; text: string; url: string } | null> {
  let url = from;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!(await allowed(url))) return null;
    const res = await fetcher(url.href, { redirect: 'manual', headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json,text/plain', 'Accept-Language': 'es' }, signal: AbortSignal.any([total, AbortSignal.timeout(TIMEOUT_MS)]) });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!location) return { status: res.status, text: res.ok ? await readText(res) : (await res.body?.cancel().catch(() => undefined), ''), url: url.href };
    await res.body?.cancel().catch(() => undefined);
    const next = safeUrl(location.replace(/^http:/i, 'https:'), url.href);
    if (!next) return null;
    url = next;
  }
  return null;
}

/** Whether robots.txt lets us read `path`: our own group, or the one for everybody; the longest rule wins. */
export function robotsAllow(robots: string, path: string, agent = 'roadto'): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const line of robots.split(/\r?\n/)) {
    const match = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1]!.agents.push(value.toLowerCase());
      open = true;
    } else {
      open = false;
      if (value) groups[groups.length - 1]?.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.includes(agent));
  const rules = (mine.length > 0 ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  const matches = (rule: string) => {
    const whole = rule.endsWith('$');
    const parts = (whole ? rule.slice(0, -1) : rule).split('*');
    let at = 0;
    for (const [i, part] of parts.entries()) {
      const found = whole && i === parts.length - 1 && i > 0 ? path.length - part.length : path.indexOf(part, at);
      if (found < at || (i === 0 && found !== 0) || !path.startsWith(part, found)) return false;
      at = found + part.length;
    }
    return !whole || at === path.length;
  };
  const best = rules.filter((r) => matches(r.path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return best?.allow ?? true;
}

export interface Page {
  html: string;
  url: string;
}

/** One reader per sweep: each robots.txt is asked for once. */
export function createPageReader(fetcher: Fetch): (address: string) => Promise<Page | null> {
  const robots = new Map<string, Promise<string | null>>();
  const rulesOf = (url: URL, total: AbortSignal): Promise<string | null> => {
    const known = robots.get(url.origin);
    if (known) return known;
    const asked = get(fetcher, new URL('/robots.txt', url), () => Promise.resolve(true), total)
      // No robots.txt (4xx) = no rules; a server in trouble (5xx) is left alone.
      .then((res) => (res === null || res.status >= 500 ? null : res.text), () => null);
    robots.set(url.origin, asked);
    // Out of time because of the page that asked, not of this site: the next one asks again.
    void asked.then((rules) => rules === null && total.aborted && robots.delete(url.origin));
    return asked;
  };
  return async (address) => {
    const url = safeUrl(address);
    if (!url) return null;
    const total = AbortSignal.timeout(PAGE_MS);
    const res = await get(fetcher, url, async (u) => {
      const rules = await rulesOf(u, total);
      return rules !== null && robotsAllow(rules, u.pathname + u.search);
    }, total);
    return res && res.status === 200 && res.text ? { html: res.text, url: res.url } : null;
  };
}
