// Card pool. THE HOOK: every card has a HIGH TIDE face and a LOW TIDE face; only the
// face matching the current tide fires. Weight (0-3 crates) feeds Drop as Ballast:
// dumping a heavy card steadies the ferry. Three archetypes share the pool:
//   current = tide control + draw,  anchor = block + retain,  cargo = weight + exhaust.
// fx keys: dmg/hits (per hit), aoe, block, draw, energy, heal, strength (rest of fight),
// wet/rusted/marked (enemy stacks), anchored (you), exhaust (this card), retainAll,
// discardDraw N (discard rest of hand, draw that many + N), gold. `up` overrides fx numbers when upgraded.
const C = (id, name, role, arch, cost, weight, high, low, up, art) =>
  ({ id, name, role, arch, cost, weight, high, low, up: up || {}, art: art || 'crate' });
const F = (text, fx) => ({ text, fx });

export const CARD_DEFINITIONS = {};
function defineCard(card) { CARD_DEFINITIONS[card.id] = card; }

// ---- starter deck (10) ----
defineCard(C('oar_strike','Oar Strike','attack','starter',1,1, F('Deal 7 damage.',{dmg:7}), F('Deal 5. Gain 3 Block.',{dmg:5,block:3}), {high:{dmg:10},low:{dmg:7,block:5}},'oar'));
defineCard(C('bilge_guard','Bilge Guard','skill','starter',1,1, F('Gain 5 Block. Draw 1.',{block:5,draw:1}), F('Gain 8 Block.',{block:8}), {high:{block:7,draw:1},low:{block:11}},'barrel'));
defineCard(C('drop_anchor','Drop Anchor','skill','anchor',1,3, F('Gain 6 Block. Anchored.',{block:6,anchored:1}), F('Gain 9 Block. Anchored.',{block:9,anchored:1}), {high:{block:9,anchored:1},low:{block:13,anchored:1}},'anchor'));
defineCard(C('read_current','Read the Current','skill','current',0,0, F('Draw 2 cards.',{draw:2}), F('Draw 1. Gain 1 Energy.',{draw:1,energy:1}), {high:{draw:3},low:{draw:2,energy:1}},'compass'));

// ---- current archetype: tide / draw / energy (11) ----
defineCard(C('slackwater_dash','Slackwater Dash','attack','current',1,0, F('Deal 8. Draw 1.',{dmg:8,draw:1}), F('Deal 11. Block 3.',{dmg:11,block:3}), {high:{dmg:10,draw:1},low:{dmg:13,block:4}},'wave'));
defineCard(C('undertow','Undertow','attack','current',2,1, F('Deal 14. Apply 3 Wet.',{dmg:14,wet:3}), F('Deal 9 to ALL.',{aoe:9}), {high:{dmg:17,wet:4},low:{aoe:11}},'wave'));
defineCard(C('moonpull','Moonpull','skill','current',1,0, F('Discard hand, draw that +1.',{discardDraw:1}), F('Gain 2 Energy. Draw 1.',{energy:2,draw:1}), {high:{discardDraw:2},low:{energy:3,draw:1}},'moon'));
defineCard(C('rip_current','Rip Current','attack','current',1,0, F('Deal 5 twice.',{dmg:5,hits:2}), F('Deal 4 thrice.',{dmg:4,hits:3}), {high:{dmg:7,hits:2},low:{dmg:5,hits:3}},'wave'));
defineCard(C('tide_chart','Tide Chart','power','current',1,0, F('Draw 1. Then 1 each turn.',{power:'chart',draw:1}), F('Draw 1. Then 1 each turn.',{power:'chart',draw:1}), {high:{power:'chart',draw:2},low:{power:'chart',draw:2}},'chart'));
defineCard(C('floodgate','Floodgate','attack','current',2,2, F('Deal 12 to ALL.',{aoe:12}), F('Deal 18 damage.',{dmg:18}), {high:{aoe:15},low:{dmg:23}},'gate'));
defineCard(C('skim_stones','Skim Stones','attack','current',0,0, F('Deal 4. Draw 1.',{dmg:4,draw:1}), F('Deal 6. Block 2.',{dmg:6,block:2}), {high:{dmg:5,draw:1},low:{dmg:8,block:3}},'stone'));
defineCard(C('backwash','Backwash','skill','current',1,1, F('Gain 9 Block. Draw 1.',{block:9,draw:1}), F('Apply 4 Wet. Block 5.',{wet:4,block:5}), {high:{block:11,draw:1},low:{wet:5,block:6}},'bucket'));
defineCard(C('spring_tide','Spring Tide','power','current',1,1, F('Draw 1. +1 Energy each turn.',{power:'spring',draw:1}), F('Draw 1. +1 Energy each turn.',{power:'spring',draw:1}), {high:{power:'spring',draw:2},low:{power:'spring',draw:2}},'moon'));
defineCard(C('whirlpool','Whirlpool','attack','current',2,1, F('Deal 9 to ALL. Wet 1. Block 3.',{aoe:9,wet:1,block:3}), F('Deal 14. Draw 2.',{dmg:14,draw:2}), {high:{aoe:11,wet:1,block:4},low:{dmg:15,draw:2}},'wave'));
defineCard(C('ebb_blade','Ebb Blade','attack','current',1,1, F('Deal 6. +1 Energy.',{dmg:6,energy:1}), F('Deal 15. Block 4.',{dmg:15,block:4}), {high:{dmg:7,energy:1},low:{dmg:19,block:5}},'blade'));

