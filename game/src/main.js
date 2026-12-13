// Ferry of the Drowned Market — entry point. Owns the screen state machine and
// input; the sim (combat.js / run.js) owns every rule, render.js owns every pixel.
import { makeCardInstance } from './cards.js';
import { createCombat, drainEvents, dropAsBallast, endTurn, livingEnemies, playCard } from './combat.js';
import { availableNodes, buyShopCard, buyShopRelic, createRun, enterNode, finishCombat,
  removeDeckCard, restHeal, restUpgrade, rollEvent, rollShopStock, runSummary,
  startNodeCombat, takeRelic, takeRewardCard } from './run.js';
import { RELIC_DEFINITIONS } from './relics.js';
import { renderGame, VIEW_H, VIEW_W } from './render.js';
import { isMuted, playSound, setMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const initialSeed = seedParam !== null ? Number(seedParam) || 7
  : Math.floor(Math.random() * 900000) + 1000;

const ui = {
  screen: 'title', run: createRun(initialSeed), combat: null, node: null,
  reward: null, shop: null, event: null, eventResult: null, summary: null,
  reachableIds: [], selectedCard: null, selectedTarget: null, hoverCard: null,
  mouse: { x: 0, y: 0 }, tooltip: null, overlay: null, overlayData: null,
  paused: false, muted: false, showHelp: false, message: null, messageUntil: 0,
  floaters: [], playerFlash: 0, tutorialFight: true, fightsStarted: 0,
};
let hitboxes = [];
let viewScale = 1, viewOffsetX = 0, viewOffsetY = 0;

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  viewScale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  viewOffsetX = (canvas.width - VIEW_W * viewScale) / 2;
  viewOffsetY = (canvas.height - VIEW_H * viewScale) / 2;
}
addEventListener('resize', resizeCanvas);
resizeCanvas();

function announce(message, seconds = 4.5) {
  ui.message = message;
  ui.messageUntil = performance.now() / 1000 + seconds;
  if (statusLine) statusLine.textContent = message;
}
function refreshReachable() { ui.reachableIds = availableNodes(ui.run).map(n => n.id); }
function goToMap() { ui.screen = 'map'; ui.selectedCard = null; refreshReachable(); }

