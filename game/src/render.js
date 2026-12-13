// Renderer: reads sim state, draws the drowned market, registers click hitboxes.
// Layout is authored at 1280x720 and scaled by main.js; card text stays >=15px
// at that width so it survives the 768x480 judging thumbnail.
import { cardCost, cardDefinition, cardDisplayName, cardFace } from './cards.js';
import { currentIntent, livingEnemies } from './combat.js';
import { intentSummary } from './enemies.js';
import { RELIC_DEFINITIONS } from './relics.js';
import { nodeLabel } from './map.js';
import { drawCardArtIcon, drawCrate, drawDrownedMarketBackground, drawEnemyFigure,
  drawFerry, drawHangingLantern, roundedRect } from './art.js';

export const VIEW_W = 1280, VIEW_H = 720;
const ROLE_COLORS = { attack: '#b8434f', skill: '#2e8c84', power: '#7a4a9c', curse: '#6a6f78' };
const FONT = 'Georgia, "Times New Roman", serif';

function text(ctx, str, x, y, size, color = '#f2ead2', align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,8,14,0.75)';
  ctx.fillText(str, x + 1.6, y + 1.6);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight = size * 1.22, maxLines = 3) {
  ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const words = str.split(' '); const lines = []; let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => text(ctx, l, x, y + i * lineHeight, size, color));
  return Math.min(lines.length, maxLines);
}
function panel(ctx, x, y, w, h, fill = 'rgba(18,22,38,0.88)', stroke = '#c9a13c') {
  ctx.fillStyle = fill; roundedRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(201,161,60,0.35)'; ctx.lineWidth = 1.2;
  roundedRect(ctx, x + 5, y + 5, w - 10, h - 10, 10); ctx.stroke();
}
function button(ctx, hits, x, y, w, h, label, action, data, opts = {}) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (opts.disabled) { g.addColorStop(0, '#4a4f5a'); g.addColorStop(1, '#33383f'); }
  else if (opts.primary) { g.addColorStop(0, opts.hover ? '#e8b84e' : '#c9a13c'); g.addColorStop(1, '#8c6a14'); }
  else { g.addColorStop(0, opts.hover ? '#3d4a6e' : '#2c3a5e'); g.addColorStop(1, '#1b2748'); }
  ctx.fillStyle = g; roundedRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#6a6f78' : '#f2d98a'; ctx.lineWidth = 2.2; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2, opts.size || 21, opts.disabled ? '#9aa0aa' : (opts.primary ? '#2a1c08' : '#f2ead2'));
  if (!opts.disabled) hits.push({ x, y, w, h, action, data });
}
export function waterLineForTide(tide, time) {
  return (tide === 'high' ? 452 : 512) + Math.sin(time * 0.9) * 4;
}

