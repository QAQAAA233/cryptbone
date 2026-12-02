import React, { useEffect, useRef, useState } from 'react';
import { serializeSpec, type StateMachineSpec } from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../presets';
import { MAX_MACHINE_JSON_BYTES, readMachineJson, type MachineImport } from '../machine_import';

const builtIns = WRAITHTRACE_PRESETS.map(p => p.spec);

async function readMachineFile(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  // Older copy-only exports may have been saved by editors in BOM-marked UTF-16.
  // Without an explicit BOM, retain the UTF-8 contract. Do not guess the encoding.
  const charset = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le'
    : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be'
    : 'utf-8';
  try {
    return new TextDecoder(charset, { fatal: true }).decode(data);
  } catch {
    throw new SyntaxError('Machine JSON text could not be decoded.');
  }
}


type RuleChange = { label: string; previous: string; selected: string };
function changedRules(base: StateMachineSpec, file: StateMachineSpec): RuleChange[] {
  const changes: RuleChange[] = [];
  const compare = (label: string, before: string | undefined, after: string | undefined) => {
    if ((before ?? '') !== (after ?? '')) {
      changes.push({ label, previous: before || 'no condition', selected: after || 'no condition' });
    }
  };
  // The importer already verified this ordered graph against the built-in scenario.
  file.transitions.forEach((rule, i) => {
    compare(rule.event + ' guard', base.transitions[i].guard, rule.guard);
    compare(rule.event + ' effects', base.transitions[i].effects, rule.effects);
  });
  file.invariants.forEach((rule, i) => compare(rule.name, base.invariants[i].expr, rule.expr));
  return changes;
}

export function MachineImportDialog({ currentSpec, onClose, onConfirm }: {
  currentSpec: StateMachineSpec;
  onClose: () => void; onConfirm: (selected: MachineImport) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const readVersion = useRef(0);
  const [candidate, setCandidate] = useState<MachineImport>();
  const [message, setMessage] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { ++readVersion.current; node?.close(); };
  }, []);
  const chooseFile = async (file?: File) => {
    const version = ++readVersion.current;
    setCandidate(undefined);
    setMessage('');
    if (!file) return;
    if (file.size > MAX_MACHINE_JSON_BYTES) {
      setMessage('Machine JSON must be 64 KB or smaller. Your machine was not changed.');
      return;
    }
    try {
      const selected = readMachineJson(await readMachineFile(file), builtIns);
      if (version === readVersion.current) setCandidate(selected);
    } catch (error) {
      if (version !== readVersion.current) return;
      const reason = error instanceof SyntaxError ? 'This is not valid Machine JSON.'
        : error instanceof Error ? error.message : 'The file could not be read.';
      setMessage(reason + ' Your machine was not changed.');
    }
  };
  const builtInChanges = candidate ? changedRules(builtIns[candidate.presetIdx], candidate.spec) : [];
  const replaces = candidate && candidate.spec.id === currentSpec.id ? changedRules(currentSpec, candidate.spec) : [];
  const revertsRules = replaces.length > 0 && builtInChanges.length === 0;
  const summary = replaces.length > 0 ? replaces : builtInChanges;
  // Both are normalized against the shipped preset; compare the complete editor,
  // not the filename or preset ID, so a real rule or layout revision still opens.
  const alreadyOpen = candidate !== undefined && serializeSpec(candidate.spec) === serializeSpec(currentSpec);

  return (
    <dialog ref={dialog} className="cb-modal modal-card machine-import" aria-labelledby="machine-import-title"
      onCancel={e => { e.preventDefault(); onClose(); }}>
      <div className="modal-header"><h3 id="machine-import-title">Open machine JSON</h3></div>
      <p>Choose a WraithTrace export from a built-in scenario. Numerical and Boolean rule edits are supported. Files stay in this browser.</p>
      <label className="machine-file-label">Choose Machine JSON
        <input type="file" accept=".json,application/json" autoFocus
          onChange={event => { void chooseFile(event.currentTarget.files?.[0]); }} />
      </label>
      <p role="status" aria-live="polite">{message}</p>
      {candidate && <div aria-label="Machine preview">
        <p><strong>{candidate.spec.name}</strong></p>
        <p>{candidate.spec.nodes.length} nodes · {candidate.spec.transitions.length} transitions · {candidate.spec.invariants.length} invariants</p>
        <p role="status">
          {builtInChanges.length === 0
            ? 'Selected file matches the built-in rules.'
            : `${builtInChanges.length} saved rule change${builtInChanges.length === 1 ? '' : 's'} compared with built-in.`}
          {revertsRules ? ' This file does not contain your current rule edits.' : ''}
        </p>
        {summary.length > 0 && (
          <details open={revertsRules || summary.length === 1}>
            <summary>{replaces.length > 0 ? 'Rules that will change in this editor' : 'Rules saved in this file'}</summary>
            <ul>
              {summary.slice(0, 4).map(({ label, previous, selected }, index) => (
                <li key={index}>
                  <strong>{label}: </strong><code>{previous}</code> → <code>{selected}</code>
                </li>
              ))}
            </ul>
            {summary.length > 4 && <p>{summary.length - 4} more rule changes.</p>}
          </details>
        )}
        {alreadyOpen
          ? <p role="status">This machine is already open. Your current trace is unchanged.</p>
          : <p>Opening replaces the current editor and clears its current trace position. Export unsaved changes first. The saved replay position will not change.</p>}
      </div>}
      <div className="modal-footer">
        <button className="cb-btn" type="button" onClick={onClose}>Cancel</button>
        <button className="cb-btn cb-btn--primary" type="button" disabled={!candidate || alreadyOpen}
          onClick={() => candidate && !alreadyOpen && onConfirm(candidate)}>Open in editor</button>
      </div>
    </dialog>
  );
}