function startCombatAtNode(node) {
  ui.node = node;
  ui.combat = startNodeCombat(ui.run, node);
  ui.screen = 'combat';
  ui.selectedCard = null;
  ui.selectedTarget = livingEnemies(ui.combat)[0]?.uid ?? null;
  ui.fightsStarted++;
  drainEvents(ui.combat);
  if (node.type === 'boss') { playSound.bell(); announce('☠ The Undertaker of Boats measures your hull…', 5); }
  else if (node.type === 'elite') announce('👑 Elite! Win a relic — or feed the tax barge.', 4.5);
  else if (ui.fightsStarted === 1) announce('🌊 HIGH TIDE: play the lit ▲ face of a card. Click a card, then Play.', 6);
}
function afterCombatIfOver() {
  const combat = ui.combat;
  if (!combat || !combat.over) return false;
  ui.reward = finishCombat(ui.run, combat, ui.node);
  if (ui.run.over) {
    ui.summary = runSummary(ui.run);
    ui.screen = 'end';
    if (ui.run.won) playSound.win(); else playSound.lose();
  } else {
    if (ui.reward.relic) { takeRelic(ui.run, ui.reward.relic); playSound.bell(); }
    ui.screen = 'reward';
    playSound.coin();
  }
  ui.selectedCard = null;
  return true;
}
function spawnFloatersFromEvents() {
  if (!ui.combat) return;
  const alive = livingEnemies(ui.combat);
  const slots = alive.length === 1 ? [920] : alive.length === 2 ? [790, 1040] : [700, 920, 1120];
  for (const event of drainEvents(ui.combat)) {
    if (event.type === 'damage') {
      const idx = alive.findIndex(e => e.uid === event.target);
      const x = idx >= 0 ? slots[idx] : 920;
      ui.floaters.push({ text: event.blocked >= event.amount ? `🛡 ${event.amount}` : `-${event.amount - event.blocked}`,
        x: x + (Math.random() - 0.5) * 60, y: 300, age: 0, size: 38, color: '#ffd76a' });
      playSound.hit();
    } else if (event.type === 'playerDamage' && event.amount > event.blocked) {
      ui.floaters.push({ text: `-${event.amount - event.blocked}`, x: 238, y: 330, age: 0, size: 36, color: '#ff8a7a' });
      ui.playerFlash = 1;
      playSound.hurt();
    } else if (event.type === 'playerDamage') playSound.block();
    else if (event.type === 'heal') ui.floaters.push({ text: `+${event.amount} ♥`, x: 238, y: 320, age: 0, size: 30, color: '#a8e6c9' });
    else if (event.type === 'card') playSound.card();
    else if (event.type === 'ballast') { playSound.ballast(); announce(`⚓ Ballast overboard. Next tide: ${event.nextTide.toUpperCase()}${event.blockGain ? ` · +${event.blockGain} Block` : ''}`, 3.5); }
    else if (event.type === 'tide') playSound.tide();
    else if (event.type === 'phase') { playSound.bell(); announce('🫧 PHASE 2 — SINKING! Ballast a Weight 2+ card every turn or take damage.', 6); }
    else if (event.type === 'junk') announce(`🗑 ${event.from} filed junk into your discard pile.`, 3.5);
    else if (event.type === 'steal') announce('🔦 Your lantern dims: −1 Energy this turn.', 3.5);
    else if (event.type === 'discard') announce('✋ The gavel falls: cards discarded from your hand.', 3.5);
    else if (event.type === 'cork') announce('🍾 The Unsinkable Cork pops you back up at 1 HP!', 5);
  }
}
function tutorialHintForTurn() {
  if (!ui.tutorialFight || ui.fightsStarted !== 1 || !ui.combat) return;
  if (ui.combat.turn === 2) announce('🏖 The tide flipped! Now the ▼ LOW faces are lit. Same cards, other side.', 6);
  else if (ui.combat.turn === 3) {
    announce('⚓ Try Drop as Ballast (B): dump your worst card and choose the next tide.', 6);
    ui.tutorialFight = false;
  }
}
function doPlaySelected() {
  if (ui.selectedCard === null || !ui.combat) return;
  if (playCard(ui.combat, ui.selectedCard, ui.selectedTarget)) {
    ui.selectedCard = null;
    spawnFloatersFromEvents();
    if (ui.selectedTarget !== null && !livingEnemies(ui.combat).some(e => e.uid === ui.selectedTarget))
      ui.selectedTarget = livingEnemies(ui.combat)[0]?.uid ?? null;
    afterCombatIfOver();
  }
}
function doBallast(choice) {
  if (ui.selectedCard === null || !ui.combat) { announce('Select a card first, then drop it as ballast.', 3); return; }
  if (dropAsBallast(ui.combat, ui.selectedCard, choice)) {
    ui.selectedCard = null;
    spawnFloatersFromEvents();
  } else announce('Ballast already spent this turn.', 3);
}
function doEndTurn() {
  if (!ui.combat || ui.combat.over) return;
  ui.selectedCard = null;
  endTurn(ui.combat);
  spawnFloatersFromEvents();
  if (!afterCombatIfOver()) tutorialHintForTurn();
}

