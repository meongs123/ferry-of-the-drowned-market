// Renderer: reads sim state, draws the drowned market, registers click hitboxes.
// Layout is authored at 1280x720 and scaled by main.js; card text stays >=15px
// at that width so it survives the 768x480 judging thumbnail.
import { CARD_DEFINITIONS, REWARD_POOL_IDS, cardCost, cardDefinition,
  cardDisplayName, cardFace } from './cards.js';
import { currentIntent, livingEnemies } from './combat.js';
import { ENEMY_DEFINITIONS, intentSummary } from './enemies.js';
import { RELIC_DEFINITIONS, RELIC_IDS } from './relics.js';
import { drawCardArtIcon, drawCrate, drawDrownedMarketBackground, drawEnemyFigure,
  drawFerry, drawHangingLantern, roundedRect } from './art.js';

export const VIEW_W = 1280, VIEW_H = 720;
// Drag-and-drop play zone: the stage above the hand (shared with main.js
// input so the highlighted area is exactly the area that plays the card).
export const PLAY_ZONE = { x: 156, y: 168, w: 1108, h: 294 };
const ROLE_COLORS = { attack: '#b8434f', skill: '#2e8c84', power: '#7a4a9c', curse: '#6a6f78' };
const FONT = 'Georgia, "Times New Roman", serif';
// One tide palette everywhere (card faces, gauge, cover, shop, sweep):
// HIGH = gold on deep teal, LOW = pale cyan on deep blue.
const TIDE_STYLE = {
  high: { glyph: '▲', name: 'HIGH', main: '#e8b84e', pale: '#ffe9b0', deep: '#0b4f4a',
    faceBg: 'rgba(232,184,78,0.40)', faceBorder: '#0f766e', faceText: '#6e4d08' },
  low: { glyph: '▼', name: 'LOW', main: '#8fd8f2', pale: '#dff6ff', deep: '#123a6e',
    faceBg: 'rgba(38,92,168,0.32)', faceBorder: '#1d4e89', faceText: '#174a7c' },
};
const otherTide = tide => (tide === 'high' ? 'low' : 'high');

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
  // HIGH water carries gold/teal light; LOW water sinks to deep blue.
  g.addColorStop(0, high ? 'rgba(232,184,78,0.12)' : 'rgba(38,92,168,0.12)');
  g.addColorStop(1, high ? 'rgba(11,79,74,0.44)' : 'rgba(10,32,72,0.46)');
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
// Silhouette tint cache: white for hit flashes, dark navy for cover threats.
const tintCache = {};
function tintedSprite(key, color = '#ffffff') {
  const cacheKey = key + color;
  if (tintCache[cacheKey]) return tintCache[cacheKey];
  const img = assets[key].img;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  tintCache[cacheKey] = c;
  return c;
}
// Cover-only: a sprite sunk toward silhouette so the hero owns the light.
function drawSpriteShade(ctx, key, cx, bottomY, targetH, shadeAlpha, bob = 0) {
  if (!drawSprite(ctx, key, cx, bottomY, targetH, 0, bob)) return false;
  const img = assets[key].img;
  const w = targetH * img.naturalWidth / img.naturalHeight;
  ctx.save(); ctx.globalAlpha = shadeAlpha;
  ctx.drawImage(tintedSprite(key, '#0a1226'), cx - w / 2, bottomY - targetH + bob, w, targetH);
  ctx.restore();
  return true;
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
  else if (opts.fill) { g.addColorStop(0, opts.fill); g.addColorStop(1, opts.fill2 || opts.fill); }
  else if (opts.primary) { g.addColorStop(0, opts.hover ? '#e8b84e' : '#c9a13c'); g.addColorStop(1, '#8c6a14'); }
  else { g.addColorStop(0, opts.hover ? '#3d4a6e' : '#2c3a5e'); g.addColorStop(1, '#1b2748'); }
  ctx.fillStyle = g; roundedRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#6a6f78' : (opts.border || '#f2d98a'); ctx.lineWidth = 2.2; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2, opts.size || 21,
    opts.disabled ? '#9aa0aa' : (opts.textColor || (opts.primary ? '#2a1c08' : '#f2ead2')));
  if (!opts.disabled) hits.push({ x, y, w, h, action, data });
}
export function waterLineForTide(tide, time) {
  return (tide === 'high' ? 452 : 512) + Math.sin(time * 0.9) * 4;
}

