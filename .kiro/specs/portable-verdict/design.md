# Design — portable-verdict

## Overview

The portable-verdict feature adds a single authoritative text verdict to every verification artefact CryptBone produces. A pure formatter function in `skeleton/src/verdict.ts` accepts pre-computed facts and returns a Markdown string plus an exit code. All consumers — CLI, apps, MCP — call the same formatter, so identical input always produces identical output.

The feature introduces these files:

| New file | Role |
|---|---|
| `skeleton/src/verdict.ts` | Verdict_Formatter — pure, no I/O |
| `app-1-wraithtrace/src/verdict-adapter.ts` | WraithTrace_Adapter |
| `app-2-cryptcraft/src/verdict-adapter.ts` | CryptCraft_Adapter |
| `mcp-server/src/evidence.ts` | `verdictForFile(raw, options)`: detects the format, calls the adapter and the formatter. The CLI and the MCP tool both go through it. |
| `scripts/verdict.mjs` | CLI |
| `skeleton/tests/verdict.pbt.test.ts` | PBT suite |

Modified files: `app-1-wraithtrace/src/components/ExportModal.tsx` (add Verdict tab), `app-2-cryptcraft/src/components/LevelStudio.tsx` (add Copy Verdict button), `mcp-server/src/index.ts` (add `summarize_evidence` tool).

## Architecture

```
                    ┌─────────────────────────────┐
                    │   skeleton/src/verdict.ts    │
                    │   formatVerdict(VerdictFacts) │
                    │   → VerdictResult            │
                    └────────────┬────────────────┘
                                 │ called by
          ┌──────────────────────┼──────────────────────┐
          │                      │                      │
  WraithTrace_Adapter    CryptCraft_Adapter      (both adapters
  wraithtrace/src/        cryptcraft/src/         are also called
  verdict-adapter.ts      verdict-adapter.ts      by CLI + MCP)
          │                      │
  readMachineJson +       replayPlayedHistory +
  verifyMachine(×2)       verifyMachine(×1)
          │                      │
          └──────────────┬───────┘
                         │ VerdictFacts
              ┌──────────┴──────────┐
              │                     │
    scripts/verdict.mjs    mcp-server/src/index.ts
    (CLI, stdio/file)      (summarize_evidence tool)
```

The formatter has no knowledge of JSON file formats, preset lists, or replay logic. All that work happens in the adapters, which are the only modules allowed to import app-local symbols.

## Components and Interfaces

### Types

These live in `skeleton/src/types.ts`. The facts are a union, so a rejected input cannot carry a report by accident.

```typescript
export type VerdictFormat = 'machine-json' | 'played-run' | 'unknown';

/** A search result together with the depth it was run at. No verdict is written without that depth. */
export type CheckedReport = VerificationReport & { maxDepth: number };

/** What separates an edited machine from the scenario that ships with the app. */
export interface SpecDiff {
  /** Guards or effects that differ, one entry per transition. */
  guardDiff: Array<{
    event: string;
    original: { guard: string; effects: string };
    edited: { guard: string; effects: string };
  }>;
  /** Invariants whose expression differs. Changing one means the two results answer different questions. */
  ruleDiff: Array<{ name: string; original: string; edited: string }>;
}

export interface ShippedComparison extends SpecDiff {
  report: CheckedReport;
}

/** Facts for one artefact, prepared by an app adapter. The formatter never reads files or runs a search. */
export type VerdictFacts =
  | { format: VerdictFormat; rejection: string }
  | {
      format: 'machine-json';
      name: string;
      /** Name the artefact is saved under, without a directory. Null when there is no file. */
      fileName: string | null;
      report: CheckedReport;
      shipped: ShippedComparison | null;
    }
  | {
      format: 'played-run';
      name: string;
      fileName: string | null;
      /** Moves in the recorded run, after the adapter replayed every one of them. */
      stepCount: number;
      finalNode: { label: string; kind: NodeKind };
      /** Label of the goal room the shortest route ends in. Null when no route was found. */
      goalLabel: string | null;
      report: CheckedReport;
      shipped: ShippedComparison | null;
    };

export interface VerdictResult {
  /** 0 passed, 1 counterexample or softlock, 2 search stopped early, 3 input rejected. */
  exitCode: 0 | 1 | 2 | 3;
  markdown: string;
  format: VerdictFormat;
}
```

