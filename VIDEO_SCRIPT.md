# CryptBone — Kiroween 2026 Demo Video Script (Target: 2m 45s / < 3m)

> **Audio/Visual Rules**: 100% live app footage (1080p, 30/60fps), English voiceover + burned-in English subtitles, zero copyrighted music/logos.

---

### [0:00 – 0:25] Hook & Shared Root Cause (Portal -> SpecterFlow)
- **Visual**: Open `CryptBone` portal landing page (`http://127.0.0.1:4173/`). Click **"Launch SpecterFlow"**. Show the *Idempotent Checkout Retry* graph glowing crimson with `HAUNTED — 1 Issue(s)`.
- **Voiceover**:
  > "Why does a payment retry silently double-charge a customer, and why does an indie game lock a player in a room with no exit? Both are state-space bugs—and unit tests only check the happy path. Meet CryptBone: one lean, zero-dependency TypeScript skeleton powering two completely different applications."

### [0:25 – 0:55] Inside the Skeleton & Kiro Architecture (IDE/Terminal)
- **Visual**: Show repo tree (`skeleton/`, `app-1-specterflow/`, `app-2-cryptcraft/`, `mcp-server/`, `.kiro/`), briefly flash `npm test` passing all `fast-check` PBT suites in < 2 seconds.
- **Voiceover**:
  > "Built with Kiro's spec-driven workflow, steering docs, hooks, and property-based testing, `@cryptbone/core` packs a zero-eval expression parser, a deterministic BFS model checker, and a causal trace replayer into under 600 lines. Our `fast-check` suite tests arbitrary generated graphs to prove counterexample replay and shortest-path optimality."

### [0:55 – 1:40] App 1: SpecterFlow — Hunting & Exorcising a Double-Charge Bug
- **Visual**: Back in **SpecterFlow**. Click **"Replay Trace"** on the `Idempotent Checkout Retry` violation (`SUBMIT_PAYMENT -> HTTP_504 -> RETRY_PAYMENT`). Point cursor to Snapshot Vars showing `charges: 1 -> 2`. Click **"Apply Fix: Enforce Idempotency Key Guard"**. Watch the badge flip instantly to **`PURIFIED — 0 Poltergeists`** and show `Shortest Goal Path`. Open **"Export PBT Suite & Kiro Spec"** modal, switch between `Vitest + fast-check PBT` and `Kiro EARS Spec`.
- **Voiceover**:
  > "Application one is SpecterFlow. Loading an idempotent checkout workflow, CryptBone's model checker immediately catches a 3-step poltergeist trace where retrying after a 504 timeout increments `charges` to 2. We apply an idempotency guard, re-verify in under a millisecond, and export both a runnable `fast-check` property test and a Kiro EARS spec."

### [1:40 – 2:25] App 2: CryptCraft — Playable Game & Live Softlock Oracle
- **Visual**: Switch to **CryptCraft** (`/cryptcraft/`). Play **Level I: The Whispering Foyer** (click `LIGHT_BRAZIER` -> `RETURN_FOYER` -> `ENTER_RELIQUARY` -> `CLIMB_STAIRS` -> `UNLOCK_GATE` -> **`ESCAPED IN 5 MOVES!`**). Then click **Level IV: Cursed Mirror (Softlock Demo)**. Highlight the red **LIVE SOFTLOCK ORACLE: SOFTLOCK DETECTED** panel. Click **"Purify Softlock (Unlock Vault Door Guard)"**, watch Oracle turn cyan (**`MATHEMATICALLY WINNABLE — 2 moves`**), and click **"Ask Softlock Oracle Hint"** to highlight the winning path.
- **Voiceover**:
  > "Application two is CryptCraft—a playable escape-room puzzle studio running on the exact same skeleton kernel. Players explore cursed chambers, while the Live Softlock Oracle verifies every door edit in real time. In this broken level, the Silver Key is trapped behind its own vault door—the Oracle catches the softlock immediately. Fix the guard, and it proves the shortest escape path on the spot."

### [2:25 – 2:45] Kiro MCP Integration & Closing
- **Visual**: Quick terminal shot of `kiro-cli` / MCP server verifying a spec JSON, then return to the CryptBone Portal split view.
- **Voiceover**:
  > "We even wrapped `@cryptbone/core` as a stdio MCP server so Kiro CLI can formally verify models directly in the terminal. One skeleton, zero runtime bloat, two complete apps. That's CryptBone—thank you!"
