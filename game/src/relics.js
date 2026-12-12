// Relics: small rules that bend the tide economy. Every trigger is wired in combat.js.
const R = (id, name, text, art) => ({ id, name, text, art });
export const RELIC_DEFINITIONS = {};
function defineRelic(r) { RELIC_DEFINITIONS[r.id] = r; }
defineRelic(R('brass_compass','Brass Compass','Start each fight: draw 2 extra cards.','compass'));
defineRelic(R('storm_lantern','Storm Lantern','+1 Energy on the first turn of each fight.','lantern'));
defineRelic(R('iron_keel','Iron Keel','Start each fight with 10 Block.','hull'));
defineRelic(R('ballast_stone','Ballast Stone','Drop as Ballast grants +4 Block.','weight'));
defineRelic(R('tide_bell','Tide Bell','When the tide flips, gain 4 Block.','bell'));
defineRelic(R('salvage_hook','Salvage Hook','Exhausting a card draws 1 card.','hook'));
defineRelic(R('widow_veil','Widow’s Veil','Wet on you also grants 2 Block a turn.','veil'));
defineRelic(R('golden_manifest','Golden Manifest','Gain 12 extra gold after each fight.','chart'));
defineRelic(R('oar_of_office','Oar of Office','Your attacks deal +1 damage.','oar'));
defineRelic(R('unsinkable_cork','Unsinkable Cork','Once per run: survive lethal damage at 1 HP.','cork'));
export const RELIC_IDS = Object.keys(RELIC_DEFINITIONS);
