# CryptBone — One Skeleton, Two Ways to Escape a Bad State

- **Category**: `Skeleton Crew`
- **License**: `MIT` ([`LICENSE`](./LICENSE) at repository root)
- **Submission Period & Pre-existing Work**: First commit `2026-11-22` (entirely built during the Kiroween 2026 submission period). Pre-existing work disclosed: **None**.

## Inspiration & Problem

A payment retry that charges a customer twice. A game level where the only key is locked behind its own door. Both are **state-space bugs**: unit tests check the happy path, so they never see them. CryptBone catches them by exploring reachable states up to a bound, and reporting when the search is partial.

We leaned into the theme: bugs are "ghosts" haunting a state space, the Softlock Oracle "purifies" cursed guards, and every level is a haunted room.

## Two Independent Applications on One Skeleton

Both applications live in separate top-level directories and share `@cryptbone/core` (`skeleton/`):

1. **SpecterFlow** (`app-1-specterflow/`) — a protocol verifier for engineers and students. It finds the shortest counterexample, replays it step by step with reload-safe checkpoints, lets you edit a guard and re-verify immediately, imports/exports portable Machine JSON, and exports a runnable `Vitest` + `fast-check` property-based test suite and an EARS spec draft.
2. **CryptCraft** (`app-2-cryptcraft/`) — a playable haunted escape-room game and live level-rule studio running on the exact same `stepMachine` loop. Its Live Softlock Oracle runs `verifyMachine` on every rule edit to prove winnability or expose traps, provides inline `Undo Last Move` softlock recovery, persists multi-chapter runs across browser restarts via verified transition replay, and exports played-run JSON evidence.

### Build Your Own App on the Skeleton

Define a `StateMachineSpec` (nodes, guarded transitions, effects, and safety invariants), import `verifyMachine` and `stepMachine` from `@cryptbone/core` (`skeleton/src/`: 5 files, 798 LOC, zero runtime dependencies), and render the resulting graph, sandbox, or traces. SpecterFlow builds on `@cryptbone/core` in 9 source files (1,870 LOC), and CryptCraft builds on the exact same kernel in 8 source files (1,387 LOC).

## How We Built It with Kiro

> `[PENDING — TO BE POPULATED FROM REAL KIRO SESSION LOGS AFTER kiro-cli LOGIN & PHASE 2 EXECUTION]`
> - **1. Spec-Driven Development (Kiro CLI)**: `[PENDING]`
> - **2. Steering Docs (`.kiro/steering/`)**: `[PENDING]`
> - **3. Custom Agents (`.kiro/agents/`)**: `[PENDING]`
> - **4. Agent Hooks (`.kiro/hooks/`)**: `[PENDING]`
> - **5. MCP (`mcp-server/` + `.kiro/settings/mcp.json`)**: `[PENDING]`
> - **6. Property-Based Testing (PBT) in Kiro**: `[PENDING]`
> - **7. Kiro Powers / Kiro Web / Kiro Crew**: `[PENDING]`

## Engineering Foundation

- **Zero-`eval` Expression DSL (`skeleton/src/expr.ts`)**: Pure recursive-descent tokenizer, parser, and evaluator for guards, invariants, and effects with immutable `VarMap` updates.
- **Bounded BFS Model Checker & Coverage Honesty (`skeleton/src/engine.ts`)**: Canonical state hashing and bounded BFS exploration returning `deadlockTraces`, `invariantViolations`, `shortestGoalTrace`, and explicit search coverage (`complete`, `partial`, `invalid`) so truncated searches are never misreported as sound.
- **Automated Testing (`Vitest` + `fast-check`)**: 10 test suites (51 passing tests), including `skeleton/tests/core.pbt.test.ts` verifying expression purity, counterexample replay equivalence, serialization round-trip soundness, and BFS shortest-goal optimality.
- **Browser Continuity Without State Fabrication (`replay_checkpoint.ts` & `run-checkpoint.ts`)**: Stores only canonical transition IDs for shipped specs and deterministically re-executes `verifyMachine` / `stepMachine` on reload, rejecting forged or stale cross-tab checkpoints.
- **Stdio MCP Server (`mcp-server/src/index.ts`)**: JSON-RPC 2.0 server exposing `verify_machine`, `replay_trace`, `export_pbt_suite`, and `export_kiro_spec`, verified locally via `scripts/kiro-workspace-review.mjs --check`.
