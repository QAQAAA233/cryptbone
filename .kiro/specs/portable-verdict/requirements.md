# Requirements Document

## Introduction

The portable-verdict feature adds a single, authoritative text verdict to every verification artefact CryptBone produces. Today, WraithTrace and CryptCraft display bounded-search results on screen, but nothing travels with an exported file. A teammate who receives a Machine JSON or a `cryptcraft.played-run` file must reconstruct what was checked, how far, and what the outcome was. This feature closes that gap: a shared formatter in `skeleton/src/verdict.ts` produces a paragraph that any person can paste into a pull request and any CI job can act on. The same formatter powers a CLI script, a new MCP tool, and one new UI control in each app. No existing formats, game rules, or tests change.

## Glossary

- **Verdict_Formatter**: the pure TypeScript function (no I/O, no dependencies) exported from `skeleton/src/verdict.ts` that accepts a `VerdictFacts` struct and returns a `VerdictResult` containing a Markdown string and an exit code. It has no knowledge of JSON file formats, presets, or replay logic.
- **VerdictFacts**: the typed struct accepted by the Verdict_Formatter. Carries the pre-computed BFS reports, Guard_Diff, replay result, format discriminator, and any rejection reason. Constructed by an adapter, never by the formatter itself.
- **VerdictResult**: the value returned by the Verdict_Formatter. Contains `markdown: string`, `exitCode: 0 | 1 | 2 | 3`, and `format: 'machine-json' | 'played-run' | 'unknown'`.
- **Exit_Code**: a numeric code carried in every `VerdictResult`. For Machine_JSON: `0` = complete search, no counterexample; `1` = counterexample found (complete or partial); `2` = search stopped before completion, no counterexample; `3` = input rejected, no verdict produced. For Played_Run: `0` = a route to a goal node was found by BFS; `1` = BFS completed fully and found no route to a goal node (softlock); `2` = BFS stopped before finding a route (truncated); `3` = input rejected, no verdict produced.
- **WraithTrace_Adapter**: the module at `app-1-wraithtrace/src/verdict-adapter.ts` that parses a Machine_JSON string, calls `readMachineJson` and the preset list to recover the Shipped_Spec, runs `verifyMachine` on both specs, computes the Guard_Diff, and returns a `VerdictFacts`.
- **CryptCraft_Adapter**: the module at `app-2-cryptcraft/src/verdict-adapter.ts` that parses a Played_Run string, calls `replayPlayedHistory` to verify the frames, runs `verifyMachine` on the recorded spec, and returns a `VerdictFacts`.
- **CLI**: the Node.js script at `scripts/verdict.mjs`. Reads a file, selects the appropriate adapter by format detection, calls the Verdict_Formatter with the resulting `VerdictFacts`, writes Markdown, and exits with the Exit_Code.
- **Machine_JSON**: the JSON format produced by the WraithTrace "Export Machine JSON" action. Contains a `StateMachineSpec` serialisable by `serializeSpec`/`deserializeSpec`.
- **Played_Run**: the `cryptcraft.played-run` v1 JSON format produced by `makeRunEvidence` in `run-evidence.ts`.
- **Shipped_Spec**: the built-in `StateMachineSpec` that the WraithTrace importer `readMachineJson` recovers from the preset list when it matches a Machine_JSON by `id`.
- **Exported_Spec**: the `StateMachineSpec` encoded in the Machine_JSON, which may differ from the Shipped_Spec by edited guards or effects.
- **BFS_Report**: a `VerificationReport` returned by `verifyMachine`.
- **Replay_Verification**: the act of calling `replayPlayedHistory` to confirm that every frame in a Played_Run matches the recorded spec step by step.
- **Coverage**: the string `'complete'`, `'partial'`, or `'invalid'` returned by `getVerificationCoverage` from a BFS_Report.
- **Witness**: a `CausalTrace` that proves a counterexample. Identified by the sequence of non-null `lastEvent` values across its `frames` array.
- **Depth**: the `maxDepth` value passed to `verifyMachine`. Valid values are `0`, `2`, `8`, `32`, `64`; the CLI also accepts these via `--depth`.
- **Guard_Diff**: the set of transitions where the Exported_Spec guard or effects field differs from the Shipped_Spec.
- **Markdown_Escape**: prefixing each occurrence of `` ` ``, `*`, `_`, `[`, `]`, and `\` with a backslash when a spec name, event label, variable name, or node label is embedded in Markdown prose or inline code.
- **summarize_evidence**: the fifth MCP tool, added to `mcp-server/src/index.ts`, that accepts either artefact as a JSON string and returns the Verdict Markdown.

---

## Requirements

### Requirement 1: Verdict Formatter — shared pure function

**User Story:** As a developer integrating CryptBone into a CI pipeline, I want a single function that converts pre-computed verification facts into a verdict Markdown string and exit code, so that every downstream consumer (CLI, apps, MCP) produces identical output from identical input.

#### Acceptance Criteria

1. THE Verdict_Formatter SHALL be exported from `skeleton/src/verdict.ts` with no runtime imports outside `skeleton/src/`, no knowledge of JSON file formats or preset lists, and no I/O side-effects.

2. THE Verdict_Formatter SHALL accept one argument of type `VerdictFacts` and return a `VerdictResult`, where `VerdictResult` is an object with exactly two required fields: `exitCode` (a number restricted to the values `0`, `1`, `2`, or `3`) and `markdown` (a non-empty string containing the formatted verdict).

3. WHEN the `VerdictFacts` describes a Machine_JSON whose `id` matched a Shipped_Spec (indicated by the adapter supplying both a Shipped_Spec BFS_Report and an Exported_Spec BFS_Report), THE Verdict_Formatter SHALL include both BFS_Reports as separate sections in the Markdown output; each section SHALL contain the machine `id`, the BFS `stateCount`, the `isSound` value, the `truncated` value, and the counterexample transition path if one was found.

4. WHEN the `VerdictFacts` describes a Machine_JSON whose `id` did not match any Shipped_Spec (indicated by the adapter supplying only an Exported_Spec BFS_Report), THE Verdict_Formatter SHALL include only the Exported_Spec verdict and SHALL omit the shipped comparison section entirely.

5. WHEN the `VerdictFacts` describes a Played_Run whose replay failed (indicated by the adapter setting a replay-failure reason in the `VerdictFacts`), THE Verdict_Formatter SHALL return a `VerdictResult` with `exitCode: 3` and a `markdown` string that states replay failed without producing any verdict sentence.

6. WHEN the `VerdictFacts` describes a Played_Run whose replay succeeded (indicated by the adapter supplying a non-null replay result and a live BFS_Report), THE Verdict_Formatter SHALL format the replay result and the BFS_Report as described in Requirement 4.

7. WHEN the `VerdictFacts` carries a rejection reason and no BFS_Report (indicating the adapter rejected the input before any verification ran), THE Verdict_Formatter SHALL return a `VerdictResult` with `exitCode: 3` and a `markdown` string that names the rejection reason without including any verdict sentence.

8. IF the BFS_Report for a spec has `exploredStates === 1` and `invariantViolations.length > 0` (indicating the initial state already violates an invariant), THEN THE Verdict_Formatter SHALL emit a sentence describing the initial-state violation before the coverage verdict sentence produced according to the verdict-honesty rules. WHEN both a Shipped_Spec BFS_Report and an Exported_Spec BFS_Report are present (the Requirement 3 comparison case), THE Verdict_Formatter SHALL evaluate this condition independently for each BFS_Report and emit the initial-state violation sentence within the section for each BFS_Report that qualifies; a qualifying BFS_Report in one section SHALL NOT cause an initial-state violation sentence to appear in the other section's output.

9. THE Verdict_Formatter SHALL apply Markdown_Escape to every spec name, event label, variable name, and node label it embeds in prose or inline code, where Markdown_Escape is defined as prefixing each occurrence of the characters `` ` ``, `*`, `_`, `[`, `]`, and `\` with a backslash.

10. THE Verdict_Formatter SHALL never include local file-system paths or operating-system account names in its output.

11. THE WraithTrace_Adapter SHALL be the only module that imports `readMachineJson`, the preset list, or any symbol from `app-1-wraithtrace/`; it SHALL run `verifyMachine` on both specs when a Shipped_Spec match is found, compute the Guard_Diff, and return a fully-populated `VerdictFacts` to the caller.

12. THE CryptCraft_Adapter SHALL be the only module that imports `replayPlayedHistory` or any symbol from `app-2-cryptcraft/`; it SHALL call `replayPlayedHistory`, run `verifyMachine` on the recorded spec, and return a fully-populated `VerdictFacts` to the caller.

13. THE CLI and THE MCP_Server SHALL each import both adapters and select the appropriate one by inspecting the parsed JSON for `format === 'cryptcraft.played-run'` and `version === 1` (Played_Run) or by attempting `deserializeSpec` structural validation (Machine_JSON), before passing the resulting `VerdictFacts` to the Verdict_Formatter.

---

### Requirement 2: Verdict sentences follow the verdict-honesty rules exactly

**User Story:** As a reviewer reading a verdict in a pull request, I want every verdict sentence to match the allowed form in the verdict-honesty steering document, so that I cannot mistake a partial search for a complete verification.

#### Acceptance Criteria

1. WHEN Coverage is `'complete'` AND the BFS_Report has `isSound === true`, THE Verdict_Formatter SHALL produce a verdict sentence of the form: "No counterexample exists: complete search to depth N found no violations or deadlocks.", where N is the `maxDepth` value passed to `verifyMachine`.

2. WHEN Coverage is `'complete'` AND the BFS_Report has `deadlockTraces.length > 0` AND `invariantViolations.length === 0`, THE Verdict_Formatter SHALL produce a verdict sentence of the form: "Deadlock exists: complete search to depth N found a deadlock. Witness: \<events\>.", where N is the `maxDepth` value passed to `verifyMachine`.

3. WHEN Coverage is `'complete'` AND `invariantViolations.length > 0` AND `deadlockTraces.length === 0`, THE Verdict_Formatter SHALL produce a verdict sentence of the form: "Invariant violated: complete search to depth N found a violation. Witness: \<events\>.", where N is the `maxDepth` value passed to `verifyMachine`.

4. WHEN Coverage is `'complete'` AND both `deadlockTraces.length > 0` AND `invariantViolations.length > 0`, THE Verdict_Formatter SHALL produce a verdict sentence of the form: "Counterexamples exist: complete search to depth N found violations and deadlocks.", where N is the `maxDepth` value passed to `verifyMachine`.

5. WHEN Coverage is `'partial'` AND `deadlockTraces.length === 0` AND `invariantViolations.length === 0`, THE Verdict_Formatter SHALL produce: "No counterexample found within depth N; states beyond the budget were not checked.", where N is the `maxDepth` value passed to `verifyMachine`.

6. WHEN Coverage is `'partial'` AND `deadlockTraces.length > 0`, THE Verdict_Formatter SHALL produce: "Deadlock found at depth ≤ N; states beyond the budget were not checked.", where N is the `maxDepth` value passed to `verifyMachine`.

7. WHEN Coverage is `'partial'` AND `invariantViolations.length > 0` AND `deadlockTraces.length === 0`, THE Verdict_Formatter SHALL produce: "Invariant violation found at depth ≤ N; states beyond the budget were not checked.", where N is the `maxDepth` value passed to `verifyMachine`.

8. WHEN Coverage is `'partial'` AND both `deadlockTraces.length > 0` AND `invariantViolations.length > 0`, THE Verdict_Formatter SHALL produce: "Counterexamples found at depth ≤ N; states beyond the budget were not checked.", where N is the `maxDepth` value passed to `verifyMachine`.

9. WHEN Coverage is `'invalid'`, THE Verdict_Formatter SHALL produce: "Verification did not run: \<reason\>." where `<reason>` is the parse or validation error message returned before `verifyMachine` was called, or the literal string "no states were explored" when no specific error is available, and no other verdict sentence.

10. IF Coverage is `'partial'` OR Coverage is `'invalid'`, THEN THE Verdict_Formatter SHALL not use the words _verified_, _safe_, _sound_, _impossible_, or _unreachable_ in any part of the verdict output for that result.

11. WHEN a Witness is cited, THE Verdict_Formatter SHALL identify it by the ordered sequence of non-null `lastEvent` values taken from the `frames` array of the `CausalTrace`; if `frames` is empty, THE Verdict_Formatter SHALL omit the "Witness:" clause entirely and not substitute transition IDs or array indices.

12. THE Verdict_Formatter SHALL produce exactly one verdict sentence per `VerificationReport`, matching the form specified for its coverage and counterexample case; no additional verdict sentences about safety, reachability, or correctness shall appear alongside it.

13. THE Verdict_Formatter SHALL begin every verdict Markdown output with exactly one bold headline on its own line, chosen from the following allowed values based on the result type and exit code: **VERIFIED** (Machine_JSON, `exitCode: 0`); **COUNTEREXAMPLE FOUND** (Machine_JSON, `exitCode: 1`); **SEARCH NOT FINISHED** (Machine_JSON, `exitCode: 2`); **ESCAPE PROVEN** (Played_Run, `exitCode: 0`); **SOFTLOCK** (Played_Run, `exitCode: 1`); **SEARCH NOT FINISHED** (Played_Run, `exitCode: 2`). The headline SHALL be rendered as `**HEADLINE**` in the Markdown output and SHALL appear before the verdict sentence.

14. THE Verdict_Formatter SHALL end every verdict Markdown output (for `exitCode` values `0`, `1`, and `2`) with a section headed `## Check it yourself` containing a single code block with the CLI command the reader can run, using only the file name (not a full path) and the depth value, in the form: `node scripts/verdict.mjs <filename>.json --depth N`, where `<filename>` is the spec `id` with non-alphanumeric characters replaced by `-` and N is the depth value that was used. The `## Check it yourself` section SHALL NOT appear when `exitCode` is `3`.

