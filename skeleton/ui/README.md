# CryptBone skeleton UI

The skeleton ships a presentation layer next to its kernel, so every app built on it shares one set of rules for how a machine, a verdict and a control look.

| File | Owns |
| --- | --- |
| `tokens.css` | Type scale, spacing, radii, motion, bone neutrals, and six theme slots (`--cb-accent`, `--cb-accent-ink`, `--cb-ok`, `--cb-danger`, `--cb-warn`, `--cb-tint`). Every other color is derived from the slots. |
| `themes.css` | The named palettes. An app picks one with `data-cb-theme` on `<html>`; the portal sets it per card. |
| `crew.css` | Shell and components, imported once by each app. Pulls in the two files above. |

## Roles

```
cb-shell
├─ cb-header ── cb-brand (cb-sigil, cb-badge, cb-title, cb-tagline) · cb-toolbar (cb-status, cb-chip, cb-btn)
└─ cb-grid
   ├─ cb-rail ─────── cb-label · cb-list > cb-item(.active) · cb-card
   ├─ cb-stage ────── cb-stage-head · cb-canvas > svg · cb-card
   └─ cb-rail--end ── cb-tabs > cb-tab · cb-callout(--danger|--ok) · cb-card · cb-input
```

Machine maps use the same state model in both apps, because both render a skeleton `MachineSpec`:

- node: `cb-node` + kind `--goal | --hazard`, state `--current | --alarm | --sealed`, parts `cb-node-halo`, `cb-node-body`, `cb-node-title`, `cb-node-tag`
- edge: `cb-edge` + state `--open | --path | --danger | --sealed`, with `cb-edge-label--*` and `cb-arrow--*`

Verdicts always use the same three meanings: `ok` (purified, escaped, proven path), `danger` (haunted, softlocked, violated), `warn` (partial search, practice result).

## Rules

- An app stylesheet only styles what exists in that app. If two apps need the same look, it moves here.
- A theme sets the six slots and nothing else.
- Motion is decoration only and stops under `prefers-reduced-motion`.