// ---- anchor archetype: block / retain / punish (11) ----
defineCard(C('iron_hull','Iron Hull','skill','anchor',1,2, F('Gain 8 Block.',{block:8}), F('Gain 10 Block.',{block:10}), {high:{block:11},low:{block:13}},'hull'));
defineCard(C('chain_shot','Chain Shot','attack','anchor',1,2, F('Deal 6. Gain 4 Block.',{dmg:6,block:4}), F('Deal 9. Rusted 2.',{dmg:9,rusted:2}), {high:{dmg:8,block:6},low:{dmg:12,rusted:2}},'chain'));
defineCard(C('hold_fast','Hold Fast','power','anchor',1,2, F('Block never fades.',{power:'holdfast'}), F('Block never fades.',{power:'holdfast'}), {high:{power:'holdfast',block:5},low:{power:'holdfast',block:5}},'anchor'));
defineCard(C('barnacle_wall','Barnacle Wall','skill','anchor',2,3, F('Gain 13 Block.',{block:13}), F('Gain 15 Block.',{block:15}), {high:{block:16},low:{block:20}},'shell'));
defineCard(C('ramming_speed','Ramming Speed','attack','anchor',2,3, F('Deal 8 + your Block/2.',{dmg:8,blockDmg:0.5}), F('Deal 14 damage.',{dmg:14}), {high:{dmg:11,blockDmg:0.5},low:{dmg:19}},'ram'));
defineCard(C('tar_and_rope','Tar & Rope','skill','anchor',1,1, F('Rusted 3. Block 4.',{rusted:3,block:4}), F('Rusted 2. Draw 1.',{rusted:2,draw:1}), {high:{rusted:4,block:6},low:{rusted:3,draw:1}},'rope'));
defineCard(C('keel_guard','Keel Guard','skill','anchor',0,2, F('Gain 4 Block.',{block:4}), F('Gain 5 Block.',{block:5}), {high:{block:6},low:{block:8}},'hull'));
defineCard(C('counterweight','Counterweight','attack','anchor',1,3, F('Deal 10 damage.',{dmg:10}), F('Deal 7. Block 4. Anchored.',{dmg:7,anchored:1,block:4}), {high:{dmg:14},low:{dmg:10,anchored:1,block:6}},'weight'));
defineCard(C('dry_dock','Dry Dock','skill','anchor',1,1, F('Heal 4. Block 5.',{heal:4,block:5}), F('Heal 7 HP.',{heal:7}), {high:{heal:6,block:7},low:{heal:10}},'hammer'));
defineCard(C('mooring_lines','Mooring Lines','skill','anchor',1,1, F('Retain hand. Block 5.',{retainAll:1,block:5}), F('Retain hand. Draw 1.',{retainAll:1,draw:1}), {high:{retainAll:1,block:8},low:{retainAll:1,draw:2}},'rope'));
defineCard(C('broadside','Broadside','attack','anchor',2,2, F('Deal 9 to ALL.',{aoe:9}), F('Deal 13. Block 6.',{dmg:13,block:6}), {high:{aoe:12},low:{dmg:17,block:8}},'cannon'));

