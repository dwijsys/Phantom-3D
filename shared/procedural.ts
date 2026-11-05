import type { Box } from "./world";

// Candidates are placed in open courtyards, clear of spawn points, zone centers,
// doorways and fixed obstacles. Their small footprint leaves routes on all sides.
const SITES: ReadonlyArray<readonly [number, number]> = [
  [-20, -6],
  [-20, 8],
  [19, 4],
  [16, -5],
  [-15, 24],
  [17, 32],
  [37, 16],
  [-38, -19],
  [-7, -39],
  [5, -39],
  [-36, -3],
  [-9, 36],
  [17, 20],
];
export function generatedCover(seed: number): Box[] {
  if (!seed) return [];
  let state = seed >>> 0;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  const sites = [...SITES];
  for (let i = sites.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [sites[i], sites[j]] = [sites[j], sites[i]];
  }
  return sites.slice(0, 6).map(([x, z]) => ({
    x,
    y: 0.75,
    z,
    w: 1.6,
    h: 1.5,
    d: 1.6,
    kind: "cover",
  }));
}
// A short gate changes a route while leaving ample open space around both ends.
export const GATE: Box = {
  x: -16,
  y: 1.3,
  z: 10,
  w: 3,
  h: 2.6,
  d: 0.35,
  kind: "gate",
};
