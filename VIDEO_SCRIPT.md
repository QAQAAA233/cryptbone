# CryptBone — Kiroween 2026 Demo Video Script (Target: ~2m 05s / < 3m)

> **Audio/Visual Rules**: 100% live Chromium footage (1280x720, H.264 + AAC English narration + English `.srt` subtitles), zero copyrighted music/logos.  
> **Note**: Segments marked `[UPDATE AFTER KIRO SESSIONS]` must be re-recorded/updated after Phase 2 Kiro `spec -> tasks -> implement` features and `.kiro/` artifacts are actually built.

---

### [0:00 – 0:18] Hook & Shared Root Cause (Portal -> WraithTrace)
- **Visual**: Open `CryptBone` portal landing page (`http://127.0.0.1:4173/`). Highlight the two independent apps and judge walkthrough cards, then click **"Launch WraithTrace"**.
- **Voiceover**:
  > "Why does a payment retry silently double-charge a customer, and why does an indie game lock a player in a room with no exit? Both are state-space bugs—and unit tests only check the happy path. Meet CryptBone: one lean, zero-dependency TypeScript skeleton powering two completely different applications."

### [0:18 – 0:52] App 1: WraithTrace — Counterexample Replay, Live Fix & Machine JSON Round-Trip
- **Visual**: In **WraithTrace** (`/wraithtrace/`), click **Replay Trace** on *Idempotent Checkout Retry* (`SUBMIT_PAYMENT -> HTTP_504 -> RETRY_PAYMENT`) showing `charges: 1 -> 2`. Click **Apply Fix: Enforce Idempotency Key Guard** -> badge flips to **Purified Model** (0 violations). Step through the Interactive Sandbox (`SUBMIT_PAYMENT -> HTTP_504 -> RETRY_PAYMENT`, `pending (step 3)`). Open **Export PBT Suite & Kiro Spec**, switch to **Machine JSON**, download, and re-import.
- **Voiceover**:
  > "Application one is WraithTrace. Loading an idempotent checkout workflow, CryptBone's model checker catches a three-step counterexample where retrying after a 504 timeout increments charges to two. We apply an idempotency guard, re-verify in milliseconds, test all three steps manually in the sandbox, and export both a runnable fast-check property test and portable Machine JSON."

### [0:52 – 1:35] App 2: CryptCraft — Playable Escape Room, Softlock Oracle & Browser Resume
- **Visual**: Return to Portal and click **Launch CryptCraft** (`/cryptcraft/`). Show **Level I: The Whispering Foyer** (`Par 5 moves`), trigger `STEP_IN_DARK` -> **Undo Last Move** inline recovery -> play **LIGHT_BRAZIER** -> close & reopen browser -> resume right from move 1! Then switch to **Level IV: Cursed Mirror (Softlock Demo)** -> highlight **SOFTLOCK DETECTED** -> click **Purify Softlock** -> `OPEN_VAULT` (silver key acquired) -> `ESCAPE_ARCH` -> **ESCAPED IN 2 MOVES!** -> **Download Current Run Evidence**.
- **Voiceover**:
  > "Application two is CryptCraft—a playable escape-room studio built on the exact same skeleton kernel. If you step into darkness, inline undo recovers cleanly, and built-in progress persists across browser restarts by replaying verified move sequences. In Level Four, the silver key is trapped behind its own vault door—the Live Softlock Oracle catches it immediately. Purify the guard, claim the key, escape in two moves, and download the played-run evidence."

### [1:35 – 2:05] Architecture, Local MCP Verification & Kiro Phase 2 Slate
- **Visual**: Show repo structure (`skeleton/`, `app-1-wraithtrace/`, `app-2-cryptcraft/`, `mcp-server/`) and `npm test` + `kiro-workspace-review.mjs --check` passing cleanly. `[UPDATE AFTER KIRO SESSIONS: replace/extend this closing segment with live Kiro CLI spec->tasks->implement & MCP session footage after login.]`
- **Voiceover**:
  > "Both independent apps share the same zero-eval TypeScript kernel and stdio MCP server, verified by Vitest and fast-check property tests. That's CryptBone: one skeleton, two complete applications—thank you!"