---

### Requirement 3: Machine JSON verdict — comparison with the shipped scenario

**User Story:** As a WraithTrace user who edited a guard and exported the machine, I want the verdict to tell me exactly what changed and whether the edit removed the original failure, so that I can include that evidence in a code review.

#### Acceptance Criteria

1. WHEN a Machine_JSON `id` matches a Shipped_Spec by exact case-sensitive string equality, THE WraithTrace_Adapter SHALL run BFS on both the Shipped_Spec and the Exported_Spec using the `maxDepth` value present in the Machine_JSON, and THE Verdict_Formatter SHALL report both results as separate sections each containing: the machine `id`, the BFS `stateCount`, the `isSound` value, the `truncated` value, and the counterexample transition path if one was found.

2. IF the Shipped_Spec BFS_Report has `isSound === false` AND the Exported_Spec BFS_Report has `isSound === true` AND the Exported_Spec BFS_Report `coverage` is `'complete'`, THEN THE Verdict_Formatter SHALL include an indicator in the comparison section stating that the edit removed the failure found in the shipped scenario.

3. IF the Shipped_Spec BFS_Report has `isSound === false` AND the Exported_Spec BFS_Report has `isSound === true` AND the Exported_Spec BFS_Report `coverage` is `'complete'`, THEN THE Verdict_Formatter SHALL list each entry in the Guard_Diff by its transition `event` label, the original `guard` and `effects` values from the Shipped_Spec, and the new `guard` and `effects` values from the Exported_Spec.

