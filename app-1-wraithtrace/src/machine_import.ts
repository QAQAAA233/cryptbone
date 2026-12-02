import { deserializeSpec, validateEffects, validateExpr, type StateMachineSpec } from '@cryptbone/core';

export const MAX_MACHINE_JSON_BYTES = 64 * 1024;
export type MachineImport = { spec: StateMachineSpec; presetIdx: number };
type Shape = Record<string, unknown>;

const object = (v: unknown): v is Shape => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (message: string): never => { throw new Error(message); };

// Descend over the trusted preset's bounded shape, never the untrusted file's depth.
function sameShape(input: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return Array.isArray(input) && input.length === expected.length &&
      expected.every((value, i) => sameShape(input[i], value));
  }
  if (object(expected)) {
    return object(input) && Object.keys(input).length === Object.keys(expected).length &&
      Object.entries(expected).every(([key, value]) =>
        Object.prototype.hasOwnProperty.call(input, key) && sameShape(input[key], value));
  }
  return input === expected;
}

function editable(input: unknown, original: unknown, limit: number): string | undefined {
  if (input === undefined && original === undefined) return undefined;
  // Restrict replay to the numeric/Boolean subset used by the shipped scenarios.
  if (typeof input !== 'string' || input.length > limit || /['"]/.test(input)) {
    return fail('Only short numerical or Boolean rules can be reopened.');
  }
  return input;
}

export function readMachineJson(raw: string, presets: readonly StateMachineSpec[]): MachineImport {
  if (new TextEncoder().encode(raw).byteLength > MAX_MACHINE_JSON_BYTES) {
    return fail('Machine JSON must be 64 KB or smaller.');
  }
  const input: unknown = JSON.parse(raw);
  if (!object(input)) return fail('Choose a Machine JSON file exported by WraithTrace.');
  const presetIdx = presets.findIndex(p => p.id === input.id);
  if (presetIdx < 0) return fail('Only exported built-in WraithTrace scenarios can be reopened.');
  const preset = presets[presetIdx];
  const spec = structuredClone(preset);
  const normalize = (value: unknown, originals: readonly object[], fn: (r: Shape, i: number) => Shape) => {
    if (!Array.isArray(value) || value.length !== originals.length) {
      return fail('The scenario graph no longer matches this version.');
    }
    return originals.map((_, i) => {
      const row: unknown = value[i];
      if (!object(row)) return fail('The scenario is incomplete.');
      return fn(row, i);
    });
  };
  const nodes = normalize(input.nodes, preset.nodes, (row, i) => {
    for (const [key, upper] of [['x', 660], ['y', 360]] as const) {
      const n = row[key];
      if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > upper) {
        return fail('A node position is outside the graph bounds.');
      }
      spec.nodes[i][key] = n;
    }
    return { ...row, x: preset.nodes[i].x, y: preset.nodes[i].y };
  });
  const transitions = normalize(input.transitions, preset.transitions, (row, i) => {
    const { guard, effects } = preset.transitions[i];
    const nextGuard = editable(row.guard, guard, 200);
    const nextEffects = editable(row.effects, effects, 400);
    if (!validateExpr(nextGuard ?? '').ok || !validateEffects(nextEffects ?? '').ok) {
      return fail('A transition rule is not valid WraithTrace syntax.');
    }
    for (const statement of (nextEffects ?? '').split(/[;\n]+/).map(s => s.trim()).filter(Boolean)) {
      const name = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(statement)?.[0];
      if (!name || !Object.prototype.hasOwnProperty.call(preset.initialVars, name)) {
        return fail('An effect assigns a variable that is not in this scenario.');
      }
    }
    const masked = { ...row };
    if (nextGuard !== undefined) {
      spec.transitions[i].guard = nextGuard;
      if (guard !== undefined) masked.guard = guard;
      else delete masked.guard;
    }
    if (nextEffects !== undefined) {
      spec.transitions[i].effects = nextEffects;
      if (effects !== undefined) masked.effects = effects;
      else delete masked.effects;
    }
    return masked;
  });
  const invariants = normalize(input.invariants, preset.invariants, (row, i) => {
    const expr = editable(row.expr, preset.invariants[i].expr, 200);
    if (!expr?.trim() || !validateExpr(expr).ok) return fail('An invariant is not valid WraithTrace syntax.');
    spec.invariants[i].expr = expr;
    return { ...row, expr: preset.invariants[i].expr };
  });
  if (!sameShape({ ...input, nodes, transitions, invariants }, preset)) {
    return fail('The scenario structure or labels changed. This file cannot replace your machine.');
  }
  return { spec: deserializeSpec(JSON.stringify(spec)), presetIdx };
}
