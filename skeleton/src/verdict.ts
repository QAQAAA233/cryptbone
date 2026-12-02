import { deserializeSpec, getVerificationCoverage } from './engine.ts';
import type { CausalTrace, VerdictFacts, VerdictResult, VerificationReport } from './types.ts';

export function markdownEscape(s: string): string {
  return s.replace(/[`*_\[\]\\]/g, (ch) => '\\' + ch);
}

export function detectFormat(parsed: unknown): 'played-run' | 'machine-json' | 'unknown' {
  if (
    parsed &&
    typeof parsed === 'object' &&
    (parsed as Record<string, unknown>).format === 'cryptcraft.played-run' &&
    (parsed as Record<string, unknown>).version === 1
  ) {
    return 'played-run';
  }
  try {
    // Try to deserialize as Machine JSON
    const str = JSON.stringify(parsed);
    deserializeSpec(str);
    return 'machine-json';
  } catch {
    return 'unknown';
  }
}

function getWitnessEventSequence(trace: CausalTrace): string[] {
  return trace.frames.filter((f) => f.lastEvent !== null).map((f) => f.lastEvent!);
}

function formatWitnessSequence(trace: CausalTrace): string {
  const events = getWitnessEventSequence(trace);
  if (events.length === 0) {
    return '';
  }
  return events.map((e) => e).join(' → ');
}

function getLastStepVariableChange(trace: CausalTrace): string {
  if (trace.frames.length === 0) {
    return '';
  }

  const lastFrame = trace.frames[trace.frames.length - 1]!;
  const prevFrame = trace.frames.length > 1 ? trace.frames[trace.frames.length - 2]! : trace.initial;

  const changes: string[] = [];
  for (const [key, newVal] of Object.entries(lastFrame.vars)) {
    const oldVal = prevFrame.vars[key];
    if (oldVal !== newVal) {
      changes.push(`${key} ${oldVal} → ${newVal}`);
    }
  }

  if (changes.length === 0) {
    return '';
  }

  return `Last step: ${changes.join(', ')}`;
}

function getHeadline(format: 'machine-json' | 'played-run' | 'unknown', exitCode: number): string {
  if (exitCode === 3) {
    return '';
  }
  if (format === 'machine-json') {
    if (exitCode === 0) return '**VERIFIED**';
    if (exitCode === 1) return '**COUNTEREXAMPLE FOUND**';
    if (exitCode === 2) return '**SEARCH NOT FINISHED**';
  }
  if (format === 'played-run') {
    if (exitCode === 0) return '**ESCAPE PROVEN**';
    if (exitCode === 1) return '**SOFTLOCK**';
    if (exitCode === 2) return '**SEARCH NOT FINISHED**';
  }
  return '';
}

function getVerdictSentence(report: VerificationReport & { maxDepth: number }): { sentence: string; witness: string } {
  const coverage = getVerificationCoverage(report);
  const depth = report.maxDepth;
  const hasDeadlocks = report.deadlockTraces.length > 0;
  const hasViolations = report.invariantViolations.length > 0;

  let witness = '';

  if (coverage === 'invalid') {
    return { sentence: `Verification did not run: no states were explored.`, witness: '' };
  }

  if (coverage === 'complete') {
    if (report.isSound && !hasDeadlocks && !hasViolations) {
      return { sentence: `No counterexample exists: complete search to depth ${depth} found no violations or deadlocks.`, witness: '' };
    }
    if (hasDeadlocks && !hasViolations) {
      const witSeq = formatWitnessSequence(report.deadlockTraces[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Deadlock exists: complete search to depth ${depth} found a deadlock.`, witness };
    }
    if (hasViolations && !hasDeadlocks) {
      const witSeq = formatWitnessSequence(report.invariantViolations[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Invariant violated: complete search to depth ${depth} found a violation.`, witness };
    }
    if (hasDeadlocks && hasViolations) {
      const witSeq = formatWitnessSequence(report.deadlockTraces[0]!) || formatWitnessSequence(report.invariantViolations[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Counterexamples exist: complete search to depth ${depth} found violations and deadlocks.`, witness };
    }
  }

  if (coverage === 'partial') {
    if (!hasDeadlocks && !hasViolations) {
      return { sentence: `No counterexample found within depth ${depth}; states beyond the budget were not checked.`, witness: '' };
    }
    if (hasDeadlocks && !hasViolations) {
      const witSeq = formatWitnessSequence(report.deadlockTraces[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Deadlock found at depth ≤ ${depth}; states beyond the budget were not checked.`, witness };
    }
    if (hasViolations && !hasDeadlocks) {
      const witSeq = formatWitnessSequence(report.invariantViolations[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Invariant violation found at depth ≤ ${depth}; states beyond the budget were not checked.`, witness };
    }
    if (hasDeadlocks && hasViolations) {
      const witSeq = formatWitnessSequence(report.deadlockTraces[0]!) || formatWitnessSequence(report.invariantViolations[0]!);
      witness = witSeq ? `- Witness: ${witSeq}` : '';
      return { sentence: `Counterexamples found at depth ≤ ${depth}; states beyond the budget were not checked.`, witness };
    }
  }

  return { sentence: '', witness: '' };
}

function formatBfsSectionForMachineJson(
  report: VerificationReport & { maxDepth: number },
  machineId: string,
  label: string,
  ruleName?: string
): string {
  let section = `### ${machineId} (${label})\n\n`;

  const verdictData = getVerdictSentence(report);
  section += verdictData.sentence;
  if (verdictData.witness) {
    section += '\n' + verdictData.witness;
  }
  section += '\n\n';

  // Facts line
  const finished = !report.truncated ? 'search finished' : 'search stopped early';
  section += `- ${report.exploredStates} states explored, ${finished}\n`;

  // Rule violation if applicable
  if (ruleName && report.invariantViolations.length > 0) {
    section += `- Broken rule: ${ruleName}\n`;
  }

  // Last step changes if there's a witness
  if (report.invariantViolations.length > 0) {
    const trace = report.invariantViolations[0]!;
    const lastStepInfo = getLastStepVariableChange(trace);
    if (lastStepInfo) {
      section += `- ${lastStepInfo}\n`;
    }
  }

  section += '\n';

  return section;
}

function formatPlayedRunSection(facts: VerdictFacts): string {
  if (!facts.playedRun) {
    return '';
  }

  const run = facts.playedRun;
  let section = '';

  section += `Replay: ${run.stepCount} step${run.stepCount === 1 ? '' : 's'} to ${run.finalNodeLabel}.\n\n`;

  // BFS outcome sentence based on format requirement 4.4-4.6
  const report = run.bfsReport;
  if (report.shortestGoalTrace !== null) {
    const moves = report.shortestGoalTrace.frames.length;
    section += `A route to the exit was found: ${moves} move${moves === 1 ? '' : 's'} to ${run.goalLabel} at depth ${report.maxDepth}.\n`;
  } else if (!report.truncated) {
    section += `No route to any exit exists: complete search to depth ${report.maxDepth} found no path to a goal node.\n`;
  } else {
    section += `No route to an exit was found within depth ${report.maxDepth}; states beyond the budget were not checked.\n`;
  }

  section += '\n';

  return section;
}

function formatWaysToLoseSectionForPlayedRun(
  report: VerificationReport & { maxDepth: number }
): string {
  let section = '## Ways to lose\n\n';

  const findings = [];

  for (const trap of report.deadlockTraces) {
    const witness = formatWitnessSequence(trap);
    findings.push(`- Trap: ${witness}`);
  }

  for (const violation of report.invariantViolations) {
    const witness = formatWitnessSequence(violation);
    if (violation.violatedInvariantName) {
      findings.push(`- ${violation.violatedInvariantName}: ${witness}`);
    } else {
      findings.push(`- Invariant violation: ${witness}`);
    }
  }

  if (findings.length === 0) {
    section += 'No traps or invariant violations found.\n\n';
  } else {
    section += findings.join('\n') + '\n\n';
  }

  return section;
}

function getCheckYourselfCommand(facts: VerdictFacts): string {
  if (!facts.fileName) {
    return '';
  }
  const maxDepth = facts.bfsPair?.exported.maxDepth ?? facts.playedRun?.bfsReport.maxDepth ?? 32;
  return `\`\`\`\nnode scripts/verdict.mjs ${facts.fileName} --depth ${maxDepth}\n\`\`\``;
}

export function formatVerdict(facts: VerdictFacts): VerdictResult {
  let markdown = '';
  let exitCode: 0 | 1 | 2 | 3 = 0;

  const format = facts.format;

  if (facts.rejectionReason !== null) {
    // Input rejected
    exitCode = 3;
    markdown = `Input rejected: ${facts.rejectionReason}`;
    return { exitCode, markdown, format };
  }

  if (format === 'machine-json' && facts.bfsPair) {
    const exported = facts.bfsPair.exported;
    const hasShipped = !!facts.bfsPair.shipped;

    // Determine exit code
    if (exported.exploredStates === 0) {
      exitCode = 3;
      markdown = 'Input rejected: rules are invalid or could not be parsed.';
      return { exitCode, markdown, format };
    }

    if (exported.invariantViolations.length > 0 || exported.deadlockTraces.length > 0) {
      exitCode = 1;
    } else if (exported.truncated) {
      exitCode = 2;
    } else {
      exitCode = 0;
    }

    // Build headline
    const headline = getHeadline(format, exitCode);
    if (headline) {
      markdown += headline + '\n\n';
    }

    // Spec name
    if (facts.specName) {
      markdown += facts.specName + '\n\n';
    }

    // Check for initial-state violation in exported
    if (exported.exploredStates === 1 && exported.invariantViolations.length > 0) {
      const trace = exported.invariantViolations[0]!;
      const ruleName = trace.violatedInvariantName || 'rule';
      markdown += `### Initial state\n\nThe starting state already breaks ${ruleName}.\n\n`;
      exitCode = 1 as const;
    }

    // Add "This machine" section
    markdown += '### This machine\n\n';
    markdown += formatBfsSectionForMachineJson(exported, facts.specName || 'this machine', 'This machine');

    // Add shipped section if present
    if (hasShipped && facts.bfsPair.shipped) {
      const shipped = facts.bfsPair.shipped;
      const hasRuleDiff = facts.bfsPair.ruleDiff.length > 0;
      const hasGuardDiff = facts.bfsPair.guardDiff.length > 0;

      // Check for initial-state violation in shipped
      let shippedInitialViolated = false;
      if (shipped.exploredStates === 1 && shipped.invariantViolations.length > 0) {
        shippedInitialViolated = true;
      }

      markdown += '### Shipped scenario\n\n';
      let shippedRuleName = shipped.invariantViolations.length > 0 ? shipped.invariantViolations[0]!.violatedInvariantName : undefined;
      markdown += formatBfsSectionForMachineJson(shipped, facts.specName || 'shipped', 'Shipped scenario', shippedRuleName);

      // Add comparison section
      markdown += '### What changed\n\n';

      // Check if edit removed the failure
      if (shipped.isSound === false && exported.isSound === true && !exported.truncated) {
        // But only if neither guard nor rule was changed
        if (!hasGuardDiff && !hasRuleDiff) {
          markdown += 'The edit removed the failure found in the shipped scenario.\n\n';
        }
      }

      // If rules were edited, note that comparison is unreliable
      if (hasRuleDiff) {
        markdown += 'The rule being checked was changed, so this result does not compare with the shipped scenario.\n\n';
        markdown += 'Changed rules:\n\n';
        for (const diff of facts.bfsPair.ruleDiff) {
          markdown += `- ${diff.name}:\n`;
          markdown += `  - Was: \`${diff.original}\`\n`;
          markdown += `  - Now: \`${diff.edited}\`\n`;
        }
        markdown += '\n';
      }

      // If guards were edited, list them
      if (hasGuardDiff) {
        markdown += 'Changed guards and effects:\n\n';
        for (const diff of facts.bfsPair.guardDiff) {
          markdown += `- ${diff.event}\n`;
          if (diff.original.guard !== diff.edited.guard) {
            const origGuard = diff.original.guard || '(no guard)';
            const editedGuard = diff.edited.guard || '(no guard)';
            markdown += `  - Guard: \`${origGuard}\` → \`${editedGuard}\`\n`;
          }
          if (diff.original.effects !== diff.edited.effects) {
            const origEffects = diff.original.effects || '(no effects)';
            const editedEffects = diff.edited.effects || '(no effects)';
            markdown += `  - Effects: \`${origEffects}\` → \`${editedEffects}\`\n`;
          }
        }
        markdown += '\n';
      }

      // If nothing changed
      if (!hasGuardDiff && !hasRuleDiff) {
        markdown += 'Same guards, effects and rules as the shipped scenario.\n\n';
      }
    }

    // Add "Check it yourself" section for exit codes 0–2
    if (exitCode === 0 || exitCode === 1 || exitCode === 2) {
      markdown += `## Check it yourself\n\n${getCheckYourselfCommand(facts)}\n`;
    }
  } else if (format === 'played-run' && facts.playedRun) {
    const report = facts.playedRun.bfsReport;

    // Check for invalid state
    if (report.exploredStates === 0) {
      exitCode = 3;
      markdown = 'Input rejected: rules are invalid or could not be parsed.';
      return { exitCode, markdown, format };
    }

    // Determine exit code based on shortestGoalTrace
    if (report.shortestGoalTrace !== null) {
      exitCode = 0;
    } else if (report.truncated) {
      exitCode = 2;
    } else {
      exitCode = 1;
    }

    // Build headline
    const headline = getHeadline(format, exitCode);
    if (headline) {
      markdown += headline + '\n\n';
    }

    // Add replay and BFS sentence
    markdown += formatPlayedRunSection(facts);

    // Add "Ways to lose" section for exit codes 0–2
    if (exitCode === 0 || exitCode === 1 || exitCode === 2) {
      markdown += formatWaysToLoseSectionForPlayedRun(report);
    }

    // Add "Check it yourself" section for exit codes 0–2
    if (exitCode === 0 || exitCode === 1 || exitCode === 2) {
      markdown += `## Check it yourself\n\n${getCheckYourselfCommand(facts)}\n`;
    }
  } else {
    // Unknown or unhandled format
    exitCode = 3;
    markdown = 'Input rejected: unrecognised format.';
  }

  // Ensure markdown is non-empty
  if (!markdown || markdown.trim().length === 0) {
    markdown = 'No verdict produced.';
  }

  return { exitCode, markdown, format };
}
