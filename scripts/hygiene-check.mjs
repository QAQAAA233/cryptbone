import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.vite']);
const FORBIDDEN_PATTERNS = [
  { label: 'Windows user path', regex: /[A-Za-z]:[/\\]Users[/\\]/i },
  { label: 'AI co-author header', regex: /Co-Authored-By/i },
  { label: 'AWS access key', regex: /AKIA[0-9A-Z]{16}/ },
  { label: 'Private key header', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: 'Personal email', regex: /[a-zA-Z0-9._%+-]+@(gmail|yahoo|hotmail|outlook)\.com/i },
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|js|mjs|json|md|html|css|yml|yaml)$/i.test(entry.name)) {
      if (entry.name === 'hygiene-check.mjs') continue;
      out.push(full);
    }
  }
  return out;
}

const violations = [];
for (const file of walk(ROOT)) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  const text = fs.readFileSync(file, 'utf8');
  for (const { label, regex } of FORBIDDEN_PATTERNS) {
    if (regex.test(text)) {
      violations.push(`${rel}: matched ${label}`);
    }
  }
}

try {
  const log = execSync('git log --all --format="%an <%ae> %s %b"', {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  for (const { label, regex } of FORBIDDEN_PATTERNS) {
    if (regex.test(log)) {
      violations.push(`git log: matched ${label}`);
    }
  }
} catch {
  // No commits yet
}

if (violations.length > 0) {
  console.error('Hygiene check FAILED:\n' + violations.map((v) => ' - ' + v).join('\n'));
  process.exit(1);
}

console.log('Hygiene check PASSED: 0 secrets, PII, local paths, or forbidden references.');