// ---- a cargo-label card: cream paper, role frame, wax seal, rope, weight crates ----
export function drawCard(ctx, card, x, y, w, h, tide, opts = {}) {
  const def = cardDefinition(card);
  const roleColor = ROLE_COLORS[def.role];
  const W = 150, H = 248; // design space, scaled to the requested box
  ctx.save();
  ctx.translate(x, y); ctx.scale(w / W, h / H);
  if (opts.dim) ctx.globalAlpha = 0.62;
  ctx.fillStyle = 'rgba(4,6,12,0.55)'; roundedRect(ctx, 5, 8, W, H, 13); ctx.fill();
  const paper = ctx.createLinearGradient(0, 0, 0, H);
  paper.addColorStop(0, '#f6efdc'); paper.addColorStop(0.75, '#efe2c4'); paper.addColorStop(1, '#e2d0a8');
  ctx.fillStyle = paper; roundedRect(ctx, 0, 0, W, H, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(150,120,70,0.35)'; ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.moveTo(8, 18 + i * (H / 5));
    ctx.quadraticCurveTo(W / 2, 14 + i * (H / 5), W - 8, 20 + i * (H / 5)); ctx.stroke();
  }
  ctx.strokeStyle = roleColor; ctx.lineWidth = opts.selected ? 7 : 5;
  roundedRect(ctx, 3, 3, W - 6, H - 6, 11); ctx.stroke();
  if (opts.selected) { ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.6; roundedRect(ctx, -3, -3, W + 6, H + 6, 15); ctx.stroke(); }
  ctx.fillStyle = '#8c6a14';
  for (const [cx, cy] of [[11, 11], [W - 11, 11], [11, H - 11], [W - 11, H - 11]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#a8895a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(16, 4); ctx.quadraticCurveTo(W / 2, -13, W - 16, 4); ctx.stroke();
  ctx.fillStyle = roleColor; roundedRect(ctx, 8, 9, W - 16, 34, 8); ctx.fill();
  const name = cardDisplayName(card);
  let nameSize = 18;
  ctx.font = `bold ${nameSize}px ${FONT}`;
  while (ctx.measureText(name).width > W - 26 && nameSize > 11) { nameSize -= 0.5; ctx.font = `bold ${nameSize}px ${FONT}`; }
  text(ctx, name, W / 2, 27, nameSize, '#fff6e0');
  const orb = ctx.createRadialGradient(20, 58, 3, 22, 60, 19);
  orb.addColorStop(0, '#ffe9b0'); orb.addColorStop(1, '#e07b2a');
  ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(22, 60, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, String(cardCost(card)), 22, 61, 21, '#3a2008');
  for (let i = 0; i < def.weight; i++) drawCrate(ctx, W - 30 - i * 21, 48, 19, '#96683c');
  if (def.weight === 0) text(ctx, 'light', W - 22, 58, 12, '#8a7460');
  ctx.fillStyle = 'rgba(220,200,160,0.65)'; roundedRect(ctx, W / 2 - 30, 46, 60, 54, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(140,110,60,0.8)'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.8;
  roundedRect(ctx, W / 2 - 30, 46, 60, 54, 9); ctx.stroke(); ctx.setLineDash([]);
  drawCardArtIcon(ctx, def.art, W / 2, 73, 1.05);
  const faces = [
    { tide: 'high', label: '▲ HIGH', color: '#1d6e8c', bg: 'rgba(70,160,200,0.30)' },
    { tide: 'low', label: '▼ LOW', color: '#8c5a1d', bg: 'rgba(220,170,80,0.32)' },
  ];
  faces.forEach((face, i) => {
    const fy = 108 + i * 56;
    const active = tide === face.tide;
    ctx.fillStyle = active ? face.bg : 'rgba(160,145,115,0.20)';
    roundedRect(ctx, 9, fy, W - 18, 52, 8); ctx.fill();
    ctx.strokeStyle = active ? face.color : 'rgba(130,115,85,0.55)';
    ctx.lineWidth = active ? 3.2 : 1.6;
    roundedRect(ctx, 9, fy, W - 18, 52, 8); ctx.stroke();
    text(ctx, face.label, 40, fy + 12, 14.5, active ? face.color : '#9a8a6e');
    if (active) text(ctx, '● NOW', W - 34, fy + 12, 13.5, face.color);
    const faceText = cardFace(card, face.tide).text;
    // 3-line faces shrink and start higher so they never spill onto the
    // other face's label (e.g. "Deal 13 to ALL. Exhaust.")
    const long = faceText.length > 27;
    wrapText(ctx, faceText, W / 2, long ? fy + 23 : fy + 29, W - 24, long ? 13 : 15.5,
      active ? '#2a2013' : '#7d6f55', long ? 12.5 : 16.5, 3);
  });
  ctx.fillStyle = '#a8323e';
  ctx.beginPath(); ctx.arc(W - 24, H - 17, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.arc(W - 28, H - 22, 4.5, 0, Math.PI * 2); ctx.fill();
  text(ctx, '⚓', W - 24, H - 16, 13, '#f6d9dc');
  // archetype label sits right of the hotkey badge, never under it
  text(ctx, def.arch.toUpperCase(), 40, H - 17, 12.5, '#8a6a3c', 'left');
  if (opts.hotkey) {
    ctx.fillStyle = 'rgba(20,24,40,0.9)'; roundedRect(ctx, 8, H - 29, 24, 24, 6); ctx.fill();
    text(ctx, opts.hotkey, 20, H - 16, 15, '#ffd76a');
  }
  ctx.restore();
}

function drawTopBar(ctx, hits, ui) {
  const run = ui.run;
  ctx.fillStyle = 'rgba(10,13,24,0.82)'; ctx.fillRect(0, 0, VIEW_W, 52);
  ctx.fillStyle = '#c9a13c'; ctx.fillRect(0, 52, VIEW_W, 2.4);
  const inCombat = ui.screen === 'combat' && ui.combat;
  const liveHp = inCombat ? ui.combat.player.hp : run.hp;
  const liveMaxHp = inCombat ? ui.combat.player.maxHp : run.maxHp;
  const liveGold = run.gold + (inCombat ? ui.combat.goldEarned : 0);
  text(ctx, `♥ ${Math.max(0, liveHp)} / ${liveMaxHp}`, 92, 27, 23, '#ff9a8a');
  text(ctx, `🪙 ${liveGold}`, 212, 27, 23, '#ffd76a');
  text(ctx, `Seed ${run.seed}`, 332, 27, 17, '#aebad4');
  run.relics.forEach((relicId, i) => {
    const rx = 452 + i * 46;
    ctx.fillStyle = 'rgba(44,58,94,0.9)'; roundedRect(ctx, rx, 6, 40, 40, 9); ctx.fill();
    ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 1.8; ctx.stroke();
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[relicId].art, rx + 20, 26, 0.72);
    hits.push({ x: rx, y: 6, w: 40, h: 40, action: 'relicInfo', data: relicId, hoverOnly: true });
  });
  button(ctx, hits, VIEW_W - 196, 8, 86, 38, 'Deck', 'viewDeck', null, { size: 18 });
  button(ctx, hits, VIEW_W - 100, 8, 86, 38, ui.muted ? '🔇 M' : '🔊 M', 'toggleMute', null, { size: 18 });
  if (ui.tooltip) {
    const tw = 340, tx = Math.min(ui.mouse.x, VIEW_W - tw - 12);
    panel(ctx, tx, 60, tw, 78);
    wrapText(ctx, ui.tooltip, tx + tw / 2, 88, tw - 24, 16.5, '#f2ead2', 20, 3);
  }
}
// Combat header: the game title at cover-thumbnail size (auto-fit, gold on
// dark) beside the tide banner, so every combat frame names the game and
// the HIGH/LOW TIDE hook stays dominant.
function drawTideBanner(ctx, combat, time) {
  const high = combat.tide === 'high';
  const cy = 94;
  panel(ctx, 14, cy - 34, 792, 68, 'rgba(12,16,30,0.92)', '#c9a13c');
  const title = 'FERRY OF THE DROWNED MARKET';
  let titleSize = 52;
  ctx.font = `bold ${titleSize}px ${FONT}`;
  while (ctx.measureText(title).width > 756 && titleSize > 30) {
    titleSize -= 1; ctx.font = `bold ${titleSize}px ${FONT}`;
  }
  text(ctx, title, 410, cy + 1, titleSize, '#ffd76a');
  const tx = 818, tw = 448;
  panel(ctx, tx, cy - 34, tw, 68, high ? 'rgba(16,52,74,0.94)' : 'rgba(66,44,16,0.94)',
    high ? '#5cc4e8' : '#e8b84e');
  text(ctx, high ? '🌊 HIGH TIDE' : '🏖 LOW TIDE', tx + 142, cy - 9, 33, high ? '#bdeaff' : '#ffe2a0');
  text(ctx, `next: ${combat.nextTide.toUpperCase()} · turn ${combat.turn}`, tx + 142, cy + 20, 16.5, '#d8e2f2');
  const gx = tx + 296, gw = 132;
  ctx.strokeStyle = '#d8e2f2'; ctx.lineWidth = 2.4;
  roundedRect(ctx, gx, cy - 24, gw, 48, 8); ctx.stroke();
  const level = high ? 0.82 : 0.3, waveOff = Math.sin(time * 2.2) * 4;
  ctx.fillStyle = high ? 'rgba(70,170,220,0.85)' : 'rgba(220,170,80,0.85)';
  ctx.beginPath();
  ctx.moveTo(gx + 3, cy + 21);
  ctx.lineTo(gx + 3, cy + 21 - 42 * level + waveOff * 0.4);
  ctx.quadraticCurveTo(gx + gw / 2, cy + 13 - 42 * level - waveOff, gx + gw - 3, cy + 21 - 42 * level + waveOff * 0.4);
  ctx.lineTo(gx + gw - 3, cy + 21); ctx.closePath(); ctx.fill();
  text(ctx, high ? '▲▲' : '▼', gx + gw / 2, cy + 2, 19, '#ffffff');
}
function drawHealthBar(ctx, x, y, w, hp, maxHp, block) {
  ctx.fillStyle = 'rgba(8,10,18,0.85)'; roundedRect(ctx, x, y, w, 24, 8); ctx.fill();
  const frac = Math.max(0, hp / maxHp);
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, frac > 0.35 ? '#c33f2e' : '#8c1d1d'); g.addColorStop(1, '#e86a4e');
  ctx.fillStyle = g;
  if (frac > 0) { roundedRect(ctx, x + 2, y + 2, (w - 4) * frac, 20, 6); ctx.fill(); }
  text(ctx, `${Math.max(0, hp)} / ${maxHp}`, x + w / 2, y + 13, 17, '#ffffff');
  if (block > 0) {
    ctx.fillStyle = '#3d6e9c'; roundedRect(ctx, x + w - 60, y - 16, 64, 27, 8); ctx.fill();
    ctx.strokeStyle = '#bdeaff'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, `🛡 ${block}`, x + w - 28, y - 2, 17, '#eaf6ff');
  }
}
function statusChips(ctx, x, y, statuses, maxWidth = Infinity) {
  if (!statuses.length) return 0;
  ctx.font = `bold 15px ${FONT}`;
  const widths = statuses.map(([label]) => ctx.measureText(label).width + 18);
  const total = widths.reduce((a, w) => a + w, 0) + (statuses.length - 1) * 7;
  let cx = total <= maxWidth ? x + (maxWidth - total) / 2 : x;
  cx = Math.max(8, Math.min(cx, VIEW_W - 8 - Math.min(total, maxWidth)));
  let cy = y, rowStart = cx;
  statuses.forEach(([label, color], i) => {
    const w = widths[i];
    if (cx > rowStart && cx + w > rowStart + maxWidth) { cx = rowStart; cy += 29; }
    ctx.fillStyle = 'rgba(12,16,28,0.88)'; roundedRect(ctx, cx, cy, w, 25, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke();
    text(ctx, label, cx + w / 2, cy + 13.5, 15, color);
    cx += w + 7;
  });
  return cy - y + 25;
}

// ---- combat screen ----
function drawCombatScreen(ctx, hits, ui, time) {
  const combat = ui.combat, p = combat.player;
  const waterY = waterLineForTide(combat.tide, time);
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, waterY, time);
  drawTopBar(ctx, hits, ui);
  drawTideBanner(ctx, combat, time);
  // ferry (left) floats with the tide; its plate stays clear of the hand zone
  drawFerry(ctx, 238, waterY - 58, 0.92, time, ui.playerFlash);
  drawHealthBar(ctx, 64, waterY + 14, 216, p.hp, p.maxHp, p.block);
  const pStatuses = [];
  if (p.anchored) pStatuses.push(['⚓ Anchored', '#bdeaff']);
  if (p.wet > 0) pStatuses.push([`💧 Wet ${p.wet} +2/hit`, '#7cc4e8']);
  if (p.sinking > 0) pStatuses.push([`🫧 SINKING ${p.sinking}`, '#ff8a7a']);
  if (p.strength > 0) pStatuses.push([`💪 +${p.strength}`, '#ffd76a']);
  if (combat.powers.chart) pStatuses.push(['🗺 Chart', '#a8e6c9']);
  if (combat.powers.spring) pStatuses.push(['🌙 Spring', '#ffe2a0']);
  if (combat.powers.holdfast) pStatuses.push(['⚓ Hold Fast', '#bdeaff']);
  if (combat.powers.manifest) pStatuses.push(['📜 Manifest', '#e8b8ff']);
  statusChips(ctx, 64, waterY + 42, pStatuses, 216);
  // Enemies stand on pier platforms at a fixed height in BOTH tides, so the
  // name/HP/status plate (drawn after the hand, top layer) always sits above
  // the hand top edge (468) and is never covered by cards.
  const alive = livingEnemies(combat);
  const slots = alive.length === 1 ? [920] : alive.length === 2 ? [790, 1040] : [700, 920, 1120];
  const plates = [];
  alive.forEach((enemy, i) => {
    const ex = slots[i] || 920;
    const isBoss = enemy.id === 'undertaker';
    const scale = isBoss ? 0.78 : 0.94;
    const ey = 362;
    // pier posts from the raft down to the waterline (tide moves, pier does not)
    ctx.strokeStyle = '#4c3420'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const px of [ex - 72, ex + 72]) {
      ctx.beginPath(); ctx.moveTo(px, ey + 44); ctx.lineTo(px, waterY + 16); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(76,52,32,0.75)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(ex - 72, ey + 78); ctx.lineTo(ex + 72, waterY + 4);
    ctx.moveTo(ex + 72, ey + 78); ctx.lineTo(ex - 72, waterY + 4); ctx.stroke();
    drawEnemyFigure(ctx, enemy.art, ex, ey, scale, time, Math.max(0, enemy.flash || 0));
    if (ui.selectedTarget === enemy.uid) {
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.ellipse(ex, ey - 56, 104 * scale, 128 * scale, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, '🎯', ex - 116, ey - 96, 24);
    }
    hits.push({ x: ex - 110, y: 178, w: 220, h: 272, action: 'targetEnemy', data: enemy.uid });
    // intent panel lifted clear of the head/face, exact after Rusted + your Wet
    const intent = currentIntent(enemy);
    const summary = intentSummary(intent, enemy.strength, enemy.rusted, p.wet);
    ctx.font = `bold 23px ${FONT}`;
    const bw = Math.max(150, ctx.measureText(summary).width + 36);
    const bx = Math.max(8, Math.min(ex - bw / 2, VIEW_W - bw - 8)), by = 182;
    panel(ctx, bx, by, bw, 54, 'rgba(52,18,22,0.94)', '#e86a4e');
    text(ctx, summary, bx + bw / 2, by + 19, 24, '#ffe2d8');
    text(ctx, intent.label, bx + bw / 2, by + 41, 15.5, '#f2b8a8');
    const eStatuses = [];
    if (enemy.wet > 0) eStatuses.push([`💧 Wet ${enemy.wet}`, '#7cc4e8']);
    if (enemy.rusted > 0) eStatuses.push([`🦀 Rusted ${enemy.rusted}`, '#e8a86a']);
    if (enemy.marked > 0) eStatuses.push([`🏷 +${enemy.marked}`, '#ffd76a']);
    if (enemy.strength > 0) eStatuses.push([`💪 +${enemy.strength}`, '#ff9a8a']);
    if (enemy.phase === 2) eStatuses.push(['🫧 PHASE 2', '#ff8a7a']);
    plates.push({ enemy, ex, eStatuses });
  });
  // energy lantern orbs (big)
  for (let i = 0; i < Math.max(3, p.energy); i++) {
    const ox = 58 + i * 58, oy = 618;
    const lit = i < p.energy;
    if (lit) drawHangingLantern(ctx, ox, oy - 26, 0.92, time + i);
    else {
      ctx.fillStyle = 'rgba(40,44,56,0.9)';
      ctx.beginPath(); ctx.ellipse(ox, oy - 12, 15, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6a6f78'; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  text(ctx, `ENERGY ${p.energy}`, 116, 672, 19, '#ffd76a');
  // pile counters (clickable)
  const piles = [
    ['🂠 Draw', combat.drawPile.length, 'viewPile', 'draw'],
    ['♻ Discard', combat.discardPile.length, 'viewPile', 'discard'],
    ['🔥 Exhaust', combat.exhaustPile.length, 'viewPile', 'exhaust'],
  ];
  piles.forEach(([label, count, action, data], i) => {
    const px = 16, py = 150 + i * 58;
    panel(ctx, px, py, 128, 50, 'rgba(18,22,38,0.85)');
    text(ctx, label, px + 64, py + 16, 16, '#aebad4');
    text(ctx, String(count), px + 64, py + 37, 20, '#f2ead2');
    hits.push({ x: px, y: py, w: 128, h: 50, action, data });
  });
  // Hand: dynamic overlap inside a safe zone (296..1096) that never reaches
  // END TURN or the screen edge, up to the 10-card hand cap. Each card owns a
  // clickable column; hovered/selected cards lift and draw on top, fully visible.
  const hand = combat.hand;
  const cardW = 150, cardH = 248;
  const zoneLeft = 296, zoneRight = 1096;
  const step = hand.length <= 1 ? cardW + 8
    : Math.min(cardW + 8, (zoneRight - zoneLeft - cardW) / (hand.length - 1));
  const totalW = hand.length ? cardW + (hand.length - 1) * step : 0;
  const startX = (zoneLeft + zoneRight) / 2 - totalW / 2;
  const drawOrder = hand.map((_, i) => i).sort((a, b) =>
    (a === ui.selectedCard ? 2 : a === ui.hoverCard ? 1 : 0)
    - (b === ui.selectedCard ? 2 : b === ui.hoverCard ? 1 : 0));
  for (const i of drawOrder) {
    const card = hand[i];
    const cx = startX + i * step;
    const hovered = ui.hoverCard === i, selected = ui.selectedCard === i;
    const lift = selected ? 28 : hovered ? 18 : 0;
    const cy = VIEW_H - cardH - 4 - lift;
    const playable = cardCost(card) <= p.energy && !cardFace(card, combat.tide).fx.unplayable;
    drawCard(ctx, card, cx, cy, cardW, cardH, combat.tide,
      { selected, dim: !playable && !selected, hotkey: i < 10 ? String((i + 1) % 10) : null });
    const hitW = i < hand.length - 1 ? step : cardW;
    hits.push({ x: cx, y: cy, w: hitW, h: cardH, action: 'card', data: i, hoverCard: i });
  }
  // enemy plates on the top layer, above the hand in both tides
  const chipMaxW = alive.length === 1 ? 360 : alive.length === 2 ? 300 : 216;
  for (const { enemy, ex, eStatuses } of plates) {
    text(ctx, enemy.name, ex, 382, 20, '#f2ead2');
    drawHealthBar(ctx, ex - 92, 394, 184, enemy.hp, enemy.maxHp, enemy.block);
    statusChips(ctx, ex - chipMaxW / 2, 424, eStatuses, chipMaxW);
  }
  // selected-card actions: play / ballast hold / ballast flip
  if (ui.selectedCard !== null && hand[ui.selectedCard]) {
    const card = hand[ui.selectedCard];
    const def = cardDefinition(card);
    const ax = VIEW_W / 2 - 330, ay = 300;
    panel(ctx, ax, ay, 660, 86, 'rgba(14,18,32,0.94)');
    text(ctx, `${cardDisplayName(card)} — ${combat.tide.toUpperCase()} face: ${cardFace(card, combat.tide).text}`,
      VIEW_W / 2, ay + 22, 18.5, '#f2ead2');
    const canPlay = cardCost(card) <= p.energy && !cardFace(card, combat.tide).fx.unplayable;
    button(ctx, hits, ax + 18, ay + 40, 196, 38, `▶ Play (${cardCost(card)}⚡)`, 'playSelected', null,
      { primary: true, size: 18, disabled: !canPlay });
    const ballastLabel = def.weight >= 2 ? `⚓ Ballast +3🛡` : '⚓ Ballast';
    button(ctx, hits, ax + 228, ay + 40, 196, 38, `${ballastLabel}: hold tide`, 'ballastHold', null,
      { size: 17, disabled: combat.ballastUsed });
    button(ctx, hits, ax + 438, ay + 40, 204, 38, `${ballastLabel}: flip tide`, 'ballastFlip', null,
      { size: 17, disabled: combat.ballastUsed });
  }
  // ballast hint + end turn (big)
  if (!combat.ballastUsed)
    wrapText(ctx, '⚓ Ballast ready (B)', VIEW_W - 92, 452, 150, 15.5, '#bdeaff', 19, 2);
  else text(ctx, '⚓ Ballast spent', VIEW_W - 92, 452, 15.5, '#8a94aa');
  button(ctx, hits, VIEW_W - 172, 486, 160, 104, 'END TURN ⏭', 'endTurn', null, { primary: true, size: 20 });
  text(ctx, 'Space', VIEW_W - 92, 612, 15, '#aebad4');
  // tutorial / message line (auto-shrinks so long announces fit the panel)
  if (ui.message) {
    panel(ctx, VIEW_W / 2 - 430, 134, 860, 42, 'rgba(20,34,52,0.92)', '#5cc4e8');
    let msgSize = 19;
    ctx.font = `bold ${msgSize}px ${FONT}`;
    while (ctx.measureText(ui.message).width > 828 && msgSize > 13) {
      msgSize -= 0.5; ctx.font = `bold ${msgSize}px ${FONT}`;
    }
    text(ctx, ui.message, VIEW_W / 2, 156, msgSize, '#dff2ff');
  }
  // floating damage numbers
  for (const floater of ui.floaters) {
    const alpha = Math.max(0, 1 - floater.age / 1.15);
    ctx.globalAlpha = alpha;
    text(ctx, floater.text, floater.x, floater.y - floater.age * 56, floater.size || 34, floater.color);
    ctx.globalAlpha = 1;
  }
}

// ---- title screen ----
function drawTitleScreen(ctx, hits, ui, time) {
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 500, time);
  drawFerry(ctx, 300, 432, 1.05, time);
  drawEnemyFigure(ctx, 'undertaker', 1010, 436, 1.0, time);
  panel(ctx, 290, 84, 700, 252, 'rgba(12,16,30,0.88)');
  text(ctx, 'FERRY OF THE', VIEW_W / 2, 138, 44, '#aebad4');
  text(ctx, 'DROWNED MARKET', VIEW_W / 2, 192, 64, '#ffd76a');
  wrapText(ctx, 'Every card has two faces — HIGH TIDE and LOW TIDE. The water flips each turn. ' +
    'Drop cargo as ballast to choose the next tide, and ferry the dead past the Undertaker.',
    VIEW_W / 2, 248, 640, 20, '#e8e2d2', 26, 3);
  text(ctx, `Seed ${ui.run.seed} · 9-floor river · ~15 min run`, VIEW_W / 2, 316, 17, '#aebad4');
  button(ctx, hits, VIEW_W / 2 - 170, 368, 340, 72, '⚓ SET SAIL', 'startRun', null, { primary: true, size: 30 });
  button(ctx, hits, VIEW_W / 2 - 170, 456, 340, 52, 'How to play', 'howToPlay', null, { size: 21 });
  if (ui.showHelp) {
    panel(ctx, 240, 120, 800, 480, 'rgba(12,16,30,0.97)');
    text(ctx, 'HOW TO FERRY', VIEW_W / 2, 162, 34, '#ffd76a');
    const lines = [
      '🌊 The tide flips every turn. Only the lit face of each card fires.',
      '⚓ Drop as Ballast (B, once/turn): discard a card, choose next tide.',
      '     Weight 2+ crates also grant 3 Block. Heavy junk is good ballast!',
      '🔦 3 Energy, 5 cards a turn. Enemy intent is exact — plan around it.',
      '🗺 Sail 9 floors: fights, elites (relic!), shops, dry docks, events.',
      '💧 Wet = +2 damage per hit taken. 🦀 Rusted = deals 2 less.',
      '🏷 Marked = next hit deals bonus. ⚓ Anchored = Block survives.',
      '⌨ 1–9,0 select card · Enter play · Space end turn · Esc pause · M mute',
      'Click an enemy to target it. Click piles to inspect them.',
    ];
    lines.forEach((line, i) => text(ctx, line, VIEW_W / 2, 212 + i * 38, 20.5, '#e8e2d2'));
    button(ctx, hits, VIEW_W / 2 - 110, 552, 220, 44, 'Close', 'closeHelp', null, { primary: true, size: 20 });
  }
}

// ---- river map screen ----
const NODE_ICONS = { combat: '⚔', elite: '👑', event: '🏮', shop: '🛒', rest: '🔥', boss: '☠' };
const NODE_COLORS = { combat: '#b8434f', elite: '#c9a13c', event: '#7a4a9c', shop: '#2e8c84', rest: '#e07b2a', boss: '#8c1d1d' };
function mapNodePosition(node, floorCount) {
  const x = 132 + node.floor * ((VIEW_W - 264) / (floorCount - 1));
  const siblings = node.siblingCount || 1;
  const y = VIEW_H / 2 + (node.col - (siblings - 1) / 2) * 132 + 8;
  return { x, y };
}
// Map label on its own dark pill: readable over stall awnings and water,
// and visually tied to its node instead of floating over the row below.
function labelPill(ctx, str, x, y, size, color, border) {
  ctx.font = `bold ${size}px ${FONT}`;
  const w = ctx.measureText(str).width + 18;
  const px = Math.max(6, Math.min(x - w / 2, VIEW_W - w - 6));
  ctx.fillStyle = 'rgba(8,11,22,0.86)';
  roundedRect(ctx, px, y - size * 0.78, w, size * 1.56, 9); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 1.4; ctx.stroke();
  text(ctx, str, px + w / 2, y + 1, size, color);
}
function drawMapScreen(ctx, hits, ui, time) {
  const run = ui.run, map = run.map;
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 604, time);
  // dim veil: the market stays as backdrop, nodes/labels own the foreground
  ctx.fillStyle = 'rgba(6,10,20,0.38)'; ctx.fillRect(0, 54, VIEW_W, VIEW_H - 54);
  drawTopBar(ctx, hits, ui);
  text(ctx, '🗺 THE RIVER UP', VIEW_W / 2, 88, 36, '#ffd76a');
  text(ctx, 'Choose your channel. Elites pay relics; safe water pays in skin.',
    VIEW_W / 2, 122, 18.5, '#d8e2f2');
  const reachable = new Set(ui.reachableIds);
  for (const floor of map.floors) floor.forEach(n => { n.siblingCount = floor.length; });
  // channels (edges)
  for (const floor of map.floors) for (const node of floor) {
    const from = mapNodePosition(node, map.floors.length);
    for (const nextId of node.next) {
      const to = mapNodePosition(map.byId[nextId], map.floors.length);
      const active = run.currentNodeId === node.id || (!run.currentNodeId && node.floor === 0);
      ctx.strokeStyle = active ? 'rgba(255,215,106,0.85)' : 'rgba(150,180,220,0.4)';
      ctx.lineWidth = active ? 4 : 2.4;
      ctx.setLineDash([8, 7]); ctx.lineDashOffset = -time * 22;
      ctx.beginPath(); ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo((from.x + to.x) / 2, (from.y + to.y) / 2 + 26, to.x, to.y); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const floor of map.floors) for (const node of floor) {
    const { x, y } = mapNodePosition(node, map.floors.length);
    const isReachable = reachable.has(node.id);
    const isCurrent = run.currentNodeId === node.id;
    const r = node.type === 'boss' ? 46 : 36;
    if (isReachable) {
      const pulse = 1 + Math.sin(time * 3.4) * 0.09;
      ctx.strokeStyle = 'rgba(255,215,106,0.9)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, r * pulse + 7, 0, Math.PI * 2); ctx.stroke();
    }
    const g = ctx.createRadialGradient(x - 10, y - 12, 4, x, y, r);
    g.addColorStop(0, '#f6efdc'); g.addColorStop(1, '#d8c49a');
    ctx.fillStyle = node.visited && !isCurrent ? 'rgba(120,125,140,0.9)' : g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = NODE_COLORS[node.type]; ctx.lineWidth = isCurrent ? 6 : 4; ctx.stroke();
    text(ctx, NODE_ICONS[node.type], x, y + 2, node.type === 'boss' ? 40 : 31);
    labelPill(ctx, nodeLabel(node.type), x, node.type === 'boss' ? y - r - 21 : y + r + 19, 16,
      isReachable ? '#ffd76a' : '#dbe4f4',
      isReachable ? 'rgba(255,215,106,0.85)' : 'rgba(150,170,205,0.45)');
    if (isCurrent) labelPill(ctx, '⛵ you', x, y - r - 20, 16.5, '#ffd76a', 'rgba(255,215,106,0.9)');
    if (isReachable) hits.push({ x: x - r - 8, y: y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, action: 'mapNode', data: node.id });
  }
  text(ctx, `Floor ${Math.max(0, run.floor) + 1} of 9 · deck ${run.deck.length} cards · ${run.relics.length} relics`,
    VIEW_W / 2, VIEW_H - 34, 18, '#aebad4');
}

// ---- reward / shop / rest / event / end screens ----
function drawRewardScreen(ctx, hits, ui, time) {
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 540, time);
  drawTopBar(ctx, hits, ui);
  const reward = ui.reward;
  text(ctx, '🎁 SALVAGE', VIEW_W / 2, 104, 42, '#ffd76a');
  text(ctx, `+${reward.goldReward} gold. Take one cargo label — or skip for 15 gold.`,
    VIEW_W / 2, 146, 20, '#e8e2d2');
  if (reward.relic) {
    panel(ctx, VIEW_W / 2 - 320, 168, 640, 64, 'rgba(66,44,16,0.94)', '#e8b84e');
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[reward.relic].art, VIEW_W / 2 - 272, 200, 1.0);
    text(ctx, `Relic claimed: ${RELIC_DEFINITIONS[reward.relic].name}`, VIEW_W / 2 + 20, 188, 21, '#ffd76a');
    text(ctx, RELIC_DEFINITIONS[reward.relic].text, VIEW_W / 2 + 20, 216, 16.5, '#e8e2d2');
  }
  const cardW = 196, cardH = 288, gap = 34;
  const startX = VIEW_W / 2 - (cardW * 3 + gap * 2) / 2;
  reward.cardChoices.forEach((card, i) => {
    const cx = startX + i * (cardW + gap);
    const lift = ui.hoverCard === i ? 16 : 0;
    drawCard(ctx, card, cx, 252 - lift, cardW, cardH, 'high', {});
    hits.push({ x: cx, y: 252 - lift, w: cardW, h: cardH, action: 'takeReward', data: i, hoverCard: i });
  });
  button(ctx, hits, VIEW_W / 2 - 150, 574, 300, 58, 'Skip (+15 🪙)', 'skipReward', null, { size: 22 });
}
function drawShopScreen(ctx, hits, ui, time) {
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 540, time);
  drawTopBar(ctx, hits, ui);
  const stock = ui.shop;
  text(ctx, '🏮 NIGHT MARKET', VIEW_W / 2, 100, 40, '#ffd76a');
  text(ctx, `“Everything floats, ferryman. Even prices.”  You have ${ui.run.gold} 🪙`,
    VIEW_W / 2, 140, 19, '#e8e2d2');
  const cardW = 180, cardH = 264, gap = 30;
  const startX = 120;
  stock.cards.forEach((item, i) => {
    const cx = startX + i * (cardW + gap);
    const afford = ui.run.gold >= item.price;
    drawCard(ctx, item.card, cx, 176, cardW, cardH, 'high', { dim: !afford });
    button(ctx, hits, cx + 16, 456, cardW - 32, 46, `Buy ${item.price} 🪙`, 'buyCard', i,
      { size: 19, disabled: !afford, primary: afford });
  });
  if (stock.relic) {
    const rx = 830;
    panel(ctx, rx, 176, 330, 264, 'rgba(66,44,16,0.92)', '#e8b84e');
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[stock.relic.id].art, rx + 165, 248, 1.7);
    text(ctx, RELIC_DEFINITIONS[stock.relic.id].name, rx + 165, 316, 23, '#ffd76a');
    wrapText(ctx, RELIC_DEFINITIONS[stock.relic.id].text, rx + 165, 352, 290, 17.5, '#e8e2d2', 22, 2);
    button(ctx, hits, rx + 55, 456, 220, 46, `Buy relic ${stock.relic.price} 🪙`, 'buyRelic', null,
      { size: 19, disabled: ui.run.gold < stock.relic.price, primary: ui.run.gold >= stock.relic.price });
  }
  button(ctx, hits, 120, 540, 330, 56, `🗑 Remove a card (${stock.removalPrice} 🪙)`, 'shopRemoveMode', null,
    { size: 20, disabled: ui.run.gold < stock.removalPrice });
  button(ctx, hits, VIEW_W - 420, 540, 300, 64, '⛵ Sail on', 'leaveNode', null, { primary: true, size: 25 });
}
function drawRestScreen(ctx, hits, ui, time) {
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 500, time);
  drawTopBar(ctx, hits, ui);
  drawFerry(ctx, 330, 420, 1.0, time);
  text(ctx, '🔥 DRY DOCK', VIEW_W / 2, 104, 42, '#ffd76a');
  text(ctx, 'Tar, rope, and one quiet hour. Choose:', VIEW_W / 2, 148, 20, '#e8e2d2');
  panel(ctx, 620, 210, 470, 300);
  text(ctx, `♥ ${ui.run.hp} / ${ui.run.maxHp}`, 855, 262, 30, '#ff9a8a');
  button(ctx, hits, 680, 300, 350, 64, '🛏 Rest — heal 30%', 'restHeal', null, { primary: true, size: 20 });
  button(ctx, hits, 680, 386, 350, 64, '🔨 Upgrade a card (+)', 'restUpgradeMode', null, { size: 23 });
  text(ctx, 'Upgraded cards hit harder on both tide faces.', 855, 478, 16.5, '#aebad4');
}
function drawEventScreen(ctx, hits, ui, time) {
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, 520, time);
  drawTopBar(ctx, hits, ui);
  const event = ui.event;
  panel(ctx, 290, 120, 700, 440);
  text(ctx, '🏮', VIEW_W / 2, 176, 40);
  text(ctx, event.title, VIEW_W / 2, 224, 36, '#ffd76a');
  wrapText(ctx, event.text, VIEW_W / 2, 272, 620, 20, '#e8e2d2', 27, 3);
  if (ui.eventResult) {
    wrapText(ctx, ui.eventResult, VIEW_W / 2, 380, 620, 21, '#bdeaff', 28, 3);
    button(ctx, hits, VIEW_W / 2 - 150, 470, 300, 60, '⛵ Sail on', 'leaveNode', null, { primary: true, size: 24 });
  } else {
    event.choices.forEach((choice, i) => {
      button(ctx, hits, 370, 348 + i * 66, 540, 54, choice.label, 'eventChoice', i,
        { size: 19, disabled: !choice.can(ui.run) });
    });
  }
}
function drawEndScreen(ctx, hits, ui, time) {
  const run = ui.run, summary = ui.summary;
  drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, run.won ? 540 : 430, time);
  if (run.won) drawFerry(ctx, 300, 470, 1.0, time);
  else drawEnemyFigure(ctx, 'undertaker', 980, 380, 1.05, time);
  panel(ctx, 330, 96, 620, 430, 'rgba(12,16,30,0.94)');
  text(ctx, run.won ? '🌅 DAWN CROSSING' : '🫧 THE FERRY SINKS', VIEW_W / 2, 152, 40,
    run.won ? '#ffd76a' : '#ff9a8a');
  wrapText(ctx, run.won
    ? 'The Undertaker tips his hat and rows the other way. The market lights come up one by one.'
    : 'The water takes the manifest, the cargo, and almost you. The lantern floats on without you.',
    VIEW_W / 2, 202, 540, 19, '#e8e2d2', 25, 3);
  const rows = [
    `Seed ${summary.seed} · reached floor ${summary.floor + 1} of 9 · ${summary.fightsWon} fights won`,
    `Deck ${summary.deckSize} cards — Current ${summary.archCount.current} · Anchor ${summary.archCount.anchor} · Cargo ${summary.archCount.cargo} · junk ${summary.archCount.junk}`,
    `Relics: ${summary.relics.length ? summary.relics.map(id => RELIC_DEFINITIONS[id].name).join(', ') : 'none'}`,
    `Hull ${Math.max(0, summary.hp)} HP · ${summary.gold} gold left in the till`,
  ];
  rows.forEach((row, i) => wrapText(ctx, row, VIEW_W / 2, 282 + i * 52, 560, 18.5, '#d8e2f2', 23, 2));
  button(ctx, hits, VIEW_W / 2 - 190, 556, 380, 68, '⚓ NEW RUN (new seed)', 'newRun', null,
    { primary: true, size: 25 });
}

