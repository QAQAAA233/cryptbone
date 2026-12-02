import { describe, expect, it } from 'vitest';
import { serializeSpec } from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../src/presets';
import { MAX_MACHINE_JSON_BYTES, readMachineJson } from '../src/machine_import';

const presets = WRAITHTRACE_PRESETS.map(p => p.spec);
const read = (raw: string) => readMachineJson(raw, presets);
const edited = () => structuredClone(presets[0]);
describe('locally reopen an exported machine', () => {
  it.each(presets)('round-trips the shipped scenario $id', (spec) => {
    expect(serializeSpec(read(serializeSpec(spec)).spec)).toBe(serializeSpec(spec));
  });
  it('preserves real coordinates and numerical/Boolean rule edits', () => {
    const spec = edited();
    spec.nodes[0].x = 144;
    spec.nodes[0].y = 193;
    spec.transitions[0].guard = 'charges == 2';
    spec.transitions[0].effects = 'idempotencyKey = false; charges += 1';
    spec.invariants[0].expr = 'charges <= 3';
    expect(serializeSpec(read(serializeSpec(spec)).spec)).toBe(serializeSpec(spec));
    expect(presets[0].nodes[0].x).not.toBe(144);
  });
  it('rejects an unknown design', () => {
    const spec = edited(); spec.id = 'not-an-export';
    expect(() => read(serializeSpec(spec))).toThrow('built-in');
  });
  it('rejects a design with mismatching transition links, even with a known ID', () => {
    const spec = edited(); spec.transitions[0].to = spec.nodes[0].id;
    expect(() => read(serializeSpec(spec))).toThrow('structure');
  });
  it('rejects rules not supported by the original verifier', () => {
    const spec = edited(); spec.transitions[0].guard = 'charges ==';
    expect(() => read(serializeSpec(spec))).toThrow('WraithTrace syntax');
  });
  it('rejects undeclared effect targets rather than altering the original state map', () => {
    const spec = edited(); spec.transitions[0].effects = 'total = 1';
    expect(() => read(serializeSpec(spec))).toThrow('not in this scenario');
  });
  it('rejects text effects rather than implying support for a different execution subset', () => {
    const spec = edited(); spec.transitions[0].effects = 'charges = "not numeric"';
    expect(() => read(serializeSpec(spec))).toThrow('numerical or Boolean');
  });
  it('rejects bytes over the format limit and bad JSON', () => {
    expect(() => read('a'.repeat(MAX_MACHINE_JSON_BYTES + 1))).toThrow('64 KB');
    expect(() => read('{')).toThrow(SyntaxError);
  });
});
