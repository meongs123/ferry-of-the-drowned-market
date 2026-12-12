// Combat simulation — pure, DOM-free, deterministic given the rng stream.
// The tide alternates every turn. Drop as Ballast (once per turn) lets you choose
// whether next turn's tide holds or flips, and heavy cards steady the ferry.
// Statuses: Wet (takes +2 per hit, decays), Rusted (deals −2 per hit, decays),
// Marked (next hit +N), Anchored (your Block survives the turn), Sinking (boss:
// lose HP each turn unless you ballasted a Weight 2+ card that turn).
import { CARD_DEFINITIONS, cardCost, cardDefinition, cardFace, makeCardInstance } from './cards.js';
import { ENEMY_DEFINITIONS } from './enemies.js';

export const MAX_CARDS_PER_TURN = 12;
export const HAND_SIZE = 5;
export const BASE_ENERGY = 3;

export function createCombat({ deck, hp, maxHp, relics = [], enemyIds, rng, floor = 0, isBoss = false, corkSpent = false }) {
  const enemies = enemyIds.map((id, i) => {
    const def = ENEMY_DEFINITIONS[id];
    const scale = 1 + floor * 0.045;
    const max = Math.round(def.hp * (id === 'undertaker' ? 1 : scale));
    return {
      uid: i, id, name: def.name, title: def.title, art: def.art,
      hp: max, maxHp: max, block: 0, strength: 0,
      wet: 0, rusted: 0, marked: 0, intentIndex: rng.nextInt(def.pattern.length),
      pattern: def.pattern, phase: 1, flash: 0,
    };
  });
  const state = {
    rng, floor, isBoss, relics: relics.slice(),
    player: { hp, maxHp, block: 0, energy: BASE_ENERGY, anchored: false, wet: 0, sinking: 0, strength: 0 },
    enemies,
    drawPile: rng.shuffle(deck.map(c => ({ ...c }))),
    hand: [], discardPile: [], exhaustPile: [],
    tide: 'high', nextTide: 'low', turn: 1,
    ballastUsed: false, ballastHeavyThisTurn: false, cardsPlayedThisTurn: 0,
    retainHand: false, powers: {}, goldEarned: 0, corkUsed: !!corkSpent, // once per RUN, seeded from run.corkSpent
    events: [], log: [], over: false, won: false, firstTurnEnergyBonus: 0,
  };
  if (relics.includes('iron_keel')) state.player.block += 10;
  if (relics.includes('storm_lantern')) state.firstTurnEnergyBonus = 1;
  startPlayerTurn(state, true);
  if (relics.includes('brass_compass')) drawCards(state, 2);
  return state;
}

function pushEvent(state, event) { state.events.push(event); }
export function drainEvents(state) { const e = state.events; state.events = []; return e; }

export function livingEnemies(state) { return state.enemies.filter(e => e.hp > 0); }
export function currentIntent(enemy) { return enemy.pattern[enemy.intentIndex % enemy.pattern.length]; }

export function drawCards(state, count) {
  for (let i = 0; i < count; i++) {
    if (state.hand.length >= 10) return;
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) return;
      state.drawPile = state.rng.shuffle(state.discardPile);
      state.discardPile = [];
      pushEvent(state, { type: 'shuffle' });
    }
    state.hand.push(state.drawPile.pop());
  }
}

function startPlayerTurn(state, first = false) {
  const p = state.player;
  if (!first) {
    // tide moves to whatever was decided (default flip, or ballast's choice)
    if (state.nextTide !== state.tide && state.relics.includes('tide_bell')) p.block += 4;
    state.tide = state.nextTide;
  }
  state.nextTide = state.tide === 'high' ? 'low' : 'high';
  if (!p.anchored && !state.powers.holdfast) p.block = first ? p.block : 0;
  p.anchored = false;
  p.energy = BASE_ENERGY + (state.powers.spring ? 1 : 0) + (first ? state.firstTurnEnergyBonus : 0);
  state.ballastUsed = false;
  state.ballastHeavyThisTurn = false;
  state.cardsPlayedThisTurn = 0;
  if (p.wet > 0) {
    if (state.relics.includes('widow_veil')) p.block += 2;
    p.wet = Math.max(0, p.wet - 1);
  }
  drawCards(state, HAND_SIZE + (state.powers.chart ? 1 : 0));
  pushEvent(state, { type: 'tide', tide: state.tide, turn: state.turn });
}

