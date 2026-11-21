# CryptBone — Deterministic State-Machine & Invariant Skeleton

> **Kiroween 2026 Submission — Category: Skeleton Crew**  
> Lean, zero-dependency TypeScript kernel (`@cryptbone/core`) powering two completely distinct applications: **SpecterFlow** (protocol & workflow bug exorcist) and **CryptCraft** (haunted escape-room game & live softlock-proving level studio).

## Why CryptBone?

Distributed workflows and interactive games fail from the exact same root cause: **unreachable goals, deadlocks, and invariant-breaking state transitions** hiding behind optimistic happy-path tests.

CryptBone extracts that verification problem into one lean (< 600 LOC), pure TypeScript skeleton (`skeleton/`):
- **Zero-`eval` Deterministic Expression DSL** (`expr.ts`) for guards, effects, and safety invariants
- **BFS Model Checker & Counterexample Tracer** (`engine.ts`) exploring bounded state spaces in milliseconds
- **Property-Based Testing (PBT) & Kiro EARS Spec Exporter** (`exporters.ts`)
- **Stdio MCP Server** (`mcp-server/`) exposing verification tools directly to Kiro CLI and Kiro IDE

## Repository Structure

```text
.
├── .kiro/                  # Kiro specs, steering docs, hooks, custom agents, MCP config (generated via Kiro CLI)
├── skeleton/               # @cryptbone/core — lean reusable state-machine & model-checking kernel
├── app-1-specterflow/      # Application 1: Protocol & workflow poltergeist exorcist (React + Vite)
├── app-2-cryptcraft/       # Application 2: Playable haunted escape-room & softlock-proving studio (React + Vite)
├── mcp-server/             # @cryptbone/mcp — Model Context Protocol stdio server for Kiro
├── portal/                 # Unified zero-login static build & preview launcher
└── scripts/                # Hygiene & security checks
```

## Two Distinct Applications on One Skeleton

| Application | Audience | How It Uses `@cryptbone/core` |
|---|---|---|
| **1. SpecterFlow** (`app-1-specterflow/`) | Backend / frontend engineers & CS students | Models async workflows (Idempotent Checkout, OAuth PKCE, Distributed Locks, Webhook Backpressure), catches minimal counterexamples, replays variable diffs step-by-step, patches guards live, and exports Vitest + `fast-check` PBT suites & Kiro EARS specs. |
| **2. CryptCraft** (`app-2-cryptcraft/`) | Players & indie game/puzzle designers | Runs playable haunted crypt escape rooms on the exact same `stepMachine` loop, while running `verifyMachine` live as a **Softlock Oracle** to prove level winnability and flag impossible key traps. |

## Quick Start (Zero Login, Zero API Keys)

```bash
npm install
npm test          # Runs fast-check PBT suite + SpecterFlow + CryptCraft + MCP integration tests
npm run build     # Bundles unified static portal into portal/dist/
npm run preview   # Serves http://127.0.0.1:4173/ with 1-click access to both apps
```

Or run either application standalone:

```bash
npm run dev:specterflow   # http://localhost:5173
npm run dev:cryptcraft    # http://localhost:5174
```

## Property-Based Testing (`fast-check`)

`skeleton/tests/core.pbt.test.ts` verifies universal invariants across randomized expressions, environments, and state graphs:
1. Expression evaluation purity and non-mutation
2. Exact reproducibility between `verifyMachine` counterexamples and `replayTrace`
3. Serialization round-trip verdict preservation
4. BFS `shortestGoalTrace` optimality against randomized walks

## License

MIT — see [LICENSE](./LICENSE).