`diffSpecs(shipped, edited)` in `skeleton/src/verdict.ts` computes both diffs. It is shared by the two adapters.

### WraithTrace_Adapter interface

Located at `app-1-wraithtrace/src/verdict-adapter.ts`. The only module that imports `readMachineJson` or the preset list.

```typescript
// Input: a raw JSON string from the filesystem or clipboard
// Returns: fully-populated VerdictFacts ready for the formatter
export function buildMachineJsonFacts(
  raw: string,
  options?: { maxDepth?: number; fileName?: string | null },
): VerdictFacts
```

Logic:
1. Parse `raw` as JSON; return a `rejection` and return early if it fails.
2. Call `deserializeSpec` for structural validation; return a `rejection` on failure.
3. Attempt `readMachineJson(raw, WRAITHTRACE_PRESETS.map(p => p.spec))` to recover the Shipped_Spec. If the `id` matches a preset but `readMachineJson` throws, propagate its message as the `rejection` (no BFS run).
4. Run `verifyMachine(exported, { maxDepth })`. If a preset matched, also run `verifyMachine(shipped, { maxDepth })` and compute both diffs with `diffSpecs`.
5. Return `VerdictFacts` with `format: 'machine-json'`.

A machine without a shipped match still has every guard, effect and invariant checked with `validateExpr` / `validateEffects` first. A broken one is a rejection that names the transition or invariant.

### CryptCraft_Adapter interface

Located at `app-2-cryptcraft/src/verdict-adapter.ts`. The only module that imports `replayPlayedHistory`.

```typescript
export function buildPlayedRunFacts(
  raw: string,
  options?: { maxDepth?: number; fileName?: string | null },
): VerdictFacts
```

Logic:
1. Parse `raw`; return a `rejection` on parse failure.
2. Validate `format === 'cryptcraft.played-run'` and `version === 1`; return a `rejection` on failure.
3. Call `replayPlayedHistory(model, [initial, ...steps])`; return a `rejection` if it returns `null`.
4. Run `verifyMachine(model, { maxDepth: maxDepth ?? oracle.maxDepth })`.
5. If the model id is a built-in level, run the same search on that level and compute both diffs with `diffSpecs`.
6. Return `VerdictFacts` with `format: 'played-run'`.

### Format detection (CLI and MCP)

Both the CLI and MCP server use the same two-step check before calling an adapter:

```typescript
function detectFormat(parsed: unknown): 'played-run' | 'machine-json' | 'unknown' {
  if (parsed && typeof parsed === 'object' &&
      (parsed as Record<string,unknown>).format === 'cryptcraft.played-run' &&
      (parsed as Record<string,unknown>).version === 1) {
    return 'played-run';
  }
  try { deserializeSpec(JSON.stringify(parsed)); return 'machine-json'; }
  catch { return 'unknown'; }
}
```

### Exit-code semantics

The exit code has different meanings depending on the artefact format, because Machine_JSON asks "is this spec safe?" while Played_Run asks "can this room be escaped?".

| Code | Machine_JSON meaning | Played_Run meaning |
|---|---|---|
| `0` | Complete search, `isSound === true`, no counterexample | `shortestGoalTrace` is non-null (a path to a goal node was found) |
| `1` | Counterexample found (complete or partial search) | BFS completed fully, `shortestGoalTrace` is null (proven softlock) |
| `2` | Search truncated, no counterexample found within budget | BFS truncated, `shortestGoalTrace` is null (inconclusive) |
| `3` | Input rejected — no verdict produced | Input rejected — no verdict produced |

### Headline mapping

```
Machine_JSON exitCode 0  → **VERIFIED**
Machine_JSON exitCode 1  → **COUNTEREXAMPLE FOUND**
Machine_JSON exitCode 2  → **SEARCH NOT FINISHED**
Played_Run   exitCode 0  → **ESCAPE PROVEN**
Played_Run   exitCode 1  → **SOFTLOCK**
Played_Run   exitCode 2  → **SEARCH NOT FINISHED**
(any exitCode 3          → no headline)
```

### Verdict sentence rules