// ---- overlays: pile/deck viewer, card picker, pause ----
// The grid scrolls (wheel / drag / PgDn / arrows — input in main.js) so
// EVERY card is reachable, not just the first two rows. ui.overlayScroll is
// clamped here each frame; ui.overlayMaxScroll is published for the input
// handlers. Hitboxes are clipped to the viewport and keep the true index.
function drawCardGridOverlay(ctx, hits, ui, title, cards, action, note) {
  ctx.fillStyle = 'rgba(6,8,16,0.82)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 70, 66, VIEW_W - 140, VIEW_H - 120, 'rgba(14,18,32,0.97)');
  text(ctx, title, VIEW_W / 2, 104, 30, '#ffd76a');
  if (note) text(ctx, note, VIEW_W / 2, 136, 17, '#aebad4');
  const cardW = 142, cardH = 212, perRow = 7, gapX = 10, rowH = cardH + 12;
  const viewX = 84, viewY = 152, viewW = VIEW_W - 168 - 22, viewH = 458;
  const startX = viewX + (viewW - (perRow * cardW + (perRow - 1) * gapX)) / 2;
  const rows = Math.ceil(cards.length / perRow);
  const contentH = rows ? rows * cardH + (rows - 1) * 12 : 0;
  const maxScroll = Math.max(0, contentH - viewH);
  ui.overlayMaxScroll = maxScroll;
  ui.overlayScroll = Math.max(0, Math.min(ui.overlayScroll || 0, maxScroll));
  const scroll = ui.overlayScroll;
  ctx.save();
  ctx.beginPath(); ctx.rect(viewX - 6, viewY - 4, viewW + 12, viewH + 8); ctx.clip();
  let firstShown = -1, lastShown = -1;
  cards.forEach((card, i) => {
    const cx = startX + (i % perRow) * (cardW + gapX);
    const cy = viewY + Math.floor(i / perRow) * rowH - scroll;
    if (cy + cardH < viewY || cy > viewY + viewH) return;
    // counter counts substantially visible cards, not scroll-peek slivers
    if (cy + cardH > viewY + 48 && cy < viewY + viewH - 48) {
      if (firstShown < 0) firstShown = i;
      lastShown = i;
    }
    drawCard(ctx, card, cx, cy, cardW, cardH, ui.combat ? ui.combat.tide : 'high', {});
    if (action) {
      const hy = Math.max(cy, viewY), hh = Math.min(cy + cardH, viewY + viewH) - hy;
      if (hh > 24) hits.push({ x: cx, y: hy, w: cardW, h: hh, action, data: i });
    }
  });
  ctx.restore();
  if (maxScroll > 0) {
    const trackX = VIEW_W - 96;
    ctx.fillStyle = 'rgba(90,105,140,0.35)';
    roundedRect(ctx, trackX, viewY, 10, viewH, 5); ctx.fill();
    const thumbH = Math.max(52, viewH * viewH / contentH);
    const thumbY = viewY + (viewH - thumbH) * (scroll / maxScroll);
    ctx.fillStyle = '#c9a13c';
    roundedRect(ctx, trackX, thumbY, 10, thumbH, 5); ctx.fill();
    text(ctx, `Cards ${firstShown + 1}–${lastShown + 1} of ${cards.length} — scroll, drag or PgDn for the rest`,
      92, VIEW_H - 74, 16.5, '#aebad4', 'left');
  }
  if (!cards.length) text(ctx, '(empty)', VIEW_W / 2, 330, 22, '#aebad4');
  button(ctx, hits, VIEW_W / 2 - 100, VIEW_H - 96, 200, 44, 'Close (Esc)', 'closeOverlay', null, { size: 19 });
}
function drawPauseOverlay(ctx, hits, ui) {
  ctx.fillStyle = 'rgba(6,8,16,0.78)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 260, 190, 520, 330, 'rgba(14,18,32,0.97)');
  text(ctx, '⏸ MOORED', VIEW_W / 2, 244, 38, '#ffd76a');
  text(ctx, `Seed ${ui.run.seed} · floor ${Math.max(0, ui.run.floor) + 1} of 9`, VIEW_W / 2, 288, 18, '#aebad4');
  button(ctx, hits, VIEW_W / 2 - 170, 322, 340, 56, '▶ Resume (Esc)', 'resume', null, { primary: true, size: 22 });
  button(ctx, hits, VIEW_W / 2 - 170, 392, 340, 52, ui.muted ? '🔇 Unmute (M)' : '🔊 Mute (M)', 'toggleMute', null, { size: 21 });
  button(ctx, hits, VIEW_W / 2 - 170, 456, 340, 52, 'Abandon run', 'abandonRun', null, { size: 21 });
}

