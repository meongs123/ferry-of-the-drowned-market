// Headless bot simulation: four policies play whole runs through the pure sim
// (run.js + combat.js, no DOM) so balance is measured, not vibes.
//   node tests/bot-sim.mjs [runsPerBot]
// Targets: random <5% wins, greedy 25-45%, archetype bots 45-65%.
import { makeSeededRng } from '../game/src/rng.js';
import { cardCost, cardDefinition, cardFace } from '../game/src/cards.js';
import { canPlayCard, currentIntent, dropAsBallast, endTurn, livingEnemies, playCard } from '../game/src/combat.js';
import { availableNodes, buyShopCard, buyShopRelic, createRun, enterNode, finishCombat,
  restHeal, restUpgrade, rollEvent, rollShopStock, startNodeCombat, takeRelic, takeRewardCard } from '../game/src/run.js';

const RUNS = Number(process.argv[2] || 400);

// How much damage is coming next enemy phase (after rusted)?
function incomingDamage(state) {
  let total = 0;
  for (const e of livingEnemies(state)) {
    const intent = currentIntent(e);
    if (intent.dmg) { const per = Math.max(0, intent.dmg + e.strength - (e.rusted > 0 ? 2 : 0)); total += (per > 0 && state.player.wet > 0 ? per + 2 : per) * (intent.hits || 1); }
  }
  return total;
}
// Greedy value of playing a card now: damage is king, block counts double when
// it actually stops incoming damage, draw/energy are tempo.
function cardPlayValue(state, handIndex) {
  const card = state.hand[handIndex];
  const { fx } = cardFace(card, state.tide);
  const incoming = incomingDamage(state);
  const blockNeed = Math.max(0, incoming - state.player.block);
  let value = 0;
  value += (fx.dmg || 0) * (fx.hits || 1) * 1.15;
  value += (fx.aoe || 0) * livingEnemies(state).length * 1.1;
  value += Math.min(fx.block || 0, blockNeed) * 1.25 + Math.max(0, (fx.block || 0) - blockNeed) * 0.25;
  value += (fx.draw || 0) * 3.2 + (fx.energy || 0) * 4.5 + (fx.heal || 0) * 0.8;
  value += fx.discardDraw ? 6 + fx.discardDraw * 3 : 0; // full hand cycle + net cards
  value += (fx.wet || 0) * 2 + (fx.rusted || 0) * 2.4 + (fx.marked || 0) * 0.8;
  value += fx.power ? 9 : 0;
  value += (fx.dmgPerJunk || 0) * state.hand.filter(c => cardDefinition(c).arch === 'junk').length;
  value += (fx.dmgPerWeight || 0) * state.hand.reduce((s, c) => s + cardDefinition(c).weight, 0);
  value += fx.blockDmg ? state.player.block * fx.blockDmg : 0;
  value -= cardCost(card) * 3.4;
  return value;
}
function bestTargetUid(state) {
  const alive = livingEnemies(state);
  // finish the weakest first, unless someone is about to hit very hard
  return alive.slice().sort((a, b) => (a.hp + a.block) - (b.hp + b.block))[0]?.uid;
}

function playCombatGreedy(state, rng, archetype) {
  let guard = 0;
  while (!state.over && guard++ < 300) {
    // play the best-value affordable card, repeatedly
    let played = true;
    while (played && !state.over) {
      played = false;
      let bestIdx = -1, bestVal = 1.2; // threshold: don't waste energy on junk plays
      state.hand.forEach((card, i) => {
        if (!canPlayCard(state, i)) return;
        let v = cardPlayValue(state, i);
        if (archetype && cardDefinition(card).arch === archetype) v += 2;
        if (v > bestVal) { bestVal = v; bestIdx = i; }
      });
      if (bestIdx >= 0) { playCard(state, bestIdx, bestTargetUid(state)); played = true; }
    }
    if (state.over) break;
    // ballast: dump the worst card; hold the tide if next turn's faces look better held
    if (!state.ballastUsed && state.hand.length) {
      let worstIdx = 0, worstVal = Infinity;
      state.hand.forEach((card, i) => {
        const v = cardDefinition(card).arch === 'junk' ? -50 : cardPlayValue(state, i);
        if (v < worstVal) { worstVal = v; worstIdx = i; }
      });
      const otherTide = state.tide === 'high' ? 'low' : 'high';
      const handValueAt = (tide) => state.hand.reduce((s, c, i) => {
        if (i === worstIdx || cardDefinition(c).arch === 'junk') return s;
        const { fx } = cardFace(c, tide);
        return s + (fx.dmg || 0) * (fx.hits || 1) + (fx.aoe || 0) * 2 + (fx.block || 0) * 0.8 + (fx.draw || 0) * 3;
      }, 0);
      // cards redraw next turn anyway; holding mainly matters for retained/fat hands,
      // so default flip unless holding clearly wins or sinking demands heavy ballast
      const hold = handValueAt(state.tide) > handValueAt(otherTide) + 6;
      dropAsBallast(state, worstIdx, hold ? 'hold' : 'flip');
    }
    endTurn(state);
  }
}
function playCombatRandom(state, rng) {
  let guard = 0;
  while (!state.over && guard++ < 300) {
    let actions = 0;
    while (actions++ < 8 && !state.over) {
      const playable = state.hand.map((c, i) => i).filter(i => canPlayCard(state, i));
      if (!playable.length || rng.chance(0.35)) break;
      const idx = rng.pick(playable);
      const targets = livingEnemies(state);
      playCard(state, idx, targets.length ? rng.pick(targets).uid : undefined);
    }
    if (state.over) break;
    if (!state.ballastUsed && state.hand.length && rng.chance(0.5))
      dropAsBallast(state, rng.nextInt(state.hand.length), rng.chance(0.5) ? 'hold' : 'flip');
    endTurn(state);
  }
}

