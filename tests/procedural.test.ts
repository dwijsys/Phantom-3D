import test from "node:test";
import assert from "node:assert/strict";
import { BUILDINGS, BOXES, SPAWNS, ZONES } from "../shared/world";
import { generatedCover, GATE } from "../shared/procedural";
import { Physics, initPhysics } from "../shared/physics";
import { Game } from "../server/game";
await initPhysics();

test("seeded cover is reproducible, varied, and preserves routes with gate closed", () => {
  const layouts = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) {
    const cover = generatedCover(seed);
    assert.deepEqual(cover, generatedCover(seed));
    layouts.add(JSON.stringify(cover));
    for (const b of cover) {
      for (const other of BOXES.filter(
        (o) => !["ground", "roof"].includes(o.kind),
      )) {
        assert.ok(
          Math.abs(b.x - other.x) >= (b.w + other.w) / 2 ||
            Math.abs(b.z - other.z) >= (b.d + other.d) / 2,
          `overlap ${seed} ${b.x},${b.z} ${other.kind} ${other.x},${other.z}`,
        );
      }
    }
    const boxes = [...BOXES, ...cover, GATE];
    const blocked = (x: number, z: number) =>
      boxes.some(
        (b) =>
          b.kind !== "ground" &&
          b.y - b.h / 2 < 1.7 &&
          b.y + b.h / 2 > 0.1 &&
          Math.abs(x - b.x) < b.w / 2 + 0.36 &&
          Math.abs(z - b.z) < b.d / 2 + 0.36,
      );
    const seen = new Set<string>(["0,10"]),
      q: [number, number][] = [[0, 10]];
    for (let i = 0; i < q.length; i++) {
      const [x, z] = q[i];
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = x + dx,
          b = z + dz,
          k = `${a},${b}`;
        if (
          Math.abs(a) > 46 ||
          Math.abs(b) > 46 ||
          seen.has(k) ||
          blocked(a, b)
        )
          continue;
        seen.add(k);
        q.push([a, b]);
      }
    }
    for (const p of [...ZONES, ...BUILDINGS, ...SPAWNS])
      assert.ok(
        seen.has(`${p.x},${p.z}`),
        `seed ${seed}: inaccessible ${p.x},${p.z}`,
      );
  }
  assert.ok(layouts.size > 30);
});

test("gate collision follows state and matches generated physics", () => {
  const physics = new Physics(1234);
  const a = { x: GATE.x, y: 1, z: GATE.z - 2 },
    b = { x: GATE.x, y: 1, z: GATE.z + 2 };
  assert.equal(physics.visible(a, b), true);
  physics.setGate(true);
  physics.world.step();
  assert.equal(physics.visible(a, b), false);
  physics.setGate(false);
  physics.world.step();
  assert.equal(physics.visible(a, b), true);
  physics.dispose();
});

test("server warns, avoids closing on players, then synchronizes gate and seed", () => {
  const g = new Game("ABCDEF");
  for (const [id, name] of [
    ["a", "Alpha"],
    ["b", "Bravo"],
  ]) {
    g.add(id, name);
    g.onboard(id);
    g.ready(id);
  }
  assert.ok(g.start("a"));
  g.loaded("a");
  g.loaded("b");
  assert.ok(g.mapSeed > 0);
  assert.equal(g.snapshot("a").mapSeed, g.snapshot("b").mapSeed);
  g.elapsed = 50;
  g.step();
  assert.equal(g.snapshot("a").gateState, "warning");
  const p = g.players.get("a")!;
  Object.assign(p, { x: GATE.x, z: GATE.z });
  g.elapsed = 60;
  g.step();
  assert.equal(g.gateState, "open");
  Object.assign(p, { x: 0, z: 10 });
  g.bodies.get("a")!.body.setTranslation({ x: 0, y: 1, z: 10 }, true);
  g.step();
  assert.equal(g.gateState, "closed");
  assert.equal(g.snapshot("a").gateState, g.snapshot("b").gateState);
  g.elapsed = 80;
  g.step();
  assert.equal(g.gateState, "open");
  g.dispose();
});

test("mission locations depend reproducibly on the match seed", () => {
  const g = new Game("ABCDEF");
  const p = g.add("a", "Alpha");
  const choices = new Set<number>();
  for (let seed = 1; seed <= 20; seed++) {
    g.mapSeed = seed;
    g.assignMission(p);
    const first = p.mission!.zone;
    g.assignMission(p);
    assert.equal(p.mission!.zone, first);
    choices.add(first);
  }
  assert.equal(choices.size, 7);
  g.dispose();
});