4. IF the Shipped_Spec BFS_Report has `isSound === false` AND the Exported_Spec BFS_Report also has `isSound === false`, THEN THE Verdict_Formatter SHALL NOT include a failure-removed indicator in the comparison section.

5. IF the Machine_JSON `id` does not match any Shipped_Spec by exact case-sensitive string equality, THEN THE Verdict_Formatter SHALL omit the shipped comparison section entirely and produce only the Exported_Spec verdict.

6. IF the Guard_Diff contains no entries, THEN THE Verdict_Formatter SHALL include a statement in the comparison section that no transition guards or effects were modified.

7. IF the Shipped_Spec BFS_Report has `isSound === false` AND the Exported_Spec BFS_Report has `isSound === true` AND the Exported_Spec BFS_Report `coverage` is not `'complete'`, THEN THE Verdict_Formatter SHALL NOT include a failure-removed indicator and SHALL note in the comparison section that the BFS search was truncated before full coverage was established.

8. WHEN a Witness trace ends with an invariant violation on its last step, THE Verdict_Formatter SHALL include, immediately after the Witness event sequence, the set of variable values that changed on that last transition, formatted as `<varName>: <before> → <after>` for each changed variable, where `<before>` is the variable value in the second-to-last frame and `<after>` is the variable value in the last frame.

