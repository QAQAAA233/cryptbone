import React, { useMemo, useRef, useState } from 'react';
import {
  formatVerdict,
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  getVerificationCoverage,
  type CausalTrace,
  type VerificationReport,
  serializeSpec,
  type StateMachineSpec,
} from '@cryptbone/core';
import { buildMachineJsonFacts, machineFileStem } from '../verdict-adapter';

export type ExportFormat = 'verdict' | 'json' | 'pbt' | 'kiro';

const FILE_TYPES: Record<ExportFormat, { ext: string; mime: string }> = {
  verdict: { ext: 'verdict.md', mime: 'text/markdown' },
  pbt: { ext: 'test.ts', mime: 'text/plain' },
  kiro: { ext: 'draft.md', mime: 'text/markdown' },
  json: { ext: 'json', mime: 'application/json' },
};

interface ExportModalProps {
  spec: StateMachineSpec;
  initialFormat?: ExportFormat;
  localReport: VerificationReport;
  maxDepth: number;
  onInspectCounterexample: (trace: CausalTrace) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ spec, initialFormat = 'verdict', localReport, maxDepth, onInspectCounterexample, onClose }) => {
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [feedback, setFeedback] = useState('');
  const operation = useRef(0);

  const selectFormat = (next: ExportFormat) => {
    ++operation.current;
    setFormat(next);
    setFeedback('');
  };

  const stem = machineFileStem(spec.id);
  const verdict = useMemo(
    () => formatVerdict(buildMachineJsonFacts(serializeSpec(spec), { maxDepth, fileName: stem + '.json' })),
    [spec, maxDepth, stem],
  );
  const kiroSpec = generateKiroSpecMarkdown(spec);
  const content =
    format === 'verdict' ? verdict.markdown : format === 'pbt'
      ? generateFastCheckSuite(spec, maxDepth)
      : format === 'kiro'
        ? `${kiroSpec.requirementsMd}\n---\n\n${kiroSpec.designMd}\n---\n\n${kiroSpec.tasksMd}`
        : serializeSpec(spec);

  const handleCopy = async () => {
    const attempt = ++operation.current;
    setFeedback('');
    try {
      await navigator.clipboard.writeText(content);
      if (attempt === operation.current) setFeedback('Copied to clipboard.');
    } catch {
      if (attempt === operation.current) setFeedback('Clipboard is unavailable. Use Download file instead.');
    }
  };

  const handleDownload = () => {
    ++operation.current;
    const { ext, mime } = FILE_TYPES[format];
    const link = document.createElement('a');
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([content], { type: mime + ';charset=utf-8' }));
      link.href = url;
      link.download = stem + '.' + ext;
      document.body.appendChild(link);
      link.click();
      setFeedback('Download requested. Check your browser downloads.');
    } catch {
      setFeedback('Download is unavailable. You can select the preview text.');
    } finally {
      link.remove();
      if (url) {
        const blobUrl = url;
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      }
    }
  };

  const coverage = getVerificationCoverage(localReport);
  const witness = localReport.invariantViolations[0] ?? localReport.deadlockTraces[0];
  const checkSummary = coverage === 'invalid'
    ? 'Not checked: repair the rules in the editor first.'
    : coverage === 'partial'
      ? 'Search limit reached. This draft was not fully checked.'
      : localReport.isSound
        ? 'No counterexample in this completed local search.'
        : 'This local search found a counterexample.';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="cb-modal modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Export {spec.name}</h3>
          <button className="cb-btn cb-btn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="cb-tabs">
          <button
            className={`cb-tab ${format === 'verdict' ? 'active' : ''}`}
            onClick={() => selectFormat('verdict')}
          >
            Verdict{' '}
            {verdict.exitCode !== 3 && (
              <span className={'cb-pill ' + ['cb-pill--ok', 'cb-pill--danger', 'cb-pill--warn'][verdict.exitCode]}>
                {['pass', 'fail', 'not finished'][verdict.exitCode]}
              </span>
            )}
          </button>
          <button
            className={`cb-tab ${format === 'pbt' ? 'active' : ''}`}
            onClick={() => selectFormat('pbt')}
          >
            Vitest + fast-check PBT
          </button>
          <button
            className={`cb-tab ${format === 'kiro' ? 'active' : ''}`}
            onClick={() => selectFormat('kiro')}
          >
            EARS Spec Draft (for Kiro)
          </button>
          <button
            className={`cb-tab ${format === 'json' ? 'active' : ''}`}
            onClick={() => selectFormat('json')}
          >
            Machine JSON
          </button>
        </div>
        {format === 'verdict' && (
          <p role="note">A summary to paste into a pull request. It is checked again from the Machine JSON, so
            {' '}<code>scripts/verdict.mjs</code> prints the same text for the downloaded file.</p>
        )}
        {format === 'kiro' && (
          <>
            <p role="note">Generated from this machine. Verification and Kiro use are not recorded by this export.</p>
            <details className="ears-local-check">
              <summary>Inspect current local check</summary>
              <p data-local-coverage={coverage}>{checkSummary}</p>
              {coverage !== 'invalid' && (
                <p>Search budget: {maxDepth} moves. {localReport.exploredStates} states explored.
                  {' '}{localReport.invariantViolations.length} invariant witnesses and {localReport.deadlockTraces.length} deadlock witnesses retained.</p>
              )}
              {witness && coverage !== 'invalid' && (
                <button className="cb-btn" type="button" onClick={() => onInspectCounterexample(witness)}>
                  Open counterexample at step 0
                </button>
              )}
              <p>WraithTrace uses the shared local core here. This is not a Kiro run or a sign-off on the draft tasks.</p>
            </details>
          </>
        )}
        {format === 'pbt' && (
          <p role="note">Model-check budget: {maxDepth} moves. A truncated search is not a verification pass.
            {' '}The randomized check samples short paths; it does not replace the model check.</p>
        )}
        <pre className="export-pre">{content}</pre>
        <p role="status">{feedback}</p>
        <div className="modal-footer">
          <button type="button" className="cb-btn" onClick={handleCopy}>
            {format === 'verdict' ? 'Copy verdict' : 'Copy'}
          </button>
          <button type="button" className="cb-btn cb-btn--primary" onClick={handleDownload}>
            Download file
          </button>
        </div>
      </div>
    </div>
  );
};