const ACTIONS = {
  startRun() { playSound.bell(); goToMap(); },
  howToPlay() { ui.showHelp = true; },
  closeHelp() { ui.showHelp = false; },
  toggleMute() { ui.muted = !ui.muted; setMuted(ui.muted); },
  viewDeck() { ui.overlay = 'deck'; },
  viewPile(pile) { ui.overlay = 'pile'; ui.overlayData = pile; },
  closeOverlay() { ui.overlay = null; },
  resume() { ui.paused = false; },
  abandonRun() { ui.paused = false; ui.run = createRun(Math.floor(Math.random() * 900000) + 1000); ui.combat = null; ui.screen = 'title'; },
  newRun() { ui.run = createRun(Math.floor(Math.random() * 900000) + 1000); ui.combat = null; ui.fightsStarted = 0; ui.tutorialFight = true; ui.screen = 'title'; },
  mapNode(nodeId) {
    const node = enterNode(ui.run, nodeId);
    playSound.card();
    if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') startCombatAtNode(node);
    else if (node.type === 'shop') { ui.shop = rollShopStock(ui.run); ui.screen = 'shop'; }
    else if (node.type === 'rest') ui.screen = 'rest';
    else if (node.type === 'event') { ui.event = rollEvent(ui.run); ui.eventResult = null; ui.screen = 'event'; }
  },
  card(index) { ui.selectedCard = ui.selectedCard === index ? null : index; playSound.card(); },
  targetEnemy(uid) { ui.selectedTarget = uid; },
  playSelected() { doPlaySelected(); },
  ballastHold() { doBallast('hold'); },
  ballastFlip() { doBallast('flip'); },
  endTurn() { doEndTurn(); },
  takeReward(index) { takeRewardCard(ui.run, ui.reward.cardChoices[index]); playSound.coin(); goToMap(); },
  skipReward() { takeRewardCard(ui.run, null); playSound.coin(); goToMap(); },
  buyCard(index) { if (buyShopCard(ui.run, ui.shop, index)) playSound.coin(); },
  buyRelic() { if (buyShopRelic(ui.run, ui.shop)) { playSound.bell(); } },
  shopRemoveMode() { ui.overlay = 'pickRemove'; },
  removeCardAt(index) {
    if (removeDeckCard(ui.run, index, ui.shop.removalPrice)) { playSound.ballast(); ui.overlay = null; }
  },
  restHeal() { restHeal(ui.run); playSound.bell(); goToMap(); },
  restUpgradeMode() { ui.overlay = 'pickUpgrade'; },
  upgradeCardAt(index) { if (restUpgrade(ui.run, index)) { playSound.bell(); ui.overlay = null; goToMap(); } },
  eventChoice(index) {
    ui.eventResult = ui.event.choices[index].apply(ui.run);
    playSound.coin();
    if (ui.run.hp <= 0) { ui.run.over = true; ui.run.won = false; ui.summary = runSummary(ui.run); ui.screen = 'end'; }
  },
  leaveNode() { goToMap(); },
  relicInfo() {},
};
function dispatch(action, data) { if (ACTIONS[action]) ACTIONS[action](data); }

function toViewCoords(event) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (canvas.width / rect.width);
  const py = (event.clientY - rect.top) * (canvas.height / rect.height);
  return { x: (px - viewOffsetX) / viewScale, y: (py - viewOffsetY) / viewScale };
}
canvas.addEventListener('pointermove', (event) => {
  ui.mouse = toViewCoords(event);
  ui.hoverCard = null; ui.tooltip = null;
  for (let i = hitboxes.length - 1; i >= 0; i--) {
    const hit = hitboxes[i];
    if (ui.mouse.x >= hit.x && ui.mouse.x <= hit.x + hit.w && ui.mouse.y >= hit.y && ui.mouse.y <= hit.y + hit.h) {
      if (hit.hoverCard !== undefined) ui.hoverCard = hit.hoverCard;
      if (hit.action === 'relicInfo') {
        const relic = RELIC_DEFINITIONS[hit.data];
        ui.tooltip = `${relic.name} — ${relic.text}`;
      }
      break;
    }
  }
});
canvas.addEventListener('pointerdown', (event) => {
  const point = toViewCoords(event);
  for (let i = hitboxes.length - 1; i >= 0; i--) {
    const hit = hitboxes[i];
    if (hit.hoverOnly) continue;
    if (point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h) {
      dispatch(hit.action, hit.data);
      return;
    }
  }
  if (ui.screen === 'combat') ui.selectedCard = null;
});
addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { dispatch('toggleMute'); return; }
  if (key === 'escape') {
    if (ui.overlay) ui.overlay = null;
    else if (ui.showHelp) ui.showHelp = false;
    else if (ui.screen !== 'title') ui.paused = !ui.paused;
    return;
  }
  if (ui.paused || ui.overlay) return;
  if (ui.screen === 'title' && (key === 'enter' || key === ' ')) { dispatch('startRun'); return; }
  if (ui.screen !== 'combat') return;
  if ((key >= '1' && key <= '9') || key === '0') {
    const index = key === '0' ? 9 : Number(key) - 1;
    if (ui.combat.hand[index]) ui.selectedCard = index;
  } else if (key === 'enter') doPlaySelected();
  else if (key === ' ') { event.preventDefault(); doEndTurn(); }
  else if (key === 'b') doBallast(ui.combat && ui.combat.nextTide === ui.combat.tide ? 'hold' : 'flip');
  else if (key === 'tab') {
    event.preventDefault();
    const alive = livingEnemies(ui.combat);
    const idx = alive.findIndex(e => e.uid === ui.selectedTarget);
    ui.selectedTarget = alive[(idx + 1) % alive.length]?.uid ?? null;
  }
});

