import {
  DEFAULT_VERIFICATION_DEPTH,
  diffSpecs,
  parseUntrustedSpec,
  verifyMachine,
  type StateMachineSpec,
  type VerdictFacts,
} from '@cryptbone/core';
import { readMachineJson } from './machine_import.ts';
import { WRAITHTRACE_PRESETS } from './presets.ts';

const SCENARIOS = WRAITHTRACE_PRESETS.map((p) => p.spec);

/** Name the Machine JSON download uses. The verdict prints it in its command line. */
export function machineFileStem(specId: string): string {
  return specId.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 56).replace(/^-+|-+$/g, '') || 'machine';
}

/** Check an exported machine, next to the scenario it came from when that scenario ships with the app. */
export function buildMachineJsonFacts(
  raw: string,
  options: { maxDepth?: number; fileName?: string | null } = {},
): VerdictFacts {
  const maxDepth = options.maxDepth ?? DEFAULT_VERIFICATION_DEPTH;
  const check = (spec: StateMachineSpec) => ({ ...verifyMachine(spec, { maxDepth }), maxDepth });
  try {
    let spec = parseUntrustedSpec(raw);
    const scenario = SCENARIOS.find((s) => s.id === spec.id);
    if (scenario) spec = readMachineJson(raw, SCENARIOS).spec; // refuses a changed graph, with its own message
    return {
      format: 'machine-json',
      name: spec.name,
      fileName: options.fileName ?? null,
      report: check(spec),
      shipped: scenario ? { report: check(scenario), ...diffSpecs(scenario, spec) } : null,
    };
  } catch (err) {
    return { format: 'machine-json', rejection: err instanceof Error ? err.message : String(err) };
  }
}