9. WHEN the Machine_JSON `id` matches one of the five Shipped_Spec identifiers by exact case-sensitive string equality AND THE WraithTrace_Adapter encounters an error from `readMachineJson` (such as a schema mismatch, an out-of-bounds node position, or an invalid guard expression), THE WraithTrace_Adapter SHALL propagate that error as a rejection reason in the `VerdictFacts`, and THE Verdict_Formatter SHALL return `exitCode: 3` with a `markdown` string containing the importer's exact error message; no BFS verdict SHALL be produced for that file.

---

### Requirement 4: Played-run verdict — replay confirmation and oracle report

**User Story:** As a CryptCraft player exporting my run evidence, I want the verdict to confirm my path actually replays correctly and to tell me what the BFS oracle found at the recorded depth, so that the evidence is self-contained and verifiable.

#### Acceptance Criteria

1. WHEN the Played_Run `format` field is not `"cryptcraft.played-run"` or `version` is not `1`, THE CryptCraft_Adapter SHALL return a `VerdictFacts` with a rejection reason identifying which field failed validation, and THE Verdict_Formatter SHALL return `exitCode: 3` with no verdict sentence.

2. WHEN `replayPlayedHistory` returns `null` for the Played_Run frames, THE CryptCraft_Adapter SHALL return a `VerdictFacts` with a rejection reason stating that one or more frames do not match the recorded spec, and THE Verdict_Formatter SHALL return `exitCode: 3`.