// ---- screenshot staging: rich deterministic states, no debug UI ----
function stageScreenshot(shot) {
  const run = ui.run;
  run.relics = ['tide_bell', 'ballast_stone', 'oar_of_office', 'brass_compass', 'storm_lantern', 'salvage_hook'];
  run.gold = 148; run.hp = 58; run.floor = 4;
  run.deck = ['oar_strike','bilge_guard','drop_anchor','read_current','floodgate','iron_hull',
    'heavy_crate','rip_current','moonpull','chain_shot','undertow','lead_ballast']
    .map((id, i) => makeCardInstance(id, i % 4 === 0));
  if (shot === 'map') {
    run.currentNodeId = run.map.floors[3][0].id;
    run.map.floors[3][0].visited = true;
    run.map.floors[2][0].visited = true;
    run.map.floors[1][0].visited = true;
    run.map.floors[0][0].visited = true;
    goToMap();
  } else if (shot === 'reward') {
    ui.reward = { goldReward: 34, relic: 'salvage_hook',
      cardChoices: ['floodgate','hold_fast','powder_keg'].map(id => makeCardInstance(id)) };
    takeRelic(run, 'salvage_hook');
    ui.screen = 'reward';
  } else if (shot === 'boss') {
    ui.node = run.map.floors[8][0];
    ui.combat = createCombat({ deck: run.deck, hp: 51, maxHp: 72, relics: run.relics,
      enemyIds: ['undertaker'], rng: run.rng, floor: 8, isBoss: true });
    const boss = ui.combat.enemies[0];
    boss.hp = 71; boss.phase = 2; boss.strength = 2; boss.wet = 2; boss.marked = 8;
    ui.combat.player.sinking = 3;
    ui.combat.player.block = 9;
    ui.combat.hand = ['floodgate','lead_ballast','rip_current','moonpull','heavy_crate','iron_hull','undertow']
      .map((id, i) => makeCardInstance(id, i === 0));
    // restaged mid-fight: LOW tide held by ballast, turn 4, HP consistent
    ui.combat.tide = 'low'; ui.combat.nextTide = 'low'; ui.combat.turn = 4;
    ui.combat.ballastUsed = true; ui.combat.ballastHeavyThisTurn = true;
    run.hp = 51;
    ui.screen = 'combat';
    ui.selectedTarget = 0;
    announce('⚓ Ballast overboard held the LOW tide — SINKING: ballast Weight 2+ every turn!', 999);
  } else { // combat (cover)
    ui.node = run.map.floors[4][1];
    ui.combat = createCombat({ deck: run.deck, hp: 58, maxHp: 72, relics: run.relics,
      enemyIds: ['widow','dock_brute','lantern_thief'], rng: run.rng, floor: 4 });
    ui.combat.enemies[0].wet = 2; ui.combat.enemies[0].hp = 31;
    ui.combat.enemies[1].rusted = 1; ui.combat.enemies[1].hp = 44; ui.combat.enemies[1].block = 0;
    ui.combat.enemies[2].hp = 27; ui.combat.enemies[2].wet = 1; ui.combat.enemies[2].marked = 3;
    ui.combat.player.block = 6;
    ui.combat.turn = 3;
    ui.combat.hand = ['floodgate','iron_hull','rip_current','read_current','heavy_crate','moonpull','chain_shot']
      .map((id, i) => makeCardInstance(id, i === 0));
    ui.screen = 'combat';
    ui.selectedTarget = 0;
    ui.hoverCard = 0;
    announce('FERRY OF THE DROWNED MARKET · 34 cards × 2 faces · HIGH TIDE lit face fires · ballast picks next · 10 relics · 9 floors', 999);
  }
  drainEvents(ui.combat || { events: [] });
}
if (params.get('shot')) stageScreenshot(params.get('shot'));

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const time = now / 1000;
  if (ui.message && time > ui.messageUntil) ui.message = null;
  ui.floaters = ui.floaters.filter(f => (f.age += dt) < 1.2);
  ui.playerFlash = Math.max(0, ui.playerFlash - dt * 2.4);
  if (ui.combat) for (const e of ui.combat.enemies) e.flash = Math.max(0, (e.flash || 0) - dt * 2.6);
  ctx.fillStyle = '#0a0e1a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(viewOffsetX, viewOffsetY);
  ctx.scale(viewScale, viewScale);
  hitboxes = renderGame(ctx, ui, time);
  ctx.restore();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
