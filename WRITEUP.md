# CryptBone — Kiroween 2026 Project Write-Up & Kiro Usage

## Inspiration & Problem

Most software bugs that survive unit tests—like double-charging on a payment retry, split-brain distributed lock leases, or an escape-room key accidentally placed behind its own locked door—are **state-space bugs**. Both backend protocol engineers and indie game level designers face the same underlying question: *Can a valid sequence of actions reach a forbidden state or get permanently trapped?*

For **Skeleton Crew**, we wanted a foundation lean enough to read in ten minutes (`@cryptbone/core`, zero runtime dependencies) yet expressive enough to power two genuinely different interactive products:
1. **SpecterFlow** (`app-1-specterflow/`): an engineering workflow & protocol "poltergeist exorcist" that catches minimal counterexamples, replays variable diffs, and exports runnable `fast-check` PBT suites and Kiro EARS specs.
2. **CryptCraft** (`app-2-cryptcraft/`): a playable haunted escape-room puzzle game with a live **Softlock Oracle** that mathematically proves whether a level is winnable before players ever touch it.

## How We Built It with Kiro

### 1. Kiro CLI vs. IDE & Spec-Driven Development
We organized the entire monorepo around Kiro's unified `.kiro/` convention (`steering/`, `specs/`, `hooks/`, `agents/`, and `settings/mcp.json`). Instead of ad-hoc vibe coding, we structured requirements in **EARS notation** (`WHEN ... THE SYSTEM SHALL ...`), mapped them to five concrete domain objects (`StateMachineSpec`, `ExecutionSnapshot`, `CausalTrace`, `VerificationReport`, and our zero-`eval` AST evaluator), and tracked implementation waves in `tasks.md`.

### 2. Steering Docs
Our `.kiro/steering/` files (`product.md`, `tech.md`, `structure.md`) enforced three non-negotiable guardrails across every session:
- Never use `eval()` or `new Function()` for user-editable guards/invariants—every expression goes through a pure recursive-descent parser.
- Keep `skeleton/` completely free of UI or Node-only dependencies so it runs identically in browsers, Vitest, and the stdio MCP server.
- Maintain strict separation between `app-1-specterflow/` and `app-2-cryptcraft/` while sharing the exact same verification kernel.

### 3. Property-Based Testing (PBT)
PBT isn't just a test layer in CryptBone—it is part of the product itself.
- **Internal PBT (`skeleton/tests/core.pbt.test.ts`)**: Uses `fast-check` to generate arbitrary safe boolean/arithmetic expressions and random guarded state graphs, proving replay soundness (`verifyMachine` counterexamples always reproduce identically in `replayTrace`), serialization round-trip equivalence, and BFS shortest-path optimality.
- **User-Facing PBT Export**: SpecterFlow exports a ready-to-run Vitest + `fast-check` test file for any verified state machine in one click.

### 4. Custom Agents, Hooks & MCP
- **Custom Agent (`exorcist-reviewer`)**: Configured in `.kiro/agents/` to audit new presets, guards, and invariants while blocking unsafe JS patterns.
- **Hooks (`.kiro/hooks/`)**: Automated test/hygiene verification on edits to `skeleton/src/**` so kernel invariants cannot regress silently.
- **MCP Server (`mcp-server/`)**: Wraps `@cryptbone/core` over stdio JSON-RPC (`verify_machine`, `replay_trace`, `export_pbt_suite`, `export_kiro_spec`), allowing Kiro CLI to formally verify state models directly from the terminal.

## Challenges & What We Learned

Designing a safe expression DSL that handles arithmetic, comparisons, boolean logic, and multi-statement effects without `eval()`—while keeping canonical state hashing deterministic across arbitrary variable insertion orders—took careful engineering. Combining BFS model checking with `fast-check` PBT immediately surfaced edge cases like division-by-zero behavior and cyclic self-loops, giving us confidence that both SpecterFlow and CryptCraft rest on rock-solid ground.