The formatter derives one verdict sentence per `VerificationReport` following the allowed forms from the verdict-honesty steering document. The key rule: when `getVerificationCoverage` returns `'partial'` or `'invalid'`, the words _verified_, _safe_, _sound_, _impossible_, and _unreachable_ are forbidden.

| Coverage | isSound | deadlocks | violations | Sentence |
|---|---|---|---|---|
| `complete` | true | 0 | 0 | "No counterexample exists: complete search to depth N found no violations or deadlocks." |
| `complete` | false | >0 | 0 | "Deadlock exists: complete search to depth N found a deadlock." |
| `complete` | false | 0 | >0 | "Invariant violated: complete search to depth N found a violation." |
| `complete` | false | >0 | >0 | "Counterexamples exist: complete search to depth N found violations and deadlocks." |
| `partial` | — | 0 | 0 | "No counterexample found within depth N; states beyond the budget were not checked." |
| `partial` | — | >0 | 0 | "Deadlock found at depth ≤ N; states beyond the budget were not checked." |
| `partial` | — | 0 | >0 | "Invariant violation found at depth ≤ N; states beyond the budget were not checked." |
| `partial` | — | >0 | >0 | "Counterexamples found at depth ≤ N; states beyond the budget were not checked." |
| `invalid` | — | — | — | "Verification did not run: \<reason\>." |

A witness is printed on its own line under the sentence, as the ordered `lastEvent` values of the `CausalTrace`'s `frames`. If `frames` is empty the line is omitted.

When `exploredStates === 1` and `invariantViolations.length > 0` (initial state already violates an invariant), the formatter emits one additional sentence describing the violation before the coverage verdict sentence. `exitCode` is `1` in this case regardless of coverage.

Names and labels go through `markdownEscape`; events, variables and expressions go in code spans. Both collapse line breaks, so text from a file cannot add structure to the verdict.

Every verdict Markdown for `exitCode` 0–2 ends with:

```markdown
## Check it yourself
\`\`\`
node scripts/verdict.mjs <file> --depth N
\`\`\`
```

For Played_Run artefacts, before the `## Check it yourself` section, the formatter emits a `## Ways to lose` section listing every trap (hazard node traces) and broken invariant the BFS found, each entry showing the finding kind and its witness event sequence. If the BFS found no traps or broken invariants, the section reads: "No traps or invariant violations found." This section is always present in Played_Run output for `exitCode` 0–2; it is absent for `exitCode: 3` (since no BFS ran). The findings in this section do not change the `exitCode`; they are design information about the room.

### CLI (`scripts/verdict.mjs`)

Accepts: `<file> [--depth 0|2|8|32|64] [--out <path>]`

- Reads file; rejects (`exitCode 3`, stderr) if >5 MB or not valid JSON.
- Detects format; calls the appropriate adapter, passing `path.basename(argv[0])` as `fileName`.
- Writes Markdown to stdout (or `--out` file) on exit codes 0–2; writes nothing to stdout on exit code 3.
- Rejection reasons go to stderr only.
- Invalid `--depth` values or missing file argument print a usage message and exit with code 3.

### MCP tool `summarize_evidence`

Added to `mcp-server/src/index.ts` as a fifth entry in `TOOLS`. Input schema: `{ evidenceJson: string }`.

- Rejects before `JSON.parse` if `evidenceJson.length > 5_242_880`; returns `isError: true`.
- Detects format; calls adapter; calls formatter.
- Returns `{ content: [{ type: 'text', text: markdown }], isError: exitCode === 3 }`.

### UI additions

**ExportModal** (`app-1-wraithtrace/src/components/ExportModal.tsx`): a "Verdict" tab, first in the row and open by default. It passes `serializeSpec(spec)`, the current depth and the Machine JSON download name to `buildMachineJsonFacts`, so the text is byte for byte what the CLI prints for the downloaded file. The tab carries a "pass", "fail" or "not finished" label. Copy and Download work as on the other tabs; the download name ends in `.verdict.md`.

**LevelStudio** (`app-2-cryptcraft/src/components/LevelStudio.tsx`): a "Copy Verdict" button next to "Download Run". `App.tsx` builds the run file once; the download writes those bytes and the verdict is made from them with `buildPlayedRunFacts` and `formatVerdict`. The button carries an "escape proven", "softlock" or "not finished" label. Status text below it confirms the copy, or points to the CLI when the browser blocks the clipboard.

