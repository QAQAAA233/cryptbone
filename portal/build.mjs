import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORTAL_DIR = import.meta.dirname;
const OUT_DIR = path.join(PORTAL_DIR, 'dist');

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

runViteBuild('app-1-specterflow', 'specterflow');
runViteBuild('app-2-cryptcraft', 'cryptcraft');

console.log('Static bundle ready at portal/dist');