function damageEnemy(state, enemy, amount, source = 'card') {
  if (enemy.hp <= 0) return 0;
  let total = amount;
  if (enemy.marked > 0 && source === 'card') { total += enemy.marked; enemy.marked = 0; }
  if (enemy.wet > 0 && source === 'card') total += 2;
  const blocked = Math.min(enemy.block, total);
  enemy.block -= blocked;
  const dealt = total - blocked;
  enemy.hp -= dealt;
  enemy.flash = 1;
  pushEvent(state, { type: 'damage', target: enemy.uid, amount: total, blocked, killed: enemy.hp <= 0 });
  if (enemy.hp <= 0) pushEvent(state, { type: 'kill', target: enemy.uid, name: enemy.name });
  checkBossPhase(state, enemy);
  checkCombatEnd(state);
  return dealt;
}
function checkBossPhase(state, enemy) {
  if (enemy.id === 'undertaker' && enemy.phase === 1 && enemy.hp > 0 && enemy.hp <= enemy.maxHp / 2) {
    enemy.phase = 2;
    enemy.strength += 2;
    state.player.sinking = 3;
    state.log.push('The Undertaker opens the sluices — SINKING! Ballast a heavy card each turn.');
    pushEvent(state, { type: 'phase', name: enemy.name });
  }
}
function damagePlayer(state, amount, { ignoreWet = false } = {}) {
  const p = state.player;
  if (!ignoreWet && amount > 0 && p.wet > 0) amount += 2; // Wet: +2 damage per hit taken
  const blocked = Math.min(p.block, amount);
  p.block -= blocked;
  p.hp -= (amount - blocked);
  pushEvent(state, { type: 'playerDamage', amount, blocked });
  if (p.hp <= 0 && state.relics.includes('unsinkable_cork') && !state.corkUsed) {
    state.corkUsed = true; p.hp = 1;
    state.log.push('The Unsinkable Cork pops you back to the surface!');
    pushEvent(state, { type: 'cork' });
  }
  if (p.hp <= 0) { state.over = true; state.won = false; }
}
function checkCombatEnd(state) {
  if (livingEnemies(state).length === 0 && !state.over) { state.over = true; state.won = true; }
}

export function canPlayCard(state, handIndex) {
  if (state.over) return false;
  const card = state.hand[handIndex];
  if (!card) return false;
  if (state.cardsPlayedThisTurn >= MAX_CARDS_PER_TURN) return false;
  const { fx } = cardFace(card, state.tide);
  if (fx.unplayable) return false;
  return cardCost(card) <= state.player.energy;
}

// Play hand[handIndex] at enemies[targetUid] (defaults to first living).
export function playCard(state, handIndex, targetUid) {
  if (!canPlayCard(state, handIndex)) return false;
  const card = state.hand[handIndex];
  const def = cardDefinition(card);
  const { fx } = cardFace(card, state.tide);
  const p = state.player;
  p.energy -= cardCost(card);
  state.cardsPlayedThisTurn++;
  state.hand.splice(handIndex, 1);
  pushEvent(state, { type: 'card', id: card.id, name: def.name, tide: state.tide });

  let target = livingEnemies(state).find(e => e.uid === targetUid) || livingEnemies(state)[0];
  const oarBonus = state.relics.includes('oar_of_office') ? 1 : 0;
  const junkInHand = state.hand.filter(c => cardDefinition(c).arch === 'junk').length;
  const weightInHand = state.hand.reduce((s, c) => s + cardDefinition(c).weight, 0);

  if (fx.power) state.powers[fx.power] = true;
  if (fx.block) p.block += fx.block;
  if (fx.anchored) p.anchored = true;
  if (fx.energy) p.energy += fx.energy;
  if (fx.heal) { p.hp = Math.min(p.maxHp, p.hp + fx.heal); pushEvent(state, { type: 'heal', amount: fx.heal }); }
  if (fx.gold) state.goldEarned += fx.gold;
  if (fx.retainAll) state.retainHand = true;
  if (target) {
    if (fx.wet) target.wet += fx.wet;
    if (fx.rusted) target.rusted += fx.rusted;
    if (fx.marked) target.marked += fx.marked;
  }
  const singleHit = (fx.dmg || 0) + (fx.dmgPerJunk ? fx.dmgPerJunk * junkInHand : 0)
    + (fx.dmgPerWeight ? fx.dmgPerWeight * weightInHand : 0)
    + (fx.blockDmg ? Math.floor(p.block * fx.blockDmg) : 0);
  if (singleHit > 0 && target) {
    const hits = fx.hits || 1;
    for (let h = 0; h < hits && target.hp > 0; h++)
      damageEnemy(state, target, singleHit + p.strength + oarBonus);
  }
  if (fx.aoe) for (const e of livingEnemies(state)) damageEnemy(state, e, fx.aoe + p.strength + oarBonus);
  if (fx.exhaustJunk) {
    const junk = state.hand.filter(c => cardDefinition(c).arch === 'junk');
    state.hand = state.hand.filter(c => cardDefinition(c).arch !== 'junk');
    for (const j of junk) exhaustCard(state, j);
  }
  if (fx.exhaustRandom && state.hand.length) {
    const idx = state.rng.nextInt(state.hand.length);
    exhaustCard(state, state.hand.splice(idx, 1)[0]);
  }
  if (fx.salvage && state.exhaustPile.length) {
    const idx = state.rng.nextInt(state.exhaustPile.length);
    state.hand.push(state.exhaustPile.splice(idx, 1)[0]);
  }
  if (fx.discardDraw) {
    const discarded = state.hand.length;
    state.discardPile.push(...state.hand); state.hand = [];
    drawCards(state, discarded + fx.discardDraw);
  }
  if (fx.draw) drawCards(state, fx.draw);
  if (def.role === 'power' || fx.exhaust) exhaustCard(state, card);
  else state.discardPile.push(card);
  checkCombatEnd(state);
  return true;
}
function exhaustCard(state, card) {
  state.exhaustPile.push(card);
  pushEvent(state, { type: 'exhaust', id: card.id });
  if (state.powers.manifest) state.player.strength += 2;
  if (state.relics.includes('salvage_hook')) drawCards(state, 1);
}

