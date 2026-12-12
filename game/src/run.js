// Run state: deck, gold, relics, map position, and the between-fight economy
// (rewards, shop, rest, events). DOM-free so the bot simulator plays whole runs.
import { makeSeededRng } from './rng.js';
import { REWARD_POOL_IDS, STARTER_DECK_IDS, cardDefinition, makeCardInstance } from './cards.js';
import { encounterForFloor } from './enemies.js';
import { RELIC_IDS } from './relics.js';
import { generateRiverMap, reachableNodeIds } from './map.js';
import { createCombat } from './combat.js';

export function createRun(seed) {
  const rng = makeSeededRng(seed);
  return {
    seed, rng,
    hp: 72, maxHp: 72, gold: 60,
    deck: STARTER_DECK_IDS.map(id => makeCardInstance(id)),
    relics: [], map: generateRiverMap(rng),
    currentNodeId: null, floor: -1, fightsWon: 0, cardsTaken: [],
    over: false, won: false, corkSpent: false,
  };
}
export function availableNodes(run) {
  return reachableNodeIds(run.map, run.currentNodeId).map(id => run.map.byId[id]);
}
export function enterNode(run, nodeId) {
  const node = run.map.byId[nodeId];
  node.visited = true;
  run.currentNodeId = nodeId;
  run.floor = node.floor;
  return node;
}
export function startNodeCombat(run, node) {
  const enemyIds = encounterForFloor(run.rng, node.floor, node.type);
  return createCombat({
    deck: run.deck, hp: run.hp, maxHp: run.maxHp, relics: run.relics,
    enemyIds, rng: run.rng, floor: node.floor, isBoss: node.type === 'boss', corkSpent: run.corkSpent,
  });
}
export function finishCombat(run, combat, node) {
  run.hp = Math.max(0, combat.player.hp);
  run.gold += combat.goldEarned;
  if (combat.corkUsed) run.corkSpent = true;
  if (!combat.won) { run.over = true; run.won = false; return null; }
  run.fightsWon++;
  const goldReward = (node.type === 'elite' ? 45 : node.type === 'boss' ? 0 : 22)
    + run.rng.rangeInt(0, 10) + (run.relics.includes('golden_manifest') ? 12 : 0);
  run.gold += goldReward;
  if (node.type === 'boss') { run.over = true; run.won = true; return { goldReward, cardChoices: [], relic: null }; }
  const cardChoices = run.rng.sample(REWARD_POOL_IDS, 3).map(id => makeCardInstance(id));
  let relic = null;
  if (node.type === 'elite') relic = offerRelic(run);
  return { goldReward, cardChoices, relic };
}
export function offerRelic(run) {
  const unowned = RELIC_IDS.filter(id => !run.relics.includes(id));
  if (!unowned.length) return null;
  return run.rng.pick(unowned);
}
export function takeRewardCard(run, cardInstance) {
  if (cardInstance) { run.deck.push(cardInstance); run.cardsTaken.push(cardInstance.id); }
  else run.gold += 15; // skip pays 15 gold
}
export function takeRelic(run, relicId) { if (relicId && !run.relics.includes(relicId)) run.relics.push(relicId); }

export function rollShopStock(run) {
  const cards = run.rng.sample(REWARD_POOL_IDS, 3).map(id => ({
    card: makeCardInstance(id), price: 45 + run.rng.rangeInt(0, 30),
  }));
  const relicId = offerRelic(run);
  return { cards, relic: relicId ? { id: relicId, price: 130 } : null, removalPrice: 60 };
}
export function buyShopCard(run, stock, index) {
  const item = stock.cards[index];
  if (!item || run.gold < item.price) return false;
  run.gold -= item.price; run.deck.push(item.card); run.cardsTaken.push(item.card.id);
  stock.cards.splice(index, 1);
  return true;
}
export function buyShopRelic(run, stock) {
  if (!stock.relic || run.gold < stock.relic.price) return false;
  run.gold -= stock.relic.price; takeRelic(run, stock.relic.id); stock.relic = null;
  return true;
}
export function removeDeckCard(run, deckIndex, price) {
  if (run.gold < price || !run.deck[deckIndex]) return false;
  run.gold -= price; run.deck.splice(deckIndex, 1);
  return true;
}
export function restHeal(run) { run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.3)); }
export function restUpgrade(run, deckIndex) {
  const card = run.deck[deckIndex];
  if (!card || card.upgraded || cardDefinition(card).arch === 'junk') return false;
  card.upgraded = true;
  return true;
}

