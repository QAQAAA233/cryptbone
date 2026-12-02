import React, { useRef, useState } from 'react';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  getVerificationCoverage,
  type CausalTrace,
  type VerificationReport,
  serializeSpec,
  type StateMachineSpec,
} from '@cryptbone/core';

type ExportFormat = 'pbt' | 'kiro' | 'json';

const FILE_TYPES: Record<ExportFormat, { ext: string; mime: string }> = {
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

export const ExportModal: React.FC<ExportModalProps> = ({ spec, initialFormat = 'pbt', localReport, maxDepth, onInspectCounterexample, onClose }) => {
  const [format, setFormat] = useState<ExportFormat>(initialFormat);
  const [feedback, setFeedback] = useState('');
  const operation = useRef(0);

  const selectFormat = (next: ExportFormat) => {
    ++operation.current;
    setFormat(next);
    setFeedback('');
  };

  const kiroSpec = generateKiroSpecMarkdown(spec);
  const content =
    format === 'pbt'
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
    const stem = spec.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 56).replace(/^-+|-+$/g, '') || 'machine';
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
          <h3>Export Artifacts — {spec.name}</h3>
          <button className="cb-btn cb-btn--ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="cb-tabs">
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
            Copy Code
          </button>
          <button type="button" className="cb-btn cb-btn--primary" onClick={handleDownload}>
            Download file
          </button>
        </div>
      </div>
    </div>
  );
};