Both use the shared `cb-` components. CryptCraft adds one layout rule that puts the two buttons side by side.

## Data Models

No new persistent data models. The verdict types in `skeleton/src/types.ts` are transient (constructed per call, not stored).

The `format: 'cryptcraft.played-run'` / `version: 1` Played_Run shape is already defined in `run-evidence.ts` and is not changed.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Output contract

*For any* `VerdictFacts` passed to the formatter, the returned `VerdictResult` has `exitCode` in `{0, 1, 2, 3}` and `markdown` is a non-empty string.

**Validates: Requirements 1.2**

### Property 2: Verdict-honesty — forbidden words

*For all* randomly generated specs and depths drawn from `VERIFICATION_DEPTH_CHOICES`, when the formatter produces a `VerdictResult` and `getVerificationCoverage` on the BFS report returns `'partial'` or `'invalid'`, the `markdown` field does not contain the words _verified_, _safe_, _sound_, _impossible_, or _unreachable_ (case-insensitive).

**Validates: Requirements 2.10, 9.1**

### Property 3: Verdict sentence form

*For all* randomly generated `VerificationReport` values, the verdict sentence in `markdown` matches exactly the allowed form for the report's coverage and counterexample combination, as specified in the sentence table above.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8**

### Property 4: Witness event sequence

*For every* `CausalTrace` in `report.invariantViolations` and `report.deadlockTraces` returned by `verifyMachine` on a randomly generated spec, the formatter's `markdown` output contains the `lastEvent` values of that trace's frames as a contiguous subsequence in order.

**Validates: Requirements 2.11, 9.2**

### Property 5: Monotonicity

*For all* randomly generated Machine_JSON specs where `verifyMachine` at depth D produces a BFS report with at least one witness (i.e. `invariantViolations.length > 0` or `deadlockTraces.length > 0`), calling the formatter at any depth D′ drawn from `VERIFICATION_DEPTH_CHOICES` where D′ > D does not return `exitCode: 0`. A witness at D proves a real violation exists; a deeper search will also find it, so a clean `exitCode: 0` is impossible. (Note: `isSound === false` alone is not sufficient — a truncated search can be unsound without finding a witness, and a wider search may legitimately complete and pass.)

**Validates: Requirements 9.3**

### Property 6: Mutated-frame rejection

*For any* Played_Run where any single `ExecutionSnapshot` frame has at least one field mutated to a different value, the formatter returns `exitCode: 3`.

**Validates: Requirements 9.4**

### Property 7: Goal reachability exit semantics

*For all* randomly generated Played_Run artefacts where `shortestGoalTrace` is non-null in the live BFS report, the formatter returns `exitCode: 0` and the headline **ESCAPE PROVEN**; and for all such artefacts where `shortestGoalTrace` is null and `truncated === false`, the formatter returns `exitCode: 1` and the headline **SOFTLOCK**.

**Validates: Requirements 4.4, 4.5, 9.5**

## Error Handling

| Scenario | Adapter action | Formatter output |
|---|---|---|
| Input >5 MB | CLI/MCP reject before parse | stderr / `isError: true`, no Markdown |
| Not valid JSON | Adapter returns a `rejection` | `exitCode: 3`, Markdown names reason |
| `deserializeSpec` fails | Adapter returns a `rejection` | `exitCode: 3`, Markdown names reason |
| Preset `id` matches but `readMachineJson` throws | WraithTrace_Adapter propagates exact error message | `exitCode: 3`, no BFS |
| `replayPlayedHistory` returns null | CryptCraft_Adapter returns a `rejection` | `exitCode: 3`, "one or more frames do not match" |
| Unknown format (neither shape) | Adapter returns a `rejection` | `exitCode: 3`, "unrecognised format" message |
| Initial state violates invariant | Adapter runs normally; formatter detects `exploredStates===1 && violations>0` | Extra sentence before verdict, `exitCode: 1` |
| Traps/violations/deadlocks in Played_Run BFS | Formatter lists each in `## Ways to lose` section with witness events | Does not change `exitCode` |

