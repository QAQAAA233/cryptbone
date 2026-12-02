import { deserializeSpec, getVerificationCoverage } from './engine.ts';
import type {
  CausalTrace,
  CheckedReport,
  ShippedComparison,
  SpecDiff,
  StateMachineSpec,
  VerdictFacts,
  VerdictFormat,
  VerdictResult,
} from './types.ts';

const oneLine = (s: string) => s.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);

/** Escape a label for Markdown prose. Line breaks collapse, so a name cannot start a heading of its own. */
export function markdownEscape(s: string): string {
  return oneLine(s).replace(/[`*_[\]\\<>#~]/g, (ch) => '\\' + ch);
}

/** Events and expressions go in code spans, where a backslash would be printed. Widen the fence instead. */
function code(s: string): string {
  const text = oneLine(s);
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return fence + pad + text + pad + fence;
}

export function detectFormat(parsed: unknown): VerdictFormat {
  const record = parsed as { format?: unknown; version?: unknown } | null;
  if (record && typeof record === 'object' && record.format === 'cryptcraft.played-run' && record.version === 1) {
    return 'played-run';
  }
  try {
    deserializeSpec(JSON.stringify(parsed));
    return 'machine-json';
  } catch {
    return 'unknown';
  }
}

/** Guards, effects and rules that differ between a shipped scenario and an edited copy with the same graph. */
export function diffSpecs(shipped: StateMachineSpec, edited: StateMachineSpec): SpecDiff {
  const transitions = new Map(shipped.transitions.map((t) => [t.id, t]));
  const invariants = new Map(shipped.invariants.map((r) => [r.id, r]));
  return {
    guardDiff: edited.transitions.flatMap((t) => {
      const was = transitions.get(t.id);
      const original = { guard: was?.guard ?? '', effects: was?.effects ?? '' };
      const now = { guard: t.guard ?? '', effects: t.effects ?? '' };
      const same = was && original.guard === now.guard && original.effects === now.effects;
      return same ? [] : [{ event: t.event, original, edited: now }];
    }),
    ruleDiff: edited.invariants.flatMap((r) => {
      const was = invariants.get(r.id);
      return was?.expr === r.expr ? [] : [{ name: r.name, original: was?.expr ?? '', edited: r.expr }];
    }),
  };
}

const eventsOf = (trace: CausalTrace) =>
  trace.frames.flatMap((f) => (f.lastEvent === null ? [] : [code(f.lastEvent)])).join(' → ');

function lastStepChanges(trace: CausalTrace): string {
  const last = trace.frames.at(-1);
  if (!last) return '';
  const previous = trace.frames.at(-2) ?? trace.initial;
  return Object.keys(last.vars)
    .filter((key) => last.vars[key] !== previous.vars[key])
    .map((key) => `${code(key)} ${previous.vars[key]} → ${last.vars[key]}`)
    .join(', ');
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const searched = (report: CheckedReport) =>
  `- ${plural(report.exploredStates, 'state')} explored, search ${report.truncated ? 'stopped early' : 'finished'}`;

/** The one sentence a machine result is allowed. The wording comes from .kiro/steering/verdict-honesty.md. */
function machineSentence(report: CheckedReport): string {
  const depth = report.maxDepth;
  const violated = report.invariantViolations.length > 0;
  const stuck = report.deadlockTraces.length > 0;
  if (report.truncated) {
    const unchecked = 'states beyond the budget were not checked.';
    if (violated && stuck) return `Counterexamples found at depth ≤ ${depth}; ${unchecked}`;
    if (violated) return `Invariant violation found at depth ≤ ${depth}; ${unchecked}`;
    if (stuck) return `Deadlock found at depth ≤ ${depth}; ${unchecked}`;
    return `No counterexample found within depth ${depth}; ${unchecked}`;
  }
  const search = `complete search to depth ${depth} found`;
  if (violated && stuck) return `Counterexamples exist: ${search} violations and deadlocks.`;
  if (violated) return `Invariant violated: ${search} a violation.`;
  if (stuck) return `Deadlock exists: ${search} a deadlock.`;
  return `No counterexample exists: ${search} no violations or deadlocks.`;
}

function machineSection(report: CheckedReport): string[] {
  const violation = report.invariantViolations[0];
  const deadlock = report.deadlockTraces[0];
  const lines: string[] = [];
  if (violation && violation.frames.length === 0) {
    lines.push(`The starting state already breaks ${markdownEscape(violation.violatedInvariantName ?? 'a rule')}.`, '');
  }
  lines.push(machineSentence(report), '', searched(report));
  if (violation) {
    if (violation.violatedInvariantName) lines.push(`- Broken rule: ${markdownEscape(violation.violatedInvariantName)}`);
    if (violation.frames.length > 0) lines.push(`- Witness: ${eventsOf(violation)}`);
    const changes = lastStepChanges(violation);
    if (changes) lines.push(`- Last step: ${changes}`);
  }
  if (deadlock) lines.push(`- Dead end: ${eventsOf(deadlock) || 'the starting state'}`);
  return [...lines, ''];
}

const wasEdited = (shipped: ShippedComparison) => shipped.guardDiff.length + shipped.ruleDiff.length > 0;

function changeSection(shipped: ShippedComparison, outcome: string | null): string[] {
  if (!wasEdited(shipped)) return ['Same guards, effects and rules as the shipped scenario.', ''];
  const change = (label: string, before: string, after: string, empty: string) =>
    `- ${label}: ${before.trim() ? code(before) : empty} → ${after.trim() ? code(after) : empty}`;
  const lines = ['### What changed', ''];
  if (shipped.ruleDiff.length > 0) {
    lines.push('The rule being checked was changed, so this result does not compare with the shipped scenario.', '');
  } else if (outcome) {
    lines.push(outcome, '');
  }
  for (const rule of shipped.ruleDiff) {
    lines.push(change(`Rule ${markdownEscape(rule.name)}`, rule.original, rule.edited, '(none)'));
  }
  for (const { event, original, edited } of shipped.guardDiff) {
    if (original.guard !== edited.guard) {
      lines.push(change(`${code(event)} guard`, original.guard, edited.guard, '(always open)'));
    }
    if (original.effects !== edited.effects) {
      lines.push(change(`${code(event)} effects`, original.effects, edited.effects, '(none)'));
    }
  }
  return [...lines, ''];
}

function checkItYourself(fileName: string | null, depth: number): string[] {
  // People paste this into a shell, so a name with anything unusual in it becomes a placeholder.
  const safe = fileName !== null && /^\w[\w.-]*$/.test(fileName) ? fileName : 'exported-file.json';
  return ['## Check it yourself', '', '```', `node scripts/verdict.mjs ${safe} --depth ${depth}`, '```', ''];
}

type MachineFacts = Extract<VerdictFacts, { format: 'machine-json'; report: CheckedReport }>;
type PlayedFacts = Extract<VerdictFacts, { format: 'played-run'; report: CheckedReport }>;

function machineVerdict({ name, fileName, report, shipped }: MachineFacts): VerdictResult {
  const failed = (r: CheckedReport) => r.invariantViolations.length + r.deadlockTraces.length > 0;
  const exitCode = failed(report) ? 1 : report.truncated ? 2 : 0;
  const headline = ['VERIFIED', 'COUNTEREXAMPLE FOUND', 'SEARCH NOT FINISHED'][exitCode];
  const lines = [`**${headline}**`, '', markdownEscape(name), ''];
  if (shipped && wasEdited(shipped)) {
    const outcome = !failed(shipped.report) ? null : [
      'The edit removed the failure found in the shipped scenario.',
      'The machine still fails after this edit.',
      'This search stopped early, so it cannot say whether the edit removed the shipped failure.',
    ][exitCode];
    lines.push('### This machine', '', ...machineSection(report));
    lines.push('### Shipped scenario', '', ...machineSection(shipped.report));
    lines.push(...changeSection(shipped, outcome));
  } else {
    lines.push(...machineSection(report));
    if (shipped) lines.push(...changeSection(shipped, null));
  }
  lines.push(...checkItYourself(fileName, report.maxDepth));
  return { exitCode, format: 'machine-json', markdown: lines.join('\n') };
}

function escapeSentence(report: CheckedReport, goalLabel: string | null): string {
  const depth = report.maxDepth;
  const route = report.shortestGoalTrace;
  if (route) {
    const moves = plural(route.frames.length, 'move');
    return `A route to the exit was found: ${moves} to ${markdownEscape(goalLabel ?? 'the exit')} at depth ${depth}.`;
  }
  return report.truncated
    ? `No route to an exit was found within depth ${depth}; states beyond the budget were not checked.`
    : `No route to any exit exists: complete search to depth ${depth} found no path to a goal node.`;
}

function playedVerdict(facts: PlayedFacts): VerdictResult {
  const { report, shipped, finalNode } = facts;
  const route = report.shortestGoalTrace;
  const exitCode = route ? 0 : report.truncated ? 2 : 1;
  const headline = ['ESCAPE PROVEN', 'SOFTLOCK', 'SEARCH NOT FINISHED'][exitCode];
  const place = markdownEscape(finalNode.label) + (finalNode.kind === 'normal' ? '' : ` (${finalNode.kind})`);
  const played = facts.stepCount === 0
    ? `No moves played yet. The run stands in ${place}.`
    : `The recorded run replays: ${plural(facts.stepCount, 'move')}, ending in ${place}.`;
  const lines = [`**${headline}**`, '', markdownEscape(facts.name), '', played, '',
    escapeSentence(report, facts.goalLabel), '', searched(report)];
  if (route && route.frames.length > 0) lines.push(`- Route: ${eventsOf(route)}`);
  lines.push('');
  if (shipped) {
    const wasLocked = !shipped.report.shortestGoalTrace && !shipped.report.truncated;
    lines.push(...changeSection(shipped, wasLocked && exitCode === 0
      ? `The edit opened a way out. In the shipped room, a complete search to depth ${shipped.report.maxDepth} found none.`
      : null));
  }
  const losses = [
    ...report.deadlockTraces.map((t) => `- Trap: ${eventsOf(t) || 'the starting room'}`),
    ...report.invariantViolations.map((t) =>
      `- Breaks ${markdownEscape(t.violatedInvariantName ?? 'a rule')}: ${eventsOf(t) || 'the starting room'}`),
  ];
  lines.push('## Ways to lose', '');
  if (losses.length > 0) lines.push(...losses, '');
  else lines.push(report.truncated ? 'None found before the search stopped.' : 'No traps or invariant violations found.', '');
  lines.push(...checkItYourself(facts.fileName, report.maxDepth));
  return { exitCode, format: 'played-run', markdown: lines.join('\n') };
}

/** Turn checked facts into the Markdown people paste and the exit code a pipeline acts on. */
export function formatVerdict(facts: VerdictFacts): VerdictResult {
  if ('rejection' in facts) {
    return { exitCode: 3, format: facts.format, markdown: `Input rejected: ${markdownEscape(facts.rejection)}\n` };
  }
  if (getVerificationCoverage(facts.report) === 'invalid') {
    return { exitCode: 3, format: facts.format, markdown: 'Verification did not run: no states were explored.\n' };
  }
  return facts.format === 'machine-json' ? machineVerdict(facts) : playedVerdict(facts);
}