// ---- cargo archetype: weight / exhaust / payoff (10) ----
defineCard(C('heavy_crate','Heavy Crate','attack','cargo',1,3, F('Deal 10. Exhaust.',{dmg:10,exhaust:1}), F('Deal 8. Draw 1. Exhaust.',{dmg:8,exhaust:1,draw:1}), {high:{dmg:14,exhaust:1},low:{dmg:11,exhaust:1,draw:1}},'crate'));
defineCard(C('jettison','Jettison','skill','cargo',0,1, F('Exhaust a card. Draw 2.',{exhaustRandom:1,draw:2}), F('Gain 1 Energy. Draw 1.',{energy:1,draw:1}), {high:{exhaustRandom:1,draw:3},low:{energy:1,draw:2}},'crate'));
defineCard(C('smuggler_cache','Smuggler Cache','skill','cargo',1,2, F('Gain 25 gold. Exhaust.',{gold:25,exhaust:1}), F('Draw 2, +1⚡. Exhaust.',{draw:2,exhaust:1,energy:1}), {high:{gold:40,exhaust:1},low:{draw:3,exhaust:1,energy:1}},'chest'));
defineCard(C('powder_keg','Powder Keg','attack','cargo',2,3, F('Deal 13 to ALL. Exhaust.',{aoe:13,exhaust:1}), F('Deal 19. Exhaust.',{dmg:19,exhaust:1}), {high:{aoe:18,exhaust:1},low:{dmg:26,exhaust:1}},'keg'));
defineCard(C('manifest','Manifest','power','cargo',1,1, F('Exhaust: +2 Strength.',{power:'manifest'}), F('Exhaust: +2 Strength.',{power:'manifest'}), {high:{power:'manifest',draw:1},low:{power:'manifest',draw:1}},'chart'));
defineCard(C('lead_ballast','Lead Ballast','skill','cargo',1,3, F('Block 9. Anchored.',{block:9,anchored:1}), F('Block 6. Draw 1.',{block:6,draw:1}), {high:{block:13,anchored:1},low:{block:9,draw:1}},'weight'));
defineCard(C('fire_sale','Fire Sale','attack','cargo',1,1, F('Deal 6. Exhaust junk.',{dmg:6,exhaustJunk:1}), F('Deal 6 per junk.',{dmgPerJunk:6}), {high:{dmg:9,exhaustJunk:1},low:{dmgPerJunk:9}},'flame'));
defineCard(C('overloaded','Overloaded','attack','cargo',2,3, F('Deal 9 + 3 per Weight in hand.',{dmg:9,dmgPerWeight:3}), F('Deal 15 damage.',{dmg:15}), {high:{dmg:12,dmgPerWeight:3},low:{dmg:20}},'crate'));
defineCard(C('salvage','Salvage','skill','cargo',1,0, F('Return exhaust. Draw 1.',{salvage:1,draw:1}), F('Heal 5. Draw 1.',{heal:5,draw:1}), {high:{salvage:1,draw:2},low:{heal:8,draw:1}},'hook'));
defineCard(C('marked_cargo','Marked Cargo','skill','cargo',0,1, F('Marked: next hit +8.',{marked:8}), F('Marked +5. Draw 1.',{marked:5,draw:1}), {high:{marked:12},low:{marked:8,draw:1}},'tag'));

