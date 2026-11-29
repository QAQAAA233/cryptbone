import http from 'node:http';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.join(import.meta.dirname, 'dist');
const PORT = Number(process.env.PORT ?? 4173);

const entryFiles = ['index.html', 'specterflow/index.html', 'cryptcraft/index.html'];
const missingEntries = entryFiles.filter((name) => !fs.statSync(path.join(DIST, name), { throwIfNoEntry: false })?.isFile());
if (missingEntries.length > 0) {
  console.error('CryptBone preview not started. Missing built pages: ' + missingEntries.join(', '));
  console.error('From the CryptBone root, run npm ci --no-audit --no-fund if needed, then npm run build and npm run preview.');
  process.exit(1);
}
let validatedPreviewVersion;
try {
  const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'portal-build.json'), 'utf8'));
  if (typeof manifest.version !== 'string' || !/^[a-f0-9]{16}$/.test(manifest.version) ||
      !manifest.assets || !entryFiles.every(name => Object.hasOwn(manifest.assets, name))) throw Error('manifest');
  for (const [name, expected] of Object.entries(manifest.assets)) {
    if (!/^[\w./-]+$/.test(name) || name.split('/').some(piece => !piece || piece === '.' || piece === '..') ||
        typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected) ||
        createHash('sha256').update(fs.readFileSync(path.join(DIST, name))).digest('hex') !== expected) throw Error('asset');
  }
  validatedPreviewVersion = manifest.version;
} catch {
  console.error('CryptBone preview not started: incomplete or mixed build. Run npm run build and restart this preview.');
  process.exit(1);
}
const version = validatedPreviewVersion;
const ENTRY_KEYS = new Map([
  ['/', 'portal'], ['/specterflow/', 'specterflow'], ['/cryptcraft/', 'cryptcraft'],
]);
const APP_ENTRY_REDIRECTS = new Map([
  ['/specterflow', '/specterflow/'],
  ['/cryptcraft', '/cryptcraft/'],
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const target = req.url ?? '/';
  const queryIndex = target.indexOf('?');
  const urlPath = decodeURIComponent(queryIndex < 0 ? target : target.slice(0, queryIndex));
  const canonical = APP_ENTRY_REDIRECTS.get(urlPath);
  if (canonical && (req.method === 'GET' || req.method === 'HEAD')) {
    // These two directories contain relative asset URLs; the slash is part of their base address.
    const search = queryIndex < 0 ? '' : new URL(target.slice(queryIndex), 'http://127.0.0.1/').search;
    res.writeHead(307, { Location: canonical + search, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  let filePath = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }
  if (!filePath.startsWith(DIST) || !fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const entry = ENTRY_KEYS.get(urlPath);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': ext === '.html' || urlPath === '/portal-navigation.js' || urlPath === '/portal-build.json'
      ? 'no-store' : 'no-cache',
    ...(entry ? { 'X-CryptBone-Entry': entry, 'X-CryptBone-Build': version } : {}),
  });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`CryptBone portal preview listening at http://127.0.0.1:${PORT}/`);
});