function chooseNode(run, rng, policy, archetype) {
  const nodes = availableNodes(run);
  if (policy === 'random') return rng.pick(nodes);
  const hpFrac = run.hp / run.maxHp;
  const score = (node) => {
    switch (node.type) {
      case 'boss': return 100;
      case 'elite': { const bar = 0.62; return hpFrac > bar ? 60 : hpFrac > 0.45 ? 18 : -20; }
      case 'rest': return hpFrac < 0.55 ? 70 : 25;
      case 'shop': return run.gold >= 90 ? 45 : 15;
      case 'event': return 35;
      default: return 40;
    }
  };
  return nodes.slice().sort((a, b) => score(b) - score(a))[0];
}
function chooseReward(run, choices, rng, policy, archetype) {
  if (!choices.length) return null;
  if (policy === 'random') return rng.chance(0.7) ? rng.pick(choices) : null;
  const scored = choices.map(card => {
    const def = cardDefinition(card);
    let v = 0;
    for (const tide of ['high', 'low']) {
      const { fx } = cardFace(card, tide);
      v += ((fx.dmg || 0) * (fx.hits || 1) + (fx.aoe || 0) * 1.8 + (fx.block || 0) * 0.8
        + (fx.draw || 0) * 3 + (fx.energy || 0) * 4 + (fx.heal || 0) * 0.7 + (fx.discardDraw ? 7 : 0)) / 2;
    }
    v -= def.cost * 3;
    if (archetype && def.arch === archetype) v += archetype === 'current' ? 3.5 : 7;
    if (cardDefinition(card).role === 'power') v += 4;
    return { card, v };
  }).sort((a, b) => b.v - a.v);
  return scored[0].v > 4 ? scored[0].card : null; // else skip for 15 gold
}

function playWholeRun(seed, policy, archetype) {
  const run = createRun(seed);
  const rng = makeSeededRng(seed * 7919 + 13);
  let fight1Won = null, guard = 0;
  while (!run.over && guard++ < 40) {
    const node = enterNode(run, chooseNode(run, rng, policy, archetype).id);
    if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') {
      const combat = startNodeCombat(run, node);
      if (policy === 'random') playCombatRandom(combat, rng);
      else playCombatGreedy(combat, rng, archetype);
      if (fight1Won === null) fight1Won = combat.won;
      const reward = finishCombat(run, combat, node);
      if (reward && !run.over) {
        takeRewardCard(run, chooseReward(run, reward.cardChoices, rng, policy, archetype));
        if (reward.relic) takeRelic(run, reward.relic);
      }
    } else if (node.type === 'shop') {
      const stock = rollShopStock(run);
      if (policy !== 'random') {
        if (stock.relic && run.gold >= stock.relic.price + 20) buyShopRelic(run, stock);
        const pick = chooseReward(run, stock.cards.map(s => s.card), rng, policy, archetype);
        if (pick) buyShopCard(run, stock, stock.cards.findIndex(s => s.card === pick));
      }
    } else if (node.type === 'rest') {
      if (policy === 'random' || run.hp / run.maxHp < 0.62) restHeal(run);
      else {
        const idx = run.deck.findIndex(c => !c.upgraded && cardDefinition(c).arch !== 'junk'
          && (!archetype || cardDefinition(c).arch === archetype || cardDefinition(c).arch === 'starter'));
        if (idx >= 0) restUpgrade(run, idx); else restHeal(run);
      }
    } else if (node.type === 'event') {
      const event = rollEvent(run);
      const legal = event.choices.filter(c => c.can(run));
      const choice = policy === 'random' ? rng.pick(legal) : legal[0];
      choice.apply(run);
      if (run.hp <= 0) { run.over = true; run.won = false; }
    }
  }
  return { won: run.won, floor: run.floor, fight1Won, hp: run.hp };
}

const BOTS = [
  { name: 'random', policy: 'random', archetype: null },
  { name: 'greedy', policy: 'greedy', archetype: null },
  { name: 'archetype-current', policy: 'greedy', archetype: 'current' },
  { name: 'archetype-anchor', policy: 'greedy', archetype: 'anchor' },
];
for (const bot of BOTS) {
  let wins = 0, fight1 = 0;
  const floors = [];
  for (let i = 0; i < RUNS; i++) {
    const result = playWholeRun(1000 + i * 31, bot.policy, bot.archetype);
    if (result.won) wins++;
    if (result.fight1Won) fight1++;
    floors.push(result.floor);
  }
  floors.sort((a, b) => a - b);
  const median = floors[Math.floor(floors.length / 2)];
  console.log(`${bot.name.padEnd(20)} winrate ${(100 * wins / RUNS).toFixed(1)}%  median floor ${median}  fight1 win ${(100 * fight1 / RUNS).toFixed(1)}%  (${RUNS} runs)`);
}
