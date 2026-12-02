---
inclusion: always
---

# Structure

```
cryptbone/
├── skeleton/               # @cryptbone/core — shared kernel
│   ├── src/
│   │   ├── types.ts        # All shared types: StateMachineSpec, VerificationReport, CausalTrace, etc.
│   │   ├── expr.ts         # Recursive-descent expression parser and applyEffects
│   │   ├── engine.ts       # verifyMachine, stepMachine, replayTrace, getVerificationCoverage, parseUntrustedSpec
│   │   ├── exporters.ts    # generateFastCheckSuite, generateKiroSpecMarkdown
│   │   ├── graph.ts        # edgeShape, shared by both maps
│   │   ├── verdict.ts      # formatVerdict, diffSpecs, detectFormat (no I/O)
│   │   └── index.ts        # Re-exports everything
│   └── tests/
│       ├── core.pbt.test.ts
│       ├── verdict.pbt.test.ts
│       └── ears-draft.test.ts
├── app-1-wraithtrace/      # @cryptbone/app-wraithtrace
│   ├── src/
│   │   ├── App.tsx         # Main state: spec, traceSelection, position, maxDepth
│   │   ├── presets.ts      # Five built-in workflow machines
│   │   ├── replay_checkpoint.ts  # Trace position bookmark to localStorage
│   │   ├── machine_import.ts     # JSON import with legacy BOM support
│   │   ├── verdict-adapter.ts    # Machine JSON → VerdictFacts
│   │   └── components/     # GraphCanvas, InspectorPanel, ExportModal, MachineImportDialog
│   └── tests/
├── app-2-cryptcraft/       # @cryptbone/app-cryptcraft
│   ├── src/
│   │   ├── App.tsx         # Main state: levelIdx, spec, history, maxDepth
│   │   ├── levels.ts       # Built-in level definitions (StateMachineSpec + parMoves + softlockShowcase)
│   │   ├── run-checkpoint.ts     # Campaign progress persistence to localStorage
│   │   ├── run-evidence.ts       # makeRunEvidence → cryptcraft.played-run JSON
│   │   ├── verdict-adapter.ts    # played-run JSON → VerdictFacts
│   │   ├── current-oracle.ts     # getCurrentOracleHint (shortest-path hint from verifyMachine)
│   │   └── components/     # CryptBoard, LevelStudio
│   └── tests/
├── mcp-server/             # @cryptbone/mcp — stdio JSON-RPC 2.0
│   └── src/
│       ├── index.ts        # verify_machine, replay_trace, export_pbt_suite, export_kiro_spec, summarize_evidence
│       └── evidence.ts     # verdictForFile, shared with scripts/verdict.mjs
├── portal/                 # Unified build and preview
│   ├── build.mjs
│   └── preview.mjs
├── scripts/
│   ├── hygiene-check.mjs
│   ├── hooks/              # What the .kiro/hooks run
│   ├── mcp-smoke.mjs       # Starts the MCP server from .kiro/settings/mcp.json and compares it with the kernel
│   ├── verdict.mjs         # Exported file → Markdown verdict and exit code
│   └── verify-first-machine.mjs
├── skeleton/ui/            # Shared CSS tokens, themes, Cinzel font (OFL 1.1)
├── package.json            # Workspace root; no production deps
├── vitest.config.ts
└── tsconfig.base.json
```

Both apps import `@cryptbone/core` from `../../skeleton/src/index.ts` via path alias. The mcp-server also imports directly from that path. No app or server adds runtime npm dependencies beyond React.