// ---- a cargo-label card: cream paper, role frame, wax seal, rope, weight crates ----
// Only three painted archetype strips exist, so each card gets its own
// treatment of its strip: a deterministic crop/zoom from its id, a role
// duotone, a big per-card icon medallion, and a cargo stamp naming its
// effect family (derived from the real fx of both faces, render-only).
// Frame pattern carries the role too: attack = corner slashes, skill =
// rope-dashed inner line, power = gold double frame with diamond studs,
// curse = grey hatch; upgraded cards get a gold foil outer line.
function cardArtFamily(def) {
  const fx = { ...def.high.fx, ...def.low.fx };
  if (fx.unplayable) return ['JUNK', '#6a6f78'];
  if (fx.power) return ['POWER', '#7a4a9c'];
  if (fx.aoe) return ['ALL FOES', '#b8434f'];
  if (fx.hits > 1) return ['MULTI-HIT', '#c2543a'];
  if (fx.exhaust || fx.exhaustRandom || fx.exhaustJunk) return ['EXHAUST', '#a85a1e'];
  if (fx.gold) return ['GOLD', '#a87c10'];
  if (fx.salvage) return ['SALVAGE', '#6a7d3a'];
  if (fx.discardDraw) return ['CYCLE', '#2e7d8c'];
  if (fx.heal && !fx.dmg) return ['MEND', '#3e7d4e'];
  if (fx.energy) return ['+ENERGY', '#b8860b'];
  if (fx.marked) return ['MARKED', '#9c6a1e'];
  if (fx.wet) return ['WET', '#2e6e9c'];
  if (fx.rusted) return ['RUSTED', '#9c5a2e'];
  if (fx.retainAll) return ['RETAIN', '#2e8c84'];
  if (fx.anchored) return ['ANCHORED', '#35507a'];
  if (fx.draw && !fx.dmg) return ['DRAW', '#2e7d8c'];
  if (fx.block && !fx.dmg) return ['GUARD', '#2e8c84'];
  return ['STRIKE', '#b8434f'];
}
const ROLE_TINTS = {
  attack: 'rgba(168,50,62,0.30)', skill: 'rgba(46,140,132,0.28)',
  power: 'rgba(122,74,156,0.34)', curse: 'rgba(90,95,105,0.45)',
};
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
  // role frame pattern (see cardArtFamily note): readable at thumbnail size
  if (def.role === 'power') {
    ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 2;
    roundedRect(ctx, 7.5, 7.5, W - 15, H - 15, 9); ctx.stroke();
    ctx.fillStyle = '#c9a13c';
    for (const [dx, dy] of [[W / 2, 5.5], [W / 2, H - 5.5], [5.5, H / 2], [W - 5.5, H / 2]]) {
      ctx.beginPath(); ctx.moveTo(dx, dy - 5); ctx.lineTo(dx + 4, dy);
      ctx.lineTo(dx, dy + 5); ctx.lineTo(dx - 4, dy); ctx.closePath(); ctx.fill();
    }
  } else if (def.role === 'attack') {
    ctx.strokeStyle = 'rgba(255,214,170,0.5)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (const [sx, sy, fx2, fy2] of [[6, 26, 1, 1], [W - 6, 26, -1, 1], [6, H - 26, 1, -1], [W - 6, H - 26, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + fx2 * 11, sy + fy2 * 11); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx, sy + fy2 * 9); ctx.lineTo(sx + fx2 * 8, sy + fy2 * 17); ctx.stroke();
    }
  } else if (def.role === 'skill') {
    ctx.strokeStyle = 'rgba(46,140,132,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    roundedRect(ctx, 7.5, 7.5, W - 15, H - 15, 9); ctx.stroke(); ctx.setLineDash([]);
  } else { // curse: grey cross-hatch corners
    ctx.strokeStyle = 'rgba(90,95,105,0.6)'; ctx.lineWidth = 1.8;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(6 + i * 7, 30); ctx.lineTo(6 + i * 7 + 14, 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W - 6 - i * 7, H - 30); ctx.lineTo(W - 20 - i * 7, H - 8); ctx.stroke();
    }
  }
  if (card.upgraded) { // gold foil: upgraded reads before the name does
    ctx.strokeStyle = 'rgba(232,184,78,0.95)'; ctx.lineWidth = 2.2;
    roundedRect(ctx, 0.5, 0.5, W - 1, H - 1, 13); ctx.stroke();
  }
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
  // Painted archetype strip (current/anchor/cargo; starters ride the cargo
  // painting, junk the anchor one under a grey wash) with a per-card crop,
  // role duotone, effect-family stamp and icon medallion — see the note at
  // cardArtFamily. Weight crates draw AFTER the strip so ballast weight is
  // actually visible on the label.
  const artKey = def.arch === 'starter' ? 'card-cargo'
    : def.arch === 'junk' ? 'card-anchor' : `card-${def.arch}`;
  let seedHash = 0;
  for (const ch of def.id) seedHash = (seedHash * 31 + ch.charCodeAt(0)) >>> 0;
  const [stamp, stampColor] = cardArtFamily(def);
  ctx.save();
  roundedRect(ctx, 9, 46, W - 18, 56, 9); ctx.clip();
  if (assetOk(artKey)) {
    const img = assets[artKey].img;
    const zoom = 1 + (seedHash % 4) * 0.09; // 1.00–1.27, stable per card
    const scale = Math.max((W - 18) / img.naturalWidth, 56 / img.naturalHeight) * zoom;
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    const panX = 0.2 + ((seedHash >> 3) % 5) * 0.15, panY = 0.2 + ((seedHash >> 6) % 5) * 0.15;
    ctx.drawImage(img, 9 + (W - 18 - dw) * panX, 46 + (56 - dh) * panY, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(220,200,160,0.65)'; ctx.fillRect(9, 46, W - 18, 56);
    drawCardArtIcon(ctx, def.art, W / 2, 74, 1.05);
  }
  // role duotone + foot shade so stamp/medallion sit on the painting
  const tint = ctx.createLinearGradient(9, 46, W - 9, 102);
  tint.addColorStop(0, ROLE_TINTS[def.role]); tint.addColorStop(0.65, 'rgba(0,0,0,0)');
  tint.addColorStop(1, 'rgba(10,8,4,0.38)');
  ctx.fillStyle = tint; ctx.fillRect(9, 46, W - 18, 56);
  if (def.arch === 'junk') { ctx.fillStyle = 'rgba(70,75,85,0.35)'; ctx.fillRect(9, 46, W - 18, 56); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,64,28,0.9)'; ctx.lineWidth = 2;
  roundedRect(ctx, 9, 46, W - 18, 56, 9); ctx.stroke();
  // weight crates, top-right over the strip (ballast affordance)
  ctx.fillStyle = 'rgba(14,16,26,0.78)';
  roundedRect(ctx, W - 14 - Math.max(1, def.weight) * 18 - 3, 48, Math.max(1, def.weight) * 18 + 8, 21, 7); ctx.fill();
  for (let i = 0; i < def.weight; i++) drawCrate(ctx, W - 28 - i * 18, 50, 16, '#c08a4e');
  if (def.weight === 0) text(ctx, 'light', W - 25, 59, 11.5, '#e8dcc0');
  // effect-family cargo stamp, bottom-left of the strip, slightly askew
  ctx.save();
  ctx.translate(14, 102); ctx.rotate(-0.045);
  ctx.font = `bold 10.5px ${FONT}`;
  const stampW = ctx.measureText(stamp).width + 10;
  ctx.fillStyle = 'rgba(246,239,220,0.92)';
  roundedRect(ctx, 0, -15, stampW, 15, 4); ctx.fill();
  ctx.strokeStyle = stampColor; ctx.lineWidth = 1.8; ctx.stroke();
  text(ctx, stamp, stampW / 2, -7, 10.5, stampColor);
  ctx.restore();
  // per-card icon medallion overlapping the strip's bottom-right corner
  ctx.fillStyle = '#f6efdc';
  ctx.beginPath(); ctx.arc(W - 24, 93, 14, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = roleColor; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(201,161,60,0.85)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(W - 24, 93, 11.5, 0, Math.PI * 2); ctx.stroke();
  drawCardArtIcon(ctx, def.art, W - 24, 93, 0.56);
  const orb = ctx.createRadialGradient(20, 58, 3, 22, 60, 19);
  orb.addColorStop(0, '#ffe9b0'); orb.addColorStop(1, '#e07b2a');
  ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(22, 60, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, String(cardCost(card)), 22, 61, 21, '#3a2008');
  const faces = ['high', 'low'].map(t => ({
    tide: t, label: `${TIDE_STYLE[t].glyph} ${TIDE_STYLE[t].name}`,
    color: TIDE_STYLE[t].faceBorder, labelColor: TIDE_STYLE[t].faceText, bg: TIDE_STYLE[t].faceBg,
  }));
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
    text(ctx, face.label, 40, fy + 12, 14.5, active ? face.labelColor : '#9a8a6e');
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
  text(ctx, '✦', W - 24, H - 16, 13, '#f6d9dc');
  // archetype label sits right of the hotkey badge, never under it
  text(ctx, def.arch.toUpperCase(), 40, H - 17, 12.5, '#8a6a3c', 'left');
  if (opts.hotkey) {
    ctx.fillStyle = 'rgba(20,24,40,0.9)'; roundedRect(ctx, 8, H - 29, 24, 24, 6); ctx.fill();
    text(ctx, opts.hotkey, 20, H - 16, 15, '#ffd76a');
  }
  ctx.restore();
}

// Canvas coin + shield marks (painted, layered) so gold/block never rely on
// colour-emoji glyphs that clash with the painted art.
function drawCoinMark(ctx, x, y, r = 11) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
  g.addColorStop(0, '#ffe9b0'); g.addColorStop(0.65, '#e8b84e'); g.addColorStop(1, '#a87c10');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a5a08'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.strokeStyle = 'rgba(122,90,8,0.85)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,220,0.8)';
  ctx.beginPath(); ctx.arc(x, y, r * 0.82, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
}
function drawShieldMark(ctx, x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#bdeaff';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.quadraticCurveTo(9, -8, 10, -7);
  ctx.quadraticCurveTo(10, 4, 0, 12); ctx.quadraticCurveTo(-10, 4, -10, -7);
  ctx.quadraticCurveTo(-9, -8, 0, -11); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2c5a7c'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#3d6e9c';
  ctx.beginPath();
  ctx.moveTo(0, -7.5); ctx.quadraticCurveTo(6, -5.4, 6.6, -4.8);
  ctx.quadraticCurveTo(6.6, 2.6, 0, 8.4); ctx.quadraticCurveTo(-6.6, 2.6, -6.6, -4.8);
  ctx.quadraticCurveTo(-6, -5.4, 0, -7.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// Selected-target reticle: muted-red/gold rings with tick marks, drawn over
// the dashed ellipse instead of a colour-emoji target.
function drawTargetMark(ctx, x, y) {
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(20,12,8,0.65)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#c2543a'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    ctx.beginPath();
    ctx.moveTo(dx * 15, dy * 15); ctx.lineTo(dx * 20, dy * 20);
    ctx.stroke();
  }
  ctx.restore();
}
// intentSummary() lives with the sim definitions; presentation swaps its
// colour-emoji for text marks here so intent panels match the painting.
function intentText(summary) {
  return summary
    .replace(/💪\s*/g, 'STR ')
    .replace(/🛡\s*/g, 'Block ')
    .replace(/🗑\s*/g, '')
    .replace(/🔦\s*/g, 'lantern ')
    .replace(/✋\s*/g, '')
    .replace(/🌊\s*/g, 'tide: ')
    .replace(/💧\s*/g, '');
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
  drawCoinMark(ctx, 184, 27, 11.5);
  text(ctx, String(liveGold), 202, 27, 23, '#ffd76a', 'left');
  text(ctx, `Seed ${run.seed}`, 332, 27, 17, '#aebad4');
  run.relics.forEach((relicId, i) => {
    const rx = 452 + i * 46;
    ctx.fillStyle = 'rgba(44,58,94,0.9)'; roundedRect(ctx, rx, 6, 40, 40, 9); ctx.fill();
    ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 1.8; ctx.stroke();
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[relicId].art, rx + 20, 26, 0.72);
    hits.push({ x: rx, y: 6, w: 40, h: 40, action: 'relicInfo', data: relicId, hoverOnly: true });
  });
  button(ctx, hits, VIEW_W - 196, 8, 86, 38, 'Deck', 'viewDeck', null, { size: 18 });
  button(ctx, hits, VIEW_W - 100, 8, 86, 38, ui.muted ? '✕ M' : '♪ M', 'toggleMute', null, { size: 18 });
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
// Combat header: title (left), the live tide gauge (centre) and turn /
// ballast status (right). The gauge always shows NOW -> NEXT; when a card
// is selected or hovered it previews exactly what ballasting that card
// would do (HOLD vs FLIP, Block gained), so the choice is readable before
// any click. HIGH = gold/teal, LOW = deep blue / pale cyan (TIDE_STYLE).
function tidePillSmall(ctx, x, y, w, h, prefix, tide) {
  const st = TIDE_STYLE[tide];
  ctx.fillStyle = st.deep; roundedRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.strokeStyle = st.main; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, prefix ? `${prefix} ${st.glyph} ${st.name}` : `${st.glyph} ${st.name} face`,
    x + w / 2, y + h / 2 + 1, 18, st.pale);
}
function drawTideBanner(ctx, hits, ui, time) {
  const combat = ui.combat;
  const cur = TIDE_STYLE[combat.tide], nxt = TIDE_STYLE[combat.nextTide];
  const cy = 86;
  panel(ctx, 14, cy - 28, 498, 56, 'rgba(12,16,30,0.92)', '#c9a13c');
  const title = 'FERRY OF THE DROWNED MARKET';
  let titleSize = 38;
  ctx.font = `bold ${titleSize}px ${FONT}`;
  while (ctx.measureText(title).width > 466 && titleSize > 24) {
    titleSize -= 1; ctx.font = `bold ${titleSize}px ${FONT}`;
  }
  text(ctx, title, 263, cy + 1, titleSize, '#ffd76a');
  // centre gauge
  const gx = 524, gw = 488;
  panel(ctx, gx, cy - 28, gw, 56, 'rgba(10,14,28,0.94)', cur.main);
  tidePillSmall(ctx, gx + 16, cy - 23, 158, 30, 'NOW', combat.tide);
  text(ctx, '➜', gx + 192, cy - 7, 22, '#f2ead2');
  tidePillSmall(ctx, gx + 212, cy - 23, 168, 30, 'NEXT', combat.nextTide);
  // water-level mini gauge at the panel's right edge
  const lx = gx + 394, lw = 78, level = combat.tide === 'high' ? 0.82 : 0.3;
  ctx.strokeStyle = '#d8e2f2'; ctx.lineWidth = 2;
  roundedRect(ctx, lx, cy - 23, lw, 30, 7); ctx.stroke();
  ctx.save();
  roundedRect(ctx, lx + 2, cy - 21, lw - 4, 26, 5); ctx.clip();
  const waveOff = Math.sin(time * 2.2) * 2.4;
  ctx.fillStyle = combat.tide === 'high' ? 'rgba(232,184,78,0.88)' : 'rgba(70,140,220,0.88)';
  ctx.beginPath();
  ctx.moveTo(lx, cy + 7);
  ctx.lineTo(lx, cy + 5 - 26 * level + waveOff * 0.4);
  ctx.quadraticCurveTo(lx + lw / 2, cy - 2 - 26 * level - waveOff,
    lx + lw, cy + 5 - 26 * level + waveOff * 0.4);
  ctx.lineTo(lx + lw, cy + 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  text(ctx, combat.tide === 'high' ? '▲▲' : '▼', lx + lw / 2, cy - 7, 15, '#ffffff');
  // ballast preview line
  const focusIdx = ui.selectedCard !== null ? ui.selectedCard : ui.hoverCard;
  const focus = focusIdx !== null && focusIdx !== undefined ? combat.hand[focusIdx] : null;
  let preview, previewColor = '#d8e2f2';
  if (combat.ballastUsed) {
    preview = `Ballast spent · next tide set: ${nxt.glyph} ${nxt.name}`;
    previewColor = '#9aa8c4';
  } else if (focus) {
    const def = cardDefinition(focus);
    const blockGain = def.weight >= 2
      ? 3 + (combat.relics.includes('ballast_stone') ? 4 : 0) : 0;
    const flip = TIDE_STYLE[otherTide(combat.tide)];
    preview = `Ballast ${def.name} (Wt ${def.weight}): HOLD ${cur.glyph} ${cur.name}`
      + ` or FLIP ${flip.glyph} ${flip.name}`
      + (blockGain ? ` · +${blockGain} Block` : '')
      + (combat.player.sinking > 0 && def.weight >= 2 ? ' · stops SINKING' : '');
    previewColor = '#ffe9b0';
  } else {
    preview = 'Ballast ready — select a card to preview HOLD vs FLIP';
  }
  let pSize = 15.5;
  ctx.font = `bold ${pSize}px ${FONT}`;
  while (ctx.measureText(preview).width > gw - 24 && pSize > 11.5) {
    pSize -= 0.5; ctx.font = `bold ${pSize}px ${FONT}`;
  }
  text(ctx, preview, gx + gw / 2, cy + 18, pSize, previewColor);
  // right status panel
  panel(ctx, 1024, cy - 28, 242, 56, 'rgba(12,16,30,0.92)', '#c9a13c');
  text(ctx, `TURN ${combat.turn}`, 1145, cy - 11, 23, '#f2ead2');
  text(ctx, combat.ballastUsed ? 'ballast spent' : 'ballast ready (B)',
    1145, cy + 16, 15.5, combat.ballastUsed ? '#8a94aa' : '#a8e6c9');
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
    drawShieldMark(ctx, x + w - 46, y - 2, 0.85);
    text(ctx, String(block), x + w - 18, y - 2, 17, '#eaf6ff');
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
  const x = 8, y = 326, w = 164, rowH = 28;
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
  text(ctx, '✦ FIRST CROSSING', x + 16, y + 21, 17.5, '#bdeaff', 'left');
  const steps = [
    '1 Lit face fires — drag onto an enemy',
    '2 Ballast (B): dump a card, pick the tide',
    '3 Intent is exact — block what it shows',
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
  g.addColorStop(0, high ? 'rgba(11,79,74,0)' : 'rgba(18,58,110,0)');
  g.addColorStop(1, high ? 'rgba(232,184,78,0.95)' : 'rgba(70,140,220,0.95)');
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
  const sweepStyle = TIDE_STYLE[ui.tideAnim.tide];
  panel(ctx, VIEW_W / 2 - bw / 2, 252, bw, bh,
    high ? 'rgba(11,60,56,0.94)' : 'rgba(14,42,92,0.94)', sweepStyle.main);
  text(ctx, high ? '▲ HIGH TIDE' : '▼ LOW TIDE', VIEW_W / 2, 296, 58, sweepStyle.pale);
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
  drawTideBanner(ctx, hits, ui, time);
  // Ferryman (left) floats with the tide, big enough to read as the hero;
  // the relic tray sits left of him so it never covers his figure.
  if (!drawSprite(ctx, 'ferryman', 322, waterY + 50, 336,
      Math.max(0, ui.playerFlash || 0), Math.sin(time * 1.5) * 4))
    drawFerry(ctx, 300, waterY - 84, 1.12, time, ui.playerFlash);
  drawHealthBar(ctx, 64, waterY + 14, 216, p.hp, p.maxHp, p.block);
  const pStatuses = [];
  if (p.anchored) pStatuses.push(['Anchored', '#bdeaff']);
  if (p.wet > 0) pStatuses.push([`Wet ${p.wet} +2/hit`, '#7cc4e8']);
  if (p.sinking > 0) pStatuses.push([`SINKING ${p.sinking}`, '#ff8a7a']);
  if (p.strength > 0) pStatuses.push([`STR +${p.strength}`, '#ffd76a']);
  if (combat.powers.chart) pStatuses.push(['Chart', '#a8e6c9']);
  if (combat.powers.spring) pStatuses.push(['Spring', '#ffe2a0']);
  if (combat.powers.holdfast) pStatuses.push(['Hold Fast', '#bdeaff']);
  if (combat.powers.manifest) pStatuses.push(['Manifest', '#e8b8ff']);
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
      drawTargetMark(ctx, ex - spriteH * 0.46, spriteBottom - spriteH + 16);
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
    const summary = intentText(intentSummary(intent, enemy.strength, enemy.rusted, p.wet));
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
    if (enemy.wet > 0) eStatuses.push([`Wet ${enemy.wet}`, '#7cc4e8']);
    if (enemy.rusted > 0) eStatuses.push([`Rusted ${enemy.rusted}`, '#e8a86a']);
    if (enemy.marked > 0) eStatuses.push([`Marked +${enemy.marked}`, '#ffd76a']);
    if (enemy.strength > 0) eStatuses.push([`STR +${enemy.strength}`, '#ff9a8a']);
    if (enemy.phase === 2) eStatuses.push(['PHASE 2', '#ff8a7a']);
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
    ['Draw', combat.drawPile.length, 'viewPile', 'draw'],
    ['Discard', combat.discardPile.length, 'viewPile', 'discard'],
    ['Exhaust', combat.exhaustPile.length, 'viewPile', 'exhaust'],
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
  // Selected-card actions. Ballast is the big affordance: two wide,
  // tide-coloured buttons naming the exact next tide each one sets, with
  // the discard cost and Block gain spelled out underneath.
  // (hidden mid-drag: releasing in the zone is the play action then)
  if (!dragActive && ui.selectedCard !== null && hand[ui.selectedCard]) {
    const card = hand[ui.selectedCard];
    const def = cardDefinition(card);
    const ax = VIEW_W / 2 - 390, ay = 244, aw = 780;
    panel(ctx, ax, ay, aw, 124, 'rgba(14,18,32,0.96)');
    text(ctx, `${cardDisplayName(card)} — ${combat.tide.toUpperCase()} face: ${cardFace(card, combat.tide).text}`,
      VIEW_W / 2, ay + 24, 19, '#f2ead2');
    const canPlay = cardCost(card) <= p.energy && !cardFace(card, combat.tide).fx.unplayable;
    button(ctx, hits, ax + 18, ay + 44, 210, 52, `▶ Play (${cardCost(card)} Energy)`, 'playSelected', null,
      { primary: true, size: 20, disabled: !canPlay });
    const holdStyle = TIDE_STYLE[combat.tide];
    const flipStyle = TIDE_STYLE[otherTide(combat.tide)];
    button(ctx, hits, ax + 242, ay + 44, 262, 52,
      `BALLAST → HOLD ${holdStyle.glyph} ${holdStyle.name}`, 'ballastHold', null,
      { size: 18.5, disabled: combat.ballastUsed,
        fill: holdStyle.deep, border: holdStyle.main, textColor: holdStyle.pale });
    button(ctx, hits, ax + 518, ay + 44, 244, 52,
      `BALLAST → FLIP ${flipStyle.glyph} ${flipStyle.name}`, 'ballastFlip', null,
      { size: 18.5, disabled: combat.ballastUsed,
        fill: flipStyle.deep, border: flipStyle.main, textColor: flipStyle.pale });
    const blockGain = def.weight >= 2
      ? 3 + (combat.relics.includes('ballast_stone') ? 4 : 0) : 0;
    text(ctx, combat.ballastUsed
      ? `Ballast already spent this turn · next tide: ${combat.nextTide.toUpperCase()}`
      : `Ballast discards ${def.name} · Weight ${def.weight} crate${def.weight === 1 ? '' : 's'}`
        + (blockGain ? ` · +${blockGain} Block` : ' · light: no Block')
        + ' · once per turn (B)',
      VIEW_W / 2, ay + 110, 15, combat.ballastUsed ? '#9aa8c4' : '#d8e2f2');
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
  // Ballast readiness indicator boxed beside END TURN (below it, clear of
  // the hand), pulsing while ready so the once-per-turn choice is never
  // forgotten; one line says what to do next.
  button(ctx, hits, VIEW_W - 172, 486, 160, 104, 'END TURN ⏭', 'endTurn', null, { primary: true, size: 20 });
  text(ctx, 'Space', VIEW_W - 92, 612, 15, '#aebad4');
  const hintX = VIEW_W - 188, hintY = 628, hintW = 176, hintH = 80;
  const ready = !combat.ballastUsed;
  ctx.fillStyle = ready ? 'rgba(11,60,56,0.94)' : 'rgba(20,24,38,0.88)';
  roundedRect(ctx, hintX, hintY, hintW, hintH, 12); ctx.fill();
  ctx.strokeStyle = ready
    ? `rgba(232,184,78,${0.65 + 0.35 * Math.sin(time * 3.2)})` : '#5a6274';
  ctx.lineWidth = ready ? 2.8 : 1.8; ctx.stroke();
  if (ready) {
    text(ctx, 'BALLAST READY', hintX + hintW / 2, hintY + 22, 16.5, '#ffe9b0');
    const hintLine = ui.selectedCard !== null && hand[ui.selectedCard]
      ? 'HOLD or FLIP above ↑' : 'Select a card → pick tide (B)';
    let hintSize = 14.5;
    ctx.font = `bold ${hintSize}px ${FONT}`;
    while (ctx.measureText(hintLine).width > hintW - 14 && hintSize > 11) {
      hintSize -= 0.5; ctx.font = `bold ${hintSize}px ${FONT}`;
    }
    text(ctx, hintLine, hintX + hintW / 2, hintY + 48, hintSize, '#e8f2ff');
    text(ctx, `next now: ${combat.nextTide.toUpperCase()}`, hintX + hintW / 2, hintY + 68, 13.5, '#aebad4');
  } else {
    text(ctx, 'ballast spent', hintX + hintW / 2, hintY + 26, 16, '#8a94aa');
    text(ctx, `next: ${combat.nextTide.toUpperCase()}`, hintX + hintW / 2, hintY + 52, 15,
      TIDE_STYLE[combat.nextTide].pale);
  }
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

// ---- title / cover screen ----
// A composed cover, not a menu panel. Hierarchy follows classic cover
// grammar: FERRY and MARKET are the two huge words (OF THE DROWNED at
// ~55% between them) in cream with a thick dark outline, stacked in the
// plain dark sky at the left; the ferryman is huge at the right, cropped
// by the frame edge, his face and mast lantern the second bright point
// after the title; the Widow and Undertaker are smaller, shaded toward
// silhouette in the midground so they never compete with the hero; a fan
// of the three archetype cards anchors the bottom-left with no small
// text; and a diagonal tide line with cyan foam carries the HIGH/LOW
// hook across the frame foot. Palette: teal-navy field, amber/cream
// accents, cyan foam, one muted-red card. FERRY / MARKET, the face, the
// lantern and the three cards are sized to survive a 150px thumbnail.
// Presentation only: startRun / howToPlay and Enter/Space are unchanged,
// and every painted asset falls back to the procedural art.
function coverGlow(ctx, cx, cy, r, color) {
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}
function coverTitleText(ctx, str, x, y, size, spacing = 0) {
  ctx.save();
  try { ctx.letterSpacing = `${spacing}px`; } catch { /* older canvas */ }
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(16,10,2,0.95)'; ctx.lineWidth = size / 5.2;
  ctx.strokeText(str, x, y);
  const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  g.addColorStop(0, '#fff8e6'); g.addColorStop(0.55, '#f6e7c0'); g.addColorStop(1, '#dcb968');
  ctx.fillStyle = g; ctx.fillText(str, x, y);
  ctx.restore();
}
function tidePill(ctx, x, y, w, label, fill, border, color) {
  const h = 48;
  ctx.fillStyle = fill; roundedRect(ctx, x, y, w, h, 24); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 2.6; ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, 26, color);
}
// Cover card: painted archetype art, one big word, the two tide faces as
// corner badges. No small text — at thumbnail size only shape and colour
// need to survive.
function coverFanCard(ctx, artKey, icon, label, color, cx, cy, rotation, w, h) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rotation);
  ctx.fillStyle = 'rgba(4,6,12,0.55)'; roundedRect(ctx, -w / 2 + 5, -h / 2 + 8, w, h, 13); ctx.fill();
  const paper = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  paper.addColorStop(0, '#f6efdc'); paper.addColorStop(1, '#e2d0a8');
  ctx.fillStyle = paper; roundedRect(ctx, -w / 2, -h / 2, w, h, 13); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 5;
  roundedRect(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 11); ctx.stroke();
  const artH = h * 0.66;
  ctx.save();
  roundedRect(ctx, -w / 2 + 9, -h / 2 + 9, w - 18, artH, 9); ctx.clip();
  if (assetOk(artKey)) {
    const img = assets[artKey].img;
    const scale = Math.max((w - 18) / img.naturalWidth, artH / img.naturalHeight);
    const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
    ctx.drawImage(img, -dw / 2, -h / 2 + 9 + (artH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = 'rgba(220,200,160,0.8)'; ctx.fillRect(-w / 2 + 9, -h / 2 + 9, w - 18, artH);
    drawCardArtIcon(ctx, icon, 0, -h / 2 + 9 + artH / 2, 1.6);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(90,64,28,0.9)'; ctx.lineWidth = 2;
  roundedRect(ctx, -w / 2 + 9, -h / 2 + 9, w - 18, artH, 9); ctx.stroke();
  // The two faces: HIGH badge (gold/teal) top-left, LOW (deep blue) top-right.
  for (const [dx, tide] of [[-w / 2 + 26, 'high'], [w / 2 - 26, 'low']]) {
    const st = TIDE_STYLE[tide];
    ctx.fillStyle = tide === 'high' ? '#c9a13c' : st.deep;
    ctx.beginPath(); ctx.arc(dx, -h / 2 + 27, 16, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = tide === 'high' ? st.deep : st.main; ctx.lineWidth = 2.2; ctx.stroke();
    text(ctx, st.glyph, dx, -h / 2 + 28, 16, tide === 'high' ? '#14332e' : st.pale);
  }
  ctx.fillStyle = color;
  roundedRect(ctx, -w / 2 + 9, h / 2 - 52, w - 18, 43, 9); ctx.fill();
  text(ctx, label, 0, h / 2 - 30, w > 135 ? 23 : 19, '#fff6e0');
  ctx.restore();
}

// ---- how-to-play diagram pieces (canvas-drawn, no new assets) ----
function helpWave(ctx, x, y, w, color, time, amp = 3) {
  ctx.strokeStyle = color; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let dx = 0; dx <= w; dx += 8) {
    const yy = y + Math.sin(dx * 0.09 + time * 2.4) * amp;
    if (dx === 0) ctx.moveTo(x + dx, yy); else ctx.lineTo(x + dx, yy);
  }
  ctx.stroke();
}
// A little market stall: striped awning, counter, crates, lantern. In
// 'float' mode it rides a raft on gold/teal HIGH water; in 'wreck' mode
// the water is gone (deep blue) and the broken hull + cargo sit exposed.
function helpStall(ctx, cx, baseY, s, mode, time) {
  const wreck = mode === 'wreck';
  ctx.save();
  ctx.translate(cx, baseY); ctx.scale(s, s);
  if (wreck) ctx.rotate(-0.06);
  // posts / broken mast
  ctx.strokeStyle = '#4c3420'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-52, 0); ctx.lineTo(-52, -86);
  ctx.moveTo(52, 0); ctx.lineTo(52, wreck ? -58 : -86);
  ctx.stroke();
  // awning: striped trapezoid (torn short on the wreck)
  const awnW = wreck ? 84 : 128;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#e8dcc0' : (wreck ? '#5a6a86' : '#a8323e');
    ctx.beginPath();
    const x0 = -awnW / 2 + i * (awnW / 6), x1 = x0 + awnW / 6;
    ctx.moveTo(x0, -86); ctx.lineTo(x1, -86);
    ctx.lineTo(x1 + 7, -112); ctx.lineTo(x0 + 7, -112);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,26,12,0.8)'; ctx.lineWidth = 2;
  ctx.strokeRect(-awnW / 2, -112, awnW + 7, 26);
  // counter + crates
  ctx.fillStyle = wreck ? '#5c4a34' : '#7a5a34';
  roundedRect(ctx, -58, -44, 116, 16, 4); ctx.fill();
  ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2; ctx.stroke();
  drawCrate(ctx, -48, -72, 28, wreck ? '#8a94aa' : '#c08a4e');
  drawCrate(ctx, -14, -72, 28, wreck ? '#6a768c' : '#a8743c');
  drawCrate(ctx, 22, -66, 24, wreck ? '#7c869c' : '#c08a4e');
  if (!wreck) { // hanging lantern, lit
    const g = ctx.createRadialGradient(44, -58, 2, 44, -58, 26);
    g.addColorStop(0, 'rgba(255,196,92,0.85)'); g.addColorStop(1, 'rgba(255,196,92,0)');
    ctx.fillStyle = g; ctx.fillRect(18, -84, 52, 52);
    ctx.fillStyle = '#ffb048';
    ctx.beginPath(); ctx.ellipse(44, -58, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 2; ctx.stroke();
  }
  // raft / exposed hull
  ctx.fillStyle = wreck ? '#4a3a28' : '#6a4a28';
  ctx.beginPath();
  ctx.moveTo(-72, 2); ctx.lineTo(72, 2); ctx.lineTo(52, 24); ctx.lineTo(-52, 24);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#33220f'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.restore();
  if (!wreck) {
    helpWave(ctx, cx - 86 * s, baseY + 30 * s, 172 * s, 'rgba(140,232,220,0.9)', time);
    helpWave(ctx, cx - 70 * s, baseY + 42 * s, 140 * s, 'rgba(232,184,78,0.55)', time + 1);
  } else {
    // wet mud line + stranded puddle under the wreck
    ctx.fillStyle = 'rgba(18,58,110,0.55)';
    ctx.beginPath(); ctx.ellipse(cx, baseY + 32 * s, 84 * s, 9, 0, 0, Math.PI * 2); ctx.fill();
    helpWave(ctx, cx - 60 * s, baseY + 32 * s, 120 * s, 'rgba(143,216,242,0.7)', time, 1.6);
  }
}
function helpStepPanel(ctx, x, y, w, h, num, title, caption) {
  panel(ctx, x, y, w, h, 'rgba(16,22,40,0.96)', 'rgba(201,161,60,0.8)');
  ctx.fillStyle = '#c9a13c';
  ctx.beginPath(); ctx.arc(x + 30, y + 30, 19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, String(num), x + 30, y + 31, 22, '#2a1c08');
  text(ctx, title, x + 58, y + 31, 19.5, '#ffd76a', 'left');
  wrapText(ctx, caption, x + w / 2, y + h - 58, w - 28, 16.5, '#e8e2d2', 21, 3);
}
function drawHelpOverlay(ctx, hits, ui, time) {
  ctx.fillStyle = 'rgba(5,8,16,0.72)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 150, 60, 980, 600, 'rgba(12,16,30,0.98)');
  text(ctx, 'HOW TO FERRY', VIEW_W / 2, 100, 36, '#ffd76a');
  text(ctx, 'One rule runs the whole river: the water picks which half of every card works.',
    VIEW_W / 2, 132, 17.5, '#d8e2f2');
  const colY = 154, colW = 296, colH = 336, xs = [182, 492, 802];
  // 1 — play the lit face
  helpStepPanel(ctx, xs[0], colY, colW, colH, 1, 'PLAY THE LIT FACE',
    'Drag a card onto an enemy. Only the face matching the tide fires — the other waits.');
  drawCard(ctx, { id: 'floodgate', upgraded: false }, xs[0] + 34, colY + 62, 112, 186, 'high', { selected: true });
  text(ctx, '➜', xs[0] + 176, colY + 140, 34, '#ffd76a');
  if (!drawSpriteShade(ctx, 'widow', xs[0] + 238, colY + 248, 168, 0.15, 0))
    drawEnemyFigure(ctx, 'widow', xs[0] + 238, colY + 150, 0.72, time);
  ctx.fillStyle = 'rgba(64,16,20,0.95)';
  roundedRect(ctx, xs[0] + 196, colY + 62, 84, 34, 9); ctx.fill();
  ctx.strokeStyle = '#ff7a5c'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, '⚔ 9', xs[0] + 238, colY + 80, 20, '#ffe2d8');
  // 2 — the water moves
  helpStepPanel(ctx, xs[1], colY, colW, colH, 2, 'THE WATER MOVES',
    'End your turn and the tide flips: stalls rise with the flood, or sink to the mud.');
  // vertical tide gauge with both levels marked
  const gx = xs[1] + 44, gy = colY + 76, gh = 164;
  ctx.strokeStyle = '#d8e2f2'; ctx.lineWidth = 2.4;
  roundedRect(ctx, gx, gy, 44, gh, 9); ctx.stroke();
  const lvl = 0.5 + 0.34 * Math.sin(time * 0.9);
  ctx.save();
  roundedRect(ctx, gx + 3, gy + 3, 38, gh - 6, 7); ctx.clip();
  const wg = ctx.createLinearGradient(0, gy, 0, gy + gh);
  wg.addColorStop(0, 'rgba(232,184,78,0.92)'); wg.addColorStop(1, 'rgba(18,58,110,0.95)');
  ctx.fillStyle = wg;
  ctx.fillRect(gx, gy + gh * (1 - lvl), 44, gh * lvl);
  ctx.restore();
  text(ctx, '▲ HIGH', gx + 22, gy - 14, 15, TIDE_STYLE.high.pale);
  text(ctx, '▼ LOW', gx + 22, gy + gh + 16, 15, TIDE_STYLE.low.pale);
  text(ctx, '⇅', gx + 66, gy + gh / 2, 30, '#ffd76a');
  helpStall(ctx, xs[1] + 196, colY + 196, 0.92, 'float', time);
  helpWave(ctx, xs[1] + 108, colY + 252, 176, 'rgba(143,216,242,0.45)', time + 2, 2);
  // 3 — the market answers (+ ballast choice)
  helpStepPanel(ctx, xs[2], colY, colW, colH, 3, 'THE MARKET ANSWERS',
    'HIGH floats the stalls. LOW strands the wrecks. Ballast a card to choose which comes next.');
  ctx.fillStyle = 'rgba(11,79,74,0.55)';
  roundedRect(ctx, xs[2] + 14, colY + 58, 130, 196, 10); ctx.fill();
  ctx.strokeStyle = TIDE_STYLE.high.main; ctx.lineWidth = 2; ctx.stroke();
  helpStall(ctx, xs[2] + 79, colY + 196, 0.78, 'float', time);
  text(ctx, '▲ HIGH', xs[2] + 79, colY + 76, 16, TIDE_STYLE.high.pale);
  ctx.fillStyle = 'rgba(18,58,110,0.55)';
  roundedRect(ctx, xs[2] + 152, colY + 58, 130, 196, 10); ctx.fill();
  ctx.strokeStyle = TIDE_STYLE.low.main; ctx.lineWidth = 2; ctx.stroke();
  helpStall(ctx, xs[2] + 217, colY + 196, 0.78, 'wreck', time);
  text(ctx, '▼ LOW', xs[2] + 217, colY + 76, 16, TIDE_STYLE.low.pale);
  text(ctx, '⇄', xs[2] + 148, colY + 156, 30, '#ffd76a');
  // compact rules strip (the diagram carries the teaching; this is reference)
  panel(ctx, 182, 502, 916, 62, 'rgba(16,22,40,0.96)', 'rgba(201,161,60,0.6)');
  text(ctx, 'Ballast (B, once/turn): discard a card, HOLD or FLIP the next tide · Weight 2+ = +3 Block',
    VIEW_W / 2, 522, 17, '#ffe9b0');
  text(ctx, '3 Energy · 5 cards a turn · enemy intent is exact · Wet +2/hit · Rusted −2 · Marked bonus · Anchored keeps Block',
    VIEW_W / 2, 548, 15.5, '#d8e2f2');
  // reference lines on their own row; Close sits below them, clear of both
  text(ctx, '1–0 select · Enter play · Space end turn · Esc pause · M mute',
    182, 584, 14.5, '#aebad4', 'left');
  text(ctx, '9 floors: fights, elites (relic!), shops, dry docks, events',
    1098, 584, 14.5, '#aebad4', 'right');
  button(ctx, hits, VIEW_W / 2 - 110, 598, 220, 44, 'Close', 'closeHelp', null, { primary: true, size: 20 });
}
function drawTitleScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 512, time);
  // Darken and desaturate the market into a teal-navy midground; the sky
  // at the left goes near-plain so the title owns it.
  ctx.fillStyle = 'rgba(10,18,34,0.40)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  let g = ctx.createLinearGradient(0, 0, 760, 0);
  g.addColorStop(0, 'rgba(5,8,18,0.82)'); g.addColorStop(1, 'rgba(5,8,18,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 760, 470);
  g = ctx.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, 'rgba(5,8,18,0.55)'); g.addColorStop(1, 'rgba(5,8,18,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, 300);
  coverGlow(ctx, 640, 470, 330, 'rgba(50,170,180,0.13)');
  // Threat ensemble in the midground, shaded toward silhouette.
  if (!drawSpriteShade(ctx, 'widow', 600, 668, 326, 0.50, Math.sin(time * 1.4 + 2) * 3))
    drawEnemyFigure(ctx, 'widow', 600, 538, 1.0, time);
  if (!drawSpriteShade(ctx, 'undertaker', 742, 692, 420, 0.60, Math.sin(time * 1.3) * 3))
    drawEnemyFigure(ctx, 'undertaker', 742, 512, 1.15, time);
  // Hero lantern first as a glow bridge between title and hero, then the
  // ferryman huge at the right, cropped by the frame, face fully inside.
  coverGlow(ctx, 974, 198, 190, 'rgba(255,176,72,0.42)');
  coverGlow(ctx, 1102, 268, 150, 'rgba(255,190,100,0.20)');
  if (!drawSprite(ctx, 'ferryman', 1025, 738, 650, 0, Math.sin(time * 1.5) * 4))
    drawFerry(ctx, 1010, 500, 1.45, time);
  coverGlow(ctx, 974, 198, 74, 'rgba(255,196,92,0.35)');
  // Diagonal tide line with cyan foam: the hook drawn as water, rising
  // toward the hero, seating every figure in the flood.
  const waveY = x => 672 - x * 0.052 + Math.sin(x * 0.011 + time * 1.6) * 6;
  g = ctx.createLinearGradient(0, 580, 0, VIEW_H);
  g.addColorStop(0, 'rgba(14,84,104,0.46)'); g.addColorStop(1, 'rgba(5,28,44,0.92)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, VIEW_H);
  for (let x = 0; x <= VIEW_W; x += 32) ctx.lineTo(x, waveY(x));
  ctx.lineTo(VIEW_W, VIEW_H); ctx.closePath(); ctx.fill();
  for (const [dy, alpha, lw] of [[0, 0.75, 3.2], [18, 0.35, 2.2], [38, 0.18, 2]]) {
    ctx.strokeStyle = `rgba(140,232,244,${alpha})`; ctx.lineWidth = lw;
    ctx.beginPath();
    for (let x = 0; x <= VIEW_W; x += 32) {
      const y = waveY(x) + dy + Math.sin(x * 0.03 + time * 2.2 + dy) * 2.4;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(190,244,250,0.34)';
  for (let i = 0; i < 18; i++) {
    const fx = (i * 173 + 60) % VIEW_W;
    ctx.beginPath();
    ctx.ellipse(fx, waveY(fx) + 5 + (i % 5) * 8, 5 + (i % 3) * 3.4, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Title hierarchy, left-stacked in the dark sky.
  coverTitleText(ctx, 'FERRY', 54, 72, 106, 3);
  coverTitleText(ctx, 'OF THE DROWNED', 58, 142, 58, 3);
  coverTitleText(ctx, 'MARKET', 54, 214, 106, 3);
  text(ctx, 'Every card has two faces — the water decides.', 58, 278, 20.5,
    '#f2ead2', 'left', 'italic bold');
  // The hook as two large badges; the flip badge sits between them.
  // HIGH = gold on teal, LOW = pale cyan on deep blue (TIDE_STYLE).
  tidePill(ctx, 56, 296, 236, '▲ HIGH TIDE', 'rgba(11,79,74,0.94)', TIDE_STYLE.high.main, TIDE_STYLE.high.pale);
  tidePill(ctx, 308, 296, 236, '▼ LOW TIDE', 'rgba(18,58,110,0.94)', TIDE_STYLE.low.main, TIDE_STYLE.low.pale);
  ctx.fillStyle = 'rgba(12,16,30,0.95)';
  ctx.beginPath(); ctx.arc(300, 320, 18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, '⇄', 300, 321, 21, '#ffd76a');
  // Honest scope numbers on one dark strip under the badges, aligned with
  // the button row below — big enough to read, quiet beside the title.
  ctx.fillStyle = 'rgba(8,12,24,0.78)';
  roundedRect(ctx, 54, 350, 622, 32, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(201,161,60,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, '34 CARDS × 2 FACES · 10 RELICS · 9 FLOORS · 2-PHASE BOSS',
    365, 367, 19.5, '#f2d98a');
  if (!ui.showHelp) {
    const inBtn = (x, y, w, h) => ui.mouse.x >= x && ui.mouse.x <= x + w
      && ui.mouse.y >= y && ui.mouse.y <= y + h;
    button(ctx, hits, 56, 390, 292, 56, 'SET SAIL', 'startRun', null,
      { primary: true, size: 30, hover: inBtn(56, 390, 292, 56) });
    drawCardArtIcon(ctx, 'anchor', 96, 418, 0.95);
    button(ctx, hits, 360, 390, 152, 56, 'How to play', 'howToPlay', null,
      { size: 18, hover: inBtn(360, 390, 152, 56) });
    // CODEX sits in the left button row, clear of the ferryman's face.
    button(ctx, hits, 524, 390, 152, 56, 'CODEX', 'openCodex', null,
      { size: 20, hover: inBtn(524, 390, 152, 56) });
    drawCardArtIcon(ctx, 'book', 556, 418, 0.8);
  }
  // Fan of the three archetypes, bottom-left, centre card upright/largest.
  // Sized and seated so every card is whole inside the frame and above the
  // foam line (waveY ~665/658/652 at the three centres): bottoms land at
  // ~662/653/652, tops clear of the button row (ends 446).
  ctx.fillStyle = 'rgba(4,10,18,0.45)';
  ctx.beginPath(); ctx.ellipse(258, 668, 192, 13, 0, 0, Math.PI * 2); ctx.fill();
  coverFanCard(ctx, 'card-current', 'wave', 'CURRENT', '#1d6e8c', 124, 560, -0.2, 112, 186);
  coverFanCard(ctx, 'card-cargo', 'crate', 'CARGO', '#9c4a1d', 392, 550, 0.2, 112, 186);
  coverFanCard(ctx, 'card-anchor', 'anchor', 'ANCHOR', '#8c6a14', 262, 550, 0, 124, 205);
  text(ctx, `Seed ${ui.run.seed} · 9-floor river · ~15 min run · Enter to sail`,
    1252, 700, 15.5, '#e8e2d2', 'right');
  if (ui.showHelp) drawHelpOverlay(ctx, hits, ui, time);
}


// ---- codex screen ----
// The full catalogue, read straight from the sim definitions (nothing here
// can drift from the real pool): 34 reward-pool cards by archetype, all 10
// relics, and every foe including the two-phase boss. Card grid scrolls
// (wheel / drag / PgDn — input in main.js, offset in ui.codexScroll).
const CODEX_TABS = [
  ['all', 'ALL CARDS'], ['current', 'CURRENT'], ['anchor', 'ANCHOR'],
  ['cargo', 'CARGO'], ['relics', 'RELICS'], ['enemies', 'ENEMIES'],
];
function codexCards(tab) {
  const ids = REWARD_POOL_IDS.filter(id => tab === 'all' || CARD_DEFINITIONS[id].arch === tab);
  return ids.map(id => ({ id, upgraded: false }));
}
function drawCodexScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 560, time, 0.42);
  ctx.fillStyle = 'rgba(6,10,20,0.45)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  button(ctx, hits, 36, 26, 158, 50, '← COVER', 'closeCodex', null, { size: 20 });
  drawCardArtIcon(ctx, 'book', VIEW_W / 2 - 118, 52, 1.05);
  text(ctx, 'CODEX', VIEW_W / 2 + 14, 52, 42, '#ffd76a');
  text(ctx, '34 cards · 10 relics · 9 foes', 1244, 52, 17, '#d8e2f2', 'right');
  // filter tabs with honest counts
  const counts = { all: REWARD_POOL_IDS.length, relics: RELIC_IDS.length,
    enemies: Object.keys(ENEMY_DEFINITIONS).length };
  for (const arch of ['current', 'anchor', 'cargo'])
    counts[arch] = REWARD_POOL_IDS.filter(id => CARD_DEFINITIONS[id].arch === arch).length;
  const tabW = 156, tabGap = 10, tabsW = CODEX_TABS.length * tabW + (CODEX_TABS.length - 1) * tabGap;
  CODEX_TABS.forEach(([tab, label], i) => {
    const tx = VIEW_W / 2 - tabsW / 2 + i * (tabW + tabGap);
    const active = ui.codexTab === tab;
    button(ctx, hits, tx, 92, tabW, 46, `${label} ${counts[tab]}`, 'codexTab', tab,
      active
        ? { primary: true, size: 17.5 }
        : { size: 17.5, fill: '#1b2748', fill2: '#141e38', border: 'rgba(201,161,60,0.7)' });
  });
  const viewX = 84, viewY = 154, viewW = VIEW_W - 168, viewH = 500;
  let footer = 'Scroll, drag or PgDn · Esc back to cover';
  if (ui.codexTab === 'relics') {
    ui.codexMaxScroll = 0; ui.codexScroll = 0;
    const tileW = 212, tileH = 196, gap = 14, perRow = 5;
    const startX = VIEW_W / 2 - (perRow * tileW + (perRow - 1) * gap) / 2;
    RELIC_IDS.forEach((relicId, i) => {
      const relic = RELIC_DEFINITIONS[relicId];
      const tx = startX + (i % perRow) * (tileW + gap);
      const ty = viewY + 22 + Math.floor(i / perRow) * (tileH + gap);
      panel(ctx, tx, ty, tileW, tileH, 'rgba(40,30,14,0.94)', '#c9a13c');
      drawCardArtIcon(ctx, relic.art, tx + tileW / 2, ty + 58, 1.35);
      let nameSize = 20;
      ctx.font = `bold ${nameSize}px ${FONT}`;
      while (ctx.measureText(relic.name).width > tileW - 20 && nameSize > 14) {
        nameSize -= 0.5; ctx.font = `bold ${nameSize}px ${FONT}`;
      }
      text(ctx, relic.name, tx + tileW / 2, ty + 112, nameSize, '#ffd76a');
      wrapText(ctx, relic.text, tx + tileW / 2, ty + 140, tileW - 26, 16, '#e8e2d2', 20, 3);
    });
    footer = 'Elites, shops and salvage carry relics · Esc back to cover';
  } else if (ui.codexTab === 'enemies') {
    ui.codexMaxScroll = 0; ui.codexScroll = 0;
    const foes = Object.values(ENEMY_DEFINITIONS);
    const tileW = 368, tileH = 156, gap = 14, perRow = 3;
    const startX = VIEW_W / 2 - (perRow * tileW + (perRow - 1) * gap) / 2;
    foes.forEach((foe, i) => {
      const tx = startX + (i % perRow) * (tileW + gap);
      const ty = viewY + Math.floor(i / perRow) * (tileH + gap);
      const isBoss = foe.id === 'undertaker';
      const isElite = foe.id === 'tax_collector';
      panel(ctx, tx, ty, tileW, tileH,
        isBoss ? 'rgba(52,16,20,0.95)' : 'rgba(16,22,40,0.94)',
        isBoss ? '#ff7a5c' : isElite ? '#e8b84e' : 'rgba(140,160,200,0.7)');
      const foeImg = assets[foe.id]?.img;
      const foeH = foeImg && foeImg.naturalWidth
        ? Math.min(136, 118 * foeImg.naturalHeight / foeImg.naturalWidth) : 136;
      if (!drawSprite(ctx, foe.id, tx + 64, ty + tileH - 10, foeH, 0, Math.sin(time * 1.5 + i) * 2))
        drawEnemyFigure(ctx, foe.art, tx + 64, ty + 84, 0.62, time);
      const textX = tx + 128;
      let nameSize = 20;
      ctx.font = `bold ${nameSize}px ${FONT}`;
      while (ctx.measureText(foe.name).width > tileW - 140 && nameSize > 14) {
        nameSize -= 0.5; ctx.font = `bold ${nameSize}px ${FONT}`;
      }
      text(ctx, foe.name, textX, ty + 26, nameSize, isBoss ? '#ffb8a8' : '#f2ead2', 'left');
      text(ctx, foe.title, textX, ty + 50, 14.5, '#aebad4', 'left', 'italic bold');
      const role = isBoss ? '☠ BOSS · 2 PHASES · SINKING' : isElite ? 'ELITE · drops a relic' : 'river foe';
      const roleLine = `♥ ${foe.hp} HP · ${role}`;
      let roleSize = 15;
      ctx.font = `bold ${roleSize}px ${FONT}`;
      while (ctx.measureText(roleLine).width > tileW - 140 && roleSize > 11.5) {
        roleSize -= 0.5; ctx.font = `bold ${roleSize}px ${FONT}`;
      }
      text(ctx, roleLine, textX, ty + 74, roleSize,
        isBoss ? '#ff8a7a' : isElite ? '#ffd76a' : '#d8e2f2', 'left');
      const cycle = foe.pattern.map(intent => intentText(intentSummary(intent))).join('  →  ');
      // left-aligned wrap for the intent cycle
      ctx.font = `bold 14px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const words = cycle.split(' '); const lines = []; let line = '';
      for (const word of words) {
        const trial = line ? line + ' ' + word : word;
        if (ctx.measureText(trial).width > tileW - 142 && line) { lines.push(line); line = word; }
        else line = trial;
      }
      if (line) lines.push(line);
      lines.slice(0, 3).forEach((l, li) =>
        text(ctx, l, textX, ty + 100 + li * 19, 14, '#e8dcc0', 'left'));
    });
    footer = 'Intent cycles are exact — the puzzle is the tide · Esc back to cover';
  } else {
    const cards = codexCards(ui.codexTab);
    const cardW = 142, cardH = 212, perRow = 7, gapX = 10, rowH = cardH + 12;
    const startX = viewX + (viewW - 22 - (perRow * cardW + (perRow - 1) * gapX)) / 2;
    const rows = Math.ceil(cards.length / perRow);
    const contentH = rows ? rows * cardH + (rows - 1) * 12 : 0;
    const maxScroll = Math.max(0, contentH - viewH);
    ui.codexMaxScroll = maxScroll;
    ui.codexScroll = Math.max(0, Math.min(ui.codexScroll || 0, maxScroll));
    const scroll = ui.codexScroll;
    ctx.save();
    ctx.beginPath(); ctx.rect(viewX - 6, viewY - 4, viewW + 12, viewH + 8); ctx.clip();
    let firstShown = -1, lastShown = -1;
    cards.forEach((card, i) => {
      const cx = startX + (i % perRow) * (cardW + gapX);
      const cy = viewY + Math.floor(i / perRow) * rowH - scroll;
      if (cy + cardH < viewY || cy > viewY + viewH) return;
      if (cy + cardH > viewY + 48 && cy < viewY + viewH - 48) {
        if (firstShown < 0) firstShown = i;
        lastShown = i;
      }
      // HIGH face lit in the codex, matching the cover/shop presentation
      drawCard(ctx, card, cx, cy, cardW, cardH, 'high', {});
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
      footer = `Cards ${firstShown + 1}–${lastShown + 1} of ${cards.length} — scroll, drag or PgDn · Esc back`;
    } else {
      footer = `${cards.length} cards · both tide faces on every label · Esc back to cover`;
    }
  }
  text(ctx, footer, VIEW_W / 2, 684, 16, '#aebad4');
}

// ---- river map screen ----
// Diegetic chart: the map IS the river. A painted channel runs left
// (HIGH water, gold on teal) to right (LOW water, pale cyan on deep
// blue — TIDE_STYLE), edges are navigable water ribbons between
// moorings, and every node is a layered canvas structure (flooded
// stall, tax barge, lantern shrine, night-market stall, dry dock,
// the Undertaker's wreck) — no emoji, no flat discs. Node positions
// and reachable hitboxes are unchanged from the disc map; only the
// boss hitbox grows to match his sprite. Reachable moorings pulse
// gold, visited ones grey out under a wax-seal check, upcoming ones
// sit dimmer in the current, and the ferry marks where you are.
const NODE_COLORS = { combat: '#b8434f', elite: '#c9a13c', event: '#7a4a9c', shop: '#2e8c84', rest: '#e07b2a', boss: '#8c1d1d' };
// Short signboard labels: full nodeLabel() names collide at 127px floor
// spacing; these fit their own mooring and read at thumbnail size.
const MAP_SHORT_LABELS = {
  combat: 'Flooded stalls', elite: 'ELITE tax barge', event: 'Strange lantern',
  shop: 'Night market', rest: 'Dry dock', boss: 'The Undertaker',
};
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
  const w = ctx.measureText(str).width + 16;
  const px = Math.max(6, Math.min(x - w / 2, VIEW_W - w - 6));
  ctx.fillStyle = 'rgba(8,11,22,0.88)';
  roundedRect(ctx, px, y - size * 0.78, w, size * 1.56, 9); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 1.4; ctx.stroke();
  text(ctx, str, px + w / 2, y + 1, size, color);
}
const mapHash = str => { let h = 7; for (const c of str) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h; };

// The channel itself: banks, gradient water, current streaks, lantern
// reflections, reeds and drifting cargo in the gaps between moorings.
function drawRiverChannel(ctx, time) {
  const x0 = 24, y0 = 150, w = VIEW_W - 48, h = 498;
  ctx.save();
  roundedRect(ctx, x0, y0, w, h, 26); ctx.clip();
  const water = ctx.createLinearGradient(x0, 0, x0 + w, 0);
  water.addColorStop(0, 'rgba(8,58,56,0.94)');       // HIGH deep teal
  water.addColorStop(0.38, 'rgba(11,66,74,0.94)');
  water.addColorStop(0.72, 'rgba(13,46,92,0.95)');   // LOW deep blue
  water.addColorStop(1, 'rgba(8,26,60,0.97)');
  ctx.fillStyle = water; ctx.fillRect(x0, y0, w, h);
  const sheen = ctx.createLinearGradient(0, y0, 0, y0 + h);
  sheen.addColorStop(0, 'rgba(255,214,140,0.16)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(0,0,10,0.34)');
  ctx.fillStyle = sheen; ctx.fillRect(x0, y0, w, h);
  // gold light pooled on the HIGH (left) water, cyan on the LOW (right)
  coverGlow(ctx, 150, 400, 330, 'rgba(232,184,78,0.20)');
  coverGlow(ctx, 1140, 380, 320, 'rgba(70,160,230,0.18)');
  // current streaks flowing downstream (left to right)
  ctx.lineCap = 'round';
  for (let i = 0; i < 18; i++) {
    const seed = mapHash('streak' + i);
    const sy = y0 + 26 + (seed % (h - 52));
    const sx = x0 + ((seed >> 4) % w + time * (14 + (seed % 17))) % (w + 160) - 80;
    const len = 34 + (seed % 46);
    ctx.strokeStyle = sx < VIEW_W / 2 ? 'rgba(255,233,176,0.10)' : 'rgba(143,216,242,0.10)';
    ctx.lineWidth = 2 + (seed % 3);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + len / 2, sy + Math.sin(time * 1.6 + i) * 3, sx + len, sy);
    ctx.stroke();
  }
  // lantern reflections: short vertical gold/cyan dashes under the banks
  for (let i = 0; i < 34; i++) {
    const seed = mapHash('refl' + i);
    const rx = x0 + 30 + (seed % (w - 60));
    const top = i % 2 === 0;
    const ry = top ? y0 + 16 + (seed >> 5) % 44 : y0 + h - 60 + (seed >> 5) % 44;
    ctx.strokeStyle = rx < VIEW_W / 2 ? 'rgba(255,196,92,0.34)' : 'rgba(143,216,242,0.30)';
    ctx.lineWidth = 3;
    const wob = Math.sin(time * 2.2 + i * 1.7) * 2.4;
    ctx.beginPath(); ctx.moveTo(rx + wob, ry); ctx.lineTo(rx - wob, ry + 13 + (seed % 12)); ctx.stroke();
  }
  // drifting cargo silhouettes in the quiet water between rows
  for (const [cx, cy, s] of [[316, 586, 0.8], [958, 592, 0.75]]) {
    ctx.save(); ctx.translate(cx, cy + Math.sin(time * 1.3 + cx) * 2.4); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(8,16,26,0.55)';
    ctx.beginPath(); ctx.ellipse(0, 10, 34, 7, 0, 0, Math.PI * 2); ctx.fill();
    drawCrate(ctx, -26, -18, 30, 'rgba(64,46,28,0.8)');
    drawCrate(ctx, 2, -12, 24, 'rgba(52,38,22,0.8)');
    ctx.restore();
  }
  ctx.restore();
  // wooden banks: plank strips on the channel rim; mooring posts, rope
  // swags, lanterns and reeds all sit INSIDE the water so they never
  // collide with the header or footer text.
  for (const bankY of [y0, y0 + h]) {
    const inward = bankY === y0 ? 1 : -1;
    ctx.fillStyle = '#4c3420';
    ctx.fillRect(x0 - 6, bankY + (inward > 0 ? -12 : 0), w + 12, 12);
    ctx.fillStyle = 'rgba(255,214,140,0.20)';
    ctx.fillRect(x0 - 6, bankY + (inward > 0 ? -12 : 9), w + 12, 3);
    ctx.strokeStyle = 'rgba(30,18,8,0.8)'; ctx.lineWidth = 2;
    for (let px = x0 + 26; px < x0 + w; px += 52) {
      ctx.beginPath(); ctx.moveTo(px, bankY + (inward > 0 ? -12 : 0));
      ctx.lineTo(px, bankY + (inward > 0 ? 0 : 12)); ctx.stroke();
    }
    // short mooring posts in the shallows, lantern on each
    for (let px = x0 + 66; px < x0 + w - 30; px += 178) {
      ctx.strokeStyle = '#2e1e0e'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px, bankY); ctx.lineTo(px, bankY + inward * 17); ctx.stroke();
      coverGlow(ctx, px, bankY + inward * 24, 22, 'rgba(255,176,72,0.26)');
      ctx.fillStyle = '#ffb048';
      ctx.beginPath(); ctx.ellipse(px, bankY + inward * 24, 5.5, 7.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    // rope swags between posts, sagging over the water
    ctx.strokeStyle = 'rgba(176,141,87,0.6)'; ctx.lineWidth = 2.2;
    for (let px = x0 + 66; px + 178 < x0 + w - 30; px += 178) {
      ctx.beginPath(); ctx.moveTo(px, bankY + inward * 13);
      ctx.quadraticCurveTo(px + 89, bankY + inward * 27, px + 178, bankY + inward * 13); ctx.stroke();
    }
    // reed tufts hugging the bank line
    ctx.strokeStyle = 'rgba(70,140,110,0.55)'; ctx.lineWidth = 2.2;
    for (let i = 0; i < 20; i++) {
      const seed = mapHash('reed' + bankY + i);
      const rx = x0 + 18 + (seed % (w - 36));
      const rh = 10 + (seed >> 4) % 11;
      ctx.beginPath(); ctx.moveTo(rx, bankY + inward * 3);
      ctx.quadraticCurveTo(rx + 2, bankY + inward * rh * 0.6,
        rx + Math.sin(time + i) * 2.4, bankY + inward * rh);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(201,161,60,0.55)'; ctx.lineWidth = 2.4;
  roundedRect(ctx, x0, y0, w, h, 26); ctx.stroke();
}

// One navigable channel between moorings: dark bank ribbon, water body,
// animated flow line. Active = gold-lit, sailed = pale foam, else dim.
function drawChannelEdge(ctx, from, to, kind, time) {
  const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2 + 26;
  const path = () => {
    ctx.beginPath(); ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(mx, my, to.x, to.y);
  };
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(6,18,26,0.55)'; ctx.lineWidth = kind === 'active' ? 31 : 24;
  path(); ctx.stroke();
  const grad = ctx.createLinearGradient(from.x, 0, to.x, 0);
  if (kind === 'active') { grad.addColorStop(0, 'rgba(46,160,150,0.95)'); grad.addColorStop(1, 'rgba(232,184,78,0.95)'); }
  else if (kind === 'sailed') { grad.addColorStop(0, 'rgba(120,190,190,0.85)'); grad.addColorStop(1, 'rgba(180,220,235,0.85)'); }
  else { grad.addColorStop(0, 'rgba(38,92,120,0.62)'); grad.addColorStop(1, 'rgba(30,70,130,0.62)'); }
  ctx.strokeStyle = grad; ctx.lineWidth = kind === 'active' ? 22 : 16.5;
  path(); ctx.stroke();
  // foam edges
  ctx.strokeStyle = kind === 'active' ? 'rgba(255,246,214,0.85)' : 'rgba(220,245,255,0.34)';
  ctx.lineWidth = 2.9;
  ctx.setLineDash([10, 12]); ctx.lineDashOffset = -time * (kind === 'active' ? 46 : 16);
  path(); ctx.stroke(); ctx.setLineDash([]);
  if (kind === 'active') {
    // downstream chevrons riding the current toward the choice
    ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 3.4;
    for (let i = 0; i < 3; i++) {
      const t = ((time * 0.34 + i / 3) % 1) * 0.72 + 0.14;
      const px = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * mx + t * t * to.x;
      const py = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * my + t * t * to.y;
      const dx = 2 * (1 - t) * (mx - from.x) + 2 * t * (to.x - mx);
      const dy = 2 * (1 - t) * (my - from.y) + 2 * t * (to.y - my);
      const ang = Math.atan2(dy, dx);
      ctx.beginPath();
      ctx.moveTo(px - Math.cos(ang - 0.65) * 11, py - Math.sin(ang - 0.65) * 11);
      ctx.lineTo(px, py);
      ctx.lineTo(px - Math.cos(ang + 0.65) * 11, py - Math.sin(ang + 0.65) * 11);
      ctx.stroke();
    }
  }
}

// ---- mooring structures (layered canvas, ~104px wide, waterline y+34) ----
function mooringRaft(ctx, x, y, w, hull = '#6a4a28') {
  ctx.fillStyle = 'rgba(4,10,18,0.5)';
  ctx.beginPath(); ctx.ellipse(x, y + 42, w * 0.58, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + 26); ctx.lineTo(x + w / 2, y + 26);
  ctx.lineTo(x + w / 2 - 16, y + 44); ctx.lineTo(x - w / 2 + 16, y + 44);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#33220f'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = 'rgba(40,26,12,0.65)'; ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(x + i * w / 5.4, y + 27); ctx.lineTo(x + i * w / 5.4 - 3, y + 43); ctx.stroke();
  }
  // foam lapping the hull
  ctx.strokeStyle = 'rgba(230,248,255,0.55)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(x, y + 45, w * 0.56, 7, 0, 0.15, Math.PI - 0.15); ctx.stroke();
}
function mooringAwning(ctx, x, y, w, colorA, colorB, torn = false) {
  const top = y - 54, bot = y - 30;
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? colorB : colorA;
    const x0 = x - w / 2 + i * (w / 6), x1 = x0 + w / 6;
    const sag = torn && i >= 4 ? 7 : 0;
    ctx.beginPath();
    ctx.moveTo(x0, bot + sag); ctx.lineTo(x1, bot + sag);
    ctx.lineTo(x1 - 8, top); ctx.lineTo(x0 - 8, top);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,26,12,0.85)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x - w / 2 - 8, top); ctx.lineTo(x + w / 2 - 8, top); ctx.stroke();
  // scalloped fringe
  ctx.fillStyle = colorA;
  for (let i = 0; i < 6; i++) {
    const fx = x - w / 2 + (i + 0.5) * (w / 6);
    const sag = torn && i >= 4 ? 7 : 0;
    ctx.beginPath(); ctx.arc(fx, bot + sag, w / 13, 0, Math.PI); ctx.fill();
  }
}
function mooringLantern(ctx, x, y, s, time, lit = true, hue = '#ffb048') {
  if (lit) coverGlow(ctx, x, y, 30 * s, 'rgba(255,176,72,0.34)');
  ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y - 16 * s); ctx.lineTo(x, y - 9 * s); ctx.stroke();
  ctx.fillStyle = lit ? hue : '#5a6274';
  ctx.beginPath(); ctx.ellipse(x, y, 8 * s, 11 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.strokeStyle = 'rgba(122,74,16,0.7)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(x, y, 4.4 * s, 11 * s, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#7a4a10';
  ctx.fillRect(x - 5 * s, y - 13.5 * s, 10 * s, 3.4 * s);
  ctx.fillRect(x - 5 * s, y + 10 * s, 10 * s, 3.4 * s);
  ctx.strokeStyle = '#a8323e'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(x, y + 13.4 * s); ctx.lineTo(x, y + 21 * s); ctx.stroke();
  if (lit) { // reflection dash below
    ctx.strokeStyle = 'rgba(255,196,92,0.5)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    const wob = Math.sin(time * 2.4 + x) * 2;
    ctx.beginPath(); ctx.moveTo(x + wob, y + 34 * s); ctx.lineTo(x - wob, y + 48 * s); ctx.stroke();
  }
}
function mooringPosts(ctx, x, y, half, topY) {
  ctx.strokeStyle = '#4c3420'; ctx.lineWidth = 6.5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - half, y + 30); ctx.lineTo(x - half, topY);
  ctx.moveTo(x + half, y + 30); ctx.lineTo(x + half, topY);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(176,141,87,0.8)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(x - half, topY + 8);
  ctx.quadraticCurveTo(x, topY + 20, x + half, topY + 8); ctx.stroke();
}
function drawMapNode(ctx, node, x, y, state, time) {
  const bob = Math.sin(time * 1.5 + mapHash(node.id) % 6) * 2.2;
  const dim = state === 'upcoming' ? 0.82 : 1;
  ctx.save();
  ctx.globalAlpha = dim;
  ctx.translate(0, bob);
  if (node.type !== 'boss') { ctx.translate(x, y); ctx.scale(0.9, 0.9); ctx.translate(-x, -y); }
  if (node.type === 'combat') { // flooded market stall, awning torn
    mooringRaft(ctx, x, y, 104);
    mooringPosts(ctx, x, y, 40, y - 34);
    mooringAwning(ctx, x, y, 108, '#8c4a44', '#d8c8a8', true);
    ctx.fillStyle = '#7a5a34'; roundedRect(ctx, x - 46, y + 8, 92, 17, 4); ctx.fill();
    ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2; ctx.stroke();
    drawCrate(ctx, x - 40, y - 16, 24, '#c08a4e');
    drawCrate(ctx, x - 12, y - 10, 20, '#a8743c');
    drawCrate(ctx, x + 14, y - 18, 22, '#8a6242');
    // crossed oars = a fight waits here
    ctx.strokeStyle = '#5c3d1e'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 30, y - 28); ctx.lineTo(x + 26, y + 6);
    ctx.moveTo(x + 30, y - 28); ctx.lineTo(x - 26, y + 6);
    ctx.stroke();
    ctx.fillStyle = '#96683c';
    ctx.beginPath(); ctx.ellipse(x + 30, y + 9, 6, 10, 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x - 30, y + 9, 6, 10, -0.7, 0, Math.PI * 2); ctx.fill();
    mooringLantern(ctx, x + 44, y - 18, 0.95, time, state !== 'visited');
  } else if (node.type === 'shop') { // night-market stall, goods + coin sign
    mooringRaft(ctx, x, y, 104, '#5c4630');
    mooringPosts(ctx, x, y, 40, y - 34);
    mooringAwning(ctx, x, y, 108, '#3d7a72', '#e0d0a8');
    ctx.fillStyle = '#6a4a28'; roundedRect(ctx, x - 46, y + 10, 92, 16, 4); ctx.fill();
    ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2; ctx.stroke();
    // jars and bottles on the counter
    for (const [jx, jc, jh] of [[-34, '#9c5a44', 24], [-16, '#466e7a', 30], [2, '#b08d3e', 22], [20, '#6a5484', 27]]) {
      ctx.fillStyle = jc;
      ctx.beginPath(); ctx.ellipse(x + jx, y + 10 - jh / 2, 8, jh / 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3c2a16'; ctx.fillRect(x + jx - 4, y + 8 - jh, 8, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(x + jx - 3, y + 4 - jh / 2, 2.4, jh / 4, 0.2, 0, Math.PI * 2); ctx.fill();
    }
    drawCrate(ctx, x + 28, y - 16, 25, '#c08a4e');
    // hanging coin sign
    ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x - 40, y - 30); ctx.lineTo(x - 40, y - 18); ctx.stroke();
    ctx.fillStyle = '#e8b84e'; ctx.beginPath(); ctx.arc(x - 40, y - 8, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8c6a14'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x - 40, y - 8, 6.5, 0, Math.PI * 2); ctx.stroke();
    mooringLantern(ctx, x + 44, y - 20, 0.9, time, state !== 'visited');
    mooringLantern(ctx, x, y - 24, 0.75, time + 1.3, state !== 'visited');
  } else if (node.type === 'event') { // lantern shrine: gate, ribbons, offerings
    mooringRaft(ctx, x, y, 96, '#4a4038');
    ctx.fillStyle = '#5c5348';
    roundedRect(ctx, x - 44, y - 34, 13, 62, 4); ctx.fill();
    roundedRect(ctx, x + 31, y - 34, 13, 62, 4); ctx.fill();
    ctx.strokeStyle = '#33291e'; ctx.lineWidth = 2;
    roundedRect(ctx, x - 44, y - 34, 13, 62, 4); ctx.stroke();
    roundedRect(ctx, x + 31, y - 34, 13, 62, 4); ctx.stroke();
    // curved top beam with upturned ends
    ctx.fillStyle = '#6a3a4a';
    ctx.beginPath();
    ctx.moveTo(x - 56, y - 44);
    ctx.quadraticCurveTo(x, y - 58, x + 56, y - 44);
    ctx.lineTo(x + 52, y - 32);
    ctx.quadraticCurveTo(x, y - 44, x - 52, y - 32);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3c1e28'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.fillStyle = '#c9a13c'; ctx.fillRect(x - 52, y - 36, 104, 3.4);
    // ribbons tied to the pillars
    for (const [rx, rc] of [[-38, '#b8434f'], [38, '#e8b84e'], [-38, '#7a4a9c']]) {
      const ry = y - 22 + (rc === '#7a4a9c' ? 16 : 0);
      ctx.fillStyle = rc;
      ctx.beginPath();
      ctx.moveTo(x + rx, ry);
      ctx.quadraticCurveTo(x + rx + 12, ry + 8 + Math.sin(time * 2 + rx) * 2, x + rx + 9, ry + 20);
      ctx.lineTo(x + rx + 2, ry + 18);
      ctx.quadraticCurveTo(x + rx + 4, ry + 8, x + rx, ry);
      ctx.fill();
    }
    // the strange lantern itself, big and violet-lit
    coverGlow(ctx, x, y - 6, 52, 'rgba(150,110,230,0.40)');
    mooringLantern(ctx, x, y - 6, 1.45, time, true, '#c9a8ff');
    // offering bowls on the raft
    for (const bx of [-26, 26]) {
      ctx.fillStyle = '#8a6242';
      ctx.beginPath(); ctx.ellipse(x + bx, y + 22, 13, 6, 0, 0, Math.PI); ctx.fill();
      ctx.fillStyle = '#e8b84e';
      ctx.beginPath(); ctx.ellipse(x + bx, y + 20, 9, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else if (node.type === 'rest') { // dry dock: hull on trestles, brazier
    ctx.fillStyle = 'rgba(4,10,18,0.5)';
    ctx.beginPath(); ctx.ellipse(x, y + 44, 58, 9, 0, 0, Math.PI * 2); ctx.fill();
    // trestles
    ctx.strokeStyle = '#4c3420'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    for (const tx of [-30, 28]) {
      ctx.beginPath();
      ctx.moveTo(x + tx - 13, y + 42); ctx.lineTo(x + tx, y + 16);
      ctx.moveTo(x + tx + 13, y + 42); ctx.lineTo(x + tx, y + 16);
      ctx.stroke();
    }
    // hull upturned for tar and rope
    ctx.save(); ctx.translate(x, y + 8); ctx.rotate(-0.045);
    ctx.fillStyle = '#7a5230';
    ctx.beginPath();
    ctx.moveTo(-54, -6); ctx.quadraticCurveTo(0, 26, 54, -10);
    ctx.lineTo(44, -14); ctx.quadraticCurveTo(0, 8, -44, -12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3c2a16'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(60,42,22,0.7)'; ctx.lineWidth = 2;
    for (const py of [-4, 4]) {
      ctx.beginPath(); ctx.moveTo(-48, py); ctx.quadraticCurveTo(0, py + 16, 48, py - 3); ctx.stroke();
    }
    // fresh tar patch + rope coil on the hull
    ctx.fillStyle = 'rgba(24,20,26,0.85)';
    ctx.beginPath(); ctx.ellipse(-16, 2, 17, 8, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b08d57'; ctx.lineWidth = 3.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(26, -4 - i * 4, 13 - i * 3, 4.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    // mast leaning against the hull, lantern hung for work light
    ctx.strokeStyle = '#5c3d1e'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x + 48, y + 40); ctx.lineTo(x + 34, y - 46); ctx.stroke();
    mooringLantern(ctx, x + 32, y - 34, 0.95, time, state !== 'visited');
    // brazier with layered flame
    coverGlow(ctx, x - 44, y + 16, 40, 'rgba(255,140,60,0.36)');
    ctx.fillStyle = '#33383f';
    ctx.beginPath(); ctx.moveTo(x - 58, y + 22); ctx.lineTo(x - 30, y + 22);
    ctx.lineTo(x - 36, y + 38); ctx.lineTo(x - 52, y + 38); ctx.closePath(); ctx.fill();
    const flick = Math.sin(time * 7 + x) * 2.4;
    for (const [fw, fh, fc] of [[13, 30, '#e06a2a'], [8.5, 22, '#f2a03c'], [4.6, 14, '#ffe9b0']]) {
      ctx.fillStyle = fc;
      ctx.beginPath();
      ctx.moveTo(x - 44 - fw / 2, y + 22);
      ctx.quadraticCurveTo(x - 44 - fw / 2, y + 22 - fh * 0.55, x - 44 + flick, y + 22 - fh);
      ctx.quadraticCurveTo(x - 44 + fw / 2, y + 22 - fh * 0.55, x - 44 + fw / 2, y + 22);
      ctx.closePath(); ctx.fill();
    }
    drawCrate(ctx, x + 34, y + 14, 26, '#96683c');
  } else if (node.type === 'elite') { // tax barge: cabin, coin sacks, chains
    mooringRaft(ctx, x, y, 118, '#4a3428');
    // cabin with gilded roof
    ctx.fillStyle = '#5c4030'; roundedRect(ctx, x - 34, y - 26, 68, 54, 5); ctx.fill();
    ctx.strokeStyle = '#2e1e0e'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#8c6a14';
    ctx.beginPath();
    ctx.moveTo(x - 42, y - 26); ctx.lineTo(x, y - 50); ctx.lineTo(x + 42, y - 26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5c4408'; ctx.lineWidth = 2.2; ctx.stroke();
    // crown finial on the roof peak
    ctx.fillStyle = '#e8b84e';
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 48); ctx.lineTo(x - 11, y - 60); ctx.lineTo(x - 4, y - 53);
    ctx.lineTo(x, y - 63); ctx.lineTo(x + 4, y - 53); ctx.lineTo(x + 11, y - 60);
    ctx.lineTo(x + 11, y - 48); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8c6a14'; ctx.lineWidth = 1.8; ctx.stroke();
    // lit window with ledger silhouette
    ctx.fillStyle = '#ffd98a'; roundedRect(ctx, x - 20, y - 16, 40, 30, 4); ctx.fill();
    ctx.strokeStyle = '#2e1e0e'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,64,28,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 14);
    ctx.moveTo(x - 20, y - 1); ctx.lineTo(x + 20, y - 1); ctx.stroke();
    ctx.fillStyle = '#f2ead2'; ctx.fillRect(x - 15, y + 2, 30, 10);
    ctx.strokeStyle = 'rgba(90,70,40,0.75)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(x - 12, y + 5 + i * 3.4); ctx.lineTo(x + 12, y + 5 + i * 3.4); ctx.stroke();
    }
    // coin sacks spilling at the cabin door
    for (const [sx, ss] of [[-46, 1], [44, 0.85], [30, 0.7]]) {
      ctx.fillStyle = '#a8895a';
      ctx.beginPath(); ctx.ellipse(x + sx, y + 18, 13 * ss, 15 * ss, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6a5228'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + sx - 6 * ss, y + 6 * ss);
      ctx.quadraticCurveTo(x + sx, y + 1 * ss, x + sx + 6 * ss, y + 6 * ss); ctx.stroke();
      ctx.fillStyle = '#e8b84e';
      ctx.beginPath(); ctx.arc(x + sx + 8 * ss, y + 28, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + sx - 7 * ss, y + 30, 3.8, 0, Math.PI * 2); ctx.fill();
    }
    // mooring chains to the banks
    ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 3.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(x - 56, y + 30); ctx.quadraticCurveTo(x - 66, y + 44, x - 58, y + 52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 56, y + 30); ctx.quadraticCurveTo(x + 66, y + 44, x + 58, y + 52); ctx.stroke();
    ctx.setLineDash([]);
    mooringLantern(ctx, x - 46, y - 30, 1.0, time, state !== 'visited', '#ffd76a');
    mooringLantern(ctx, x + 46, y - 30, 1.0, time + 1.1, state !== 'visited', '#ffd76a');
  } else if (node.type === 'boss') { // the Undertaker on his wreck, big
    coverGlow(ctx, x + 8, y - 40, 150, 'rgba(168,50,62,0.28)');
    // broken hull, tilted, planks sprung
    ctx.save(); ctx.translate(x, y + 52); ctx.rotate(0.035);
    ctx.fillStyle = '#3a2c22';
    ctx.beginPath();
    ctx.moveTo(-84, -14); ctx.lineTo(84, -14); ctx.lineTo(58, 22); ctx.lineTo(-58, 22);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#1c130c'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,90,60,0.55)'; ctx.lineWidth = 2.4;
    for (const py of [-4, 6]) {
      ctx.beginPath(); ctx.moveTo(-76, py); ctx.lineTo(76, py); ctx.stroke();
    }
    // sprung planks jutting from the hull
    ctx.fillStyle = '#5c4630';
    for (const [px, ang] of [[-70, -0.7], [-58, -0.35], [66, 0.55]]) {
      ctx.save(); ctx.translate(px, -12); ctx.rotate(ang);
      ctx.fillRect(-4, -34, 8, 36); ctx.restore();
    }
    ctx.restore();
    // coffin-shaped cabin behind him
    ctx.fillStyle = '#241c26';
    ctx.beginPath();
    ctx.moveTo(x - 58, y + 40); ctx.lineTo(x - 58, y - 62);
    ctx.lineTo(x - 38, y - 88); ctx.lineTo(x - 18, y - 62); ctx.lineTo(x - 18, y + 40);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0e0a12'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(201,161,60,0.5)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x - 38, y - 74); ctx.lineTo(x - 38, y + 28); ctx.stroke();
    // cold lanterns on the wreck posts
    mooringLantern(ctx, x - 72, y + 6, 1.05, time, true, '#9fd8e8');
    mooringLantern(ctx, x + 72, y + 6, 1.05, time + 1.4, true, '#9fd8e8');
    // the man himself, measuring every hull
    if (!drawSprite(ctx, 'undertaker', x + 16, y + 66, 212, 0, Math.sin(time * 1.2) * 2))
      drawEnemyFigure(ctx, 'undertaker', x + 16, y - 6, 1.15, time);
    // mist crawling over the water at his feet
    ctx.fillStyle = 'rgba(200,225,240,0.16)';
    for (let i = 0; i < 4; i++) {
      const mx2 = x - 66 + i * 42 + Math.sin(time * 0.7 + i * 2) * 9;
      ctx.beginPath(); ctx.ellipse(mx2, y + 62 + (i % 2) * 9, 34, 8, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // state dressing over the structure
  if (state === 'visited') {
    ctx.save();
    ctx.fillStyle = 'rgba(52,58,72,0.38)';
    ctx.beginPath(); ctx.ellipse(x, y - 2, node.type === 'boss' ? 86 : 54, 48, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // wax-seal check: sailed, settled, done (small, tucked at the corner)
    ctx.fillStyle = '#8c3a40';
    ctx.beginPath(); ctx.arc(x + 47, y - 45, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(246,217,220,0.85)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + 42.5, y - 45); ctx.lineTo(x + 46, y - 41); ctx.lineTo(x + 52.5, y - 49.5);
    ctx.stroke();
  } else if (state === 'reachable') {
    const pulse = 1 + Math.sin(time * 3.4) * 0.07;
    ctx.strokeStyle = 'rgba(255,215,106,0.95)'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.ellipse(x, y + 46, 62 * pulse, 13 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,215,106,0.45)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(x, y + 46, 74 * pulse, 16 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    coverGlow(ctx, x, y - 6, 74, 'rgba(255,196,92,0.20)');
  } else if (state === 'current') {
    ctx.strokeStyle = 'rgba(255,233,176,0.9)'; ctx.lineWidth = 3;
    ctx.setLineDash([9, 7]); ctx.lineDashOffset = -time * 26;
    ctx.beginPath(); ctx.ellipse(x, y + 46, 66, 14, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawMapScreen(ctx, hits, ui, time) {
  const run = ui.run, map = run.map;
  drawPaintedBackground(ctx, 604, time);
  ctx.fillStyle = 'rgba(6,10,20,0.52)'; ctx.fillRect(0, 54, VIEW_W, VIEW_H - 54);
  drawTopBar(ctx, hits, ui);
  text(ctx, 'THE RIVER UP', VIEW_W / 2, 86, 37, '#ffd76a');
  text(ctx, 'The tide decides what the market sells — elites pay relics, safe water pays in skin.',
    VIEW_W / 2, 120, 18, '#d8e2f2');
  drawRiverChannel(ctx, time);
  // tide ends of the channel, same palette as cards and gauge
  labelPill(ctx, '▲ HIGH water', 96, 172, 15, TIDE_STYLE.high.pale, 'rgba(232,184,78,0.8)');
  labelPill(ctx, '▼ LOW water', VIEW_W - 96, 172, 15, TIDE_STYLE.low.pale, 'rgba(143,216,242,0.8)');
  const reachable = new Set(ui.reachableIds);
  for (const floor of map.floors) floor.forEach(n => { n.siblingCount = floor.length; });
  const stateOf = node => run.currentNodeId === node.id ? 'current'
    : reachable.has(node.id) ? 'reachable'
    : node.visited ? 'visited' : 'upcoming';
  // channels first (upcoming, then sailed, then the live choice on top)
  const edges = [];
  for (const floor of map.floors) for (const node of floor) {
    for (const nextId of node.next) {
      const target = map.byId[nextId];
      const kind = reachable.has(nextId)
        && (run.currentNodeId === node.id || (!run.currentNodeId && node.floor === 0)) ? 'active'
        : node.visited && (target.visited || run.currentNodeId === nextId) ? 'sailed'
        : 'upcoming';
      edges.push({ node, target, kind });
    }
  }
  for (const kind of ['upcoming', 'sailed', 'active'])
    for (const e of edges) if (e.kind === kind)
      drawChannelEdge(ctx, mapNodePosition(e.node, map.floors.length),
        mapNodePosition(e.target, map.floors.length), kind, time);
  // moorings, then labels on top so nothing covers a signboard
  const placed = [];
  for (const floor of map.floors) for (const node of floor) {
    const { x, y } = mapNodePosition(node, map.floors.length);
    placed.push({ node, x, y, state: stateOf(node) });
  }
  for (const p of placed) drawMapNode(ctx, p.node, p.x, p.y, p.state, time);
  // Grade-blend: a desaturating dusk wash + vignette + grain over the
  // structures and channels so the canvas stalls sit in the painting's
  // palette instead of reading as flat cartoon on top of it. Labels and
  // the ferry draw after it and stay crisp.
  ctx.save();
  roundedRect(ctx, 24, 150, VIEW_W - 48, 498, 26); ctx.clip();
  ctx.fillStyle = 'rgba(18,30,46,0.22)';
  ctx.fillRect(24, 150, VIEW_W - 48, 498);
  const grade = ctx.createLinearGradient(24, 0, VIEW_W - 24, 0);
  grade.addColorStop(0, 'rgba(120,84,32,0.10)');
  grade.addColorStop(0.5, 'rgba(20,40,52,0.04)');
  grade.addColorStop(1, 'rgba(16,36,84,0.12)');
  ctx.fillStyle = grade; ctx.fillRect(24, 150, VIEW_W - 48, 498);
  const vig = ctx.createRadialGradient(VIEW_W / 2, 399, 330, VIEW_W / 2, 399, 760);
  vig.addColorStop(0, 'rgba(6,10,20,0)');
  vig.addColorStop(1, 'rgba(6,10,20,0.42)');
  ctx.fillStyle = vig; ctx.fillRect(24, 150, VIEW_W - 48, 498);
  for (let i = 0; i < 420; i++) {
    const seed = mapHash('grain' + i);
    const gx2 = 30 + (seed % (VIEW_W - 60));
    const gy2 = 156 + ((seed >> 6) % 486);
    ctx.fillStyle = i % 3 ? 'rgba(240,228,200,0.05)' : 'rgba(4,8,16,0.07)';
    ctx.fillRect(gx2, gy2, 1.8, 1.8);
  }
  ctx.restore();
  // The ferry waits left of its mooring, in the channel gap, so it never
  // covers the current node's structure or signboard; labels draw after
  // it, so no label can be covered either.
  const current = placed.find(p => p.state === 'current');
  if (current) {
    coverGlow(ctx, current.x - 66, current.y - 2, 80, 'rgba(255,196,92,0.46)');
    if (!drawSprite(ctx, 'ferryman', current.x - 66, current.y + 50, 104, 0, Math.sin(time * 1.5) * 2.4))
      drawFerry(ctx, current.x - 66, current.y + 4, 0.56, time);
    labelPill(ctx, 'YOU', current.x - 66, current.y - 66, 15.5, '#ffd76a', 'rgba(255,215,106,0.9)');
  } else {
    coverGlow(ctx, 64, 384, 66, 'rgba(255,196,92,0.34)');
    if (!drawSprite(ctx, 'ferryman', 64, 428, 96, 0, Math.sin(time * 1.5) * 2.4))
      drawFerry(ctx, 64, 382, 0.54, time);
    labelPill(ctx, 'YOU', 64, 316, 15.5, '#ffd76a', 'rgba(255,215,106,0.9)');
  }
  for (const { node, x, y, state } of placed) {
    const isBoss = node.type === 'boss';
    labelPill(ctx, MAP_SHORT_LABELS[node.type], x,
      isBoss ? y - 158 : y + 62, isBoss ? 19 : 14.5,
      state === 'reachable' ? '#ffd76a' : state === 'visited' ? '#9aa8c4' : '#e6edf8',
      state === 'reachable' ? 'rgba(255,215,106,0.9)'
        : isBoss ? 'rgba(255,122,92,0.85)' : 'rgba(150,170,205,0.5)');
    if (isBoss)
      labelPill(ctx, 'BOSS · 2 phases', x, y - 130, 14, '#ffb8a8', 'rgba(255,122,92,0.6)');
    if (state === 'reachable') {
      const r = isBoss ? 46 : 36;
      hits.push(isBoss
        ? { x: x - 92, y: y - 150, w: 184, h: 224, action: 'mapNode', data: node.id }
        : { x: x - r - 8, y: y - r - 8, w: (r + 8) * 2, h: (r + 8) * 2, action: 'mapNode', data: node.id });
    }
  }
  // footer: legend, floor progress pips, run summary
  const legend = [['#b8434f', 'stalls'], ['#c9a13c', 'elite = relic'], ['#2e8c84', 'market'],
    ['#e07b2a', 'dock'], ['#7a4a9c', 'lantern']];
  let lx = 36;
  ctx.font = `bold 14.5px ${FONT}`;
  for (const [color, word] of legend) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(lx + 6, VIEW_H - 32, 6, 0, Math.PI * 2); ctx.fill();
    text(ctx, word, lx + 18, VIEW_H - 31, 14.5, '#c8d2e4', 'left');
    lx += 30 + ctx.measureText(word).width + 16;
  }
  const floorNow = Math.max(0, run.floor) + 1;
  const pipsW = 9 * 26;
  for (let i = 0; i < 9; i++) {
    const px = VIEW_W / 2 - pipsW / 2 + i * 26 + 13;
    const done = i < floorNow - 1, here = i === floorNow - 1;
    ctx.fillStyle = here ? '#ffd76a' : done ? '#2e8c84' : 'rgba(120,135,165,0.5)';
    ctx.beginPath(); ctx.arc(px, VIEW_H - 44, here ? 8 : 6, 0, Math.PI * 2); ctx.fill();
    if (i === 8) text(ctx, '☠', px, VIEW_H - 44, 11, here ? '#8c1d1d' : '#e6edf8');
    if (i < 8) {
      ctx.strokeStyle = done ? 'rgba(46,140,132,0.9)' : 'rgba(120,135,165,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px + 8, VIEW_H - 44); ctx.lineTo(px + 18, VIEW_H - 44); ctx.stroke();
    }
  }
  text(ctx, `Floor ${floorNow} of 9`, VIEW_W / 2, VIEW_H - 18, 16, '#d8e2f2');
  text(ctx, `deck ${run.deck.length} cards · ${run.relics.length} relics`,
    VIEW_W - 36, VIEW_H - 31, 15.5, '#aebad4', 'right');
}

// ---- reward / shop / rest / event / end screens ----
function drawRewardScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 540, time, 0.30);
  drawTopBar(ctx, hits, ui);
  const reward = ui.reward;
  text(ctx, 'SALVAGE', VIEW_W / 2, 104, 42, '#ffd76a');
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
  button(ctx, hits, VIEW_W / 2 - 150, 574, 300, 58, 'Skip (+15 gold)', 'skipReward', null, { size: 22 });
}
function drawShopScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 540, time, 0.30);
  drawTopBar(ctx, hits, ui);
  const stock = ui.shop;
  mooringLantern(ctx, VIEW_W / 2 - 212, 100, 1.15, time);
  mooringLantern(ctx, VIEW_W / 2 + 212, 100, 1.15, time + 1.2);
  text(ctx, 'NIGHT MARKET', VIEW_W / 2, 100, 40, '#ffd76a');
  text(ctx, `“Everything floats, ferryman. Even prices.”  You have ${ui.run.gold} gold`,
    VIEW_W / 2, 140, 19, '#e8e2d2');
  const cardW = 180, cardH = 264, gap = 30;
  const startX = 120;
  stock.cards.forEach((item, i) => {
    const cx = startX + i * (cardW + gap);
    const afford = ui.run.gold >= item.price;
    drawCard(ctx, item.card, cx, 176, cardW, cardH, 'high', { dim: !afford });
    button(ctx, hits, cx + 16, 456, cardW - 32, 46, `Buy ${item.price} gold`, 'buyCard', i,
      { size: 19, disabled: !afford, primary: afford });
  });
  if (stock.relic) {
    const rx = 830;
    panel(ctx, rx, 176, 330, 264, 'rgba(66,44,16,0.92)', '#e8b84e');
    drawCardArtIcon(ctx, RELIC_DEFINITIONS[stock.relic.id].art, rx + 165, 248, 1.7);
    text(ctx, RELIC_DEFINITIONS[stock.relic.id].name, rx + 165, 316, 23, '#ffd76a');
    wrapText(ctx, RELIC_DEFINITIONS[stock.relic.id].text, rx + 165, 352, 290, 17.5, '#e8e2d2', 22, 2);
    button(ctx, hits, rx + 55, 456, 220, 46, `Buy relic ${stock.relic.price} gold`, 'buyRelic', null,
      { size: 19, disabled: ui.run.gold < stock.relic.price, primary: ui.run.gold >= stock.relic.price });
  }
  button(ctx, hits, 120, 540, 330, 56, `Remove a card (${stock.removalPrice} gold)`, 'shopRemoveMode', null,
    { size: 20, disabled: ui.run.gold < stock.removalPrice });
  // tide-face legend, same palette as cards/gauge/cover
  tidePillSmall(ctx, 486, 552, 158, 38, '', 'high');
  tidePillSmall(ctx, 658, 552, 158, 38, '', 'low');
  button(ctx, hits, VIEW_W - 420, 540, 300, 64, 'Sail on ➜', 'leaveNode', null, { primary: true, size: 25 });
}
function drawRestScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 500, time, 0.18);
  drawTopBar(ctx, hits, ui);
  if (!drawSprite(ctx, 'ferryman', 320, 548, 320, 0, Math.sin(time * 1.5) * 4))
    drawFerry(ctx, 330, 420, 1.0, time);
  text(ctx, 'DRY DOCK', VIEW_W / 2, 104, 42, '#ffd76a');
  text(ctx, 'Tar, rope, and one quiet hour. Choose:', VIEW_W / 2, 148, 20, '#e8e2d2');
  panel(ctx, 620, 210, 470, 300);
  text(ctx, `♥ ${ui.run.hp} / ${ui.run.maxHp}`, 855, 262, 30, '#ff9a8a');
  button(ctx, hits, 680, 300, 350, 64, 'Rest — heal 30%', 'restHeal', null, { primary: true, size: 20 });
  button(ctx, hits, 680, 386, 350, 64, 'Upgrade a card (+)', 'restUpgradeMode', null, { size: 23 });
  text(ctx, 'Upgraded cards hit harder on both tide faces.', 855, 478, 16.5, '#aebad4');
}
function drawEventScreen(ctx, hits, ui, time) {
  drawPaintedBackground(ctx, 520, time, 0.34);
  drawTopBar(ctx, hits, ui);
  const event = ui.event;
  panel(ctx, 290, 120, 700, 440);
  mooringLantern(ctx, VIEW_W / 2, 176, 1.5, time, true, '#c9a8ff');
  text(ctx, event.title, VIEW_W / 2, 224, 36, '#ffd76a');
  wrapText(ctx, event.text, VIEW_W / 2, 272, 620, 20, '#e8e2d2', 27, 3);
  if (ui.eventResult) {
    wrapText(ctx, ui.eventResult, VIEW_W / 2, 380, 620, 21, '#bdeaff', 28, 3);
    button(ctx, hits, VIEW_W / 2 - 150, 470, 300, 60, 'Sail on ➜', 'leaveNode', null, { primary: true, size: 24 });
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
  text(ctx, run.won ? 'DAWN CROSSING' : 'THE FERRY SINKS', VIEW_W / 2, 112, 44,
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
    ['GOLD IN TILL', String(summary.gold)],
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
  button(ctx, hits, VIEW_W / 2 - 230, 578, 460, 76, 'NEW RUN — NEW SEED', 'newRun', null,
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
  text(ctx, 'MOORED', VIEW_W / 2, 244, 38, '#ffd76a');
  text(ctx, `Seed ${ui.run.seed} · floor ${Math.max(0, ui.run.floor) + 1} of 9`, VIEW_W / 2, 288, 18, '#aebad4');
  button(ctx, hits, VIEW_W / 2 - 170, 322, 340, 56, '▶ Resume (Esc)', 'resume', null, { primary: true, size: 22 });
  button(ctx, hits, VIEW_W / 2 - 170, 392, 340, 52, ui.muted ? '♪ Unmute (M)' : '✕ Mute (M)', 'toggleMute', null, { size: 21 });
  button(ctx, hits, VIEW_W / 2 - 170, 456, 340, 52, 'Abandon run', 'abandonRun', null, { size: 21 });
}

// Main entry: draw the current screen, return hitboxes (last drawn = on top).
export function renderGame(ctx, ui, time) {
  const hits = [];
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  switch (ui.screen) {
    case 'title': drawTitleScreen(ctx, hits, ui, time); break;
    case 'codex': drawCodexScreen(ctx, hits, ui, time); break;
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
    const names = { draw: 'Draw pile', discard: 'Discard pile', exhaust: 'Exhaust pile' };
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
