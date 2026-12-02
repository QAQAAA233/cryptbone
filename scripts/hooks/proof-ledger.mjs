#!/usr/bin/env node
// Hook: proof-ledger
// Trigger: PostToolUse on mcp_cryptbone_verify_machine
// Appends one line per call to .kiro/proofs/ledger.md
// Never overwrites earlier lines.

import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const event = JSON.parse(readFileSync(process.stdin.fd, 'utf8'));
const { tool_input, tool_response, cwd } = event;

// tool_response is a JSON string of VerificationReport (confirmed from probe)
let report;
try {
  const responseStr = typeof tool_response === 'string' ? tool_response : JSON.stringify(tool_response);
  // The MCP server wraps in { content: [{ type: 'text', text: '...' }] }
  // but Kiro exposes the already-unwrapped text in tool_response
  report = JSON.parse(responseStr);
  // If it has a content array (raw MCP envelope), unwrap it
  if (report?.content?.[0]?.text) {
    report = JSON.parse(report.content[0].text);
  }
} catch {
  process.exit(0); // Can't parse — don't corrupt the ledger
}

// Parse the spec to get machine id
let machineId = '(unknown)';
let machineName = '';
try {
  const spec = JSON.parse(typeof tool_input?.specJson === 'string' ? tool_input.specJson : '{}');
  machineId = spec.id ?? '(unknown)';
  machineName = spec.name ?? '';
} catch { /* ignore */ }

const depth = tool_input?.maxDepth ?? 32; // 32 is DEFAULT_VERIFICATION_DEPTH

// Coverage: mirror getVerificationCoverage logic
let coverage;
if (report.exploredStates === 0) {
  coverage = 'invalid';
} else if (report.truncated) {
  coverage = 'partial';
} else {
  coverage = 'complete';
}

const violations = report.invariantViolations?.length ?? 0;
const deadends = report.deadlockTraces?.length ?? 0;

// Route: shortest goal trace event sequence, or first failing trace event sequence
function traceEvents(trace) {
  if (!trace) return null;
  const events = (trace.frames ?? [])
    .map(f => f.lastEvent)
    .filter(Boolean);
  return events.length > 0 ? events.join(' → ') : '(no transitions)';
}

let route = '—';
if (report.shortestGoalTrace) {
  route = 'goal: ' + (traceEvents(report.shortestGoalTrace) ?? '(initial is goal)');
} else if (violations > 0) {
  route = 'violation: ' + (traceEvents(report.invariantViolations[0]) ?? '(initial)');
} else if (deadends > 0) {
  route = 'deadlock: ' + (traceEvents(report.deadlockTraces[0]) ?? '(initial)');
}

const utc = new Date().toISOString();
const nameCol = machineName ? ` "${machineName}"` : '';
const line =
  `| ${utc} | ${machineId}${nameCol} | depth ${depth} | ${report.exploredStates} states | ` +
  `${coverage} | ${violations} violation(s) | ${deadends} dead end(s) | ${route} |\n`;

const ledgerDir = join(cwd, '.kiro', 'proofs');
const ledgerPath = join(ledgerDir, 'ledger.md');

try {
  mkdirSync(ledgerDir, { recursive: true });
  // Write header if file is new/empty
  let needsHeader = false;
  try {
    const existing = readFileSync(ledgerPath, 'utf8');
    needsHeader = existing.trim().length === 0;
  } catch {
    needsHeader = true;
  }
  if (needsHeader) {
    appendFileSync(
      ledgerPath,
      `# Proof Ledger\n\n` +
      `| UTC | Machine | Search | States | Coverage | Violations | Dead ends | Route |\n` +
      `|-----|---------|--------|--------|----------|------------|-----------|-------|\n`,
      'utf8'
    );
  }
  appendFileSync(ledgerPath, line, 'utf8');
} catch (err) {
  process.stderr.write('proof-ledger: could not write ledger: ' + String(err) + '\n');
}

process.exit(0);
