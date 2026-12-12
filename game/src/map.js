// The river map: a branching DAG of 9 floors. Every floor offers a real choice —
// the elite pays a relic, the safe channel pays nothing but skin.
export const MAP_FLOORS = 9;
const NODE_LABELS = {
  combat: 'Flooded stalls', elite: 'Tax barge (ELITE)', event: 'Strange lantern',
  shop: 'Night market', rest: 'Dry dock', boss: 'The Undertaker',
};
export function nodeLabel(type) { return NODE_LABELS[type]; }

export function generateRiverMap(rng) {
  const floors = [];
  for (let floor = 0; floor < MAP_FLOORS; floor++) {
    let types;
    if (floor === 0) types = ['combat', 'combat'];
    else if (floor === MAP_FLOORS - 1) types = ['boss'];
    else if (floor === MAP_FLOORS - 2) types = ['rest', 'shop'];
    else if (floor === 4) types = ['elite', 'combat', 'event'];
    else {
      const pool = ['combat', 'combat', 'event', 'shop', 'rest', 'elite'];
      types = rng.sample(pool, 3);
      if (!types.includes('combat')) types[0] = 'combat';
    }
    floors.push(types.map((type, col) => ({
      id: `f${floor}c${col}`, floor, col, type, next: [], visited: false,
    })));
  }
  for (let floor = 0; floor < MAP_FLOORS - 1; floor++) {
    const here = floors[floor], below = floors[floor + 1];
    for (const node of here) {
      // connect to the nearest one or two nodes on the next floor
      const sorted = below.slice().sort((a, b) =>
        Math.abs(a.col / Math.max(1, below.length - 1) - node.col / Math.max(1, here.length - 1)) -
        Math.abs(b.col / Math.max(1, below.length - 1) - node.col / Math.max(1, here.length - 1)));
      node.next.push(sorted[0].id);
      if (sorted[1] && rng.chance(0.55)) node.next.push(sorted[1].id);
    }
    // guarantee every next-floor node is reachable from somewhere
    for (const target of below) {
      if (!here.some(n => n.next.includes(target.id))) {
        const nearest = here.slice().sort((a, b) => Math.abs(a.col - target.col) - Math.abs(b.col - target.col))[0];
        nearest.next.push(target.id);
      }
    }
  }
  const byId = {};
  for (const floor of floors) for (const node of floor) byId[node.id] = node;
  return { floors, byId };
}
export function reachableNodeIds(map, currentNodeId) {
  if (!currentNodeId) return map.floors[0].map(n => n.id);
  return map.byId[currentNodeId].next.slice();
}
