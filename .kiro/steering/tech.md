---
inclusion: always
---

# Tech

**Language / runtime**: TypeScript 5.7, Node 22+ (tested on 24/26 LTS). `"type": "module"` workspace.

**Build**: Vite 6 for both apps. `portal/build.mjs` orchestrates a sequential build of both apps into `portal/dist/`. Each app has its own `vite.config.ts`.

**Tests**: Vitest 2 (`vitest run` from workspace root). Test suites:
- `skeleton/tests/core.pbt.test.ts` — fast-check PBT; covers expression purity, counterexample/replay reproducibility, serialization round-trips, BFS shortest-path optimality
- `skeleton/tests/ears-draft.test.ts`
- `app-1-wraithtrace/tests/` — `wraithtrace.test.ts`, `replay_checkpoint.test.ts`, `machine_import.test.ts`
- `app-2-cryptcraft/tests/` — `cryptcraft.test.ts`, `current-oracle.test.ts`, `run-checkpoint.test.ts`, `run-evidence.test.ts`
- `mcp-server/tests/mcp.test.ts`

**Key scripts** (root `package.json`):
- `npm test` — all suites
- `npm run typecheck` — tsc on all four packages
- `npm run build` — portal build
- `npm run preview` — serves `http://127.0.0.1:4173/`
- `npm run hygiene` — `scripts/hygiene-check.mjs`

**Expression DSL** (`skeleton/src/expr.ts`): hand-written recursive-descent parser, no `eval`. Operators: `&&`, `||`, `!`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `+`, `-`, `*`, `/`, `%`. Effects use `=`, `+=`, `-=` assignment statements separated by `;` or newline.

**BFS model checker** (`skeleton/src/engine.ts`): breadth-first, state-keyed by `nodeId + sorted VarMap`. Bounds: `maxStates` (default 2500), `maxDepth` (default 32, choices `[0,2,8,32,64]`). `isSound` is `true` only when `truncated === false && foundCounterexample === false`.

**MCP protocol version**: `2024-11-05`.

**Dependencies**: `fast-check ^3.23.2` (devDependency only), React 19, Vite 6. No runtime npm dependencies in skeleton or mcp-server.
