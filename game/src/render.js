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
// Drag-and-drop play zone: the stage above the hand (shared with main.js
// input so the highlighted area is exactly the area that plays the card).
export const PLAY_ZONE = { x: 156, y: 168, w: 1108, h: 294 };
const ROLE_COLORS = { attack: '#b8434f', skill: '#2e8c84', power: '#7a4a9c', curse: '#6a6f78' };
const FONT = 'Georgia, "Times New Roman", serif';

// ---- painted assets (game/assets/, local files, offline file:// safe) ----
// Original illustrations generated for this game. Every draw site falls back
// to the procedural canvas art in art.js if an image is missing or still
// loading, so a broken asset can never crash or blank the game.
const ASSET_FILES = {
  bg: 'bg-market.jpg', ferryman: 'ferryman.png',
  eel_clerk: 'eel_clerk.png', lantern_thief: 'lantern_thief.png',
  mimic_crate: 'mimic_crate.png', auctioneer: 'auctioneer.png',
  dock_brute: 'dock_brute.png', widow: 'widow.png',
  paper_crane: 'paper_crane.png', tax_collector: 'tax_collector.png',
  undertaker: 'undertaker.png',
  'card-current': 'card-current.jpg', 'card-anchor': 'card-anchor.jpg',
  'card-cargo': 'card-cargo.jpg',
};
const assets = {};
for (const [key, file] of Object.entries(ASSET_FILES)) {
  const img = new Image();
  const entry = { img, ok: false };
  img.onload = () => { entry.ok = img.naturalWidth > 0; };
  img.onerror = () => { entry.ok = false; };
  try { img.src = new URL(`../assets/${file}`, import.meta.url).href; }
  catch { img.src = `assets/${file}`; }
  assets[key] = entry;
}
const assetOk = key => !!(assets[key] && assets[key].ok);
// Painted market backdrop + animated tide tint/ripples below the waterline,
// so HIGH vs LOW still visibly moves the water over the static painting.
function drawPaintedBackground(ctx, waterY, time, dim = 0) {
  if (!assetOk('bg')) { drawDrownedMarketBackground(ctx, VIEW_W, VIEW_H, waterY, time); return; }
  ctx.drawImage(assets.bg.img, 0, 0, VIEW_W, VIEW_H);
  const high = waterY < 482;
  const g = ctx.createLinearGradient(0, waterY - 30, 0, VIEW_H);
  g.addColorStop(0, high ? 'rgba(40,130,180,0.10)' : 'rgba(190,130,50,0.10)');
  g.addColorStop(1, high ? 'rgba(10,50,90,0.42)' : 'rgba(70,45,15,0.42)');
  ctx.fillStyle = g; ctx.fillRect(0, waterY - 30, VIEW_W, VIEW_H - waterY + 30);
  ctx.strokeStyle = 'rgba(220,245,255,0.35)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const ry = waterY + 18 + i * 30;
    if (ry > VIEW_H - 8) break;
    const off = Math.sin(time * 1.3 + i * 1.7) * 26;
    ctx.beginPath();
    for (let x = -40; x <= VIEW_W + 40; x += 46) {
      const yy = ry + Math.sin(x * 0.018 + time * 2 + i) * 3;
      if (x === -40) ctx.moveTo(x + off, yy); else ctx.lineTo(x + off, yy);
    }
    ctx.globalAlpha = 0.16 + 0.1 * Math.sin(time + i * 2.1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (dim > 0) { ctx.fillStyle = `rgba(6,10,20,${dim})`; ctx.fillRect(0, 0, VIEW_W, VIEW_H); }
}
// White-silhouette tint cache for hit flashes.
const tintCache = {};
function tintedSprite(key) {
  if (tintCache[key]) return tintCache[key];
  const img = assets[key].img;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
  tintCache[key] = c;
  return c;
}
// Draw a painted sprite standing with its feet at bottomY, height targetH.
// Returns false when the asset is unavailable (caller draws canvas fallback).
function drawSprite(ctx, key, cx, bottomY, targetH, flash = 0, bob = 0) {
  if (!assetOk(key)) return false;
  const img = assets[key].img;
  const w = targetH * img.naturalWidth / img.naturalHeight;
  const x = cx - w / 2, y = bottomY - targetH + bob;
  ctx.fillStyle = 'rgba(4,10,18,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, bottomY + 6, w * 0.36, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(img, x, y, w, targetH);
  if (flash > 0.02) {
    ctx.save(); ctx.globalAlpha = Math.min(0.85, flash);
    ctx.drawImage(tintedSprite(key), x, y, w, targetH);
    ctx.restore();
  }
  return true;
}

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
  ctx.fillStyle = 'rgba(14,16,26,0.72)';
  roundedRect(ctx, W - 16 - Math.max(1, def.weight) * 21 - 4, 47, Math.max(1, def.weight) * 21 + 10, 25, 8); ctx.fill();
  for (let i = 0; i < def.weight; i++) drawCrate(ctx, W - 30 - i * 21, 50, 19, '#c08a4e');
  if (def.weight === 0) text(ctx, 'light', W - 26, 60, 12, '#e8dcc0');
  // painted archetype art strip (current/anchor/cargo); starter/junk keep
  // their procedural icon so curses still read as different at a glance
  const artKey = `card-${def.arch}`;
  ctx.save();
  roundedRect(ctx, 9, 46, W - 18, 56, 9); ctx.clip();
  if (assetOk(artKey)) {
    const img = assets[artKey].img;
    const scale = Math.max((W - 18) / img.naturalWidth, 56 / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    ctx.drawImage(img, 9 + (W - 18 - dw) / 2, 46 + (56 - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(220,200,160,0.65)'; ctx.fillRect(9, 46, W - 18, 56);
    drawCardArtIcon(ctx, def.art, W / 2, 74, 1.05);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,64,28,0.9)'; ctx.lineWidth = 2;
  roundedRect(ctx, 9, 46, W - 18, 56, 9); ctx.stroke();
  const orb = ctx.createRadialGradient(20, 58, 3, 22, 60, 19);
  orb.addColorStop(0, '#ffe9b0'); orb.addColorStop(1, '#e07b2a');
  ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(22, 60, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, String(cardCost(card)), 22, 61, 21, '#3a2008');
  const faces = [
    { tide: 'high', label: '▲ HIGH', color: '#1d6e8c', bg: 'rgba(70,160,200,0.30)' },
    { tide: 'low', label: '▼ LOW', color: '#8c5a1d', bg: 'rgba(220,170,80,0.32)' },
  ];
  faces.forEach((face, i) => {
    const fy = 108 + i * 56;
    const active = tide === face.tide;
    // opts.glow (0..1, tide-flip animation): the newly lit face flashes so
    // the eye lands on the face that just switched on.
    const glow = active ? Math.max(0, Math.min(1, opts.glow || 0)) : 0;
    if (glow > 0) {
      ctx.save();
      ctx.globalAlpha = glow * 0.85;
      ctx.shadowColor = face.color; ctx.shadowBlur = 22 * glow;
      ctx.fillStyle = face.bg;
      roundedRect(ctx, 7, fy - 2, W - 14, 56, 9); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = active ? face.bg : 'rgba(160,145,115,0.20)';
    roundedRect(ctx, 9, fy, W - 18, 52, 8); ctx.fill();
    ctx.strokeStyle = active ? face.color : 'rgba(130,115,85,0.55)';
    ctx.lineWidth = active ? 3.2 + glow * 2.4 : 1.6;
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
}
// Tooltip on the top layer, beside the cursor (top-bar icons and the combat
// relic tray both feed it), clamped inside the view.
function drawTooltip(ctx, ui) {
  if (!ui.tooltip || ui.overlay) return;
  const tw = 340;
  const tx = Math.max(8, Math.min(ui.mouse.x - 20, VIEW_W - tw - 12));
  const ty = ui.mouse.y < 70 ? 60 : Math.min(ui.mouse.y + 22, VIEW_H - 92);
  panel(ctx, tx, ty, tw, 78, 'rgba(14,18,32,0.96)');
  wrapText(ctx, ui.tooltip, tx + tw / 2, ty + 28, tw - 24, 16.5, '#f2ead2', 20, 3);
}
// Combat header: the game title at cover-thumbnail size (auto-fit, gold on
// dark) beside the tide banner, so every combat frame names the game and
// the HIGH/LOW TIDE hook stays dominant.
function drawTideBanner(ctx, combat, time) {
  const high = combat.tide === 'high';
  const cy = 86;
  panel(ctx, 14, cy - 28, 792, 56, 'rgba(12,16,30,0.92)', '#c9a13c');
  const title = 'FERRY OF THE DROWNED MARKET';
  let titleSize = 44;
  ctx.font = `bold ${titleSize}px ${FONT}`;
  while (ctx.measureText(title).width > 756 && titleSize > 30) {
    titleSize -= 1; ctx.font = `bold ${titleSize}px ${FONT}`;
  }
  text(ctx, title, 410, cy + 1, titleSize, '#ffd76a');
  const tx = 818, tw = 448;
  panel(ctx, tx, cy - 28, tw, 56, high ? 'rgba(16,52,74,0.94)' : 'rgba(66,44,16,0.94)',
    high ? '#5cc4e8' : '#e8b84e');
  text(ctx, high ? '🌊 HIGH TIDE' : '🏖 LOW TIDE', tx + 142, cy - 8, 31, high ? '#bdeaff' : '#ffe2a0');
  text(ctx, `next: ${combat.nextTide.toUpperCase()} · turn ${combat.turn}`, tx + 142, cy + 17, 16, '#d8e2f2');
  const gx = tx + 296, gw = 132;
  ctx.strokeStyle = '#d8e2f2'; ctx.lineWidth = 2.4;
  roundedRect(ctx, gx, cy - 20, gw, 40, 8); ctx.stroke();
  const level = high ? 0.82 : 0.3, waveOff = Math.sin(time * 2.2) * 4;
  ctx.fillStyle = high ? 'rgba(70,170,220,0.85)' : 'rgba(220,170,80,0.85)';
  ctx.beginPath();
  ctx.moveTo(gx + 3, cy + 17);
  ctx.lineTo(gx + 3, cy + 17 - 34 * level + waveOff * 0.4);
  ctx.quadraticCurveTo(gx + gw / 2, cy + 10 - 34 * level - waveOff, gx + gw - 3, cy + 17 - 34 * level + waveOff * 0.4);
  ctx.lineTo(gx + gw - 3, cy + 17); ctx.closePath(); ctx.fill();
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

// ---- combat helpers: drag zone, relic tray, tutorial, tide sweep ----
// Highlighted drop area while a card is being dragged; brighter + labelled
// when the cursor is inside it (release = play, release outside = cancel).
function drawPlayZone(ctx, ui, time) {
  if (!ui.drag?.active) return;
  const z = PLAY_ZONE, hot = ui.drag.overZone;
  ctx.fillStyle = hot ? 'rgba(92,196,232,0.20)' : 'rgba(92,196,232,0.08)';
  roundedRect(ctx, z.x, z.y, z.w, z.h, 18); ctx.fill();
  ctx.strokeStyle = hot ? '#ffe98a' : 'rgba(140,210,240,0.8)';
  ctx.lineWidth = hot ? 4 : 2.6;
  ctx.setLineDash([14, 9]); ctx.lineDashOffset = -time * 36;
  roundedRect(ctx, z.x, z.y, z.w, z.h, 18); ctx.stroke();
  ctx.setLineDash([]);
  const label = hot ? '▶ RELEASE TO PLAY' : '▶ DROP ON AN ENEMY TO PLAY';
  ctx.font = `bold 18px ${FONT}`;
  const lw = ctx.measureText(label).width + 30;
  ctx.fillStyle = hot ? 'rgba(120,86,10,0.94)' : 'rgba(14,34,52,0.92)';
  roundedRect(ctx, z.x + 14, z.y + 12, lw, 36, 10); ctx.fill();
  ctx.strokeStyle = hot ? '#ffe98a' : '#5cc4e8'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, label, z.x + 14 + lw / 2, z.y + 31, 18, hot ? '#fff3c4' : '#bdeaff');
}
// Owned relics as a named tray on the left edge (icon + name, hover for the
// full rule). Empty ghost slots when the run has none yet. Sized to end
// above the high-tide HP bar (y466); overflow stays hoverable in the top bar.
function drawRelicTray(ctx, hits, ui) {
  const relics = ui.run.relics;
  const x = 10, y = 318, w = 172, rowH = 28;
  const shown = relics.length > 4 ? 3 : relics.length;
  const rows = relics.length ? shown + (relics.length > shown ? 1 : 0) : 3;
  const h = 24 + rows * rowH + 6;
  panel(ctx, x, y, w, h, 'rgba(14,18,32,0.90)');
  text(ctx, `⚜ RELICS ${relics.length}`, x + w / 2, y + 14, 15, '#ffd76a');
  if (!relics.length) {
    for (let i = 0; i < 3; i++) {
      const ry = y + 24 + i * rowH;
      ctx.save(); ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#8a94aa'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]);
      roundedRect(ctx, x + 10, ry + 3, w - 20, rowH - 7, 8); ctx.stroke(); ctx.setLineDash([]);
      text(ctx, '· empty slot ·', x + w / 2, ry + rowH / 2, 13.5, '#aebad4');
      ctx.restore();
    }
    return;
  }
  relics.slice(0, shown).forEach((relicId, i) => {
    const ry = y + 24 + i * rowH;
    ctx.fillStyle = 'rgba(44,58,94,0.85)';
    roundedRect(ctx, x + 8, ry + 2, w - 16, rowH - 5, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(201,161,60,0.8)'; ctx.lineWidth = 1.6; ctx.stroke();
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[relicId].art, x + 27, ry + rowH / 2 - 1, 0.55);
    let nameSize = 14;
    const name = RELIC_DEFINITIONS[relicId].name;
    ctx.font = `bold ${nameSize}px ${FONT}`;
    while (ctx.measureText(name).width > w - 58 && nameSize > 10.5) {
      nameSize -= 0.5; ctx.font = `bold ${nameSize}px ${FONT}`;
    }
    text(ctx, name, x + 46, ry + rowH / 2, nameSize, '#f2ead2', 'left');
    hits.push({ x: x + 8, y: ry + 2, w: w - 16, h: rowH - 5, action: 'relicInfo', data: relicId, hoverOnly: true });
  });
  if (relics.length > shown)
    text(ctx, `+${relics.length - shown} more — hover top icons`, x + w / 2, y + 24 + shown * rowH + rowH / 2, 13, '#aebad4');
}
// First-fight tutorial: three steps in the free water left of the enemies.
// Visual only (close button is its sole hitbox), so it never blocks a drag
// drop or a click; the selected-card panel draws over its lower edge.
function drawTutorialPanel(ctx, hits, ui) {
  if (ui.fightsStarted !== 1 || ui.tutorialDismissed) return;
  const x = 330, y = 182, w = 302, h = 116;
  panel(ctx, x, y, w, h, 'rgba(12,26,40,0.94)', '#5cc4e8');
  text(ctx, '🧭 FIRST CROSSING', x + 16, y + 21, 17.5, '#bdeaff', 'left');
  const steps = [
    '1 🌊 Lit face fires — drag onto an enemy',
    '2 ⚓ Ballast (B): dump a card, pick the tide',
    '3 ⚔ Intent is exact — block what it shows',
  ];
  steps.forEach((step, i) => {
    let size = 15.5;
    ctx.font = `bold ${size}px ${FONT}`;
    while (ctx.measureText(step).width > w - 30 && size > 12) {
      size -= 0.5; ctx.font = `bold ${size}px ${FONT}`;
    }
    text(ctx, step, x + 16, y + 50 + i * 24, size, '#e8f2ff', 'left');
  });
  button(ctx, hits, x + w - 40, y + 8, 32, 32, '✕', 'closeTutorial', null, { size: 16 });
}
// Tide flip: a foam-fronted water sweep across the stage plus a big banner.
// Purely decorative — registers no hitboxes, input keeps working under it.
function drawTideSweep(ctx, ui, time, tideAge, tideP) {
  if (!ui.tideAnim || tideAge >= 1.4) return;
  const high = ui.tideAnim.tide === 'high';
  const front = -240 + tideP * (VIEW_W + 480);
  const alpha = Math.sin(Math.PI * Math.min(1, tideP * 1.05));
  ctx.save();
  ctx.globalAlpha = alpha * 0.42;
  const g = ctx.createLinearGradient(Math.max(0, front - 420), 0, Math.max(1, front), 0);
  g.addColorStop(0, high ? 'rgba(30,110,160,0)' : 'rgba(180,120,40,0)');
  g.addColorStop(1, high ? 'rgba(70,180,230,0.95)' : 'rgba(240,190,90,0.95)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= front; x += 32)
    ctx.lineTo(x, 300 + Math.sin(x * 0.02 + time * 9) * 26 + Math.sin(x * 0.005 - time * 4) * 40);
  ctx.lineTo(Math.max(0, front), VIEW_H);
  ctx.closePath(); ctx.fill();
  // foam edge riding the front
  ctx.globalAlpha = alpha * 0.9;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let yy = 190; yy <= VIEW_H; yy += 28) {
    const xx = front + Math.sin(yy * 0.03 + time * 11) * 16;
    if (yy === 190) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
  }
  ctx.stroke();
  ctx.restore();
  // banner: scales in, holds, fades — centred over the stage, briefly
  const pop = Math.sin(Math.PI * Math.min(1, tideP * 1.12));
  const bw = 600 * (0.82 + 0.18 * pop), bh = 116;
  ctx.save();
  ctx.globalAlpha = Math.min(1, pop * 1.6);
  panel(ctx, VIEW_W / 2 - bw / 2, 252, bw, bh,
    high ? 'rgba(10,44,68,0.94)' : 'rgba(58,38,12,0.94)', high ? '#5cc4e8' : '#e8b84e');
  text(ctx, high ? '🌊 HIGH TIDE' : '🏖 LOW TIDE', VIEW_W / 2, 296, 58, high ? '#bdeaff' : '#ffe2a0');
  text(ctx, high ? '▲ HIGH faces are lit now' : '▼ LOW faces are lit now',
    VIEW_W / 2, 340, 20, '#e8f2ff');
  ctx.restore();
}

// ---- combat screen ----
function drawCombatScreen(ctx, hits, ui, time) {
  const combat = ui.combat, p = combat.player;
  const waterY = waterLineForTide(combat.tide, time);
  // tide-flip animation progress (render-only; set by main.js on flip)
  const tideAge = ui.tideAnim ? time - ui.tideAnim.start : Infinity;
  const tideP = Math.max(0, Math.min(1, tideAge / 1.4));
  const tideGlow = tideAge < 1.4 ? Math.sin(Math.PI * Math.min(1, tideP * 1.12)) : 0;
  drawPaintedBackground(ctx, waterY, time);
  drawTopBar(ctx, hits, ui);
  drawTideBanner(ctx, combat, time);
  // ferry (left) floats with the tide; its plate stays clear of the hand zone
  if (!drawSprite(ctx, 'ferryman', 272, waterY + 36, 278,
      Math.max(0, ui.playerFlash || 0), Math.sin(time * 1.5) * 4))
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
    const spriteH = isBoss ? 268 : alive.length === 1 ? 252 : 252;
    const spriteBottom = isBoss ? 480 : 474;
    // pier posts from the raft down to the waterline (tide moves, pier does not)
    ctx.strokeStyle = '#4c3420'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const px of [ex - 72, ex + 72]) {
      ctx.beginPath(); ctx.moveTo(px, ey + 44); ctx.lineTo(px, waterY + 16); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(76,52,32,0.75)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(ex - 72, ey + 78); ctx.lineTo(ex + 72, waterY + 4);
    ctx.moveTo(ex + 72, ey + 78); ctx.lineTo(ex - 72, waterY + 4); ctx.stroke();
    if (!drawSprite(ctx, enemy.id, ex, spriteBottom, spriteH,
        Math.max(0, enemy.flash || 0), Math.sin(time * 1.6 + i * 2.1) * 3.5))
      drawEnemyFigure(ctx, enemy.art, ex, ey, scale, time, Math.max(0, enemy.flash || 0));
    if (ui.selectedTarget === enemy.uid) {
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.ellipse(ex, spriteBottom - spriteH / 2, spriteH * 0.42, spriteH * 0.54, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, '🎯', ex - spriteH * 0.46, spriteBottom - spriteH + 16, 24);
    }
    if (ui.drag?.active && ui.drag.targetUid === enemy.uid) {
      // solid pulsing ring on the enemy the dragged card would hit
      const pulse = 1 + Math.sin(time * 7) * 0.03;
      ctx.strokeStyle = '#ffe98a'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(ex, spriteBottom - spriteH / 2, spriteH * 0.45 * pulse, spriteH * 0.57 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    }
    hits.push({ x: ex - 110, y: 178, w: 220, h: 272, action: 'targetEnemy', data: enemy.uid });
    // Intent panel lifted clear of the head/face, exact after Rusted + your
    // Wet. Big icon+number summary (auto-shrunk only when 3 enemies crowd
    // the stage), move name underneath.
    const intent = currentIntent(enemy);
    const summary = intentSummary(intent, enemy.strength, enemy.rusted, p.wet);
    const maxBw = alive.length === 1 ? 380 : alive.length === 2 ? 250 : 216;
    let summarySize = 30;
    ctx.font = `bold ${summarySize}px ${FONT}`;
    while (ctx.measureText(summary).width > maxBw - 34 && summarySize > 19) {
      summarySize -= 1; ctx.font = `bold ${summarySize}px ${FONT}`;
    }
    const bw = Math.min(maxBw, Math.max(172, ctx.measureText(summary).width + 40));
    const bx = Math.max(8, Math.min(ex - bw / 2, VIEW_W - bw - 8)), by = 166;
    panel(ctx, bx, by, bw, 62, intent.dmg ? 'rgba(64,16,20,0.96)' : 'rgba(40,30,52,0.96)',
      intent.dmg ? '#ff7a5c' : '#b8a8e8');
    text(ctx, summary, bx + bw / 2, by + 22, summarySize, '#ffe2d8');
    let labelSize = 16.5;
    ctx.font = `bold ${labelSize}px ${FONT}`;
    while (ctx.measureText(intent.label).width > bw - 18 && labelSize > 12) {
      labelSize -= 0.5; ctx.font = `bold ${labelSize}px ${FONT}`;
    }
    text(ctx, intent.label, bx + bw / 2, by + 48, labelSize, '#f2b8a8');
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
  drawPlayZone(ctx, ui, time);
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
  const dragActive = !!(ui.drag && ui.drag.active && hand[ui.drag.index]);
  for (const i of drawOrder) {
    const card = hand[i];
    const cx = startX + i * step;
    const hovered = ui.hoverCard === i, selected = ui.selectedCard === i;
    const lift = selected ? 28 : hovered ? 18 : 0;
    const cy = VIEW_H - cardH - 4 - lift;
    const playable = cardCost(card) <= p.energy && !cardFace(card, combat.tide).fx.unplayable;
    if (dragActive && i === ui.drag.index) {
      // ghost left in the hand slot while the real card rides the cursor
      drawCard(ctx, card, cx, VIEW_H - cardH - 4, cardW, cardH, combat.tide, { dim: true });
      ctx.strokeStyle = 'rgba(255,215,106,0.75)'; ctx.lineWidth = 2.4; ctx.setLineDash([8, 6]);
      roundedRect(ctx, cx - 3, VIEW_H - cardH - 7, cardW + 6, cardH + 6, 14); ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    if (tideAge < 0.55) {
      // squeeze-flip: cards turn over to the newly lit face (no mirroring)
      const sx = Math.max(0.08, Math.abs(Math.cos((tideAge / 0.55) * Math.PI)));
      ctx.save();
      ctx.translate(cx + cardW / 2, cy + cardH / 2); ctx.scale(sx, 1);
      drawCard(ctx, card, -cardW / 2, -cardH / 2, cardW, cardH, combat.tide,
        { selected, dim: !playable && !selected, glow: tideGlow, hotkey: i < 10 ? String((i + 1) % 10) : null });
      ctx.restore();
    } else {
      drawCard(ctx, card, cx, cy, cardW, cardH, combat.tide,
        { selected, dim: !playable && !selected, glow: tideGlow, hotkey: i < 10 ? String((i + 1) % 10) : null });
    }
    const hitW = i < hand.length - 1 ? step : cardW;
    hits.push({ x: cx, y: cy, w: hitW, h: cardH, action: 'card', data: i, hoverCard: i });
  }
  // enemy plates on the top layer, above the hand in both tides
  const chipMaxW = alive.length === 1 ? 360 : alive.length === 2 ? 300 : 216;
  for (const { enemy, ex, eStatuses } of plates) {
    ctx.font = `bold 20px ${FONT}`;
    const nameW = ctx.measureText(enemy.name).width + 26;
    ctx.fillStyle = 'rgba(8,11,22,0.82)';
    roundedRect(ctx, ex - nameW / 2, 368, nameW, 29, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(201,161,60,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, enemy.name, ex, 383, 20, '#f2ead2');
    drawHealthBar(ctx, ex - 92, 394, 184, enemy.hp, enemy.maxHp, enemy.block);
    statusChips(ctx, ex - chipMaxW / 2, 424, eStatuses, chipMaxW);
  }
  drawRelicTray(ctx, hits, ui);
  drawTutorialPanel(ctx, hits, ui);
  // selected-card actions: play / ballast hold / ballast flip
  // (hidden mid-drag: releasing in the zone is the play action then)
  if (!dragActive && ui.selectedCard !== null && hand[ui.selectedCard]) {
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
  // the dragged card rides the cursor, tilted and slightly enlarged
  if (dragActive) {
    const card = hand[ui.drag.index];
    ctx.save();
    ctx.translate(ui.drag.x, ui.drag.y);
    ctx.rotate(-0.045);
    ctx.scale(1.07, 1.07);
    drawCard(ctx, card, -cardW / 2, -cardH / 2, cardW, cardH, combat.tide, { selected: true });
    ctx.restore();
  }
  // ballast hint + end turn (big)
  if (!combat.ballastUsed)
    wrapText(ctx, '⚓ Ballast ready (B)', VIEW_W - 92, 452, 150, 15.5, '#bdeaff', 19, 2);
  else text(ctx, '⚓ Ballast spent', VIEW_W - 92, 452, 15.5, '#8a94aa');
  button(ctx, hits, VIEW_W - 172, 486, 160, 104, 'END TURN ⏭', 'endTurn', null, { primary: true, size: 20 });
  text(ctx, 'Space', VIEW_W - 92, 612, 15, '#aebad4');
  // tutorial / message line (auto-shrinks so long announces fit the panel)
  if (ui.message) {
    panel(ctx, VIEW_W / 2 - 430, 120, 860, 40, 'rgba(20,34,52,0.92)', '#5cc4e8');
    let msgSize = 19;
    ctx.font = `bold ${msgSize}px ${FONT}`;
    while (ctx.measureText(ui.message).width > 828 && msgSize > 13) {
      msgSize -= 0.5; ctx.font = `bold ${msgSize}px ${FONT}`;
    }
    text(ctx, ui.message, VIEW_W / 2, 141, msgSize, '#dff2ff');
  }
  // floating damage numbers
  for (const floater of ui.floaters) {
    const alpha = Math.max(0, 1 - floater.age / 1.15);
    ctx.globalAlpha = alpha;
    text(ctx, floater.text, floater.x, floater.y - floater.age * 56, floater.size || 34, floater.color);
    ctx.globalAlpha = 1;
  }
  drawTideSweep(ctx, ui, time, tideAge, tideP);
}

// ---- title screen ----
function drawTitleScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 500, time, 0.12);
  if (!drawSprite(ctx, 'ferryman', 268, 560, 330, 0, Math.sin(time * 1.5) * 4))
    drawFerry(ctx, 300, 432, 1.05, time);
  if (!drawSprite(ctx, 'undertaker', 1046, 566, 356, 0, Math.sin(time * 1.3) * 3))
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
      'Drag a card onto an enemy to play it — or click card, then Play.',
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
  drawPaintedBackground(ctx, 604, time);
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
  drawPaintedBackground(ctx, 540, time, 0.30);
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
  drawPaintedBackground(ctx, 540, time, 0.30);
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
  drawPaintedBackground(ctx, 500, time, 0.18);
  drawTopBar(ctx, hits, ui);
  if (!drawSprite(ctx, 'ferryman', 320, 548, 320, 0, Math.sin(time * 1.5) * 4))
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
  drawPaintedBackground(ctx, 520, time, 0.34);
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
  drawPaintedBackground(ctx, run.won ? 560 : 430, time, 0.22);
  if (run.won) {
    if (!drawSprite(ctx, 'ferryman', 178, 586, 300, 0, Math.sin(time * 1.5) * 4))
      drawFerry(ctx, 196, 500, 0.92, time);
  } else if (!drawSprite(ctx, 'undertaker', 1108, 572, 340, 0, Math.sin(time * 1.3) * 3)) {
    drawEnemyFigure(ctx, 'undertaker', 1090, 400, 1.0, time);
  }
  panel(ctx, 290, 64, 700, 492, 'rgba(12,16,30,0.95)');
  text(ctx, run.won ? '🌅 DAWN CROSSING' : '🫧 THE FERRY SINKS', VIEW_W / 2, 112, 44,
    run.won ? '#ffd76a' : '#ff9a8a');
  wrapText(ctx, run.won
    ? 'The Undertaker tips his hat and rows the other way. The market lights come up one by one.'
    : 'The water takes the manifest, the cargo, and almost you. The lantern floats on without you.',
    VIEW_W / 2, 152, 620, 18.5, '#e8e2d2', 24, 2);
  // run statistics as labelled tiles — readable at thumbnail size
  const tiles = [
    ['FLOOR REACHED', `${summary.floor + 1} / 9`],
    ['FIGHTS WON', String(summary.fightsWon)],
    ['DECK', `${summary.deckSize} cards`],
    ['GOLD IN TILL', `🪙 ${summary.gold}`],
    ['HULL', `♥ ${Math.max(0, summary.hp)} / ${run.maxHp}`],
    ['SEED', String(summary.seed)],
  ];
  const tileW = 206, tileH = 76, gap = 12, gridX = VIEW_W / 2 - (tileW * 3 + gap * 2) / 2;
  tiles.forEach(([label, value], i) => {
    const tx = gridX + (i % 3) * (tileW + gap), ty = 196 + Math.floor(i / 3) * (tileH + gap);
    ctx.fillStyle = 'rgba(30,40,66,0.92)';
    roundedRect(ctx, tx, ty, tileW, tileH, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(201,161,60,0.65)'; ctx.lineWidth = 1.8; ctx.stroke();
    text(ctx, label, tx + tileW / 2, ty + 20, 14.5, '#aebad4');
    text(ctx, value, tx + tileW / 2, ty + 50, 30, '#f2ead2');
  });
  text(ctx, `Deck mix — Current ${summary.archCount.current} · Anchor ${summary.archCount.anchor} · Cargo ${summary.archCount.cargo} · Starter ${summary.archCount.starter} · Junk ${summary.archCount.junk}`,
    VIEW_W / 2, 392, 17, '#d8e2f2');
  // relics claimed, icon + name; ghost text when the run found none
  text(ctx, `⚜ RELICS CLAIMED (${summary.relics.length})`, VIEW_W / 2, 428, 16, '#ffd76a');
  if (summary.relics.length) {
    const perRow = Math.min(summary.relics.length, 4);
    summary.relics.slice(0, 8).forEach((relicId, i) => {
      const rx = VIEW_W / 2 + ((i % perRow) - (perRow - 1) / 2) * 168;
      const ry = 462 + Math.floor(i / perRow) * 44;
      ctx.fillStyle = 'rgba(66,44,16,0.92)';
      roundedRect(ctx, rx - 80, ry - 19, 160, 38, 9); ctx.fill();
      ctx.strokeStyle = '#e8b84e'; ctx.lineWidth = 1.6; ctx.stroke();
      drawCardArtIcon(ctx, RELIC_DEFINITIONS[relicId].art, rx - 58, ry, 0.58);
      let nameSize = 14.5;
      const name = RELIC_DEFINITIONS[relicId].name;
      ctx.font = `bold ${nameSize}px ${FONT}`;
      while (ctx.measureText(name).width > 104 && nameSize > 10.5) {
        nameSize -= 0.5; ctx.font = `bold ${nameSize}px ${FONT}`;
      }
      text(ctx, name, rx - 38, ry, nameSize, '#ffe2a0', 'left');
    });
  } else {
    text(ctx, 'none — elites and the night market carry them', VIEW_W / 2, 462, 16.5, '#8a94aa');
  }
  button(ctx, hits, VIEW_W / 2 - 230, 578, 460, 76, '⚓ NEW RUN — NEW SEED', 'newRun', null,
    { primary: true, size: 29 });
  text(ctx, 'or press Enter', VIEW_W / 2, 676, 15.5, '#aebad4');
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
  drawTooltip(ctx, ui);
  return hits;
}