3. WHEN replay succeeds and the live BFS_Report has `exploredStates > 0`, THE Verdict_Formatter SHALL include a replay sentence stating the number of steps taken (equal to `steps.length` in the Played_Run), the final node label, and the final node kind (`goal`, `hazard`, or `normal`), and a separate BFS sentence derived from the live BFS_Report; the replay sentence and the BFS sentence SHALL each appear as distinct fields or lines in the output.

4. WHEN the live BFS_Report finds a path to a goal node (`shortestGoalTrace` is non-null), THE Verdict_Formatter SHALL set `exitCode: 0` and emit the headline **ESCAPE PROVEN**, the replay sentence, and a BFS sentence of the form: "A route to the exit was found: N moves to \<goal node label\> at depth D.", where N is the number of frames in `shortestGoalTrace` and D is `oracle.maxDepth` from the Played_Run file.

5. WHEN the live BFS_Report completed fully (`truncated === false`) and `shortestGoalTrace` is `null`, THE Verdict_Formatter SHALL set `exitCode: 1`, emit the headline **SOFTLOCK**, and produce a BFS sentence of the form: "No route to any exit exists: complete search to depth D found no path to a goal node.", where D is `oracle.maxDepth`.

6. WHEN the live BFS_Report was truncated (`truncated === true`) and `shortestGoalTrace` is `null`, THE Verdict_Formatter SHALL set `exitCode: 2`, emit the headline **SEARCH NOT FINISHED**, and produce a BFS sentence of the form: "No route to an exit was found within depth D; states beyond the budget were not checked.", where D is `oracle.maxDepth`.

7. WHEN the live BFS_Report has `exploredStates === 0`, THE Verdict_Formatter SHALL emit "Verification did not run: rules are invalid or could not be parsed." and SHALL set `exitCode: 3`.

8. WHEN the live BFS_Report finds traps (`hazard` node traces), invariant violations, or deadlocks, THE Verdict_Formatter SHALL list each such finding as a separate labelled fact in the Markdown output with its Witness event sequence, but SHALL NOT count these findings as failures or use them to change the `exitCode`; they are design information about the room.

9. THE Verdict_Formatter SHALL derive the BFS verdict sentences and `exitCode` for Played_Run artefacts from `shortestGoalTrace` and `truncated` in the live `VerificationReport`; the `oracle.coverage` value stored in the Played_Run file SHALL NOT influence the verdict sentence or the `exitCode`.

---

### Requirement 5: CLI — `scripts/verdict.mjs`

**User Story:** As a CI engineer, I want to run `node scripts/verdict.mjs export.json` and get a Markdown verdict on stdout with a machine-readable exit code, so that my pipeline can gate on verification results without parsing prose.

#### Acceptance Criteria

1. THE CLI SHALL accept a positional argument that is a path to a JSON file and SHALL read that file from the filesystem.

