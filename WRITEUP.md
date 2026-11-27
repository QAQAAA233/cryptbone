# CryptBone — Kiroween 2026 Project Write-Up & Kiro Usage

> **Document Status (2026-11-28)**: Core implementation (`skeleton/`, `app-1-specterflow/`, `app-2-cryptcraft/`, `mcp-server/`, `portal/`) and verified interactive browser flows (replay checkpoint resume, Machine JSON import/export, CryptCraft cross-restart multi-chapter persistence, inline softlock undo recovery, and played-run evidence download) are complete and verified locally. The **Kiro Development Phase** (`.kiro/` specs, steering, hooks, custom agents, MCP sessions, and Phase 2 feature builds) has not yet executed because `kiro-cli` awaits owner authentication (`kiro-cli login`), after which the `[PENDING]` sections below will be populated strictly from recorded Kiro session logs and git commits.

## Inspiration & Problem

Most software bugs that survive unit tests—like double-charging on a payment retry, split-brain distributed lock leases, or an escape-room key accidentally placed behind its own locked door—are **state-space bugs**. Both backend protocol engineers and indie game level designers face the same underlying question: *Can a valid sequence of actions reach a forbidden state or get permanently trapped?*

For **Skeleton Crew**, we built a foundation lean enough to read quickly (`@cryptbone/core`, zero runtime dependencies) powering two distinct interactive applications in independent repository directories:
1. **SpecterFlow** (`app-1-specterflow/`): an engineering workflow & protocol verifier that catches minimal counterexamples, replays variable diffs step-by-step, persists built-in replay positions across browser reloads, allows live guard/effect editing, exports/imports Machine JSON (with UTF-16/UTF-8 BOM handling and unchanged-model deduplication), and exports runnable `fast-check` PBT suites and EARS-format spec drafts.
2. **CryptCraft** (`app-2-cryptcraft/`): a playable haunted escape-room puzzle game with a live **Softlock Oracle** that proves level winnability, flags impossible traps in real time, provides inline softlock undo recovery, persists built-in campaign progress safely across browser close/reopen using deterministic replay checkpoints, and exports played-run JSON evidence.

## How We Built It with Kiro

> **[PENDING — TO BE COMPLETED AFTER KIRO LOGIN & PHASE 2 DEVELOPMENT]**  
> Do not submit this draft until Kiro CLI / IDE has executed the Phase 2 `spec -> tasks -> implement` feature waves and the sections below are populated from real `.kiro/` artifacts, hook logs, MCP calls, and git commits:
> - **1. Kiro CLI / IDE & Spec-Driven Development**: `[PENDING: record actual requirements.md -> design.md -> tasks.md -> implement execution metrics and comparison vs vibe coding]`
> - **2. Steering Docs (`.kiro/steering/`)**: `[PENDING: record which steering rules were loaded and how they shaped Kiro's Phase 2 implementation]`
> - **3. Custom Agents (`.kiro/agents/`)**: `[PENDING: record actual exorcist-reviewer / spec agent invocations and findings]`
> - **4. Agent Hooks (`.kiro/hooks/`)**: `[PENDING: record real PostFileSave / Stop hook runs and caught regressions]`
> - **5. MCP (`mcp-server/` + `.kiro/settings/mcp.json`)**: `[PENDING: record actual verify_machine / export_pbt_suite tool calls inside Kiro]`
> - **6. Property-Based Testing (PBT) in Kiro**: `[PENDING: summarize both internal skeleton/tests/core.pbt.test.ts and Kiro-generated Phase 2 PBT tests]`
> - **7. Kiro Powers (if used)**: `[PENDING: record any Kiro Powers installed/used, or state N/A]`

## Current Verified Engineering Foundation (Pre-Kiro Phase 1)

- **Zero-`eval` Expression DSL (`skeleton/src/expr.ts`)**: Pure recursive-descent tokenizer, parser, and evaluator for guards, invariants, and effects with immutable `VarMap` updates.
- **Bounded BFS Model Checker & Coverage Honesty (`skeleton/src/engine.ts`)**: Canonical state hashing and bounded BFS exploration returning `deadlockTraces`, `invariantViolations`, `shortestGoalTrace`, and explicit search coverage (`complete`, `partial`, `invalid`) so truncated searches are never misreported as sound.
- **Internal PBT (`skeleton/tests/core.pbt.test.ts`)**: `fast-check` properties verifying expression purity/non-mutation, exact counterexample replay equivalence, JSON serialization round-trip soundness, and BFS shortest-goal optimality.
- **Browser Continuity Without State Fabrication (`replay_checkpoint.ts` & `run-checkpoint.ts`)**: Stores only canonical transition IDs for shipped specs and deterministically re-executes `verifyMachine` / `stepMachine` on reload, rejecting forged or stale cross-tab checkpoints.
- **Stdio MCP Server (`mcp-server/src/index.ts`)**: JSON-RPC 2.0 server exposing `verify_machine`, `replay_trace`, `export_pbt_suite`, and `export_kiro_spec`, verified via `scripts/kiro-workspace-review.mjs --check`.
