# CryptBone

A payment that charges twice after a retry. A key locked behind its own door. Both are the same kind of bug: every single step is reasonable, and one order of steps is not. Nobody wrote a test for that order, because nobody thought of it.

CryptBone is a small TypeScript skeleton that tries every order. You describe the thing as states, doors between them and rules that must hold. It walks everything that can happen, and if a rule can break or someone can get stuck, it hands you the shortest way there.

Two apps are built on it, for two very different people.

| | For | What it does |
|---|---|---|
| **WraithTrace** (`app-1-wraithtrace/`) | people who ship workflows | Load a payment, a login or a lock. See the shortest run that breaks your rule, play it back step by step, change a guard, and check again. |
| **CryptCraft** (`app-2-cryptcraft/`) | players and level designers | Escape five haunted rooms. Open the level editor, rewrite a door, and an oracle says at once whether anyone can still get out. |

**Try it:** <https://cryptbone-kiroween-2026.pages.dev/>. No account, and nothing leaves your browser. The front page has a three-step walkthrough for each app.

**Watch:** <https://www.youtube.com/watch?v=0GVtX3pfJYo>. Two minutes, both apps and the Kiro sessions.

| WraithTrace: three steps, two charges | CryptCraft: one door rewritten, out in two moves |
|---|---|
| [![WraithTrace replaying the double charge](docs/wraithtrace.webp)](https://cryptbone-kiroween-2026.pages.dev/wraithtrace/) | [![CryptCraft after the escape](docs/cryptcraft.webp)](https://cryptbone-kiroween-2026.pages.dev/cryptcraft/) |

Kiroween 2026, Skeleton Crew.

## Run it

Node 24 or newer.

```bash
npm ci
npm test            # 108 tests, including property tests over random machines
npm run build       # both apps and the front page into portal/dist/
npm run preview     # http://127.0.0.1:4173/
```

Or work on one app at a time with `npm run dev:wraithtrace` and `npm run dev:cryptcraft`.

## The verdict

Both apps can export what they found. The export has a short Markdown summary you can paste into a pull request:

```text
**VERIFIED**

Idempotent Checkout Retry

### This machine

No counterexample exists: complete search to depth 32 found no violations or deadlocks.

- 13 states explored, search finished

### Shipped scenario

Invariant violated: complete search to depth 32 found a violation.

- 5 states explored, search finished
- Broken rule: At-Most-Once Charge
- Witness: `SUBMIT_PAYMENT` → `HTTP_504` → `RETRY_PAYMENT`
- Last step: `charges` 1 → 2

### What changed

The edit removed the failure found in the shipped scenario.

- `RETRY_PAYMENT` guard: `retries <= 2` → `retries <= 2 && idempotencyKey`
- `RETRY_PAYMENT` effects: `charges += 1` → `retries += 0`
```

The person who receives the file can get the same text, byte for byte, without opening the app:

```bash
node scripts/verdict.mjs idempotent-checkout.json
```

The exit code is for your build: `0` passed, `1` a counterexample or a room with no way out, `2` the search stopped early, `3` the file was refused. A search that stopped early is never called verified. A machine that passes because someone loosened the rule is not called fixed.

## Build a third app on the skeleton

The skeleton is seven files with no runtime dependencies. This is a complete program:

```ts
import { formatVerdict, verifyMachine, type StateMachineSpec } from '@cryptbone/core';

const elevator: StateMachineSpec = {
  id: 'elevator', name: 'Haunted Elevator', domain: 'workflow', description: '',
  initialNodeId: 'closed', initialVars: { moving: false },
  nodes: [
    { id: 'closed', label: 'Doors closed', kind: 'normal', x: 0, y: 0 },
    { id: 'open', label: 'Doors open', kind: 'normal', x: 0, y: 0 },
  ],
  transitions: [
    { id: 'go', from: 'closed', to: 'closed', event: 'START', guard: '!moving', effects: 'moving = true' },
    { id: 'stop', from: 'closed', to: 'closed', event: 'STOP', guard: 'moving', effects: 'moving = false' },
    { id: 'open', from: 'closed', to: 'open', event: 'PRESS_OPEN', guard: '', effects: '' },
    { id: 'shut', from: 'open', to: 'closed', event: 'CLOSE', guard: '', effects: '' },
    { id: 'lurch', from: 'open', to: 'open', event: 'LURCH', guard: 'moving', effects: 'fell = true' },
  ],
  invariants: [{ id: 'safe', name: 'Nobody falls', description: '', expr: '!fell' }],
};
elevator.initialVars.fell = false;

const report = { ...verifyMachine(elevator, { maxDepth: 32 }), maxDepth: 32 };
console.log(formatVerdict({ format: 'machine-json', name: elevator.name, fileName: null, report, shipped: null }).markdown);
// Witness: `START` → `PRESS_OPEN` → `LURCH`
```

What you get from `@cryptbone/core`:

- `verifyMachine(spec, { maxDepth, maxStates })` walks the machine breadth first and returns the shortest witnesses, the shortest route to a goal, and whether the search finished.
- `stepMachine(spec, snapshot, transitionId)` moves one step. CryptCraft plays with it, WraithTrace replays with it.
- `replayTrace`, `diffSpecs`, `parseUntrustedSpec`, `formatVerdict`, `generateFastCheckSuite`, `edgeShape`.
- `skeleton/ui/`: the tokens, themes and components both apps wear. An app brings six colors.

Guards and effects are small expressions (`retries <= 2 && idempotencyKey`, `charges += 1`). They are parsed by `skeleton/src/expr.ts` and never executed as JavaScript, so a machine from a stranger is safe to open.

## How it was built with Kiro

`.kiro/` is in the repository as Kiro left it, plus the corrections we made on the way.

| | What it does here |
|---|---|
| [`specs/portable-verdict`](.kiro/specs/portable-verdict) | Requirements, design and tasks for the verdict above. The design ends with a table of what was wrong in the first version. |
| [`steering`](.kiro/steering) | Product, tech and structure, plus [`verdict-honesty.md`](.kiro/steering/verdict-honesty.md), which lists the only sentences a result may use. It loads when Kiro touches code that reports a result. |
| [`hooks`](.kiro/hooks) | `related-tests` runs the tests that depend on a saved file. `kernel-guard` refuses a write that would give the skeleton a dependency or an `eval`. `proof-ledger` logs every machine Kiro checks to [`proofs/ledger.md`](.kiro/proofs/ledger.md). |
| [`settings/mcp.json`](.kiro/settings/mcp.json) | Connects Kiro to this repository's own MCP server, so it can check a machine instead of guessing. |
| [`agents/crypt-architect.md`](.kiro/agents/crypt-architect.md) | Designed room V. It may only write the level file and its tests, and a room counts only after the checker has walked all of it. |

[`WRITEUP.md`](WRITEUP.md) tells what worked, what did not, and which parts were written by hand.

## Where things are

```text
skeleton/            @cryptbone/core: engine, rule parser, verdict, exporters, shared look
app-1-wraithtrace/   React + Vite
app-2-cryptcraft/    React + Vite
mcp-server/          stdio MCP server with five tools over the same engine
portal/              front page, build and preview
scripts/             verdict CLI, MCP smoke test, what the hooks run
```

Every push runs the type check, all tests, the build and a browser walk through both apps on a desktop and a phone screen.

## License

MIT, see [LICENSE](LICENSE). The Cinzel font ships under the [SIL Open Font License 1.1](skeleton/ui/fonts/OFL-Cinzel.txt).