2. THE CLI SHALL accept an optional `--depth` flag whose value is one of `0`, `2`, `8`, `32`, `64`; WHEN `--depth` is supplied, THE CLI SHALL pass that value as the Depth to the appropriate adapter, overriding any depth stored in the file.

3. THE CLI SHALL accept an optional `--out` flag whose value is a file path; WHEN `--out` is supplied, THE CLI SHALL write the Markdown to that file instead of stdout; IF the `--out` file cannot be written, THEN THE CLI SHALL exit with code `3` and SHALL write an error message indicating the write failure to stderr.

4. WHEN the input file size exceeds 5 MB, THE CLI SHALL exit with code `3` and SHALL write to stderr: "Input rejected: file exceeds the 5 MB size limit."

5. WHEN the input file cannot be parsed as JSON, THE CLI SHALL exit with code `3` and SHALL write to stderr: "Input rejected: not valid JSON."

6. WHEN no positional file argument is supplied, THE CLI SHALL write to stderr a usage message that includes the command name, the required file argument, and the optional `--depth` and `--out` flags, and SHALL exit with code `3`.

7. THE CLI SHALL exit with the Exit_Code returned by the Verdict_Formatter. Exit codes for Machine_JSON artefacts are: `0` = complete search, no counterexample; `1` = counterexample found; `2` = search stopped before completion, no counterexample; `3` = input rejected. Exit codes for Played_Run artefacts are: `0` = a route to the goal was found; `1` = BFS completed fully with no route found (softlock); `2` = BFS truncated before finding a route; `3` = input rejected.

8. THE CLI SHALL write the Markdown verdict to stdout (or `--out` file) on exit codes `0`, `1`, and `2`, and SHALL write nothing to stdout on exit code `3`.

9. THE CLI SHALL write rejection reasons only to stderr, never to stdout.

10. IF the `--depth` flag is supplied with a value not in `{0, 2, 8, 32, 64}`, THEN THE CLI SHALL exit with code `3` and SHALL write an error message indicating the invalid depth value and the accepted values to stderr.

11. THE CLI SHALL detect the artefact format by inspecting the parsed JSON for `format === 'cryptcraft.played-run'` and `version === 1` (Played_Run) or by attempting `deserializeSpec` structural validation (Machine_JSON), and SHALL invoke the CryptCraft_Adapter or the WraithTrace_Adapter accordingly before passing the resulting `VerdictFacts` to the Verdict_Formatter.

---

### Requirement 6: WraithTrace UI — Verdict tab in the export dialog

**User Story:** As a WraithTrace user, I want a Verdict tab in the existing export dialog so that I can copy or download the verdict Markdown without changing anything else about how I export files.

#### Acceptance Criteria

1. THE ExportModal SHALL add a "Verdict" tab alongside the existing "Vitest + fast-check PBT", "EARS Spec Draft (for Kiro)", and "Machine JSON" tabs.

2. WHEN the "Verdict" tab is selected, THE ExportModal SHALL call the Verdict_Formatter with `JSON.parse(serializeSpec(spec))` and the `maxDepth` prop already in scope, and SHALL display the `markdown` field of the returned `VerdictResult`.

3. THE ExportModal SHALL annotate the "Verdict" tab label with an indicator derived from the `exitCode` of the last `VerdictResult`: a green indicator when `exitCode === 0`, a red indicator when `exitCode === 1`, an amber indicator when `exitCode === 2`, and no indicator when `exitCode === 3`.

4. THE ExportModal SHALL use only existing `cb-` CSS classes for any new elements; no new CSS rules SHALL be introduced.

5. WHEN the "Copy Code" button is clicked on the Verdict tab, THE ExportModal SHALL write the verdict `markdown` string to the clipboard via `navigator.clipboard.writeText`; IF the write fails, THE ExportModal SHALL display an inline `<p role="status">` feedback message using an existing `cb-` class, following the same error-reporting pattern as the other tabs.

6. WHEN the "Download file" button is clicked on the Verdict tab, THE ExportModal SHALL download a `.md` file whose name is the `spec.id` lowercased, non-alphanumeric characters replaced with `-`, truncated to 56 characters, with leading and trailing `-` stripped, followed by `.verdict.md` (e.g. `idempotent-checkout.verdict.md`).

---

