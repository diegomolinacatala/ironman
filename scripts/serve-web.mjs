// Serves the exported web app (`npx expo export -p web`, folder dist/) on this computer only, for a quick demo.
// Unknown paths answer index.html, so reloading /today or /week works. Usage: node scripts/serve-web.mjs [port]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../dist', import.meta.url));
const PORT = Number(process.argv[2] ?? 8082);
const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
};

/** File inside dist/ for a URL path; null when it is not there or points outside. */
function fileFor(urlPath) {
  try {
    const path = normalize(join(ROOT, decodeURIComponent(urlPath)));
    return path.startsWith(ROOT + sep) && existsSync(path) && statSync(path).isFile() ? path : null;
  } catch {
    return null; // A path that is not valid percent-encoding.
  }
}

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error('dist/ is missing: run `npx expo export -p web` first.');
  process.exit(1);
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  const file = fileFor(pathname) ?? join(ROOT, 'index.html');
  response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(PORT, '127.0.0.1', () => console.log(`RoadTo demo: http://localhost:${PORT}`));