// Drop as Ballast: discard a card, choose next tide ('hold' = same as now,
// 'flip' = the other), gain 3 Block if the card weighs 2+.
export function dropAsBallast(state, handIndex, tideChoice) {
  if (state.over || state.ballastUsed) return false;
  const card = state.hand[handIndex];
  if (!card) return false;
  const def = cardDefinition(card);
  state.hand.splice(handIndex, 1);
  state.discardPile.push(card);
  state.ballastUsed = true;
  state.nextTide = tideChoice === 'hold' ? state.tide : (state.tide === 'high' ? 'low' : 'high');
  let blockGain = 0;
  if (def.weight >= 2) {
    blockGain = 3 + (state.relics.includes('ballast_stone') ? 4 : 0);
    state.player.block += blockGain;
    state.ballastHeavyThisTurn = true;
  }
  pushEvent(state, { type: 'ballast', id: card.id, weight: def.weight, blockGain, nextTide: state.nextTide });
  state.log.push(`Ballast: ${def.name} overboard. Next tide: ${state.nextTide.toUpperCase()}.`);
  return true;
}

export function endTurn(state) {
  if (state.over) return;
  const p = state.player;
  // Sinking: the hull takes water unless heavy ballast went over this turn.
  if (p.sinking > 0 && !state.ballastHeavyThisTurn) {
    state.log.push(`Sinking! The ferry takes ${p.sinking} damage.`);
    damagePlayer(state, p.sinking, { ignoreWet: true });
    if (state.over) return;
  }
  if (!state.retainHand) { state.discardPile.push(...state.hand); state.hand = []; }
  state.retainHand = false;
  // Enemies act on their shown intent.
  for (const enemy of livingEnemies(state)) {
    const intent = currentIntent(enemy);
    enemy.block = 0;
    if (intent.selfBlock) enemy.block += intent.selfBlock;
    if (intent.strengthSelf) enemy.strength += intent.strengthSelf;
    if (intent.junk) {
      state.discardPile.push(makeCardInstance(intent.junk));
      pushEvent(state, { type: 'junk', id: intent.junk, from: enemy.name });
    }
    if (intent.flipTide) {
      state.nextTide = state.nextTide === 'high' ? 'low' : 'high';
      pushEvent(state, { type: 'tideFlip', from: enemy.name });
      state.log.push(`${enemy.name} turns the water — next tide ${state.nextTide.toUpperCase()}.`);
    }
    if (intent.wet) p.wet += intent.wet;
    if (intent.dmg) {
      const perHit = Math.max(0, intent.dmg + enemy.strength - (enemy.rusted > 0 ? 2 : 0));
      for (let h = 0; h < (intent.hits || 1); h++) { damagePlayer(state, perHit); if (state.over) return; }
    }
    enemy.intentIndex++;
    if (enemy.wet > 0) enemy.wet--;
    if (enemy.rusted > 0) enemy.rusted--;
  }
  // Next player turn: pending thefts/discards land now that a fresh hand exists.
  state.turn++;
  startPlayerTurn(state);
  for (const enemy of livingEnemies(state)) {
    const justActed = enemy.pattern[(enemy.intentIndex - 1 + enemy.pattern.length) % enemy.pattern.length];
    if (justActed.stealEnergy) {
      p.energy = Math.max(0, p.energy - justActed.stealEnergy);
      pushEvent(state, { type: 'steal', amount: justActed.stealEnergy });
    }
    if (justActed.discardRandom) {
      for (let i = 0; i < justActed.discardRandom && state.hand.length; i++) {
        const idx = state.rng.nextInt(state.hand.length);
        state.discardPile.push(state.hand.splice(idx, 1)[0]);
      }
      pushEvent(state, { type: 'discard', amount: justActed.discardRandom });
    }
  }
}
export { CARD_DEFINITIONS };