### Requirement 7: CryptCraft UI — Copy Verdict button

**User Story:** As a CryptCraft player, I want a "Copy Verdict" button next to the "Download Current Run Evidence" button so that I can grab the verdict Markdown in one click without having to open a separate dialog.

#### Acceptance Criteria

1. THE LevelStudio component SHALL add a "Copy Verdict" button that is rendered in the same enabled/disabled state as the "Download Current Run Evidence" button, using `canDownloadEvidence` as the controlling prop.

2. WHEN the "Copy Verdict" button is clicked, THE LevelStudio component SHALL call the Verdict_Formatter with the current `evidence` object (the same value passed to `onDownloadEvidence`) and SHALL write the returned `markdown` string to the clipboard via `navigator.clipboard.writeText`.

3. IF the clipboard write fails, THE LevelStudio component SHALL display an inline `<p role="status">` feedback message using an existing `cb-` class inside the oracle card area, following the same error-reporting pattern as the WraithTrace export dialog.

4. THE LevelStudio component SHALL display a brief label adjacent to the "Copy Verdict" button, derived by calling the Verdict_Formatter on the current `evidence` object whenever `canDownloadEvidence` is `true`: "✓ Escape Proven" when `exitCode === 0`, "✗ Softlock" when `exitCode === 1`, "~ Search Not Finished" when `exitCode === 2`, and no label when `exitCode === 3` or when `canDownloadEvidence` is `false`.

5. THE LevelStudio component SHALL not add any new CSS rules; it SHALL use only existing `cb-` classes.

---

### Requirement 8: MCP tool — `summarize_evidence`

**User Story:** As an AI assistant using the CryptBone MCP server, I want a `summarize_evidence` tool that accepts either artefact type and returns the verdict Markdown, so that I can include human-readable verification summaries in my responses.

#### Acceptance Criteria

1. THE MCP_Server SHALL register a fifth tool named `summarize_evidence` with an `inputSchema` of type `object` requiring exactly one string property named `evidenceJson`, accepting both Machine_JSON and Played_Run artefacts.

2. WHEN `summarize_evidence` is called with a parseable `evidenceJson`, THE MCP_Server SHALL detect the artefact format using the same logic as the CLI (inspecting `format`/`version` for Played_Run, attempting `deserializeSpec` validation for Machine_JSON), invoke the appropriate adapter, pass the resulting `VerdictFacts` to the Verdict_Formatter, and return a response whose `content[0].text` is the `markdown` field of the `VerdictResult` and whose `isError` is `false`.

3. WHEN the Verdict_Formatter returns `exitCode: 3`, THE MCP_Server SHALL return a response with `isError: true` and `content[0].text` set to the `markdown` field of the `VerdictResult`, which names the rejection reason.

4. WHEN `evidenceJson` cannot be parsed as JSON, THE MCP_Server SHALL return `isError: true` with `content[0].text` set to: "Input rejected: not valid JSON."

5. WHEN `evidenceJson.length` exceeds 5,242,880 characters, THE MCP_Server SHALL return `isError: true` with `content[0].text` set to: "Input rejected: string exceeds the 5 MB size limit." without calling `JSON.parse` or any adapter.

6. WHERE `evidenceJson` is within the 5 MB limit and parses as valid JSON, THE MCP_Server SHALL accept it without imposing any further byte-count or character-count limit; the `tools/list` description for `summarize_evidence` SHALL document that the caller is responsible for string size.

---

### Requirement 9: Property-based correctness tests

**User Story:** As a kernel developer, I want fast-check tests that catch regressions in the Verdict_Formatter's honesty guarantees, so that no future change can accidentally describe a partial search as a complete verification.

#### Acceptance Criteria

1. THE test suite in `skeleton/tests/verdict.pbt.test.ts` SHALL include a property that asserts: for all randomly-generated specs and depths drawn from `VERIFICATION_DEPTH_CHOICES` (`[0, 2, 8, 32, 64]`), when the Verdict_Formatter returns a `VerdictResult` whose `markdown` field is inspected, the words "verified", "safe", "sound", "impossible", and "unreachable" (case-insensitive) are absent whenever `getVerificationCoverage` returns `'partial'` or `'invalid'` for the BFS_Report produced at that depth.

