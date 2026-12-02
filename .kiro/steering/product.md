---
inclusion: always
---

# Product

CryptBone is a Kiroween 2026 submission (Skeleton Crew category). It has three distinct parts that share one kernel.

**skeleton/** (`@cryptbone/core`) — zero-dependency TypeScript kernel, 5 source files, ~798 LOC. Provides the state-machine types, expression DSL, BFS model checker, and exporters. No runtime dependencies.

**app-1-wraithtrace/** — React + Vite app. Loads five protocol/workflow preset machines (Idempotent Checkout, OAuth PKCE, Distributed Locks, Webhook Backpressure, Auth Token Refresh). Users step through counterexample traces, edit guards/effects/invariants live, import/export Machine JSON, and export Vitest + fast-check PBT suites and EARS spec drafts.

**app-2-cryptcraft/** — React + Vite app. Runs the same `stepMachine` and `verifyMachine` calls as a playable haunted escape-room. Persists per-level campaign progress in `localStorage`. Exposes a Softlock Oracle (live `verifyMachine`) and exports a played-run evidence JSON (`cryptcraft.played-run` v1 format, defined in `run-evidence.ts`).

**mcp-server/** (`@cryptbone/mcp`) — stdio JSON-RPC 2.0 server. Exposes four tools: `verify_machine`, `replay_trace`, `export_pbt_suite`, `export_kiro_spec`. Calls the skeleton directly; no HTTP layer.

**portal/** — unified static build launcher (`portal/build.mjs`) and preview server (`portal/preview.mjs`) that serves both apps under one origin.