The formatter never throws. The adapters may throw only on internal logic errors (not on bad input); callers must catch.

## Testing Strategy

**Test file**: `skeleton/tests/verdict.pbt.test.ts`

**Libraries**: `fast-check ^3.23.2`, `vitest 2` — no new package.json entries.

**Approach**: Each correctness property maps to exactly one property-based test using the generators already established in `core.pbt.test.ts` (`makeRandomSpecArb`). The adapters are called directly in tests (no mocking needed — they are pure over their inputs once filesystem I/O is bypassed by passing raw strings).

**Property tests** (minimum 100 iterations each, tagged with the design property):

| Test | Design property | fast-check generator |
|---|---|---|
| Output contract | Property 1 | `makeRandomSpecArb()` → build `VerdictFacts` from `verifyMachine` output |
| Honesty / forbidden words | Property 2 | `makeRandomSpecArb()` × `fc.constantFrom(...VERIFICATION_DEPTH_CHOICES)` |
| Verdict sentence form | Property 3 | Synthesised `VerificationReport` with arbitrary coverage/counterexample counts |
| Witness event sequence | Property 4 | `makeRandomSpecArb()` — inspect all traces in report |
| Monotonicity | Property 5 | `makeRandomSpecArb()` × two depth picks where D′ > D; filter to specs where BFS at D finds a witness |
| Mutated-frame rejection | Property 6 | Build valid Played_Run, pick a random frame, mutate one random field |
| Goal reachability semantics | Property 7 | `makeRandomSpecArb()` filtered to specs with/without goal traces |

**Unit tests** (example-based, in the same file):

- **Cross-consumer consistency**: given the same Machine_JSON string, `buildMachineJsonFacts` (WraithTrace adapter), the CLI code-path, and the MCP `summarize_evidence` code-path all return an identical `markdown` string; this confirms the ExportModal, CLI, and MCP are interchangeable for the same input.
- Machine_JSON with preset match produces two BFS sections.
- Machine_JSON with no preset match produces only one BFS section.
- Played_Run with failed replay returns `exitCode: 3`.
- Initial-state violation emits violation sentence before coverage verdict.
- Played_Run with BFS-found traps and invariant violations lists all findings in a `## Ways to lose` section with witness event sequences; a Played_Run BFS with no such findings produces "No traps or invariant violations found." in that section.
- `markdownEscape` correctly escapes all six special characters.
- `## Check it yourself` section present for `exitCode` 0–2, absent for `exitCode: 3`.
- Guard_Diff listing when shipped differs from exported.
- Unknown format returns the specified rejection message.

## Changes after the first implementation

Tasks 1 and 2 were built once from the original design. Reading that code turned up problems in the design itself, so the design changed first and the code second.

| What was wrong | What changed |
|---|---|
| Each section had to print `isSound`, but a partial result may not contain the word "sound". | Sections say how many states were explored and whether the search finished. |
| Only guards and effects were compared. Loosening `charges <= 1` to `charges <= 99` would have read as a fix. | `ruleDiff`, and a fixed sentence that refuses the comparison. |
| The first formatter only said "the edit removed the failure" when nothing had been edited. | The outcome is written only when something was edited and the shipped scenario fails. |
| Escaping was specified for six characters and left line breaks alone, so a machine named `x\n\n**VERIFIED**` could write its own headline. | One line per name, ten characters, code spans for events, and Property 8. |
| The first WraithTrace adapter compared the edited machine with the importer's copy of itself, so nothing ever counted as changed. | It compares with the shipped scenario, and the test checks the sentence a reader sees. |
| The CLI and the MCP tool each had their own format detection and error text. | `verdictForFile` in `mcp-server/src/evidence.ts`. |
| Each adapter validated files its own way, and an entry of `null` crashed both. | `parseUntrustedSpec` in the skeleton checks structure, references and every rule. The MCP tools use it too. |
| `VerdictFacts` had nine nullable fields that could contradict each other. | A union with one shape per case. |

### Property 8: Text from a file cannot forge a verdict

*For any* machine whose names, events and file name are built from Markdown control sequences, the output has the same headline, section headings and code blocks as the same machine with plain names, and the command line holds one plain file name.

**Validates: Requirements 1.9, 2.14, 10.5**
