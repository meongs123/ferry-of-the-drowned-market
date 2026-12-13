// Ferry of the Drowned Market — entry point. Owns the screen state machine and
// input; the sim (combat.js / run.js) owns every rule, render.js owns every pixel.
import { makeCardInstance } from './cards.js';
import { createCombat, drainEvents, dropAsBallast, endTurn, livingEnemies, playCard } from './combat.js';
import { availableNodes, buyShopCard, buyShopRelic, createRun, enterNode, finishCombat,
  removeDeckCard, restHeal, restUpgrade, rollEvent, rollShopStock, runSummary,
  startNodeCombat, takeRelic, takeRewardCard } from './run.js';
import { RELIC_DEFINITIONS } from './relics.js';
import { PLAY_ZONE, renderGame, VIEW_H, VIEW_W } from './render.js';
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
  overlayScroll: 0, overlayMaxScroll: 0,
  paused: false, muted: false, showHelp: false, message: null, messageUntil: 0,
  floaters: [], playerFlash: 0, tutorialFight: true, fightsStarted: 0,
  // v3 presentation/input only: card drag, tide-flip animation, tutorial panel.
  drag: null, tideAnim: null, prevTide: null, tutorialDismissed: false,
  // v4 presentation only: codex tab + its own scroll (sim untouched).
  codexTab: 'all', codexScroll: 0, codexMaxScroll: 0,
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
  ui.drag = null; ui.tideAnim = null; ui.prevTide = ui.combat.tide;
  drainEvents(ui.combat);
  if (node.type === 'boss') { playSound.bell(); announce('☠ The Undertaker of Boats measures your hull…', 5); }
  else if (node.type === 'elite') announce('Elite! Win a relic — or feed the tax barge.', 4.5);
  else if (ui.fightsStarted === 1) announce('HIGH TIDE: drag a card onto an enemy — the lit ▲ face fires.', 6);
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
      ui.floaters.push({ text: event.blocked >= event.amount ? `Block ${event.amount}` : `-${event.amount - event.blocked}`,
        x: x + (Math.random() - 0.5) * 60, y: 300, age: 0, size: 38, color: '#ffd76a' });
      playSound.hit();
    } else if (event.type === 'playerDamage' && event.amount > event.blocked) {
      ui.floaters.push({ text: `-${event.amount - event.blocked}`, x: 238, y: 330, age: 0, size: 36, color: '#ff8a7a' });
      ui.playerFlash = 1;
      playSound.hurt();
    } else if (event.type === 'playerDamage') playSound.block();
    else if (event.type === 'heal') ui.floaters.push({ text: `+${event.amount} ♥`, x: 238, y: 320, age: 0, size: 30, color: '#a8e6c9' });
    else if (event.type === 'card') playSound.card();
    else if (event.type === 'ballast') { playSound.ballast(); announce(`Ballast overboard. Next tide: ${event.nextTide.toUpperCase()}${event.blockGain ? ` · +${event.blockGain} Block` : ''}`, 3.5); }
    else if (event.type === 'tide') {
      playSound.tide();
      // Render-only sweep + banner when the water actually flips (a ballast
      // hold keeps the tide, so no animation). Input is never blocked.
      if (ui.prevTide && event.tide !== ui.prevTide)
        ui.tideAnim = { tide: event.tide, start: performance.now() / 1000 };
      ui.prevTide = event.tide;
    }
    else if (event.type === 'phase') { playSound.bell(); announce('PHASE 2 — SINKING! Ballast a Weight 2+ card every turn or take damage.', 6); }
    else if (event.type === 'junk') announce(`${event.from} filed junk into your discard pile.`, 3.5);
    else if (event.type === 'steal') announce('Your lantern dims: −1 Energy this turn.', 3.5);
    else if (event.type === 'discard') announce('The gavel falls: cards discarded from your hand.', 3.5);
    else if (event.type === 'cork') announce('The Unsinkable Cork pops you back up at 1 HP!', 5);
  }
}
function tutorialHintForTurn() {
  if (!ui.tutorialFight || ui.fightsStarted !== 1 || !ui.combat) return;
  if (ui.combat.turn === 2) announce('The tide flipped! Now the ▼ LOW faces are lit. Same cards, other side.', 6);
  else if (ui.combat.turn === 3)
    announce('Try Drop as Ballast (B): dump your worst card and choose the next tide.', 6);
}
function doPlaySelected() {
  if (ui.selectedCard === null || !ui.combat) return false;
  if (playCard(ui.combat, ui.selectedCard, ui.selectedTarget)) {
    ui.selectedCard = null;
    spawnFloatersFromEvents();
    if (ui.selectedTarget !== null && !livingEnemies(ui.combat).some(e => e.uid === ui.selectedTarget))
      ui.selectedTarget = livingEnemies(ui.combat)[0]?.uid ?? null;
    afterCombatIfOver();
    return true;
  }
  return false;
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
  openCodex() { ui.screen = 'codex'; ui.codexTab = 'all'; ui.codexScroll = 0; playSound.card(); },
  closeCodex() { ui.screen = 'title'; ui.codexScroll = 0; },
  codexTab(tab) { ui.codexTab = tab; ui.codexScroll = 0; playSound.card(); },
  toggleMute() { ui.muted = !ui.muted; setMuted(ui.muted); },
  viewDeck() { ui.overlay = 'deck'; ui.overlayScroll = 0; },
  viewPile(pile) { ui.overlay = 'pile'; ui.overlayData = pile; ui.overlayScroll = 0; },
  closeOverlay() { ui.overlay = null; ui.overlayScroll = 0; },
  resume() { ui.paused = false; },
  abandonRun() { ui.paused = false; ui.run = createRun(Math.floor(Math.random() * 900000) + 1000); ui.combat = null; ui.fightsStarted = 0; ui.tutorialDismissed = false; ui.drag = null; ui.tideAnim = null; ui.screen = 'title'; },
  newRun() { ui.run = createRun(Math.floor(Math.random() * 900000) + 1000); ui.combat = null; ui.fightsStarted = 0; ui.tutorialFight = true; ui.tutorialDismissed = false; ui.drag = null; ui.tideAnim = null; ui.screen = 'title'; },
  closeTutorial() { ui.tutorialDismissed = true; },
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
  shopRemoveMode() { ui.overlay = 'pickRemove'; ui.overlayScroll = 0; },
  removeCardAt(index) {
    if (removeDeckCard(ui.run, index, ui.shop.removalPrice)) { playSound.ballast(); ui.overlay = null; }
  },
  restHeal() { restHeal(ui.run); playSound.bell(); goToMap(); },
  restUpgradeMode() { ui.overlay = 'pickUpgrade'; ui.overlayScroll = 0; },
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
function enemyUidAt(point) {
  for (let i = hitboxes.length - 1; i >= 0; i--) {
    const hit = hitboxes[i];
    if (hit.action === 'targetEnemy'
      && point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h)
      return hit.data;
  }
  return null;
}
function inPlayZone(point) {
  return point.x >= PLAY_ZONE.x && point.x <= PLAY_ZONE.x + PLAY_ZONE.w
    && point.y >= PLAY_ZONE.y && point.y <= PLAY_ZONE.y + PLAY_ZONE.h;
}
canvas.addEventListener('pointermove', (event) => {
  ui.mouse = toViewCoords(event);
  ui.hoverCard = null; ui.tooltip = null;
  if (ui.drag) {
    const drag = ui.drag;
    drag.x = ui.mouse.x; drag.y = ui.mouse.y;
    if (Math.hypot(ui.mouse.x - drag.startX, ui.mouse.y - drag.startY) > 9) drag.active = true;
    drag.targetUid = enemyUidAt(ui.mouse);
    drag.overZone = inPlayZone(ui.mouse) || drag.targetUid !== null;
    return;
  }
  if (ui.overlay) return;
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
function hitAt(point) {
  for (let i = hitboxes.length - 1; i >= 0; i--) {
    const hit = hitboxes[i];
    if (hit.hoverOnly) continue;
    if (point.x >= hit.x && point.x <= hit.x + hit.w && point.y >= hit.y && point.y <= hit.y + hit.h)
      return hit;
  }
  return null;
}
// Scrollable surfaces: card-grid overlays and the codex screen share the
// wheel / drag / PgDn handling; each keeps its own scroll offset.
const scrollSurface = () => (ui.overlay ? 'overlay' : ui.screen === 'codex' ? 'codex' : null);
function getScroll() { return scrollSurface() === 'codex' ? ui.codexScroll || 0 : ui.overlayScroll || 0; }
function setScroll(value) {
  if (scrollSurface() === 'codex')
    ui.codexScroll = Math.max(0, Math.min(value, ui.codexMaxScroll || 0));
  else ui.overlayScroll = Math.max(0, Math.min(value, ui.overlayMaxScroll || 0));
}
function scrollOverlayBy(delta) { setScroll(getScroll() + delta); }
// A drag past 6px is a scroll, not a click, so card picking and codex tab
// taps still work on a plain tap/click.
let overlayDrag = null;
canvas.addEventListener('wheel', (event) => {
  if (!scrollSurface()) return;
  event.preventDefault();
  scrollOverlayBy(event.deltaY * (event.deltaMode === 1 ? 33 : 1));
}, { passive: false });
canvas.addEventListener('pointerdown', (event) => {
  const point = toViewCoords(event);
  if (scrollSurface()) {
    overlayDrag = { startY: point.y, startScroll: getScroll(), moved: false, point };
    return;
  }
  const hit = hitAt(point);
  // A press on a hand card starts a potential drag and selects the card at
  // once (lift + Play/Ballast panel). A plain click still toggles selection
  // on release; dragging past 9px lifts the card onto the cursor instead.
  if (hit && hit.action === 'card' && ui.screen === 'combat' && !ui.paused && !ui.showHelp) {
    ui.drag = { index: hit.data, startX: point.x, startY: point.y, x: point.x, y: point.y,
      active: false, wasSelected: ui.selectedCard === hit.data, targetUid: null, overZone: false };
    ui.selectedCard = hit.data;
    playSound.card();
    return;
  }
  if (hit) { dispatch(hit.action, hit.data); return; }
  if (ui.screen === 'combat') ui.selectedCard = null;
});
canvas.addEventListener('pointermove', (event) => {
  if (!overlayDrag) return;
  const point = toViewCoords(event);
  const dy = point.y - overlayDrag.startY;
  if (Math.abs(dy) > 6) overlayDrag.moved = true;
  if (overlayDrag.moved) setScroll(overlayDrag.startScroll - dy);
});
addEventListener('pointerup', (event) => {
  if (overlayDrag) {
    const drag = overlayDrag;
    overlayDrag = null;
    if (!drag.moved && scrollSurface()) {
      const hit = hitAt(drag.point);
      if (hit) dispatch(hit.action, hit.data);
    }
    return;
  }
  if (!ui.drag) return;
  const drag = ui.drag;
  ui.drag = null;
  if (ui.screen !== 'combat' || !ui.combat) return;
  if (!drag.active) { // plain click: toggle selection, exactly as before
    if (drag.wasSelected) ui.selectedCard = null;
    return;
  }
  const point = toViewCoords(event);
  const targetUid = enemyUidAt(point);
  if (targetUid !== null || inPlayZone(point)) {
    ui.selectedCard = drag.index;
    if (targetUid !== null) ui.selectedTarget = targetUid;
    if (!doPlaySelected())
      announce('⚠ That face can’t fire now — check the lit tide face and your Energy.', 3.5);
  }
  // Released outside the play zone: drag cancelled, card stays selected so
  // the Play / Ballast panel is still one click away.
});
addEventListener('pointercancel', () => { ui.drag = null; });
addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'm') { dispatch('toggleMute'); return; }
  if (key === 'escape') {
    if (ui.drag) ui.drag = null;
    else if (ui.overlay) ui.overlay = null;
    else if (ui.showHelp) ui.showHelp = false;
    else if (ui.screen === 'codex') dispatch('closeCodex');
    else if (ui.screen !== 'title') ui.paused = !ui.paused;
    return;
  }
  if (scrollSurface() && !ui.paused) {
    if (key === 'pagedown') { event.preventDefault(); scrollOverlayBy(420); }
    else if (key === 'pageup') { event.preventDefault(); scrollOverlayBy(-420); }
    else if (key === 'arrowdown') { event.preventDefault(); scrollOverlayBy(96); }
    else if (key === 'arrowup') { event.preventDefault(); scrollOverlayBy(-96); }
    else if (key === 'home') setScroll(0);
    else if (key === 'end') setScroll(scrollSurface() === 'codex' ? ui.codexMaxScroll || 0 : ui.overlayMaxScroll || 0);
    return;
  }
  if (ui.paused || ui.overlay || ui.drag) return;
  if (ui.screen === 'title' && (key === 'enter' || key === ' ')) { dispatch('startRun'); return; }
  if (ui.screen === 'end' && (key === 'enter' || key === ' ')) { event.preventDefault(); dispatch('newRun'); return; }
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
  if (shot === 'cover') { ui.screen = 'title'; ui.showHelp = false; return; }
  if (shot === 'help') { ui.screen = 'title'; ui.showHelp = true; return; }
  if (shot === 'codex' || shot.startsWith('codex-')) {
    ui.screen = 'codex';
    ui.codexTab = shot === 'codex' ? 'all' : shot.slice('codex-'.length);
    ui.codexScroll = 0;
    return;
  }
  const run = ui.run;
  ui.tutorialDismissed = true; // staged frames stay clean; ?shot=tutorial reopens it
  run.relics = ['tide_bell', 'ballast_stone', 'oar_of_office'];
  run.gold = 148; run.hp = 58; run.floor = 4;
  run.deck = ['oar_strike','bilge_guard','drop_anchor','read_current','floodgate','iron_hull',
    'heavy_crate','rip_current','moonpull','chain_shot','undertow','lead_ballast']
    .map((id, i) => makeCardInstance(id, i % 4 === 0));
  if (shot === 'map') {
    // Rich mid-run chart: walk a real linked path to floor 6 so sailed
    // channels, the live choice and the Undertaker all show at once.
    let node = run.map.floors[0][0];
    for (let f = 0; f < 5; f++) {
      node.visited = true;
      node = run.map.byId[node.next[0]];
    }
    node.visited = true;
    run.currentNodeId = node.id;
    run.floor = node.floor;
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
    // one wave strip only; anchor / chart / shell / crate art carry the rest
    ui.combat.hand = ['floodgate','lead_ballast','barnacle_wall','powder_keg','heavy_crate']
      .map((id, i) => makeCardInstance(id, i === 0));
    // restaged mid-fight: LOW tide held by ballast, turn 4, HP consistent
    ui.combat.tide = 'low'; ui.combat.nextTide = 'low'; ui.combat.turn = 4;
    ui.combat.ballastUsed = true; ui.combat.ballastHeavyThisTurn = true;
    run.hp = 51;
    ui.screen = 'combat';
    ui.selectedTarget = 0;
    announce('Ballast overboard held the LOW tide — SINKING: ballast Weight 2+ every turn!', 999);
  } else if (shot === 'shop') {
    ui.shop = rollShopStock(run);
    ui.screen = 'shop';
  } else if (shot === 'event') {
    ui.event = rollEvent(run);
    ui.eventResult = null;
    ui.screen = 'event';
  } else if (shot === 'deck') {
    // QC staging only (not in shots.json): a 21-card deck scrolled to its
    // last row, proving every card is reachable in the overlay.
    run.deck = [...run.deck, ...run.deck.slice(0, 9)];
    ui.screen = 'map';
    ui.overlay = 'deck';
    ui.overlayScroll = 99999; // clamped to max by the renderer
  } else if (shot === 'end') {
    // QC staging only (not in shots.json): polished run summary.
    run.won = true; run.floor = 8; run.hp = 34;
    ui.summary = { seed: run.seed, won: true, floor: 8, hp: 34, gold: run.gold,
      deckSize: run.deck.length, relics: run.relics.slice(),
      archCount: { current: 4, anchor: 3, cargo: 3, starter: 2, junk: 0 }, fightsWon: 8 };
    ui.screen = 'end';
  } else { // combat (cover); ?shot=tutorial|drag|tide restage it for QC
    if (shot === 'tutorial') { ui.fightsStarted = 1; ui.tutorialDismissed = false; }
    ui.node = run.map.floors[4][1];
    ui.combat = createCombat({ deck: run.deck, hp: 58, maxHp: 72, relics: run.relics,
      enemyIds: ['widow','dock_brute'], rng: run.rng, floor: 4 });
    ui.combat.enemies[0].wet = 2; ui.combat.enemies[0].hp = 31;
    ui.combat.enemies[1].rusted = 1; ui.combat.enemies[1].hp = 44; ui.combat.enemies[1].block = 0;
    ui.combat.player.block = 6;
    ui.combat.turn = 3;
    // one wave strip only; anchor / chart / hull / crate art carry the rest
    ui.combat.hand = ['floodgate','drop_anchor','manifest','iron_hull','heavy_crate']
      .map((id, i) => makeCardInstance(id, i === 0));
    ui.screen = 'combat';
    ui.selectedTarget = 0;
    ui.hoverCard = 0;
    announce('HIGH TIDE — the lit face fires. Drop ballast to pick the next tide.', 999);
    if (shot === 'drag') {
      ui.selectedCard = 0;
      ui.drag = { index: 0, startX: 430, startY: 590, x: 800, y: 330,
        active: true, wasSelected: false, targetUid: 0, overZone: true };
    } else if (shot === 'combat-ballast') {
      // QC staging: Heavy Crate (Weight 3) selected so the live tide gauge
      // and the big HOLD / FLIP ballast panel show their preview state.
      ui.selectedCard = 4;
      ui.hoverCard = null;
    } else if (shot === 'tide') {
      ui.tideAnim = { tide: 'high', start: performance.now() / 1000 - 0.45 };
    }
  }
  ui.prevTide = ui.combat ? ui.combat.tide : null;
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
  if (ui.tideAnim && time - ui.tideAnim.start > 1.5) ui.tideAnim = null;
  canvas.style.cursor = ui.drag?.active ? 'grabbing' : '';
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
