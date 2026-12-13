# Ferry of the Drowned Market

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/meongs123/ferry-of-the-drowned-market/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/meongs123/ferry-of-the-drowned-market/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**FERRY OF THE DROWNED MARKET — every card has two faces, and the water
decides.** A turn-based roguelike deckbuilder on a flooded night market.
Each cargo-label card carries a HIGH TIDE face and a LOW TIDE face; the tide
flips every turn and only the lit face fires. Once per turn you may **Drop a
card as Ballast**: throw it overboard to choose whether next turn's tide
holds or flips — and if the card weighs 2+ crates, the steadied ferry gains
Block. Sail a branching 9-floor river past eel clerks, lantern thieves, a
mimic crate and the tax barge, and face the Undertaker of Boats, whose
second phase sinks your hull unless heavy ballast goes over every turn.

## Run it

```sh
# play: open game/index.html in a desktop browser (offline, no network)
# hand in: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# balance check: node tests/bot-sim.mjs 400
```

## How it plays

- **The tide is the deck.** 34 pool cards across three archetypes — Current
  (tide/draw), Anchor (block/retain), Cargo (weight/exhaust) — plus a
  10-card starter and 3 junk curses. Every card has an upgraded (+) version,
  a Weight of 0–3 crates, and two readable faces; the active face is lit.
- **Ballast is a decision, not a discard.** Holding the tide keeps your
  strong face live; flipping sets up the other half of your hand. Heavy
  junk from the Eel Clerk is dead weight in hand — and perfect ballast.
- **Exact intent, honest numbers.** 3 Energy, 5 cards, 72 HP. Every enemy
  shows its exact next move (damage × hits, junk, energy theft, tide flip,
  discard). 7 enemy types, 1 elite (the Tax Collector, pays a relic), and a
  2-phase boss. Statuses: Wet, Rusted, Marked, Anchored, Sinking.
- **The river up.** A branching map of combat, elite, event, shop and
  dry-dock nodes; 1-of-3 card rewards (or skip for 15 gold), 10 relics with
  real triggers, card removal and upgrades. A run takes about 12–18 minutes
  and is fully seeded (`?seed=` in the URL; the seed is shown on screen).
- **Controls:** drag a card onto an enemy (or the play zone) to play it,
  or click cards/enemies/piles; 1–9,0 select, Enter play,
  B ballast, Space end turn, Tab switch target, Esc pause, M mute. The
  deck/pile viewer scrolls (wheel, drag, PgDn) so every card is
  reachable. The first fight teaches the tide in three turns.

## Architecture

Simulation and rendering are separate worlds: `game/src/combat.js` and
`game/src/run.js` are pure, DOM-free and deterministic (seeded RNG in
`rng.js`); `render.js` only reads state and draws original painted
illustrations from `game/assets/` (flooded-market backdrop, ferryman and
enemy sprites, archetype card art — generated for this game, chroma-keyed
locally) over an animated tide layer, falling back to the procedural
canvas market in `art.js` if any image fails to load. Cards, enemies and
relics are data tables (`cards.js`, `enemies.js`, `relics.js`); the river
is a generated DAG (`map.js`). `tests/bot-sim.mjs` plays whole runs
headlessly with four policies (400 runs each): random 0.0% wins, greedy
42.8%, archetype-current 48.5%, archetype-anchor 54.5%, first-fight win
rate 84–100%. Sound is procedural WebAudio; assets are local files, no
fonts, no network.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
