import React, { useState } from 'react';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  serializeSpec,
  type StateMachineSpec,
} from '@cryptbone/core';

interface ExportModalProps {
  spec: StateMachineSpec;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ spec, onClose }) => {
  const [format, setFormat] = useState<'pbt' | 'kiro' | 'json'>('pbt');
  const [copied, setCopied] = useState(false);

  const kiroSpec = generateKiroSpecMarkdown(spec);
  const content =
    format === 'pbt'
      ? generateFastCheckSuite(spec)
      : format === 'kiro'
        ? `${kiroSpec.requirementsMd}\n---\n\n${kiroSpec.designMd}\n---\n\n${kiroSpec.tasksMd}`
        : serializeSpec(spec);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Export Verified Artifacts — {spec.name}</h3>
          <button className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="modal-tabs">
          <button
            className={`tab-btn ${format === 'pbt' ? 'active' : ''}`}
            onClick={() => setFormat('pbt')}
          >
            Vitest + fast-check PBT
          </button>
          <button
            className={`tab-btn ${format === 'kiro' ? 'active' : ''}`}
            onClick={() => setFormat('kiro')}
          >
            Kiro EARS Spec (.kiro/specs/)
          </button>
          <button
            className={`tab-btn ${format === 'json' ? 'active' : ''}`}
            onClick={() => setFormat('json')}
          >
            Machine JSON
          </button>
        </div>
        <pre className="export-pre">{content}</pre>
        <div className="modal-footer">
          <button className="btn-primary" onClick={handleCopy}>
            {copied ? 'Copied to Clipboard' : 'Copy Code'}
          </button>
        </div>
      </div>
    </div>
  );
};
