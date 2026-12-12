// Deterministic seeded RNG (mulberry32). Every random choice in a run flows through
// one of these streams, so a seed fully reproduces a run — map, rewards, shuffles.
export function hashSeedString(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function makeSeededRng(seed) {
  let state = (typeof seed === 'string' ? hashSeedString(seed) : (seed >>> 0)) || 1;
  const nextFloat = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    nextFloat,
    nextInt: (maxExclusive) => Math.floor(nextFloat() * maxExclusive),
    rangeInt: (min, maxInclusive) => min + Math.floor(nextFloat() * (maxInclusive - min + 1)),
    pick: (list) => list[Math.floor(nextFloat() * list.length)],
    chance: (p) => nextFloat() < p,
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(nextFloat() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    },
    sample(list, count) { return this.shuffle(list).slice(0, count); },
  };
}
