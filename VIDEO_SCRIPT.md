# CryptBone — Kiroween 2026 Demo Video Script (Target: 2m 45s / < 3m)

> **Audio/Visual Rules**: 100% live app footage (1080p/720p), English voiceover + English subtitles, zero copyrighted music/logos.  
> **Note**: Segments marked `[UPDATE AFTER KIRO SESSIONS]` must be re-recorded/updated after Phase 2 Kiro `spec -> tasks -> implement` features and `.kiro/` artifacts are actually built.

---

### [0:00 – 0:25] Hook & Shared Root Cause (Portal -> SpecterFlow)
- **Visual**: Open `CryptBone` portal landing page (`http://127.0.0.1:4173/`). Click **"Launch SpecterFlow"**. Show the *Idempotent Checkout Retry* graph glowing crimson with `HAUNTED — 1 Issue(s)`.
- **Voiceover**:
  > "Why does a payment retry silently double-charge a customer, and why does an indie game lock a player in a room with no exit? Both are state-space bugs—and unit tests only check the happy path. Meet CryptBone: one lean, zero-dependency TypeScript skeleton powering two completely different applications."

### [0:25 – 0:55] Inside the Skeleton & Kiro Workflow `[UPDATE AFTER KIRO SESSIONS]`
- **Visual**: Show repo tree (`skeleton/`, `app-1-specterflow/`, `app-2-cryptcraft/`, `mcp-server/`, and the post-login `.kiro/` specs/steering/hooks), flash `npm test` passing all `fast-check` PBT suites, and show real Kiro CLI spec->tasks->implement session footage.
- **Voiceover (placeholder until Kiro runs complete)**:
  > "[UPDATE AFTER KIRO SESSIONS: Describe the actual Kiro spec->tasks->implement workflow, steering docs, and hooks used to build Phase 2 features on top of `@cryptbone/core`'s zero-eval parser, BFS model checker, and `fast-check` PBT suite.]"

### [0:55 – 1:40] App 1: SpecterFlow — Hunting & Exorcising a Double-Charge Bug (+ Kiro-Built Authoring)
- **Visual**: Back in **SpecterFlow**. Click **"Replay Trace"** on `Idempotent Checkout Retry` (`SUBMIT_PAYMENT -> HTTP_504 -> RETRY_PAYMENT`). Point to Snapshot Vars (`charges: 1 -> 2`). Click **"Apply Fix: Enforce Idempotency Key Guard"** -> badge flips to **`PURIFIED — 0 Poltergeists`**. Open **"Export PBT Suite & Kiro Spec"** modal, switch between `Vitest + fast-check PBT` and `Kiro EARS Spec`. `[UPDATE AFTER KIRO SESSIONS: also demonstrate the Kiro-implemented Custom Spec Builder & Phase 2 preset.]`
- **Voiceover**:
  > "Application one is SpecterFlow. Loading an idempotent checkout workflow, CryptBone's model checker catches a 3-step trace where retrying after a 504 timeout increments `charges` to 2. We apply an idempotency guard, re-verify in under a millisecond, and export both a runnable `fast-check` property test and a Kiro EARS spec."

### [1:40 – 2:25] App 2: CryptCraft — Playable Game & Live Softlock Oracle
- **Visual**: Switch to **CryptCraft** (`/cryptcraft/`). Play **Level I: The Whispering Foyer** (`LIGHT_BRAZIER` -> `RETURN_FOYER` -> `ENTER_RELIQUARY` -> `CLIMB_STAIRS` -> `UNLOCK_GATE` -> **`ESCAPED IN 5 MOVES!`**). Then click **Level IV: Cursed Mirror (Softlock Demo)** -> highlight red **LIVE SOFTLOCK ORACLE: SOFTLOCK DETECTED** -> click **"Purify Softlock (Unlock Vault Door Guard)"** -> Oracle turns cyan (**`MATHEMATICALLY WINNABLE — 2 moves`**) -> click **"Ask Softlock Oracle Hint"**. `[UPDATE AFTER KIRO SESSIONS: also showcase keyboard controls / Phase 2 level.]`
- **Voiceover**:
  > "Application two is CryptCraft—a playable escape-room puzzle studio running on the exact same skeleton kernel. Players explore cursed chambers, while the Live Softlock Oracle verifies every door edit in real time. In this broken level, the Silver Key is trapped behind its own vault door—the Oracle catches the softlock immediately. Fix the guard, and it proves the shortest escape path on the spot."

### [2:25 – 2:45] Kiro MCP Integration & Closing `[UPDATE AFTER KIRO SESSIONS]`
- **Visual**: `[UPDATE AFTER KIRO SESSIONS: Show real terminal shot of kiro-cli invoking the cryptbone MCP server's verify_machine tool]`, then return to CryptBone Portal.
- **Voiceover**:
  > "[UPDATE AFTER KIRO SESSIONS: Summarize the live Kiro CLI + MCP verification workflow.] One skeleton, zero runtime bloat, two complete apps. That's CryptBone—thank you!"
