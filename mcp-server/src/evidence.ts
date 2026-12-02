import { detectFormat, formatVerdict, type VerdictResult } from '../../skeleton/src/index.ts';
import { buildMachineJsonFacts } from '../../app-1-wraithtrace/src/verdict-adapter.ts';
import { buildPlayedRunFacts } from '../../app-2-cryptcraft/src/verdict-adapter.ts';

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

/** The one path from an exported file to its verdict, shared by the CLI and the MCP tool. */
export function verdictForFile(
  raw: string,
  options: { maxDepth?: number; fileName?: string | null } = {},
): VerdictResult {
  const text = raw.replace(/^﻿/, '');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return formatVerdict({ format: 'unknown', rejection: 'not valid JSON.' });
  }
  switch (detectFormat(parsed)) {
    case 'played-run':
      return formatVerdict(buildPlayedRunFacts(text, options));
    case 'machine-json':
      return formatVerdict(buildMachineJsonFacts(text, options));
    default:
      return formatVerdict({
        format: 'unknown',
        rejection: 'unrecognised format. Expected a Machine JSON or a cryptcraft.played-run v1 file.',
      });
  }
}
