# Implementation Plan: portable-verdict

## Overview

Implement the portable-verdict feature by building the pure formatter in the skeleton, the two app adapters, the CLI, the MCP tool, and the two UI additions — all in eight incremental tasks. Each task ends by running only the tests it touched.

## Tasks

- [x] 1. Add `VerdictFacts` and `VerdictResult` types to the skeleton
  - [x] 1.1 Add `VerdictFacts`, `VerdictResult`, `VerdictFormat`, `BfsPair`, and `PlayedRunFacts` interfaces to `skeleton/src/types.ts` exactly as specified in the design
  - [x] 1.2 Re-export the new types from `skeleton/src/index.ts`
  - Run `npm run typecheck -- -p skeleton` to confirm zero type errors
  - _Requirements: 1.1, 1.2_

- [x] 2. Implement the pure Verdict_Formatter and its PBT/unit test suite
  - [x] 2.1 Create `skeleton/src/verdict.ts` exporting `formatVerdict(facts: VerdictFacts): VerdictResult` and `markdownEscape(s: string): string`; implement headline mapping, all nine verdict-sentence forms from the sentence table (using `getVerificationCoverage`), Markdown_Escape on every embedded string, the `## Check it yourself` section, the `## Ways to lose` section for Played_Run, and the initial-state violation sentence; no imports outside `skeleton/src/`
  - [x] 2.2 Create `skeleton/tests/verdict.pbt.test.ts` with:
    - Property 1 (output contract): for any `VerdictFacts`, `exitCode ∈ {0,1,2,3}` and `markdown` is non-empty — _Validates: Requirements 1.2_
    - Property 2 (verdict honesty / forbidden words): partial or invalid coverage never produces the words _verified_, _safe_, _sound_, _impossible_, or _unreachable_ — _Validates: Requirements 2.10, 9.1_
    - Property 3 (verdict sentence form): every synthesised `VerificationReport` matches the allowed sentence form for its coverage/counterexample case — _Validates: Requirements 2.1–2.8_
    - Property 4 (witness event sequence): for every first `CausalTrace` from `verifyMachine`, the formatter's `markdown` contains its `lastEvent` sequence in order — _Validates: Requirements 2.11, 9.2_
    - Unit test: `markdownEscape` escapes all six special characters (`` ` ``, `*`, `_`, `[`, `]`, `\`)
    - Unit test: `## Check it yourself` present for `exitCode` 0–2, absent for `exitCode` 3
    - Unit test: `exitCode 3` for a rejection
    - Unit test: initial-state violation emits violation sentence in its own section
    - Unit test: Played_Run with BFS-found traps lists all findings in `## Ways to lose` with witness events
    - Unit test: Edited machine layout with preset match and unchanged guards
    - Unit test: Edited machine shows changed guards correctly
    - Unit test: Edited machine shows changed rules and blocks comparison
    - Unit test: detectFormat calls deserializeSpec as designed
  - Run `npm run typecheck -- -p skeleton && npx vitest run skeleton/tests/verdict.pbt.test.ts`
  - _Requirements: 1.1, 1.2, 2.1–2.14, 10.1, 10.2, 10.5_

- [x] 3. Implement the WraithTrace adapter and its tests
  - [x] 3.1 Create `app-1-wraithtrace/src/verdict-adapter.ts` exporting `buildMachineJsonFacts(raw: string, options?: { maxDepth?: number; fileName?: string | null }): VerdictFacts`; implement the five-step logic (parse, `deserializeSpec`, `readMachineJson` preset match, dual BFS, `guardDiff`); this is the only module that may import `readMachineJson` or the preset list
  - [x] 3.2 Add tests in `app-1-wraithtrace/tests/wraithtrace.test.ts`:
    - Machine JSON with preset match has `shipped` with both diffs — _Validates: Requirements 3.1, 3.3_
    - Machine JSON with no preset match has `shipped: null` — _Validates: Requirement 3.5_
    - Invalid JSON returns a `rejection` — _Validates: Requirement 1.11_
    - Preset `id` match but `readMachineJson` throws propagates exact error as the `rejection` — _Validates: Requirements 3.9, 10.8_
    - Guard_Diff lists changed transitions correctly — _Validates: Requirement 3.3_
  - Run `npm run typecheck -- -p app-1-wraithtrace && npx vitest run app-1-wraithtrace/tests/wraithtrace.test.ts`
  - _Requirements: 1.11, 3.1–3.9, 10.3, 10.8_

- [x] 4. Implement the CryptCraft adapter and its tests
  - [x] 4.1 Create `app-2-cryptcraft/src/verdict-adapter.ts` exporting `buildPlayedRunFacts(raw: string, options?: { maxDepth?: number; fileName?: string | null }): VerdictFacts`; implement the four-step logic (parse, format/version validation, `replayPlayedHistory`, BFS); this is the only module that may import `replayPlayedHistory`
  - [x] 4.2 Add tests in `app-2-cryptcraft/tests/run-evidence.test.ts`:
    - Valid Played_Run has `stepCount`, `finalNode`, `goalLabel` and `report`; a built-in level id also has `shipped` — _Validates: Requirements 4.3_
    - Wrong `format` or `version` returns a `rejection` naming the failed field — _Validates: Requirement 4.1_
    - `replayPlayedHistory` returning `null` returns a `rejection` — _Validates: Requirement 4.2_
    - Unknown format (neither shape) returns the "unrecognised format" `rejection` — _Validates: Requirement 10.6_
  - Run `npm run typecheck -- -p app-2-cryptcraft && npx vitest run app-2-cryptcraft/tests/run-evidence.test.ts`
  - _Requirements: 1.12, 4.1–4.9, 10.4, 10.6_

- [x] 5. Implement the CLI (`scripts/verdict.mjs`) and integration tests
  - [x] 5.1 Create `scripts/verdict.mjs` as an ESM script: parse argv for a positional file path plus optional `--depth` (validate against `{0,2,8,32,64}`) and `--out`; reject files >5 MB before `JSON.parse`; use `detectFormat` to route to the appropriate adapter; write Markdown to stdout or `--out` on exit codes 0–2; write rejection reasons to stderr only; exit with the formatter's `exitCode`
  - [x] 5.2 Add a new test file `mcp-server/tests/verdict-cli.test.ts`:
    - Cross-consumer consistency: same Machine JSON string fed to `buildMachineJsonFacts` directly, to the CLI code-path, and to the MCP `summarize_evidence` code-path all return identical `markdown` — _Validates: Requirements 1.13, 5.11_
    - `--depth` with invalid value exits 3 and writes to stderr — _Validates: Requirement 5.10_
    - Missing file argument exits 3 and prints usage to stderr — _Validates: Requirement 5.6_
    - File >5 MB exits 3 and writes the specified message to stderr — _Validates: Requirement 5.4_
    - Valid Machine JSON exits 0 or 1 and writes non-empty Markdown to stdout — _Validates: Requirements 5.7, 5.8_
    - `--out` flag writes Markdown to the specified file and nothing to stdout — _Validates: Requirement 5.3_
  - Run `npx vitest run skeleton/tests/verdict.pbt.test.ts mcp-server/tests/verdict-cli.test.ts`
  - _Requirements: 5.1–5.11, 1.13, 10.7_

- [x] 6. Add `summarize_evidence` to the MCP server and extend the MCP test
  - [x] 6.1 Add a fifth entry to `TOOLS` in `mcp-server/src/index.ts` with name `summarize_evidence`, input schema `{ evidenceJson: string }` (required), and a description noting that the caller is responsible for string size; add the handler inside `handleToolCall`: reject strings >5,242,880 characters before `JSON.parse` with `isError: true`; detect format; call the appropriate adapter; call `formatVerdict`; return `{ content: [{ type: 'text', text: markdown }], isError: exitCode === 3 }`
  - [x] 6.2 Extend `mcp-server/tests/mcp.test.ts`:
    - `summarize_evidence` appears in `tools/list` — _Validates: Requirement 8.1_
    - Valid Machine JSON returns `isError: false` and non-empty `content[0].text` — _Validates: Requirement 8.2_
    - `exitCode 3` input returns `isError: true` — _Validates: Requirement 8.3_
    - `evidenceJson` >5 MB returns `isError: true` with the specified message — _Validates: Requirement 8.5_
    - Unparseable JSON returns `isError: true` with "Input rejected: not valid JSON." — _Validates: Requirement 8.4_
  - Run `npm run typecheck -- -p mcp-server && npx vitest run mcp-server/tests/mcp.test.ts`
  - _Requirements: 8.1–8.6_

- [x] 7. Add the Verdict tab to WraithTrace's ExportModal and test it
  - [x] 7.1 Modify `app-1-wraithtrace/src/components/ExportModal.tsx`: add `'verdict'` to the `ExportFormat` union; add a "Verdict" tab button with an `exitCode`-derived colour indicator (green/red/amber/none using existing `cb-` classes); when selected, call `buildMachineJsonFacts(serializeSpec(spec), { maxDepth, fileName })` then `formatVerdict` and display `result.markdown`; set download filename to `<stem>.verdict.md`; Copy and Download work identically to other tabs; add no new CSS rules
  - [x] 7.2 Extend `app-1-wraithtrace/tests/wraithtrace.test.ts`:
    - `buildMachineJsonFacts` + `formatVerdict` on the first preset produces a non-empty markdown string with the correct headline — _Validates: Requirements 6.2, 6.3_
    - Download name ends with `.verdict.md` — _Validates: Requirement 6.6_
  - Run `npm run typecheck -- -p app-1-wraithtrace && npx vitest run app-1-wraithtrace/tests/wraithtrace.test.ts`
  - _Requirements: 6.1–6.6_

- [x] 8. Add the "Copy Verdict" button to CryptCraft's LevelStudio and test it
  - [x] 8.1 Modify `app-2-cryptcraft/src/components/LevelStudio.tsx`: add a "Copy Verdict" button enabled by `canDownloadEvidence`; when clicked, call `buildPlayedRunFacts` from the CryptCraft adapter with the serialised evidence JSON, then `formatVerdict`, then `navigator.clipboard.writeText(result.markdown)`; display an inline `<p role="status">` feedback message on clipboard failure using an existing `cb-` class; display the adjacent label ("✓ Escape Proven" / "✗ Softlock" / "~ Search Not Finished" / nothing) derived from `exitCode`; add no new CSS rules
  - [x] 8.2 Extend `app-2-cryptcraft/tests/run-evidence.test.ts`:
    - `buildPlayedRunFacts` on a valid Played_Run artefact followed by `formatVerdict` returns `exitCode: 0` and headline **ESCAPE PROVEN** when `shortestGoalTrace` is non-null — _Validates: Requirements 7.2, 7.4_
    - `buildPlayedRunFacts` on a Played_Run with failed replay returns `exitCode: 3` — _Validates: Requirement 7.2_
  - Run `npm run typecheck -- -p app-2-cryptcraft && npx vitest run app-2-cryptcraft/tests/run-evidence.test.ts`
  - _Requirements: 7.1–7.5_

## Who did what

Kiro wrote the requirements, the design, this task list and the first version of tasks 1 to 6. Each was reviewed and then corrected by hand; `design.md` lists what changed. Tasks 7 and 8 were written by hand against the same spec, to keep the rest of the free credits for the fifth room.

## Notes

- No new `package.json` entries are needed; `fast-check` and `vitest` are already in the workspace dev-dependencies.
- The five PBT properties from the design map to Properties 1–4 in task 2 and Properties 5–7 in tasks 3–4 (monotonicity is covered via the adapter tests at different depths, and goal-reachability semantics via task 4).
- `detectFormat` (used by CLI and MCP) lives in `skeleton/src/verdict.ts` so both consumers import the same logic without depending on each other.
- `formatVerdict` must never throw; adapters may throw only on internal logic errors — callers must catch.
- Tests in tasks 7 and 8 are unit tests that call adapter + formatter directly; they do not spin up a browser.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2"] },
    { "id": 3, "tasks": ["3.1", "4.1"] },
    { "id": 4, "tasks": ["3.2", "4.2"] },
    { "id": 5, "tasks": ["5.1", "6.1"] },
    { "id": 6, "tasks": ["5.2", "6.2"] },
    { "id": 7, "tasks": ["7.1", "8.1"] },
    { "id": 8, "tasks": ["7.2", "8.2"] }
  ]
}
```