// Main entry: draw the current screen, return hitboxes (last drawn = on top).
export function renderGame(ctx, ui, time) {
  const hits = [];
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  switch (ui.screen) {
    case 'title': drawTitleScreen(ctx, hits, ui, time); break;
    case 'map': drawMapScreen(ctx, hits, ui, time); break;
    case 'combat': drawCombatScreen(ctx, hits, ui, time); break;
    case 'reward': drawRewardScreen(ctx, hits, ui, time); break;
    case 'shop': drawShopScreen(ctx, hits, ui, time); break;
    case 'rest': drawRestScreen(ctx, hits, ui, time); break;
    case 'event': drawEventScreen(ctx, hits, ui, time); break;
    case 'end': drawEndScreen(ctx, hits, ui, time); break;
    default: drawTitleScreen(ctx, hits, ui, time);
  }
  if (ui.overlay === 'pile') {
    const piles = { draw: ui.combat?.drawPile || [], discard: ui.combat?.discardPile || [], exhaust: ui.combat?.exhaustPile || [] };
    const names = { draw: '🂠 Draw pile', discard: '♻ Discard pile', exhaust: '🔥 Exhaust pile' };
    drawCardGridOverlay(ctx, hits, ui, `${names[ui.overlayData]} (${piles[ui.overlayData].length})`,
      piles[ui.overlayData], null, 'Both tide faces shown; the lit one matches the water now.');
  } else if (ui.overlay === 'deck') {
    drawCardGridOverlay(ctx, hits, ui, `Your deck (${ui.run.deck.length})`, ui.run.deck, null,
      'Cargo labels for the whole crossing.');
  } else if (ui.overlay === 'pickRemove') {
    drawCardGridOverlay(ctx, hits, ui, 'Remove which card?', ui.run.deck, 'removeCardAt',
      `Costs ${ui.shop.removalPrice} gold. Click a card to throw it in the river.`);
  } else if (ui.overlay === 'pickUpgrade') {
    drawCardGridOverlay(ctx, hits, ui, 'Upgrade which card?', ui.run.deck, 'upgradeCardAt',
      'The + version is stronger on both tide faces.');
  }
  if (ui.paused) drawPauseOverlay(ctx, hits, ui);
  return hits;
}
