---
inclusion: always
---

# Product

CryptBone is a Kiroween 2026 submission (Skeleton Crew category). It has three distinct parts that share one kernel.

**skeleton/** (`@cryptbone/core`) — zero-dependency TypeScript kernel, seven source files. Provides the state-machine types, expression DSL, BFS model checker, verdict formatter, exporters, and the edge layout both maps draw with. No runtime dependencies.

**app-1-wraithtrace/** — React + Vite app. Loads five protocol/workflow preset machines (Idempotent Checkout Retry, OAuth PKCE Token Refresh, Distributed Lock Lease, Webhook Retry & Backpressure, Verified Connection Lifecycle). Users step through counterexample traces, edit guards/effects/invariants live, import/export Machine JSON, and export a verdict, a Vitest + fast-check suite, or an EARS draft.

**app-2-cryptcraft/** — React + Vite app. Runs the same `stepMachine` and `verifyMachine` calls as a playable haunted escape-room with five rooms. Persists per-level campaign progress in `localStorage`. Exposes a Softlock Oracle (live `verifyMachine`) and exports a played-run evidence JSON (`cryptcraft.played-run` v1 format, defined in `run-evidence.ts`).

**mcp-server/** (`@cryptbone/mcp`) — stdio JSON-RPC 2.0 server. Exposes five tools: `verify_machine`, `replay_trace`, `export_pbt_suite`, `export_kiro_spec`, `summarize_evidence`. Calls the skeleton directly; no HTTP layer.

**portal/** — unified static build launcher (`portal/build.mjs`) and preview server (`portal/preview.mjs`) that serves both apps under one origin.