// Four mechanical events; each choice trades something real.
export const EVENT_DEFINITIONS = [
  { id:'lantern_keeper', title:'The Lantern Keeper', text:'An old woman trims wicks on a raft of doors. “Light for the crossing, ferryman?”',
    choices:[
      { label:'Pay 40 gold — gain a relic', can: r => r.gold >= 40, apply: r => { r.gold -= 40; const id = offerRelic(r); takeRelic(r, id); return id ? 'She hands you a wrapped relic.' : 'She has nothing left; she returns your gold.'; } },
      { label:'Trade blood — lose 8 HP, upgrade a random card', can: () => true, apply: r => { r.hp -= 8; const c = r.rng.pick(r.deck.filter(c => !c.upgraded)); if (c) c.upgraded = true; return 'The flame burns blue. A card feels heavier, better.'; } },
      { label:'Row on — heal 6 HP', can: () => true, apply: r => { r.hp = Math.min(r.maxHp, r.hp + 6); return 'Quiet water. You rest your arms.'; } },
    ] },
  { id:'sunken_vault', title:'The Sunken Vault', text:'A bank vault door, ajar, breathing bubbles. Something glints inside the dark.',
    choices:[
      { label:'Dive in — gain 70 gold, add a Debt Notice', can: () => true, apply: r => { r.gold += 70; r.deck.push(makeCardInstance('debt_notice')); return 'Gold — and a creditor who knows your name.'; } },
      { label:'Pry carefully — gain 30 gold', can: () => true, apply: r => { r.gold += 30; return 'A modest, dry handful.'; } },
      { label:'Seal it shut — remove a card from your deck', can: () => true, apply: r => { const i = r.deck.findIndex(c => c.id === 'oar_strike' || c.id === 'bilge_guard'); if (i >= 0) r.deck.splice(i, 1); return 'You leave something of yours in the vault instead.'; } },
    ] },
  { id:'tide_shrine', title:'Shrine of Two Waters', text:'Two bowls: one full of river, one full of rain. The shrine wants a decision.',
    choices:[
      { label:'Drink the river — +6 max HP', can: () => true, apply: r => { r.maxHp += 6; r.hp += 6; return 'You feel ballasted, in a good way.'; } },
      { label:'Drink the rain — heal 18 HP', can: () => true, apply: r => { r.hp = Math.min(r.maxHp, r.hp + 18); return 'Clean water, for once.'; } },
      { label:'Offer 30 gold — gain a random card', can: r => r.gold >= 30, apply: r => { r.gold -= 30; const id = r.rng.pick(REWARD_POOL_IDS); r.deck.push(makeCardInstance(id)); r.cardsTaken.push(id); return 'A cargo label floats up, addressed to you.'; } },
    ] },
  { id:'ghost_ferry', title:'The Other Ferry', text:'Your own ferry drifts past, empty, lantern lit. Its manifest flutters on the bench.',
    choices:[
      { label:'Read the manifest — add a rare-feeling card, lose 6 HP', can: () => true, apply: r => { r.hp -= 6; const id = r.rng.pick(REWARD_POOL_IDS); const c = makeCardInstance(id, true); r.deck.push(c); r.cardsTaken.push(id); return 'Your handwriting. A card, already upgraded.'; } },
      { label:'Burn the manifest — gain 45 gold', can: () => true, apply: r => { r.gold += 45; return 'Ash, then coins in the ash. Don’t ask.'; } },
      { label:'Wave it past — nothing happens', can: () => true, apply: () => 'It waves back. Probably the current.' },
    ] },
];
export function rollEvent(run) { return run.rng.pick(EVENT_DEFINITIONS); }
export function runSummary(run) {
  const archCount = { current: 0, anchor: 0, cargo: 0, starter: 0, junk: 0 };
  for (const c of run.deck) archCount[cardDefinition(c).arch]++;
  return { seed: run.seed, won: run.won, floor: run.floor, hp: run.hp, gold: run.gold,
    deckSize: run.deck.length, relics: run.relics.slice(), archCount, fightsWon: run.fightsWon };
}