2. THE test suite SHALL include a property that asserts: for every `CausalTrace` in `report.invariantViolations` and `report.deadlockTraces` returned by `verifyMachine` on a randomly-generated spec, the Verdict_Formatter's `markdown` output for that spec contains the `lastEvent` values of that trace's `frames` as a contiguous subsequence in the order they appear in `frames`.

3. THE test suite SHALL include a property that asserts: for all randomly-generated Machine_JSON specs where `verifyMachine` returns `isSound === false` at a depth D drawn from `VERIFICATION_DEPTH_CHOICES`, calling the Verdict_Formatter at any depth D′ drawn from `VERIFICATION_DEPTH_CHOICES` where D′ > D does not return `exitCode: 0`.

4. THE test suite SHALL include a property that asserts: for any Played_Run where any single `ExecutionSnapshot` frame has at least one of its fields (`nodeId`, `step`, `lastEvent`, `lastTransitionId`, or any entry in `vars`) mutated to a different value, the Verdict_Formatter returns `exitCode: 3`.

5. THE test suite SHALL include a property that asserts: for all randomly-generated Played_Run artefacts where `shortestGoalTrace` is non-null in the live BFS_Report, the Verdict_Formatter returns `exitCode: 0` and the headline **ESCAPE PROVEN**; and for all such artefacts where `shortestGoalTrace` is `null` and `truncated === false`, the Verdict_Formatter returns `exitCode: 1` and the headline **SOFTLOCK**.

6. THE test suite SHALL use the `fast-check` and `vitest` packages already declared in the workspace (`fast-check ^3.23.2`, `vitest 2`), without adding new entries to any `package.json`.

---

### Requirement 10: Edge-case handling

**User Story:** As a CI engineer or reviewer, I want the formatter and CLI to handle malformed or adversarial input gracefully, so that no edge case produces a misleading verdict or an unhandled crash.

#### Acceptance Criteria

1. WHEN Depth is `0` and no path of length 0 violates an invariant, THE Verdict_Formatter SHALL treat the result as a valid BFS_Report and report coverage and findings at depth 0 without special-casing.

2. WHEN the initial state already violates an invariant (the BFS_Report has `exploredStates === 1` and `invariantViolations.length > 0`), THE Verdict_Formatter SHALL describe the initial violation before any other verdict sentence and SHALL set `exitCode: 1`.

3. IF the input object has the shape of a Machine_JSON but its `nodes`, `transitions`, or `invariants` arrays cannot be parsed by `deserializeSpec`, THEN THE Verdict_Formatter SHALL return `exitCode: 3` with a rejection reason and no verdict sentence.

4. IF the input object has the shape of a Played_Run but `replayPlayedHistory` returns `null`, THEN THE Verdict_Formatter SHALL return `exitCode: 3` with a Markdown string containing the message: "Input rejected: one or more frames do not match the recorded spec."

5. WHEN a spec name, event label, variable name, or node label contains any of the Markdown special characters (`` ` ``, `*`, `_`, `[`, `]`, `\`, `#`), THE Verdict_Formatter SHALL apply Markdown_Escape before embedding that string in prose or inline code.

6. WHEN the input is an unknown format (neither Machine_JSON nor Played_Run shape), THE Verdict_Formatter SHALL return `exitCode: 3` with a Markdown string containing the message: "Input rejected: unrecognised format. Expected a Machine JSON or a cryptcraft.played-run v1 file."

7. WHEN the CLI receives a file whose byte length exceeds 5,242,880 bytes (5 MB), THE CLI SHALL reject it before calling `JSON.parse`, write "Input rejected: file exceeds the 5 MB size limit." to stderr, and exit with code `3`.

8. WHEN the Machine_JSON `id` matches one of the five Shipped_Spec identifiers by exact case-sensitive string equality AND `readMachineJson` throws (for example, due to a schema mismatch, an out-of-bounds node position, or an invalid guard expression), THE WraithTrace_Adapter SHALL propagate the importer's exact error message as a rejection reason in the `VerdictFacts`, and THE Verdict_Formatter SHALL return `exitCode: 3` with a `markdown` string containing that error message; no BFS verdict SHALL be produced for that file. The fallback behaviour of verifying the Exported_Spec alone SHALL apply only when the `id` does not match any Shipped_Spec.
