// Layered procedural canvas art: a flooded night market in three depth bands,
// a plank-built ferry, and multi-part enemy silhouettes. No images, no flat shapes —
// everything is built from planks, cloth, rope, glow and ripple detail.
export function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function seededJitter(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
function lanternGlow(ctx, x, y, r, color = '255,190,90') {
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, `rgba(${color},0.55)`); g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
export function drawHangingLantern(ctx, x, y, scale, time, hue = '#ffb347') {
  const sway = Math.sin(time * 1.3 + x * 0.05) * 4 * scale;
  ctx.strokeStyle = 'rgba(20,16,12,0.85)'; ctx.lineWidth = 2 * scale;
  ctx.beginPath(); ctx.moveTo(x, y - 46 * scale); ctx.quadraticCurveTo(x + sway * 0.4, y - 22 * scale, x + sway, y); ctx.stroke();
  lanternGlow(ctx, x + sway, y + 14 * scale, 52 * scale);
  ctx.fillStyle = '#3a2415';
  ctx.fillRect(x + sway - 9 * scale, y, 18 * scale, 5 * scale);
  ctx.fillRect(x + sway - 7 * scale, y + 26 * scale, 14 * scale, 4 * scale);
  const body = ctx.createLinearGradient(x + sway, y, x + sway, y + 28 * scale);
  body.addColorStop(0, '#ffe9b0'); body.addColorStop(0.5, hue); body.addColorStop(1, '#e07b2a');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(x + sway, y + 15 * scale, 11 * scale, 13 * scale, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,10,0.55)'; ctx.lineWidth = 1.2 * scale;
  for (const dx of [-7, -3.5, 0, 3.5, 7]) {
    ctx.beginPath(); ctx.moveTo(x + sway + dx * scale, y + 3 * scale);
    ctx.quadraticCurveTo(x + sway + dx * 1.25 * scale, y + 15 * scale, x + sway + dx * scale, y + 27 * scale); ctx.stroke();
  }
  ctx.strokeStyle = '#c33'; ctx.lineWidth = 2 * scale;
  ctx.beginPath(); ctx.moveTo(x + sway, y + 30 * scale); ctx.lineTo(x + sway + sway * 0.3, y + 42 * scale); ctx.stroke();
}
function drawMarketStall(ctx, x, y, w, h, roofColor, seed) {
  const rnd = seededJitter(seed);
  ctx.fillStyle = 'rgba(16,20,34,0.92)';
  ctx.fillRect(x, y, w, h);
  // striped awning with scalloped edge
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? roofColor : '#e8dcc0';
    const sx = x - 6 + (w + 12) * i / 6;
    ctx.beginPath(); ctx.moveTo(sx, y); ctx.lineTo(sx + (w + 12) / 6, y);
    ctx.lineTo(sx + (w + 12) / 6 - 4, y - h * 0.34); ctx.lineTo(sx + 4, y - h * 0.34); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(sx + (w + 12) / 12, y + 2, (w + 12) / 12, 0, Math.PI); ctx.fill();
  }
  // goods: jars, crates, hanging bundles
  for (let i = 0; i < 7; i++) {
    const gx = x + 8 + rnd() * (w - 24), gy = y + h * 0.35 + rnd() * h * 0.5;
    ctx.fillStyle = ['#7a4a2b', '#5d6e46', '#8c5a3c', '#4a5d7a'][i % 4];
    if (i % 2) { ctx.beginPath(); ctx.ellipse(gx, gy, 7, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(gx - 3, gy - 13, 6, 5); }
    else { ctx.fillRect(gx - 8, gy - 7, 16, 14); ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.strokeRect(gx - 8, gy - 7, 16, 14); }
  }
  ctx.fillStyle = 'rgba(255,200,110,0.16)'; ctx.fillRect(x + 4, y + 6, w - 8, h - 12);
}
function drawBoatSilhouette(ctx, x, y, scale, flip) {
  ctx.save(); ctx.translate(x, y); ctx.scale(flip * scale, scale);
  ctx.fillStyle = 'rgba(10,14,26,0.95)';
  ctx.beginPath(); ctx.moveTo(-70, 0); ctx.quadraticCurveTo(0, 26, 78, -4); ctx.lineTo(62, -16); ctx.lineTo(-54, -14); ctx.closePath(); ctx.fill();
  ctx.fillRect(-4, -86, 5, 74);
  ctx.beginPath(); ctx.moveTo(2, -84); ctx.quadraticCurveTo(44, -52, 6, -20); ctx.closePath();
  ctx.fillStyle = 'rgba(24,30,50,0.95)'; ctx.fill();
  ctx.fillStyle = 'rgba(10,14,26,0.95)'; ctx.fillRect(-46, -34, 30, 20);
  ctx.restore();
}

// waterY: pixel line of the water surface (moves with the tide). time in seconds.
export function drawDrownedMarketBackground(ctx, W, H, waterY, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, waterY);
  sky.addColorStop(0, '#0b1026'); sky.addColorStop(0.55, '#1b2748'); sky.addColorStop(1, '#2c3a5e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, waterY + 2);
  // stars + moon with halo and crater shading
  const rnd = seededJitter(4242);
  ctx.fillStyle = 'rgba(255,255,240,0.8)';
  for (let i = 0; i < 90; i++) { const sx = rnd() * W, sy = rnd() * waterY * 0.6; ctx.globalAlpha = 0.25 + rnd() * 0.7; ctx.fillRect(sx, sy, 2, 2); }
  ctx.globalAlpha = 1;
  lanternGlow(ctx, W * 0.82, 92, 130, '240,235,200');
  const moon = ctx.createRadialGradient(W * 0.82 - 14, 78, 6, W * 0.82, 92, 46);
  moon.addColorStop(0, '#fffbe8'); moon.addColorStop(1, '#d9cf9f');
  ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(W * 0.82, 92, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(180,168,120,0.5)';
  for (const [dx, dy, r] of [[-14, 6, 8], [12, -12, 6], [4, 18, 5], [-22, -16, 5]]) {
    ctx.beginPath(); ctx.arc(W * 0.82 + dx, 92 + dy, r, 0, Math.PI * 2); ctx.fill();
  }
  // far rooftops + pagoda silhouette
  ctx.fillStyle = '#141c36';
  const rnd2 = seededJitter(777);
  for (let x = -20; x < W; x += 90) {
    const bh = 70 + rnd2() * 90;
    ctx.fillRect(x, waterY - bh, 96, bh);
    ctx.beginPath(); ctx.moveTo(x - 8, waterY - bh); ctx.lineTo(x + 48, waterY - bh - 30); ctx.lineTo(x + 104, waterY - bh); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,0.5)';
    for (let wy = waterY - bh + 16; wy < waterY - 70; wy += 24)
      for (let wx = x + 12; wx < x + 82; wx += 24) if (rnd2() > 0.55) ctx.fillRect(wx, wy, 8, 11);
    ctx.fillStyle = '#141c36';
  }
  // mid band: market stalls on stilts, lantern strings
  drawMarketStall(ctx, 30, waterY - 150, 170, 120, '#9c3d34', 11);
  drawMarketStall(ctx, W - 230, waterY - 158, 190, 128, '#2e6e6a', 23);
  drawMarketStall(ctx, W * 0.42, waterY - 128, 150, 100, '#7a4a8c', 37);
  ctx.strokeStyle = 'rgba(10,10,16,0.8)'; ctx.lineWidth = 2;
  for (const [x1, x2, sag] of [[60, 430, 54], [430, 850, 62], [850, 1240, 50]]) {
    ctx.beginPath(); ctx.moveTo(x1, 96);
    ctx.quadraticCurveTo((x1 + x2) / 2, 96 + sag * 2, x2, 92); ctx.stroke();
    for (let i = 1; i < 6; i++) {
      const t = i / 6, lx = x1 + (x2 - x1) * t, ly = 96 + sag * 2 * 2 * t * (1 - t) - 4 * t;
      drawHangingLantern(ctx, lx, ly + 40, 0.62, time, i % 2 ? '#ffb347' : '#ff8a5c');
    }
  }
  drawBoatSilhouette(ctx, 150, waterY - 6, 0.8, 1);
  drawBoatSilhouette(ctx, W - 120, waterY - 2, 0.65, -1);
  // fog bands drifting
  for (let i = 0; i < 4; i++) {
    const fy = waterY - 60 - i * 46 + Math.sin(time * 0.22 + i * 1.7) * 5;
    const fog = ctx.createLinearGradient(0, fy - 22, 0, fy + 22);
    fog.addColorStop(0, 'rgba(190,205,230,0)'); fog.addColorStop(0.5, `rgba(190,205,230,${0.10 + i * 0.02})`); fog.addColorStop(1, 'rgba(190,205,230,0)');
    ctx.fillStyle = fog;
    const drift = ((time * (6 + i * 3)) % (W + 500)) - 250;
    ctx.fillRect(drift - 500, fy - 22, W + 500, 44);
  }
  // water body with layered ripples + lantern reflections
  const water = ctx.createLinearGradient(0, waterY, 0, H);
  water.addColorStop(0, '#1d3a52'); water.addColorStop(0.4, '#142c44'); water.addColorStop(1, '#0a1a2e');
  ctx.fillStyle = water; ctx.fillRect(0, waterY, W, H - waterY);
  const rnd3 = seededJitter(99);
  for (let i = 0; i < 130; i++) {
    const rx = rnd3() * W, ry = waterY + 6 + rnd3() * (H - waterY - 12);
    const wob = Math.sin(time * 1.6 + rx * 0.05 + ry * 0.2) * 6;
    const len = 14 + rnd3() * 42 * ((ry - waterY) / Math.max(1, H - waterY) + 0.3);
    ctx.strokeStyle = `rgba(150,200,235,${0.10 + rnd3() * 0.22})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(rx + wob, ry); ctx.quadraticCurveTo(rx + wob + len / 2, ry - 2.5, rx + wob + len, ry); ctx.stroke();
  }
  for (const lx of [120, 300, 520, 720, 940, 1130]) {
    for (let i = 0; i < 9; i++) {
      const ry = waterY + 10 + i * 13, wob = Math.sin(time * 2.2 + i * 1.3 + lx) * (3 + i);
      ctx.fillStyle = `rgba(255,${170 - i * 8},80,${0.30 - i * 0.028})`;
      ctx.fillRect(lx + wob - 12 + i * 1.5, ry, 24 - i * 2.4, 3.4);
    }
  }
  // moon glitter path
  for (let i = 0; i < 22; i++) {
    const ry = waterY + 8 + i * 9, wob = Math.sin(time * 1.8 + i * 2.1) * 16;
    ctx.fillStyle = `rgba(245,240,205,${0.34 - i * 0.013})`;
    ctx.fillRect(W * 0.82 + wob - 20, ry, 40 - i, 3);
  }
  ctx.fillStyle = 'rgba(210,235,255,0.5)'; ctx.fillRect(0, waterY - 1.5, W, 3);
}

// The player's ferry: plank hull, patched sail, crates, rope, lantern, ferryman.
export function drawFerry(ctx, x, y, scale, time, hurtFlash = 0) {
  const bob = Math.sin(time * 1.4) * 4;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(scale, scale);
  if (hurtFlash > 0) ctx.translate((Math.random() - 0.5) * 7 * hurtFlash, 0);
  // reflection smear
  ctx.fillStyle = 'rgba(20,40,60,0.55)';
  ctx.beginPath(); ctx.ellipse(0, 58, 150, 16, 0, 0, Math.PI * 2); ctx.fill();
  // hull: layered planks with grain + iron bands
  const hull = ctx.createLinearGradient(0, -10, 0, 56);
  hull.addColorStop(0, '#8a5a33'); hull.addColorStop(0.6, '#6e4525'); hull.addColorStop(1, '#4c2f18');
  ctx.fillStyle = hull;
  ctx.beginPath(); ctx.moveTo(-158, -6); ctx.quadraticCurveTo(-120, 44, -40, 54);
  ctx.lineTo(96, 54); ctx.quadraticCurveTo(150, 40, 168, -16); ctx.lineTo(138, -16);
  ctx.quadraticCurveTo(60, 2, -60, 0); ctx.quadraticCurveTo(-130, -2, -158, -6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,22,8,0.65)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(-150 + i * 6, 6 + i * 12);
    ctx.quadraticCurveTo(0, 20 + i * 11, 152 - i * 8, -2 + i * 12); ctx.stroke();
  }
  ctx.fillStyle = '#2e2a33';
  for (const bx of [-96, -18, 62]) ctx.fillRect(bx, -2, 9, 52);
  ctx.fillStyle = '#a4713f'; ctx.fillRect(-160, -14, 330, 10); // gunwale rail
  ctx.fillStyle = '#7c5228';
  for (let i = 0; i < 9; i++) ctx.fillRect(-150 + i * 38, -14, 5, 10);
  // mast + patched sail + rigging
  ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-4, -196); ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(30,22,14,0.8)';
  ctx.beginPath(); ctx.moveTo(-4, -196); ctx.lineTo(-152, -12); ctx.moveTo(-4, -196); ctx.lineTo(158, -16); ctx.stroke();
  const sail = ctx.createLinearGradient(-4, -196, 96, -60);
  sail.addColorStop(0, '#e8d9b8'); sail.addColorStop(1, '#c9b183');
  ctx.fillStyle = sail;
  ctx.beginPath(); ctx.moveTo(0, -192);
  ctx.quadraticCurveTo(88 + Math.sin(time * 1.1) * 5, -140, 74, -66);
  ctx.quadraticCurveTo(34, -84, 0, -78); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,95,55,0.6)'; ctx.lineWidth = 1.6;
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0, -192 + i * 30); ctx.quadraticCurveTo(50, -170 + i * 30, 76 - i * 4, -120 + i * 16); ctx.stroke(); }
  ctx.fillStyle = '#9c4a3a'; ctx.fillRect(28, -150, 26, 22); // patch
  ctx.strokeStyle = '#5e2a1e'; ctx.setLineDash([4, 3]); ctx.strokeRect(28, -150, 26, 22); ctx.setLineDash([]);
  ctx.fillStyle = '#2e6e6a'; ctx.fillRect(8, -104, 20, 17);
  ctx.strokeRect(8, -104, 20, 17);
  // cargo crates + barrels + coiled rope
  drawCrate(ctx, -118, -52, 44, '#8a5a33');
  drawCrate(ctx, -82, -40, 34, '#75502e');
  drawCrate(ctx, 92, -46, 38, '#8a5a33');
  for (const bx of [52, 128]) {
    const barrel = ctx.createLinearGradient(bx, -44, bx + 26, -44);
    barrel.addColorStop(0, '#6e4525'); barrel.addColorStop(0.5, '#96683c'); barrel.addColorStop(1, '#5a3a1e');
    ctx.fillStyle = barrel;
    ctx.beginPath(); ctx.ellipse(bx + 13, -24, 15, 21, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2e2a33'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx - 1, -36); ctx.lineTo(bx + 27, -36); ctx.moveTo(bx - 1, -13); ctx.lineTo(bx + 27, -13); ctx.stroke();
  }
  ctx.strokeStyle = '#b08d57'; ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(-38, -12 - i * 4, 20 - i * 4, 6, 0, 0, Math.PI * 2); ctx.stroke(); }
  // ferryman: conical hat, coat, oar, scarf
  ctx.save(); ctx.translate(-52, -16);
  ctx.fillStyle = '#31435e';
  ctx.beginPath(); ctx.moveTo(-16, 0); ctx.quadraticCurveTo(-20, -52, -6, -66); ctx.lineTo(14, -66);
  ctx.quadraticCurveTo(24, -40, 18, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#24334a'; ctx.fillRect(-17, -34, 36, 7); // belt
  ctx.fillStyle = '#c33f2e'; ctx.beginPath(); ctx.moveTo(-8, -66); ctx.lineTo(14, -66); ctx.lineTo(20, -50); ctx.lineTo(2, -56); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9a878'; ctx.beginPath(); ctx.arc(3, -74, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2c1c'; ctx.fillRect(-6, -68, 18, 6); // beard shadow
  const hat = ctx.createLinearGradient(-26, -96, 30, -80);
  hat.addColorStop(0, '#d9b96a'); hat.addColorStop(1, '#a8823c');
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.moveTo(-28, -80); ctx.quadraticCurveTo(2, -104, 32, -80); ctx.quadraticCurveTo(2, -72, -28, -80); ctx.fill();
  ctx.strokeStyle = 'rgba(110,82,30,0.7)'; ctx.lineWidth = 1.4;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(2, -98); ctx.lineTo(2 + i * 13, -79); ctx.stroke(); }
  // arm + long oar into the water
  ctx.strokeStyle = '#31435e'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, -56); ctx.quadraticCurveTo(34, -44, 44, -30); ctx.stroke();
  ctx.strokeStyle = '#7c5228'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(30, -52); ctx.lineTo(88, 34); ctx.stroke();
  ctx.fillStyle = '#96683c';
  ctx.beginPath(); ctx.ellipse(94, 42, 8, 20, 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  drawHangingLantern(ctx, 150, -88, 0.95, time);
  ctx.strokeStyle = '#4a3018'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(138, -12); ctx.lineTo(150, -128); ctx.lineTo(150, -96); ctx.stroke();
  if (hurtFlash > 0) { ctx.fillStyle = `rgba(255,70,50,${hurtFlash * 0.35})`; ctx.fillRect(-170, -210, 350, 270); }
  ctx.restore();
}
export function drawCrate(ctx, x, y, size, color = '#8a5a33') {
  const g = ctx.createLinearGradient(x, y, x, y + size);
  g.addColorStop(0, color); g.addColorStop(1, '#4c2f18');
  ctx.fillStyle = g; ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = 'rgba(35,20,8,0.8)'; ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.strokeRect(x + 2, y + 2, size - 4, size - 4);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + size, y + size);
  ctx.moveTo(x + size, y); ctx.lineTo(x, y + size); ctx.stroke();
  ctx.strokeStyle = 'rgba(35,20,8,0.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x, y + size / 3); ctx.lineTo(x + size, y + size / 3);
  ctx.moveTo(x, y + 2 * size / 3); ctx.lineTo(x + size, y + 2 * size / 3); ctx.stroke();
}

// ---- enemy figures: each a distinct multi-part silhouette on its own raft ----
function drawRaft(ctx, w) {
  ctx.fillStyle = 'rgba(16,34,52,0.6)';
  ctx.beginPath(); ctx.ellipse(0, 52, w, 13, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const px = -w + (2 * w * i) / 5;
    const g = ctx.createLinearGradient(px, 30, px, 52);
    g.addColorStop(0, '#6e4c2c'); g.addColorStop(1, '#3f2a16');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(px, 42, w / 5.4, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,18,6,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.strokeStyle = '#a8895a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-w + 6, 38); ctx.lineTo(w - 6, 46); ctx.stroke();
}
function eyes(ctx, x, y, gap, color = '#ffd76a') {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x - gap, y, 3.4, 0, Math.PI * 2); ctx.arc(x + gap, y, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#14100c';
  ctx.beginPath(); ctx.arc(x - gap, y, 1.5, 0, Math.PI * 2); ctx.arc(x + gap, y, 1.5, 0, Math.PI * 2); ctx.fill();
}
export function drawEnemyFigure(ctx, art, x, y, scale, time, flash = 0) {
  const bob = Math.sin(time * 1.6 + x * 0.03) * 4;
  ctx.save(); ctx.translate(x, y + bob); ctx.scale(scale, scale);
  if (flash > 0) ctx.translate((Math.random() - 0.5) * 9 * flash, 0);
  const F = {
    eel() { // raincoat eel with ledger + spectacles
      drawRaft(ctx, 78);
      ctx.strokeStyle = '#2e7d6b'; ctx.lineWidth = 30; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-34, 38); ctx.quadraticCurveTo(-52, -30, -6, -58);
      ctx.quadraticCurveTo(34, -80, 30, -116); ctx.stroke();
      ctx.strokeStyle = '#256857'; ctx.lineWidth = 30;
      ctx.beginPath(); ctx.moveTo(-30, 30); ctx.quadraticCurveTo(-44, -24, -4, -50); ctx.stroke();
      ctx.fillStyle = '#3f9c84';
      ctx.beginPath(); ctx.ellipse(32, -124, 24, 17, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2e7d6b';
      ctx.beginPath(); ctx.ellipse(50, -112, 15, 9, 0.5, 0, Math.PI * 2); ctx.fill();
      eyes(ctx, 34, -130, 8);
      ctx.strokeStyle = '#d9b96a'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(26, -130, 8, 0, Math.PI * 2); ctx.arc(43, -130, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-58, -66, 40, 50); // ledger
      ctx.fillStyle = '#7a2e2e'; ctx.fillRect(-58, -66, 8, 50);
      ctx.strokeStyle = 'rgba(60,50,30,0.7)'; ctx.lineWidth = 1.6;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-44, -56 + i * 9); ctx.lineTo(-24, -56 + i * 9); ctx.stroke(); }
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(-4, -84, 5, 0, Math.PI * 2); ctx.arc(2, -62, 5, 0, Math.PI * 2); ctx.fill();
    },
    thief() { // hooded figure clutching a stolen lantern
      drawRaft(ctx, 70);
      ctx.fillStyle = '#23202e';
      ctx.beginPath(); ctx.moveTo(-30, 40); ctx.quadraticCurveTo(-36, -60, -8, -96);
      ctx.quadraticCurveTo(22, -108, 30, -70); ctx.quadraticCurveTo(38, -10, 30, 40); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#17141f';
      ctx.beginPath(); ctx.ellipse(2, -104, 24, 26, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0d0b13'; ctx.beginPath(); ctx.ellipse(2, -100, 16, 18, 0, 0, Math.PI * 2); ctx.fill();
      eyes(ctx, 2, -104, 6, '#9be7ff');
      ctx.strokeStyle = '#23202e'; ctx.lineWidth = 13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(24, -62); ctx.quadraticCurveTo(52, -52, 58, -34); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-24, -58); ctx.quadraticCurveTo(-48, -40, -44, -16); ctx.stroke();
      ctx.fillStyle = '#c9ccd6'; // knife
      ctx.beginPath(); ctx.moveTo(-44, -16); ctx.lineTo(-58, 6); ctx.lineTo(-38, 2); ctx.closePath(); ctx.fill();
      drawHangingLantern(ctx, 58, -30, 0.8, time, '#9be7ff');
      ctx.fillStyle = '#3a3550'; ctx.fillRect(-26, -38, 56, 9);
      ctx.fillStyle = '#f2c14e'; ctx.fillRect(-4, -38, 12, 9);
    },
    mimic() { // living crate: teeth, tongue, stubby legs, padlock
      drawRaft(ctx, 84);
      drawCrate(ctx, -62, -78, 124, '#7c5228');
      ctx.fillStyle = '#2a1608';
      ctx.beginPath(); ctx.moveTo(-62, -30); ctx.quadraticCurveTo(0, 2, 62, -30);
      ctx.lineTo(62, -6); ctx.quadraticCurveTo(0, 26, -62, -6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f2ead2';
      for (let i = 0; i < 7; i++) {
        const tx = -52 + i * 17;
        ctx.beginPath(); ctx.moveTo(tx, -26 + Math.abs(i - 3) * 3); ctx.lineTo(tx + 8, -26 + Math.abs(i - 3) * 3);
        ctx.lineTo(tx + 4, -8 + Math.abs(i - 3) * 2); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(tx + 2, 8 - Math.abs(i - 3) * 2); ctx.lineTo(tx + 10, 8 - Math.abs(i - 3) * 2);
        ctx.lineTo(tx + 6, -6); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#b8434f';
      ctx.beginPath(); ctx.ellipse(8, 4, 30, 10, 0.15, 0, Math.PI * 2); ctx.fill();
      eyes(ctx, 0, -58, 22, '#ffdf6a');
      ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(0, -84, 13, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#c9a13c'; roundedRect(ctx, -13, -86, 26, 24, 4); ctx.fill();
      ctx.fillStyle = '#2a2008'; ctx.beginPath(); ctx.arc(0, -76, 4.4, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-2, -76, 4, 8);
      ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-40, 44); ctx.lineTo(-46, 30); ctx.moveTo(42, 44); ctx.lineTo(48, 30); ctx.stroke();
    },
    auctioneer() { // tall hat, gavel, price tags fluttering
      drawRaft(ctx, 72);
      ctx.fillStyle = '#4a2438';
      ctx.beginPath(); ctx.moveTo(-26, 40); ctx.quadraticCurveTo(-30, -50, -12, -78);
      ctx.lineTo(18, -78); ctx.quadraticCurveTo(32, -30, 26, 40); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8dcc0'; ctx.beginPath(); ctx.moveTo(-8, -78); ctx.lineTo(14, -78); ctx.lineTo(3, -34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c33f2e'; ctx.beginPath(); ctx.arc(3, -70, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d9b48c'; ctx.beginPath(); ctx.arc(3, -94, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#241a2e'; ctx.fillRect(-14, -146, 34, 42); ctx.fillRect(-24, -106, 54, 7);
      ctx.fillStyle = '#c9a13c'; ctx.fillRect(-14, -116, 34, 8);
      eyes(ctx, 3, -96, 6, '#2a1c10');
      ctx.strokeStyle = '#4a2438'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(22, -66); ctx.quadraticCurveTo(52, -84, 62, -112); ctx.stroke();
      ctx.strokeStyle = '#7c5228'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(62, -112); ctx.lineTo(80, -140); ctx.stroke();
      ctx.fillStyle = '#96683c'; roundedRect(ctx, 66, -158, 30, 18, 5); ctx.fill();
      ctx.fillStyle = '#e8dcc0';
      for (const [tx, ty, rot] of [[-44, -30, 0.4], [-50, 6, -0.3], [40, -16, 0.25]]) {
        ctx.save(); ctx.translate(tx, ty); ctx.rotate(rot + Math.sin(time * 2 + tx) * 0.08);
        ctx.fillRect(-11, -7, 22, 14); ctx.fillStyle = '#7a2e2e'; ctx.beginPath(); ctx.arc(-7, 0, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8dcc0'; ctx.restore();
      }
    },
    brute() { // pier-shouldered dock brute with hook + tattoos
      drawRaft(ctx, 92);
      ctx.fillStyle = '#5d4630';
      ctx.beginPath(); ctx.moveTo(-44, 42); ctx.quadraticCurveTo(-58, -40, -34, -86);
      ctx.quadraticCurveTo(0, -104, 36, -86); ctx.quadraticCurveTo(58, -30, 44, 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a6242';
      ctx.beginPath(); ctx.ellipse(0, -52, 40, 44, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#a4744e'; ctx.beginPath(); ctx.arc(0, -112, 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2c2016'; ctx.fillRect(-19, -128, 38, 12); // flat cap of hair
      ctx.fillRect(-13, -98, 26, 12); // beard
      eyes(ctx, 0, -114, 7, '#2a1c10');
      ctx.strokeStyle = '#2e6e6a'; ctx.lineWidth = 3; // tattoo waves
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(-30, -66 + i * 13);
        ctx.quadraticCurveTo(-15, -74 + i * 13, 0, -66 + i * 13);
        ctx.quadraticCurveTo(15, -58 + i * 13, 30, -66 + i * 13); ctx.stroke();
      }
      ctx.strokeStyle = '#8a6242'; ctx.lineWidth = 22; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-44, -78); ctx.quadraticCurveTo(-76, -40, -70, 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(44, -78); ctx.quadraticCurveTo(78, -52, 84, -96); ctx.stroke();
      ctx.strokeStyle = '#9aa2b0'; ctx.lineWidth = 7; // cargo hook
      ctx.beginPath(); ctx.moveTo(84, -96); ctx.lineTo(84, -126);
      ctx.quadraticCurveTo(84, -146, 66, -142); ctx.stroke();
      ctx.fillStyle = '#3a2c1c'; ctx.fillRect(-42, -8, 84, 14);
      ctx.fillStyle = '#c9a13c'; ctx.fillRect(-9, -8, 18, 14);
    },
    widow() { // translucent veiled spirit, umbrella, trailing hem
      drawRaft(ctx, 66);
      ctx.globalAlpha = 0.88;
      const gown = ctx.createLinearGradient(0, -120, 0, 46);
      gown.addColorStop(0, '#cfd8e8'); gown.addColorStop(1, 'rgba(140,160,200,0.25)');
      ctx.fillStyle = gown;
      ctx.beginPath(); ctx.moveTo(-8, -104);
      ctx.quadraticCurveTo(-38, -40, -46, 44);
      for (let i = 0; i < 6; i++) ctx.quadraticCurveTo(-38 + i * 15, 30 + (i % 2) * 14, -30 + i * 15, 44);
      ctx.quadraticCurveTo(34, -30, 16, -104); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8edf6'; ctx.beginPath(); ctx.arc(3, -116, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(240,245,255,0.55)';
      ctx.beginPath(); ctx.moveTo(-16, -128); ctx.quadraticCurveTo(3, -146, 22, -128);
      ctx.quadraticCurveTo(30, -70, 18, -40); ctx.quadraticCurveTo(3, -56, -12, -40);
      ctx.quadraticCurveTo(-24, -76, -16, -128); ctx.fill();
      eyes(ctx, 3, -118, 6, '#35507a');
      ctx.strokeStyle = '#35507a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(3, -104); ctx.quadraticCurveTo(3, -96, 3, -92); ctx.stroke();
      // dark hair strands escaping the veil
      ctx.strokeStyle = 'rgba(38,44,66,0.85)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      for (const hx of [-13, -8, 14, 19]) {
        ctx.beginPath(); ctx.moveTo(hx, -126);
        ctx.quadraticCurveTo(hx + (hx < 0 ? -5 : 5), -96, hx + (hx < 0 ? -2 : 2), -70); ctx.stroke();
      }
      // fringed mourning shawl over the shoulders, patterned band + brooch
      const shawl = ctx.createLinearGradient(0, -104, 0, -34);
      shawl.addColorStop(0, '#3d4a6e'); shawl.addColorStop(1, '#27324e');
      ctx.fillStyle = shawl;
      ctx.beginPath(); ctx.moveTo(-30, -96); ctx.quadraticCurveTo(3, -112, 34, -94);
      ctx.quadraticCurveTo(26, -52, 4, -34); ctx.quadraticCurveTo(-20, -50, -30, -96); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(201,161,60,0.8)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(-27, -88); ctx.quadraticCurveTo(3, -102, 31, -86); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-22, -62); ctx.quadraticCurveTo(2, -48, 24, -64); ctx.stroke();
      ctx.strokeStyle = '#27324e'; ctx.lineWidth = 2.6;
      for (let i = 0; i < 7; i++) { // shawl fringe
        const fx = -18 + i * 7;
        ctx.beginPath(); ctx.moveTo(fx, -44 + Math.abs(i - 3) * 3);
        ctx.lineTo(fx + Math.sin(time * 2 + i) * 2, -30 + Math.abs(i - 3) * 3); ctx.stroke();
      }
      ctx.fillStyle = '#c9a13c'; ctx.beginPath(); ctx.arc(3, -88, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7a2e4a'; ctx.beginPath(); ctx.arc(3, -88, 3.2, 0, Math.PI * 2); ctx.fill();
      // sleeves + pale hands: one grips the umbrella, one reaches out dripping
      ctx.strokeStyle = '#33415e'; ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(24, -84); ctx.quadraticCurveTo(44, -70, 38, -50); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-24, -82); ctx.quadraticCurveTo(-52, -66, -60, -40); ctx.stroke();
      ctx.strokeStyle = 'rgba(201,161,60,0.75)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(34, -56); ctx.lineTo(42, -46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-56, -50); ctx.lineTo(-64, -40); ctx.stroke();
      ctx.fillStyle = '#e8edf6';
      ctx.beginPath(); ctx.ellipse(36, -46, 7, 9, 0.4, 0, Math.PI * 2); ctx.fill(); // umbrella hand
      ctx.beginPath(); ctx.ellipse(-62, -34, 7, 10, -0.3, 0, Math.PI * 2); ctx.fill(); // reaching hand
      ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) { // long fingers
        ctx.beginPath(); ctx.moveTo(-66 + i * 4, -27);
        ctx.quadraticCurveTo(-68 + i * 4, -16, -65 + i * 4, -10 - (i % 2) * 4); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(150,200,235,0.9)'; // drips from her fingers
      for (const [dx, dy] of [[-65, -2], [-57, 4], [-61, 12]]) {
        ctx.beginPath(); ctx.ellipse(dx, dy + Math.sin(time * 3 + dx) * 2, 2.4, 4, 0, 0, Math.PI * 2); ctx.fill();
      }
      // paper umbrella
      ctx.strokeStyle = '#5a4632'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(30, -52); ctx.lineTo(52, -138); ctx.stroke();
      ctx.fillStyle = '#7a8fb5';
      ctx.beginPath(); ctx.moveTo(-6, -132); ctx.quadraticCurveTo(52, -176, 112, -128);
      for (let i = 0; i < 5; i++) ctx.quadraticCurveTo(100 - i * 24, -116, 88 - i * 24, -126);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,55,85,0.6)'; ctx.lineWidth = 1.6;
      for (let i = 0; i <= 5; i++) { ctx.beginPath(); ctx.moveTo(52, -160); ctx.lineTo(-2 + i * 24, -128); ctx.stroke(); }
      ctx.globalAlpha = 1;
    },
    crane() { // origami paper crane, debt-script wings
      drawRaft(ctx, 60);
      const flap = Math.sin(time * 2.4) * 10;
      ctx.fillStyle = '#e8e2d2';
      ctx.beginPath(); ctx.moveTo(-6, -52); ctx.lineTo(-96, -118 - flap); ctx.lineTo(-30, -30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d8cfb8';
      ctx.beginPath(); ctx.moveTo(4, -56); ctx.lineTo(88, -132 - flap); ctx.lineTo(34, -34); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,40,0.55)'; ctx.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.moveTo(-16 - i * 8, -52 - i * 6); ctx.lineTo(-70 + i * 4, -96 - flap + i * 12); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(14 + i * 7, -56 - i * 6); ctx.lineTo(66 - i * 3, -108 - flap + i * 13); ctx.stroke();
      }
      ctx.fillStyle = '#f2ecdc';
      ctx.beginPath(); ctx.moveTo(-44, -18); ctx.quadraticCurveTo(0, -66, 44, -22);
      ctx.quadraticCurveTo(10, 2, -44, -18); ctx.fill();
      ctx.beginPath(); ctx.moveTo(30, -44); ctx.quadraticCurveTo(58, -84, 74, -92);
      ctx.lineTo(66, -74); ctx.quadraticCurveTo(50, -56, 40, -34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9a13c';
      ctx.beginPath(); ctx.moveTo(74, -92); ctx.lineTo(104, -84); ctx.lineTo(72, -78); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c33f2e'; ctx.beginPath(); ctx.arc(68, -90, 6, 0, Math.PI * 2); ctx.fill();
      eyes(ctx, 66, -86, 1, '#2a1c10');
      ctx.strokeStyle = '#8a7a52'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-12, 34); ctx.moveTo(12, -8); ctx.lineTo(18, 34); ctx.stroke();
    },
    taxman() { // elite: abacus, stamp, coin sacks, ledger shield
      drawRaft(ctx, 84);
      ctx.fillStyle = '#2e3a2a';
      ctx.beginPath(); ctx.moveTo(-30, 42); ctx.quadraticCurveTo(-36, -52, -14, -84);
      ctx.lineTo(20, -84); ctx.quadraticCurveTo(34, -30, 28, 42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9a13c'; ctx.fillRect(-30, -30, 60, 8);
      ctx.fillStyle = '#d9b48c'; ctx.beginPath(); ctx.arc(3, -100, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e2a1c'; ctx.fillRect(-16, -140, 38, 30); ctx.fillRect(-26, -112, 58, 7);
      ctx.fillStyle = '#c33f2e'; ctx.fillRect(-16, -120, 38, 7);
      eyes(ctx, 3, -102, 6, '#2a1c10');
      ctx.strokeStyle = '#d9b96a'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(-3, -102, 7, 0, Math.PI * 2); ctx.arc(10, -102, 7, 0, Math.PI * 2); ctx.stroke();
      // abacus frame
      ctx.save(); ctx.translate(-64, -58); ctx.rotate(-0.12);
      ctx.strokeStyle = '#7c5228'; ctx.lineWidth = 5; ctx.strokeRect(-26, -34, 52, 68);
      for (let r = 0; r < 4; r++) {
        ctx.strokeStyle = '#a8895a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-26, -20 + r * 16); ctx.lineTo(26, -20 + r * 16); ctx.stroke();
        for (let b = 0; b < 4; b++) {
          ctx.fillStyle = b % 2 ? '#c33f2e' : '#e8dcc0';
          ctx.beginPath(); ctx.ellipse(-16 + b * 11 + ((r * 7 + b * 3) % 5), -20 + r * 16, 5, 7, 0, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
      ctx.strokeStyle = '#2e3a2a'; ctx.lineWidth = 12; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(26, -70); ctx.quadraticCurveTo(56, -60, 62, -34); ctx.stroke();
      ctx.fillStyle = '#8c2e2e'; roundedRect(ctx, 48, -40, 30, 16, 4); ctx.fill(); // stamp
      ctx.fillStyle = '#5a3a1e'; ctx.fillRect(58, -56, 9, 17);
      for (const sx of [-58, 44]) { // coin sacks
        ctx.fillStyle = '#a8895a';
        ctx.beginPath(); ctx.ellipse(sx, 26, 19, 17, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(sx - 6, 2, 12, 10);
        ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(sx, 24, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8c6a14'; ctx.font = 'bold 10px Georgia'; ctx.textAlign = 'center'; ctx.fillText('$', sx, 28);
      }
    },
    undertaker() { // boss: top hat, long coat, measuring oar, coffin-boat
      ctx.fillStyle = 'rgba(12,26,42,0.65)';
      ctx.beginPath(); ctx.ellipse(0, 56, 118, 15, 0, 0, Math.PI * 2); ctx.fill();
      const coffin = ctx.createLinearGradient(0, 6, 0, 54);
      coffin.addColorStop(0, '#3a2c3e'); coffin.addColorStop(1, '#1c1424');
      ctx.fillStyle = coffin;
      ctx.beginPath(); ctx.moveTo(-112, 18); ctx.lineTo(-62, 2); ctx.lineTo(72, 2); ctx.lineTo(116, 22);
      ctx.lineTo(84, 50); ctx.lineTo(-78, 50); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-100, 24); ctx.lineTo(102, 26); ctx.stroke();
      ctx.fillStyle = '#0f0c16';
      ctx.beginPath(); ctx.moveTo(-34, 8); ctx.quadraticCurveTo(-42, -96, -16, -132);
      ctx.lineTo(22, -132); ctx.quadraticCurveTo(44, -70, 36, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8e2d2'; ctx.beginPath(); ctx.moveTo(-8, -132); ctx.lineTo(16, -132); ctx.lineTo(4, -78); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#241a2e'; ctx.fillRect(-2, -130, 9, 44); // tie
      ctx.fillStyle = '#d8cfc0'; ctx.beginPath(); ctx.arc(3, -152, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14100e'; ctx.fillRect(-8, -140, 22, 7); // moustache
      eyes(ctx, 3, -156, 6, '#8c2e2e');
      ctx.fillStyle = '#0f0c16'; ctx.fillRect(-17, -216, 40, 52); ctx.fillRect(-32, -166, 70, 8);
      ctx.fillStyle = '#5a2e4a'; ctx.fillRect(-17, -178, 40, 10);
      ctx.fillStyle = '#c9a13c'; ctx.beginPath(); ctx.arc(24, -172, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0f0c16'; ctx.lineWidth = 13; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(30, -118); ctx.quadraticCurveTo(66, -96, 76, -62); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-30, -116); ctx.quadraticCurveTo(-58, -88, -54, -52); ctx.stroke();
      // measuring oar with depth marks
      ctx.strokeStyle = '#6e4c2c'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(70, -128); ctx.lineTo(96, 44); ctx.stroke();
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.4;
      for (let i = 0; i < 6; i++) {
        const mx = 76 + i * 4.4, my = -96 + i * 24;
        ctx.beginPath(); ctx.moveTo(mx - 8, my); ctx.lineTo(mx + 8, my); ctx.stroke();
      }
      ctx.fillStyle = '#8a6242';
      ctx.beginPath(); ctx.ellipse(100, 54, 9, 22, 0.15, 0, Math.PI * 2); ctx.fill();
      drawHangingLantern(ctx, -58, -58, 0.85, time, '#b48ce8');
    },
  };
  (F[art] || F.mimic)();
  if (flash > 0) { ctx.fillStyle = `rgba(255,80,55,${flash * 0.38})`; ctx.fillRect(-130, -230, 260, 300); }
  ctx.restore();
}

// Small object illustration for a card's cargo label.
export function drawCardArtIcon(ctx, art, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.lineCap = 'round';
  const wood = '#7c5228', brass = '#c9a13c', teal = '#2e8c84', red = '#b8434f';
  switch (art) {
    case 'oar': ctx.strokeStyle = wood; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-14, -18); ctx.lineTo(8, 10); ctx.stroke();
      ctx.fillStyle = '#96683c'; ctx.beginPath(); ctx.ellipse(13, 16, 7, 13, 0.7, 0, Math.PI * 2); ctx.fill(); break;
    case 'anchor': ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, -15, 6, 0, Math.PI * 2); ctx.moveTo(0, -9); ctx.lineTo(0, 16);
      ctx.moveTo(-13, -2); ctx.lineTo(13, -2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 2, 15, 0.25, Math.PI - 0.25); ctx.stroke();
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath(); ctx.moveTo(-15, 8); ctx.lineTo(-8, 2); ctx.lineTo(-7, 12); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(15, 8); ctx.lineTo(8, 2); ctx.lineTo(7, 12); ctx.closePath(); ctx.fill(); break;
    case 'compass': ctx.fillStyle = brass; ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2ead2'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = red; ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(4, 0); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#35507a'; ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(4, 0); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill(); break;
    case 'wave': ctx.strokeStyle = teal; ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-18, -8 + i * 9);
        ctx.quadraticCurveTo(-9, -16 + i * 9, 0, -8 + i * 9); ctx.quadraticCurveTo(9, 0 + i * 9, 18, -8 + i * 9); ctx.stroke(); } break;
    case 'moon': ctx.fillStyle = '#e8d98a'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f6efdc'; ctx.beginPath(); ctx.arc(7, -4, 12, 0, Math.PI * 2); ctx.fill(); break;
    case 'chart': ctx.fillStyle = '#f2ead2'; ctx.fillRect(-15, -17, 30, 34);
      ctx.strokeStyle = teal; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-11, 8); ctx.quadraticCurveTo(-3, -6, 4, 2); ctx.quadraticCurveTo(9, 8, 12, -8); ctx.stroke();
      ctx.fillStyle = red; ctx.beginPath(); ctx.arc(10, -11, 3.4, 0, Math.PI * 2); ctx.fill(); break;
    case 'gate': ctx.fillStyle = wood; ctx.fillRect(-17, -16, 8, 34); ctx.fillRect(9, -16, 8, 34);
      ctx.fillStyle = '#96683c'; for (let i = 0; i < 4; i++) ctx.fillRect(-9, -14 + i * 9, 18, 6);
      ctx.strokeStyle = teal; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-18, 20); ctx.quadraticCurveTo(0, 13, 18, 20); ctx.stroke(); break;
    case 'stone': ctx.fillStyle = '#8a8f9a';
      ctx.beginPath(); ctx.ellipse(-6, 6, 12, 8, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6e7480'; ctx.beginPath(); ctx.ellipse(9, -4, 9, 6, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = teal; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-18, 16); ctx.quadraticCurveTo(0, 10, 18, 16); ctx.stroke(); break;
    case 'bucket': ctx.fillStyle = '#8a6242';
      ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(14, -8); ctx.lineTo(10, 17); ctx.lineTo(-10, 17); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#4a90b8'; ctx.beginPath(); ctx.ellipse(0, -8, 14, 4.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(0, -8, 14, Math.PI, 0); ctx.stroke(); break;
    case 'blade': ctx.fillStyle = '#c9ccd6';
      ctx.beginPath(); ctx.moveTo(-16, 16); ctx.quadraticCurveTo(4, -2, 16, -18); ctx.quadraticCurveTo(10, 4, -6, 12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = wood; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-16, 16); ctx.lineTo(-20, 20); ctx.stroke(); break;
    case 'hull': ctx.fillStyle = wood;
      ctx.beginPath(); ctx.moveTo(-19, -6); ctx.quadraticCurveTo(0, 18, 19, -8); ctx.lineTo(13, -8);
      ctx.quadraticCurveTo(0, 6, -13, -6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#4c2f18'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.quadraticCurveTo(0, 10, 14, -1); ctx.stroke(); break;
    case 'chain': ctx.strokeStyle = '#4a4f5a'; ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(-13 + i * 9, -10 + i * 7, 7, 5, 0.7, 0, Math.PI * 2); ctx.stroke(); } break;
    case 'shell': ctx.fillStyle = '#c9b8a8';
      ctx.beginPath(); ctx.moveTo(0, 16); ctx.quadraticCurveTo(-19, 2, -13, -13);
      ctx.quadraticCurveTo(0, -20, 13, -13); ctx.quadraticCurveTo(19, 2, 0, 16); ctx.fill();
      ctx.strokeStyle = '#8a7460'; ctx.lineWidth = 2.2;
      for (const dx of [-10, -5, 0, 5, 10]) { ctx.beginPath(); ctx.moveTo(0, 15); ctx.lineTo(dx, -14); ctx.stroke(); } break;
    case 'ram': ctx.fillStyle = '#4a4f5a';
      ctx.beginPath(); ctx.moveTo(-18, 8); ctx.lineTo(8, -6); ctx.lineTo(19, -14); ctx.lineTo(14, 2); ctx.lineTo(-8, 15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = brass; ctx.beginPath(); ctx.arc(12, -8, 4, 0, Math.PI * 2); ctx.fill(); break;
    case 'rope': ctx.strokeStyle = '#b08d57'; ctx.lineWidth = 4.4;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(0, 8 - i * 7, 15 - i * 3.4, 6, 0, 0, Math.PI * 2); ctx.stroke(); } break;
    case 'weight': ctx.fillStyle = '#33383f';
      ctx.beginPath(); ctx.moveTo(-13, 17); ctx.quadraticCurveTo(-16, -6, -6, -9); ctx.lineTo(6, -9);
      ctx.quadraticCurveTo(16, -6, 13, 17); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#33383f'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, -11, 7, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = '#e8dcc0'; ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center'; ctx.fillText('3', 0, 10); break;
    case 'hammer': ctx.strokeStyle = wood; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-12, 16); ctx.lineTo(6, -4); ctx.stroke();
      ctx.fillStyle = '#5a6068'; roundedRect(ctx, -2, -17, 20, 12, 3); ctx.fill(); break;
    case 'cannon': ctx.fillStyle = '#33383f';
      ctx.beginPath(); ctx.moveTo(-16, 4); ctx.lineTo(14, -12); ctx.lineTo(19, -4); ctx.lineTo(-8, 13); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(-9, 13, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2a03c'; ctx.beginPath(); ctx.arc(19, -9, 6, 0, Math.PI * 2); ctx.fill(); break;
    case 'crate': drawCrate(ctx, -16, -16, 32, '#96683c'); break;
    case 'chest': ctx.fillStyle = '#6e4525'; roundedRect(ctx, -17, -6, 34, 22, 3); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -6, 17, Math.PI, 0); ctx.fill();
      ctx.fillStyle = brass; ctx.fillRect(-17, -8, 34, 5); ctx.fillRect(-4, -8, 8, 13);
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fill(); break;
    case 'keg': ctx.fillStyle = '#7c4a2a';
      ctx.beginPath(); ctx.ellipse(0, 2, 14, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2e2a33'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-13, -7); ctx.lineTo(13, -7); ctx.moveTo(-13, 11); ctx.lineTo(13, 11); ctx.stroke();
      ctx.strokeStyle = '#c9a13c'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0, -15); ctx.quadraticCurveTo(8, -22, 13, -18); ctx.stroke();
      ctx.fillStyle = '#f2a03c'; ctx.beginPath(); ctx.arc(14, -18, 4, 0, Math.PI * 2); ctx.fill(); break;
    case 'flame': ctx.fillStyle = '#e06a2a';
      ctx.beginPath(); ctx.moveTo(0, -19); ctx.quadraticCurveTo(14, -2, 10, 10);
      ctx.quadraticCurveTo(5, 19, -4, 17); ctx.quadraticCurveTo(-15, 12, -11, -2);
      ctx.quadraticCurveTo(-7, -10, 0, -19); ctx.fill();
      ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.ellipse(0, 7, 6, 9, 0, 0, Math.PI * 2); ctx.fill(); break;
    case 'hook': ctx.strokeStyle = '#5a6068'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(4, -18); ctx.lineTo(4, 4); ctx.quadraticCurveTo(4, 18, -8, 16);
      ctx.quadraticCurveTo(-17, 14, -15, 4); ctx.stroke();
      ctx.fillStyle = '#5a6068'; ctx.beginPath(); ctx.moveTo(-15, 4); ctx.lineTo(-21, -4); ctx.lineTo(-9, -3); ctx.closePath(); ctx.fill(); break;
    case 'tag': ctx.fillStyle = '#f2ead2';
      ctx.save(); ctx.rotate(-0.3); ctx.fillRect(-11, -16, 22, 32);
      ctx.fillStyle = red; ctx.beginPath(); ctx.arc(0, -10, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(90,70,40,0.7)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-7, -1 + i * 6); ctx.lineTo(7, -1 + i * 6); ctx.stroke(); }
      ctx.restore(); break;
    case 'paper': ctx.fillStyle = '#ddd3ba';
      ctx.save(); ctx.rotate(0.16); ctx.fillRect(-12, -17, 24, 34);
      ctx.strokeStyle = 'rgba(90,80,60,0.65)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-8, -9 + i * 7); ctx.lineTo(8, -9 + i * 7); ctx.stroke(); }
      ctx.fillStyle = '#7a8a6a'; ctx.beginPath(); ctx.ellipse(5, 11, 6, 4, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore(); break;
    case 'book': ctx.fillStyle = '#4a5d7a'; roundedRect(ctx, -14, -17, 28, 34, 3); ctx.fill();
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(-9, -13, 19, 26);
      ctx.strokeStyle = 'rgba(90,80,60,0.6)'; ctx.lineWidth = 1.8;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-6, -7 + i * 6); ctx.lineTo(7, -7 + i * 6); ctx.stroke(); } break;
    case 'barrel': ctx.fillStyle = '#8a6242';
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 18, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2e2a33'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-13, -9); ctx.lineTo(13, -9); ctx.moveTo(-13, 9); ctx.lineTo(13, 9); ctx.stroke(); break;
    case 'lantern': drawHangingLantern(ctx, 0, -14, 0.85, 1.2); break;
    case 'bell': ctx.fillStyle = brass;
      ctx.beginPath(); ctx.moveTo(-13, 12); ctx.quadraticCurveTo(-11, -12, 0, -14);
      ctx.quadraticCurveTo(11, -12, 13, 12); ctx.closePath(); ctx.fill();
      ctx.fillRect(-15, 12, 30, 5); ctx.beginPath(); ctx.arc(0, 21, 4.4, 0, Math.PI * 2); ctx.fill(); break;
    case 'veil': ctx.fillStyle = 'rgba(220,230,245,0.85)';
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.quadraticCurveTo(16, -8, 14, 16);
      ctx.quadraticCurveTo(0, 8, -14, 16); ctx.quadraticCurveTo(-16, -8, 0, -18); ctx.fill(); break;
    case 'cork': ctx.fillStyle = '#d9b48c';
      ctx.beginPath(); ctx.moveTo(-9, -16); ctx.lineTo(9, -16); ctx.lineTo(7, 14); ctx.quadraticCurveTo(0, 19, -7, 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(140,100,60,0.6)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-8, -6 + i * 8); ctx.lineTo(8, -6 + i * 8); ctx.stroke(); } break;
    default: drawCrate(ctx, -15, -15, 30, '#96683c');
  }
  ctx.restore();
}
