import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORTAL_DIR = import.meta.dirname;
const OUT_DIR = path.join(PORTAL_DIR, 'dist');

function addPortalReturn(appIndex, version, appKey) {
  const html = fs.readFileSync(appIndex, 'utf8');
  if (html.split('</head>').length !== 2 || html.split('<body>').length !== 2) {
    throw new Error('Expected one head and body in the app release entry: ' + appIndex);
  }
  fs.writeFileSync(appIndex, html
    .replace('</head>', '  <link rel="icon" type="image/svg+xml" href="../favicon.svg" />\n  <link rel="stylesheet" href="../portal-return.css" />\n  <meta name="cryptbone-preview-build" content="'+version+'" />\n  <script defer src="../portal-navigation.js"></script>\n  </head>')
    .replace('<body>', '<body>\n    <nav class="cryptbone-portal-return" aria-label="CryptBone navigation"><a href="../#launch-'+appKey+'" data-portal-target="portal">Back to CryptBone</a> <span class="preview-build">Build '+version+'</span></nav>'));
}


function runViteBuild(appDir, outSubdir) {
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const dest = path.join(OUT_DIR, outSubdir);
  console.log(`Building ${appDir} -> ${dest}`);
  execFileSync(process.execPath, [viteBin, 'build', '--outDir', dest, '--emptyOutDir'], {
    cwd: path.join(ROOT, appDir),
    stdio: 'inherit',
  });
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(path.join(PORTAL_DIR, 'index.html'), path.join(OUT_DIR, 'index.html'));
for (const file of ['portal-return.css', 'portal-navigation.js', 'favicon.svg', 'og.png']) {
  fs.copyFileSync(path.join(PORTAL_DIR, file), path.join(OUT_DIR, file));
}
// The portal page is plain HTML, so it links the skeleton UI files directly.
fs.cpSync(path.join(ROOT, 'skeleton', 'ui'), path.join(OUT_DIR, 'skeleton-ui'), { recursive: true, filter: src => !src.endsWith('.md') });

runViteBuild('app-1-wraithtrace', 'wraithtrace');
runViteBuild('app-2-cryptcraft', 'cryptcraft');

// Hash the static inputs before adding the shared version display to the entry HTML.
function listFiles(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => {
    const name = prefix + item.name;
    return item.isDirectory() ? listFiles(path.join(dir, item.name), name + '/') : [name];
  });
}
const hash = createHash('sha256');
for (const filename of listFiles(OUT_DIR).sort()) {
  const bytes = fs.readFileSync(path.join(OUT_DIR, filename));
  hash.update(JSON.stringify([filename, bytes.length])).update(bytes);
}
const version = hash.digest('hex').slice(0, 16);
const portalIndex = path.join(OUT_DIR, 'index.html');
fs.writeFileSync(portalIndex, fs.readFileSync(portalIndex, 'utf8').replaceAll('__CRYPTBONE_PREVIEW_BUILD__', version));
for (const subdir of ['wraithtrace', 'cryptcraft']) addPortalReturn(path.join(OUT_DIR, subdir, 'index.html'), version, subdir);
const assets = Object.fromEntries(listFiles(OUT_DIR).sort().map(filename => [
  filename, createHash('sha256').update(fs.readFileSync(path.join(OUT_DIR, filename))).digest('hex'),
]));
fs.writeFileSync(path.join(OUT_DIR, 'portal-build.json'), JSON.stringify({ version, assets }) + '\n');
console.log('Static bundle ready at portal/dist (' + version + ')');
