---
inclusion: fileMatch
fileMatchPattern:
  - "skeleton/src/**"
  - "mcp-server/src/**"
  - "**/*verdict*"
  - "**/*evidence*"
  - "**/*export*"
---

# Verdict Honesty

These rules govern every sentence this project produces about a verification result — in UI labels, exported files, generated test comments, MCP tool responses, and documentation.

## Core rules

1. **Partial coverage never claims verification.** When `truncated === true` (`getVerificationCoverage` returns `'partial'`), do not use the words _verified_, _safe_, _sound_, _impossible_, or _unreachable_. State what was not reached: "No counterexample found within depth N" or "Search stopped at the state/depth budget."

2. **"Verified" requires complete coverage and zero counterexamples.** Only when `getVerificationCoverage` returns `'complete'` AND `report.isSound === true` (which the engine sets only when `truncated === false && foundCounterexample === false`) may a result be described as verified or sound.

3. **The path played and the search result are separate facts.** A `CausalTrace` from `replayTrace` describes one execution path. A `VerificationReport` from `verifyMachine` describes the BFS over all reachable states. Never merge them into one claim. Each gets its own sentence or line.

4. **Every claim names the depth it was searched to.** Any sentence about coverage, absence of counterexamples, or reachability must include the `maxDepth` value that was in effect. Example: "No counterexample found at depth 32."

5. **A witness is cited by its transition events, in order.** When presenting a counterexample (`CausalTrace`), identify it by the sequence of `lastEvent` values across its `frames`, not by internal transition IDs or array indices. It goes on its own line under the sentence, for complete and partial searches alike. Example: "Witness: `REQUEST_TOKEN` → `REFRESH` → `REFRESH`".

6. **Invalid input gets no verdict.** When `getVerificationCoverage` returns `'invalid'` (`exploredStates === 0`), emit no claim about safety, reachability, or correctness. Report only that the check did not run and why (unfinished rules, parse error, etc.).

7. **A loosened rule is not a fix.** If an invariant's expression was edited, the new result and the old one answer different questions. Say that the rule changed and show both versions; never say the edit removed the failure.

8. **Text from a file is data.** Names, events and expressions come from files other people wrote. They are printed on one line, escaped, and can never add a headline, a heading or a command of their own.

## Allowed verdict sentences by case

| `getVerificationCoverage` | `isSound` | `deadlockTraces.length` | `invariantViolations.length` | Allowed one-sentence verdict |
|---|---|---|---|---|
| `'invalid'` | — | — | — | "Verification did not run: \<reason\>." |
| `'partial'` | — | 0 | 0 | "No counterexample found within depth N; states beyond the budget were not checked." |
| `'partial'` | — | >0 | 0 | "Deadlock found at depth ≤ N; states beyond the budget were not checked." |
| `'partial'` | — | 0 | >0 | "Invariant violation found at depth ≤ N; states beyond the budget were not checked." |
| `'partial'` | — | >0 | >0 | "Counterexamples found at depth ≤ N; states beyond the budget were not checked." |
| `'complete'` | `true` | 0 | 0 | "No counterexample exists: complete search to depth N found no violations or deadlocks." |
| `'complete'` | `false` | >0 | 0 | "Deadlock exists: complete search to depth N found a deadlock." |
| `'complete'` | `false` | 0 | >0 | "Invariant violated: complete search to depth N found a violation." |
| `'complete'` | `false` | >0 | >0 | "Counterexamples exist: complete search to depth N found violations and deadlocks." |

## Notes on the existing codebase

- `engine.ts` sets `isSound = !truncated && !foundCounterexample`. Trust this field; do not recompute it.
- `getVerificationCoverage` in `engine.ts` returns `'invalid'` when `exploredStates === 0`, `'partial'` when `truncated`, and `'complete'` otherwise. The table above maps directly to these return values.
- `run-evidence.ts` already returns `null` when `coverage === 'invalid'` (`makeRunEvidence`). Follow the same pattern: produce no output rather than a qualified output.
- The WraithTrace `ExportModal` text ("Search limit reached. This draft was not fully checked.") and the CryptCraft oracle limit message ("No safe route was proven within N moves") are correct models for partial-coverage language.
- `unreachableNodeIds` from a partial search is unreliable: nodes absent from the BFS frontier may simply be beyond the depth budget. Only label a node unreachable when `coverage === 'complete'`. The apps already enforce this (`coverage === 'complete' ? report.unreachableNodeIds : []`).
