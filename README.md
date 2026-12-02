# CryptBone — Deterministic State-Machine & Invariant Skeleton

> **Kiroween 2026 Submission — Category: Skeleton Crew**  
> **License**: MIT ([LICENSE](./LICENSE))  
> Lean, zero-dependency TypeScript kernel (`@cryptbone/core`, 5 files / 798 LOC) powering two completely distinct applications: **WraithTrace** (protocol & workflow bug exorcist) and **CryptCraft** (playable haunted escape-room game & live level-rule studio).

## Why CryptBone?

Distributed workflows and interactive games fail from the exact same root cause: **unreachable goals, deadlocks, and invariant-breaking state transitions** hiding behind optimistic happy-path tests.

CryptBone extracts that verification problem into one lean, pure TypeScript skeleton (`skeleton/`):
- **Zero-`eval` Deterministic Expression DSL** (`expr.ts`) for guards, effects, and safety invariants
- **Bounded BFS Model Checker & Counterexample Tracer** (`engine.ts`) with explicit coverage tracking (`complete`, `partial`, `invalid`)
- **Property-Based Testing (PBT) & EARS Spec Exporter** (`exporters.ts`)
- **Stdio MCP Server** (`mcp-server/`) exposing verification tools over JSON-RPC 2.0

## Repository Structure

```text
.
├── skeleton/               # @cryptbone/core — lean reusable state-machine & model-checking kernel
├── app-1-wraithtrace/      # Application 1: Protocol & workflow poltergeist exorcist (React + Vite)
├── app-2-cryptcraft/       # Application 2: Playable haunted escape-room & softlock-proving studio (React + Vite)
├── mcp-server/             # @cryptbone/mcp — Model Context Protocol stdio server
├── portal/                 # Unified zero-login static build & preview launcher
└── scripts/                # Hygiene, source check, and local stdio MCP verification scripts
```

## Two Distinct Applications on One Skeleton

| Application | Audience | How It Uses `@cryptbone/core` |
|---|---|---|
| **1. WraithTrace** (`app-1-wraithtrace/`) | Backend / frontend engineers & CS students | Models async workflows (Idempotent Checkout, OAuth PKCE, Distributed Locks, Webhook Backpressure, Auth Token Refresh), catches minimal counterexamples, replays variable diffs step-by-step (with browser replay position save/resume), patches guards live, exports/imports Machine JSON (including legacy BOM files), and exports Vitest + `fast-check` PBT suites & EARS specs. |
| **2. CryptCraft** (`app-2-cryptcraft/`) | Players & indie game/puzzle designers | Runs playable haunted crypt escape rooms on the exact same `stepMachine` loop, persists built-in multi-chapter progress across browser reloads/restarts (`run-checkpoint.ts`), runs `verifyMachine` live as a **Softlock Oracle** with inline softlock undo recovery, and exports verified played-run evidence JSON. |

## Build Your Own App on the Skeleton

1. Define a `StateMachineSpec` (`nodes`, guarded `transitions`, `effects`, and `invariants`).
2. Import `verifyMachine` and `stepMachine` from `@cryptbone/core` (`skeleton/src/index.ts`, zero runtime dependencies).
3. Render the returned state graph, interactive step transitions, and BFS counterexamples (`WraithTrace` does this in 9 files / 1,870 LOC; `CryptCraft` in 8 files / 1,387 LOC).

## Quick Start (Zero Login, Zero API Keys)

Requirements: Node.js 22+ (tested on Node 24/26 LTS).

```bash
npm ci --no-audit --no-fund
npm test          # Runs fast-check PBT suite + WraithTrace + CryptCraft + MCP integration tests
npm run build     # Bundles unified static portal into portal/dist/
npm run preview   # Serves http://127.0.0.1:4173/ with 1-click access to both apps & clean-review mode
```

Or build and review each application independently in separate terminals:

```bash
npm --workspace app-1-wraithtrace run build
npm --workspace app-2-cryptcraft run build

npm --workspace app-1-wraithtrace run review  # http://127.0.0.1:5173/
npm --workspace app-2-cryptcraft run review   # http://127.0.0.1:5174/
```

For hot-reload development:

```bash
npm run dev:wraithtrace   # http://localhost:5173
npm run dev:cryptcraft    # http://localhost:5174
```

You can also run the shared-kernel smoke and local MCP stdio verification without opening a browser:

```bash
node scripts/verify-first-machine.mjs
node scripts/kiro-workspace-review.mjs --check
```

## Property-Based Testing (`fast-check`)

`skeleton/tests/core.pbt.test.ts` verifies universal invariants across randomized expressions, environments, and state graphs:
1. Expression evaluation purity and non-mutation
2. Exact reproducibility between `verifyMachine` counterexamples and `replayTrace`
3. Serialization round-trip verdict preservation
4. BFS `shortestGoalTrace` optimality against randomized walks

Additional suites cover `ears-draft.test.ts`, `replay_checkpoint.test.ts`, `machine_import.test.ts`, `current-oracle.test.ts`, `run-checkpoint.test.ts` (including cross-tab concurrency conflict protection), `run-evidence.test.ts`, and `mcp.test.ts`.

## License

The project source is MIT-licensed. See [LICENSE](./LICENSE). The bundled Cinzel font is distributed under the [SIL Open Font License 1.1](./skeleton/ui/fonts/OFL-Cinzel.txt).
