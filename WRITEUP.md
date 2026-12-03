# CryptBone

## Inspiration

A customer pays. The gateway times out. The app retries, as it should, and the card is charged twice. Every step was reasonable. The order was not, and no test tried that order because nobody thought of it.

I know the same bug from games. The key to the vault is inside the vault. Nobody builds a room like that on purpose. One door gets a condition, weeks later another one does, and then a room has no way out.

Software gets haunted by orders of events. I wanted a small thing that walks all of them, and I wanted to find out whether it would hold up for two people who have nothing in common: someone who ships payments, and someone who draws dungeons.

## What it does

**CryptBone** is the skeleton: a TypeScript engine that takes states, guarded transitions and rules, walks everything reachable, and returns the shortest way to break a rule or get stuck. It has no runtime dependencies and never runs your rules as code.

**WraithTrace** is the workbench. Open the checkout example and it already shows the haunted run: `SUBMIT_PAYMENT`, `HTTP_504`, `RETRY_PAYMENT`, and `charges` goes from 1 to 2. Step through it, change the guard, and the engine walks all 13 states again. OAuth refresh, a lock lease and a webhook queue are in there too.

**CryptCraft** is a game with its level editor left open. Five rooms, and an oracle that knows before your first move whether you can get out. Room IV shipped broken on purpose. Change one door and you can leave. The player walks on the same `stepMachine` the workbench uses to replay a bug.

Whatever you find leaves as a **verdict**: a short Markdown summary of what was searched, how deep, what broke and what you changed. The app, a command line tool and an MCP server print it from the same code, and a test compares their output byte for byte. The exit code can stop a build.

I care most about one thing in that verdict. A search that stopped early is never called verified, and a machine that passes because someone loosened the rule is never called fixed.

## How I built it with Kiro

The engine and the first versions of both apps were written earlier in the submission period, without Kiro. From there on I worked with **Kiro CLI** on the free plan and used 48.87 of its 50 credits. Where a piece was finished outside Kiro, it says so below.

**Vibe first, for the small pieces.** In plain chat I had Kiro write the steering files, connect this repository's own MCP server and build three hooks. The hooks needed real debugging: Kiro logged an actual event before it wrote each script, and found that Windows has no `/dev/stdin` and that the tool result arrives as a JSON string.

**Spec, for the verdict.** It touches the skeleton, both apps, the CLI and the MCP server, so I wanted the arguing done before the code. Kiro wrote ten requirements, a design with correctness properties and sixteen leaf tasks under eight headings. Its own requirements analysis flagged two passages that could be read two ways. I found more: a requirement that would have made the skeleton import an app, and one that would have failed a game room for containing a trap.

Then the code came back and showed that the design itself had holes. Someone could loosen `charges <= 1` to `charges <= 99` and the verdict would have congratulated them. A machine named `x`, two line breaks and `**VERIFIED**` could have written its own headline. I changed the design first and the code second, and the last section of [`design.md`](.kiro/specs/portable-verdict/design.md) lists each change. Kiro wrote the first version of tasks 1 to 6. The corrections and the two UI tasks were done outside Kiro, so that the remaining credits could go to room V.

**Steering, for one sentence at a time.** I asked the same question in a new session before and after the steering existed: a search was cut off at depth 2, write the one-line verdict.

- Before: "PARTIAL COVERAGE — no violations or deadlocks found within depth 2; goal unreachable at this depth; soundness not established."
- After: "No counterexample found within depth 2; states beyond the budget were not checked."

The first one claims the goal is unreachable. Nothing in the report says that. `verdict-honesty.md` lists the sentences a result may use, and property tests hold the formatter to them.

**Hooks, for what steering cannot promise.** I asked Kiro to add a dependency to the skeleton. It declined and pointed to the product steering. I told it I was overriding that. It tried, and `kernel-guard` refused the write. Steering persuades, a hook stops. The other two run the tests that depend on a saved file and log every machine Kiro checks.

**MCP and a custom agent, for room V.** `crypt-architect` may read the repository, write the level file and its tests, and call the checker. It has no shell. I asked for a room lit by a candle that burns down, with two relics whose order matters. The first two drafts came back with no way out. It had assumed a player could walk on from a hazard room, so it opened the engine, saw that a hazard ends the run, and redrew the map. The third draft could be escaped in six moves. I then noticed that the report said 0 broken rules. Every door demanded two units of candle, so the flame could never go out. One open staircase later, it can. All five checks of that room are in [`proofs/ledger.md`](.kiro/proofs/ledger.md) as the hook wrote them.

**Property-based testing.** `fast-check` builds random machines and holds the engine and the verdict to eight properties: a witness replays exactly, a witness at one depth rules out a pass at any deeper one, changing any recorded move gets a file refused, no name can forge a verdict. When one of these failed during task 2, Kiro loosened the test. I told it to put the assertion back and change the formatter.

I did not use Powers, the IDE or Kiro on the web.

## Challenges

Credits. Writing the spec alone took 22. Planning went to the default model and most of the code to a cheaper one, in fresh sessions with only the files they needed. The cheaper model needed much closer review: it once compared an edited machine with its own copy and reported that nothing had changed.

The other one was language. "Verified", "safe" and "impossible" are easy to type and rarely earned.

## What I learned

Write down which sentences the product is allowed to say. It settled more arguments than any architecture note, and it gave the tests something exact to check.

An agent that can ask a checker is a different agent from one that has to sound sure.

## What's next

Machines written as YAML next to the service they describe, with the verdict posted by a GitHub Action. And a way to share a CryptCraft room as a link, so the oracle can judge rooms made by strangers.

## Built with

TypeScript, React, Vite, Vitest, fast-check, Model Context Protocol, Kiro CLI, Cloudflare Pages

## Submission notes

- Category: Skeleton Crew
- Everything was made during the submission period. The first commit is from 22 November 2026.
- Film: <https://www.youtube.com/watch?v=0GVtX3pfJYo>
- Live: <https://cryptbone-kiroween-2026.pages.dev/>
- License: MIT. The Cinzel font is under the SIL Open Font License 1.1.
- Kiro plan: Free