// ---- junk / curse (3): clog the hand, but they have Weight — ballast food ----
defineCard(C('soggy_invoice','Soggy Invoice','curse','junk',1,1, F('Unplayable. Soggy.',{unplayable:1}), F('Unplayable. Soggy.',{unplayable:1}), {},'paper'));
defineCard(C('waterlogged_ledger','Waterlogged Ledger','curse','junk',1,2, F('Unplayable. Heavy.',{unplayable:1}), F('Unplayable. Heavy.',{unplayable:1}), {},'book'));
defineCard(C('debt_notice','Debt Notice','curse','junk',1,1, F('Unplayable. Owed.',{unplayable:1}), F('Unplayable. Owed.',{unplayable:1}), {},'paper'));

export const STARTER_DECK_IDS = ['oar_strike','oar_strike','oar_strike','oar_strike','bilge_guard','bilge_guard','bilge_guard','bilge_guard','drop_anchor','read_current'];
export const REWARD_POOL_IDS = Object.values(CARD_DEFINITIONS).filter(c => c.arch !== 'starter' && c.arch !== 'junk').map(c => c.id);
export const JUNK_CARD_IDS = ['soggy_invoice','waterlogged_ledger','debt_notice'];

let nextCardUid = 1;
export function makeCardInstance(cardId, upgraded = false) {
  return { uid: nextCardUid++, id: cardId, upgraded: !!upgraded };
}
export function cardDefinition(instance) { return CARD_DEFINITIONS[instance.id]; }
export function cardCost(instance) {
  const def = cardDefinition(instance);
  return instance.upgraded && def.up.cost !== undefined ? def.up.cost : def.cost;
}
export function cardDisplayName(instance) { return cardDefinition(instance).name + (instance.upgraded ? '+' : ''); }
// The fx that actually fires for a tide, with upgrade numbers merged in.
export function cardFace(instance, tide) {
  const def = cardDefinition(instance);
  const face = def[tide];
  const fx = { ...face.fx };
  if (instance.upgraded && def.up[tide]) Object.assign(fx, def.up[tide]);
  let text = face.text;
  if (instance.upgraded && def.up[tide]) text = describeFx(fx);
  return { text, fx };
}
export function describeFx(fx) {
  const parts = [];
  if (fx.unplayable) return 'Unplayable.';
  if (fx.dmg) parts.push(`Deal ${fx.dmg}${fx.hits > 1 ? ' x' + fx.hits : ''}.`);
  if (fx.aoe) parts.push(`Deal ${fx.aoe} to ALL.`);
  if (fx.dmgPerJunk) parts.push(`Deal ${fx.dmgPerJunk} per junk in hand.`);
  if (fx.dmgPerWeight) parts.push(`+${fx.dmgPerWeight} per Weight in hand.`);
  if (fx.blockDmg) parts.push('Plus half your Block.');
  if (fx.block) parts.push(`Gain ${fx.block} Block.`);
  if (fx.discardDraw) parts.push(`Discard hand, draw that +${fx.discardDraw}.`);
  if (fx.draw) parts.push(`Draw ${fx.draw}.`);
  if (fx.energy) parts.push(`Gain ${fx.energy} Energy.`);
  if (fx.heal) parts.push(`Heal ${fx.heal} HP.`);
  if (fx.wet) parts.push(`Apply ${fx.wet} Wet.`);
  if (fx.rusted) parts.push(`Apply ${fx.rusted} Rusted.`);
  if (fx.marked) parts.push(`Marked: next hit +${fx.marked}.`);
  if (fx.anchored) parts.push('Anchored.');
  if (fx.retainAll) parts.push('Retain hand.');
  if (fx.gold) parts.push(`Gain ${fx.gold} gold.`);
  if (fx.exhaustRandom) parts.push('Exhaust a random card.');
  if (fx.exhaustJunk) parts.push('Exhaust all junk.');
  if (fx.salvage) parts.push('Return an exhausted card.');
  if (fx.power === 'chart') parts.push('Draw 1 each turn.');
  if (fx.power === 'spring') parts.push('+1 Energy each turn.');
  if (fx.power === 'holdfast') parts.push('Block never fades.');
  if (fx.power === 'manifest') parts.push('Exhausting grants +2 Strength.');
  if (fx.exhaust) parts.push('Exhaust.');
  return parts.join(' ');
}
