// Enemy roster of the drowned market. Each has a fixed intent cycle the player can
// read exactly (icon + number) — the puzzle is the tide, never hidden information.
// Intent fields: dmg/hits, junk (card id shuffled into discard), stealEnergy,
// selfBlock, discardRandom, flipTide, wet (on you), curse, healSelf, strengthSelf.
const E = (id, name, title, hp, pattern, art) => ({ id, name, title, hp, pattern, art });
export const ENEMY_DEFINITIONS = {};
function defineEnemy(e) { ENEMY_DEFINITIONS[e.id] = e; }

defineEnemy(E('eel_clerk','Eel Clerk','of the Flooded Ledger',38,[
  { kind:'junk', junk:'soggy_invoice', label:'File invoice' },
  { kind:'attack', dmg:7, label:'Tail slap' },
  { kind:'attack', dmg:5, hits:2, label:'Stamp twice' },
  { kind:'junk', junk:'waterlogged_ledger', label:'Heavy ledger' },
],'eel'));
defineEnemy(E('lantern_thief','Lantern Thief','who steals light',34,[
  { kind:'steal', stealEnergy:1, dmg:4, label:'Snatch light' },
  { kind:'attack', dmg:9, label:'Knife in fog' },
  { kind:'steal', stealEnergy:1, label:'Douse lamp' },
  { kind:'attack', dmg:6, hits:2, label:'Quick hands' },
],'thief'));
defineEnemy(E('mimic_crate','Mimic Crate','not cargo at all',44,[
  { kind:'block', selfBlock:12, label:'Lid shut' },
  { kind:'attack', dmg:11, label:'Bite' },
  { kind:'block', selfBlock:8, dmg:5, label:'Snap guard' },
  { kind:'attack', dmg:8, hits:2, label:'Chomp chomp' },
],'mimic'));
defineEnemy(E('auctioneer','Drowned Auctioneer','going, going…',40,[
  { kind:'discard', discardRandom:1, dmg:5, label:'Sold! (discard)' },
  { kind:'attack', dmg:10, label:'Gavel fall' },
  { kind:'discard', discardRandom:2, label:'Final bid (discard 2)' },
  { kind:'attack', dmg:7, hits:2, label:'Going twice' },
],'auctioneer'));
defineEnemy(E('dock_brute','Dock Brute','shoulders like piers',58,[
  { kind:'attack', dmg:14, label:'Pier-shaker' },
  { kind:'buff', strengthSelf:2, label:'Roll shoulders' },
  { kind:'attack', dmg:9, hits:2, label:'Two fists' },
  { kind:'attack', dmg:17, label:'Crane drop' },
],'brute'));
defineEnemy(E('widow','Widow of the Ferry','she changes the water',42,[
  { kind:'tide', flipTide:1, wet:2, dmg:5, label:'Turn the tide' },
  { kind:'attack', dmg:9, label:'Cold hands' },
  { kind:'tide', flipTide:1, dmg:7, label:'Reverse current' },
  { kind:'attack', dmg:6, hits:2, wet:1, label:'Weeping rain' },
],'widow'));
defineEnemy(E('paper_crane','Paper Crane','folded from debts',30,[
  { kind:'attack', dmg:3, hits:3, label:'Paper cuts' },
  { kind:'attack', dmg:4, hits:4, label:'Flurry' },
  { kind:'block', selfBlock:9, label:'Fold away' },
  { kind:'attack', dmg:12, label:'Beak dive' },
],'crane'));
defineEnemy(E('tax_collector','Tax Collector','elite — pays in curses',78,[
  { kind:'curse', junk:'debt_notice', dmg:6, label:'Assess debt' },
  { kind:'attack', dmg:12, label:'Seize goods' },
  { kind:'curse', junk:'debt_notice', selfBlock:10, label:'Audit shield' },
  { kind:'attack', dmg:8, hits:2, label:'Compound interest' },
],'taxman'));
defineEnemy(E('undertaker','Undertaker of Boats','he measures every hull',166,[
  { kind:'attack', dmg:13, label:'Oar of office' },
  { kind:'curse', junk:'waterlogged_ledger', dmg:7, label:'Manifest of dead' },
  { kind:'attack', dmg:8, hits:2, label:'Two tolls' },
  { kind:'block', selfBlock:16, strengthSelf:1, label:'Sound the depth' },
  { kind:'attack', dmg:18, label:'Final crossing' },
],'undertaker'));

export const NORMAL_ENEMY_IDS = ['eel_clerk','lantern_thief','mimic_crate','auctioneer','dock_brute','widow','paper_crane'];
// Encounter tables by depth: early fights are single, later fights pair up.
export function encounterForFloor(rng, floor, kind) {
  if (kind === 'boss') return ['undertaker'];
  if (kind === 'elite') return ['tax_collector'];
  if (floor <= 1) return [rng.pick(['eel_clerk','lantern_thief','paper_crane'])];
  if (floor <= 3) return rng.chance(0.45) ? rng.sample(NORMAL_ENEMY_IDS, 2) : [rng.pick(NORMAL_ENEMY_IDS)];
  return rng.chance(0.75) ? rng.sample(NORMAL_ENEMY_IDS, 2) : [rng.pick(['dock_brute','mimic_crate','widow'])];
}
export function intentSummary(intent, strength = 0, rusted = 0, playerWet = 0) {
  const parts = [];
  if (intent.dmg) {
    let perHit = Math.max(0, intent.dmg + strength - (rusted > 0 ? 2 : 0));
    if (perHit > 0 && playerWet > 0) perHit += 2; // Wet on you: +2 per hit taken
    parts.push(`⚔ ${perHit}${intent.hits > 1 ? '×' + intent.hits : ''}`);
  }
  if (intent.selfBlock) parts.push(`🛡 ${intent.selfBlock}`);
  if (intent.junk) parts.push('🗑 junk');
  if (intent.stealEnergy) parts.push(`🔦 −${intent.stealEnergy} energy`);
  if (intent.discardRandom) parts.push(`✋ discard ${intent.discardRandom}`);
  if (intent.flipTide) parts.push('🌊 flips tide');
  if (intent.wet) parts.push(`💧 Wet ${intent.wet}`);
  if (intent.strengthSelf) parts.push(`💪 +${intent.strengthSelf}`);
  return parts.join('  ') || intent.label;
}
