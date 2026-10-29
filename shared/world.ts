export type Vec = { x: number; y: number; z: number };
export type Box = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: string;
};
export const ZONES = [
  { name: "Central Square", x: 0, z: 0 },
  { name: "Residential", x: -28, z: -27 },
  { name: "Market Street", x: 26, z: -25 },
  { name: "Warehouse", x: 29, z: 25 },
  { name: "Garden", x: -28, z: 27 },
  { name: "Courtyards", x: -28, z: 0 },
  { name: "North Alleys", x: 0, z: -30 },
  { name: "South Arcade", x: 0, z: 30 },
];
export function zoneAt(x: number, z: number) {
  let best = 0,
    dist = Infinity;
  ZONES.forEach((p, i) => {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < dist) {
      best = i;
      dist = d;
    }
  });
  return best;
}
export const BUILDINGS = [
  { x: -29, z: -29, w: 14, d: 12, h: 8, style: 0 },
  { x: -12, z: -29, w: 10, d: 13, h: 11, style: 1 },
  { x: 13, z: -30, w: 12, d: 11, h: 7, style: 2 },
  { x: 31, z: -30, w: 13, d: 12, h: 10, style: 1 },
  { x: 31, z: -8, w: 13, d: 12, h: 8, style: 0 },
  { x: 29, z: 26, w: 18, d: 16, h: 9, style: 2 },
  { x: 5, z: 31, w: 12, d: 12, h: 10, style: 1 },
  { x: -28, z: 3, w: 13, d: 10, h: 7, style: 0 },
];
export const BOXES: Box[] = [];
function box(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  kind: string,
) {
  BOXES.push({ x, y, z, w, h, d, kind });
}
box(0, -0.3, 0, 96, 0.6, 96, "ground");
for (const b of BUILDINGS) {
  box(b.x - b.w / 2, b.h / 2, b.z, 0.6, b.h, b.d, "wall");
  box(b.x + b.w / 2, b.h / 2, b.z, 0.6, b.h, b.d, "wall");
  box(b.x, b.h / 2, b.z - b.d / 2, b.w, b.h, 0.6, "wall");
  const seg = (b.w - 3) / 2;
  box(b.x - (b.w / 2 + 1.5) / 2, b.h / 2, b.z + b.d / 2, seg, b.h, 0.6, "wall");
  box(b.x + (b.w / 2 + 1.5) / 2, b.h / 2, b.z + b.d / 2, seg, b.h, 0.6, "wall");
  box(b.x, (b.h + 3) / 2, b.z + b.d / 2, 3, b.h - 3, 0.6, "wall");
  box(b.x, b.h + 0.2, b.z, b.w + 1, 0.4, b.d + 1, "roof");
  box(b.x - 3, 1, b.z, 2, 2, 2, "crate");
  box(b.x + 3, 0.7, b.z - 2, 1.4, 1.4, 1.4, "crate");
  box(b.x, 1.4, b.z - b.d / 2 + 1, 5, 2.8, 1, "detail");
  box(b.x - 1.5, 1.3, b.z + b.d / 2 - 1.1, 0.12, 2.6, 2.2, "detail");
}
for (const [x, z] of [
  [-8, -6],
  [-8, 7],
  [8, 6],
  [17, 14],
  [-18, 17],
  [-35, 18],
  [15, -17],
  [-13, -15],
  [37, 8],
  [-6, 21],
])
  box(x, 0.9, z, 2.2, 1.8, 2.2, "crate");
for (const [x, z] of [
  [-6, 12],
  [8, -9],
  [-20, 28],
  [-36, 30],
  [20, -17],
])
  box(x, 0.5, z, 3, 1, 0.9, "bench");
for (const [x, z] of [
  [-33, 35],
  [-20, 34],
  [-35, 23],
  [-17, 25],
  [-38, -12],
  [39, -18],
  [39, 38],
])
  box(x, 1.5, z, 0.7, 3, 0.7, "tree");
for (const z of [-15, -8]) box(20, 1.1, z, 4, 2.2, 2, "stall");
for (const x of [-48, 48]) box(x, 3, 0, 1, 6, 96, "boundary");
for (const z of [-48, 48]) box(0, 3, z, 96, 6, 1, "boundary");
export const SPAWNS = [
  { x: 0, y: 1, z: 10 },
  { x: -5, y: 1, z: 0 },
  { x: 5, y: 1, z: 0 },
  { x: 0, y: 1, z: -5 },
];

for (const [x, z] of [
  [24, 19],
  [23, 20],
  [-24, -22],
  [18, -12],
])
  box(x, 0.65, z, 1, 1.3, 1, "detail");
box(-30.25, 0.65, 39, 19.5, 1.3, 0.15, "detail");
