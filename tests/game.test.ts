import test from "node:test";
import assert from "node:assert/strict";
import { initPhysics, Physics, RAPIER } from "../shared/physics";
import { Game } from "../server/game";
import { EMPTY_INPUT } from "../shared/types";
await initPhysics();
function game() {
  const g = new Game("ABCDEF");
  g.add("a", "Alpha");
  g.add("b", "Bravo");
  g.onboard("a");
  g.onboard("b");
  g.ready("a");
  g.ready("b");
  return g;
}
function start(g: Game) {
  assert.equal(g.start("a"), true);
  g.loaded("a");
  g.loaded("b");
}
function move(g: Game, id: string, x: number, z: number) {
  const p = g.players.get(id)!;
  Object.assign(p, { x, y: 0.9, z });
  g.bodies.get(id)!.body.setTranslation({ x, y: 0.9, z }, true);
  g.physics.world.step();
}
test("physics: grounding, acceleration, jump, stamina, crouch, wall sliding", () => {
  const w = new Physics(),
    b = w.create({ x: 0, y: 2, z: 15 });
  for (let i = 0; i < 60; i++) {
    w.move(b, EMPTY_INPUT);
    w.world.step();
  }
  assert.ok(b.grounded);
  assert.ok(b.body.translation().y > 0.8 && b.body.translation().y < 1);
  const y = b.body.translation().y;
  w.move(b, { ...EMPTY_INPUT, jump: true });
  assert.ok(b.body.translation().y > y);
  for (let i = 0; i < 120; i++) {
    w.move(b, { ...EMPTY_INPUT, x: 1, sprint: true });
    w.world.step();
  }
  assert.ok(b.stamina < 100);
  w.move(b, { ...EMPTY_INPUT, crouch: true });
  assert.equal(b.crouching, true);
  for (let i = 0; i < 600; i++) {
    w.move(b, { ...EMPTY_INPUT, x: 1, z: 0.3 });
    w.world.step();
  }
  assert.ok(b.body.translation().x < 47.3);
  w.dispose();
});
test("lobby: tutorial gate, host permissions, player limit, loading synchronization", () => {
  const g = game();
  g.add("c", "Charlie");
  g.ready("c");
  assert.equal(g.players.get("c")!.ready, false);
  assert.equal(g.start("b"), false);
  assert.equal(g.start("a"), false);
  g.onboard("c");
  g.ready("c");
  g.add("d", "Delta");
  assert.throws(() => g.add("e", "Echo"));
  g.onboard("d");
  g.ready("d");
  assert.equal(g.start("a"), true);
  g.loaded("a");
  assert.equal(g.phase, "loading");
  g.loaded("b");
  g.loaded("c");
  g.loaded("d");
  assert.equal(g.phase, "hiding");
  assert.equal(
    [...g.players.values()].filter((p) => p.role === "seeker").length,
    1,
  );
  g.dispose();
});
test("match: head start restricts seeker, hides positions, releases hunt, timer win and rematch", () => {
  const g = game();
  start(g);
  const s = [...g.players.values()].find((p) => p.role === "seeker")!;
  const initial = s.x;
  g.input(s.id, { ...EMPTY_INPUT, seq: 1, x: 1 });
  g.step();
  assert.equal(s.x, initial);
  assert.equal(
    g.snapshot(s.id).players.find((p) => p.role === "ghost")!.x,
    999,
  );
  g.elapsed = 31;
  g.step();
  assert.equal(g.phase, "hunt");
  g.input(s.id, { ...EMPTY_INPUT, seq: 2, x: 1 });
  g.step();
  assert.ok(s.x > initial);
  g.elapsed = 721;
  g.step();
  assert.equal(g.phase, "results");
  assert.equal(g.winner, "ghost");
  g.lobby(g.host);
  assert.equal(g.phase, "lobby");
  assert.ok([...g.players.values()].every((p) => !p.ready));
  g.dispose();
});
test("capture: phase, distance, line of sight, cooldown, single capture and seeker win", () => {
  const g = game();
  start(g);
  const s = [...g.players.values()].find((p) => p.role === "seeker")!,
    h = [...g.players.values()].find((p) => p.role === "ghost")!;
  assert.equal(g.capture(s.id), "hiding");
  g.phase = "hunt";
  move(g, s.id, 0, 15);
  move(g, h.id, 10, 15);
  assert.equal(g.capture(s.id), "out-of-range");
  // A miss must not block the next press after reaching the Ghost.
  move(g, h.id, 1, 15);
  assert.equal(g.capture(h.id), "seeker-only");
  assert.equal(g.capture(s.id), "captured");
  assert.equal(g.winner, "seeker");
  assert.equal(g.capture(s.id), "unavailable");
  assert.equal(s.captures, 1);
  g.dispose();
});
test("line of sight cannot capture through a building wall", () => {
  const g = game();
  start(g);
  g.phase = "hunt";
  const s = [...g.players.values()].find((p) => p.role === "seeker")!,
    h = [...g.players.values()].find((p) => p.role === "ghost")!;
  move(g, s.id, -36.8, -29);
  move(g, h.id, -35.2, -29);
  assert.equal(g.capture(s.id), "blocked");
  g.dispose();
});
test("capture: one press catches only the nearest Ghost, with cooldown only after success", () => {
  const g = game();
  g.add("c", "Charlie");
  g.onboard("c");
  g.ready("c");
  start(g);
  g.loaded("c");
  g.phase = "hunt";
  const s = [...g.players.values()].find((p) => p.role === "seeker")!;
  const [near, far] = [...g.players.values()].filter((p) => p.role === "ghost");
  move(g, s.id, 0, 15);
  move(g, near.id, 1, 15);
  move(g, far.id, 2, 15);
  s.connected = false;
  assert.equal(g.capture(s.id), "unavailable");
  s.connected = true;
  assert.equal(g.capture(s.id), "captured");
  assert.equal(near.captured, true);
  assert.equal(far.captured, false);
  assert.equal(g.capture(s.id), "cooldown");
  g.elapsed += 0.66;
  assert.equal(g.capture(s.id), "captured");
  assert.equal(g.winner, "seeker");
  g.dispose();
});
test("abilities: cooldown, charges, pulse range, missions and zone exposure", () => {
  const g = game();
  start(g);
  g.phase = "hunt";
  const s = [...g.players.values()].find((p) => p.role === "seeker")!,
    h = [...g.players.values()].find((p) => p.role === "ghost")!;
  move(g, s.id, 0, 15);
  move(g, h.id, 5, 15);
  h.mission = {
    type: "False Trail",
    title: "False Trail",
    zone: 0,
    goal: 1,
    progress: 0,
    done: false,
  };
  assert.equal(g.ability(h.id), true);
  assert.equal(h.charges, 2);
  assert.equal(h.mission.done, true);
  assert.equal(g.ability(h.id), false);
  assert.equal(g.ability(s.id), true);
  assert.ok(g.signals.some((p) => p.kind === "pulse"));
  g.zone = 0;
  g.zoneStage = "exposed";
  g.zoneTime = 10;
  move(g, h.id, 0, 0);
  g.step();
  assert.ok(h.revealed > 0);
  assert.equal(h.captured, false);
  g.dispose();
});
test("security: rejects nonfinite input, position injection, excessive speed and queue floods", () => {
  const g = game();
  start(g);
  g.phase = "hunt";
  g.input("a", { ...EMPTY_INPUT, seq: 1, x: Infinity });
  assert.equal(g.queues.get("a")!.length, 0);
  g.input("a", { ...EMPTY_INPUT, seq: 1, x: 2 });
  assert.equal(g.queues.get("a")!.length, 0);
  for (let i = 1; i < 200; i++)
    g.input("a", { ...EMPTY_INPUT, seq: i, x: 1, position: { x: 1000 } });
  assert.equal(g.queues.get("a")!.length, 8);
  const x = g.players.get("a")!.x;
  g.step();
  assert.ok(Math.abs(g.players.get("a")!.x - x) < 0.25);
  g.dispose();
});
test("disconnect host transfer, missing role win and loading timeout", () => {
  const g = game();
  g.remove("a");
  assert.equal(g.host, "b");
  g.add("c", "Charlie");
  g.onboard("c");
  g.ready("c");
  assert.equal(g.start("b"), true);
  g.phaseTime = 26;
  g.step();
  assert.equal(g.phase, "lobby");
  g.dispose();
});
test("map: every named zone and all eight building interiors connect to the plaza", async () => {
  const { BOXES, ZONES, BUILDINGS } = await import("../shared/world");
  const blocked = (x: number, z: number) =>
    BOXES.some(
      (b) =>
        b.kind !== "ground" &&
        b.y - b.h / 2 < 1.7 &&
        b.y + b.h / 2 > 0.1 &&
        Math.abs(x - b.x) < b.w / 2 + 0.36 &&
        Math.abs(z - b.z) < b.d / 2 + 0.36,
    );
  const key = (x: number, z: number) => `${x},${z}`,
    seen = new Set<string>(),
    q: [[number, number]] | [number, number][] = [[0, 10]];
  seen.add(key(0, 10));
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
        k = key(a, b);
      if (Math.abs(a) > 46 || Math.abs(b) > 46 || seen.has(k) || blocked(a, b))
        continue;
      seen.add(k);
      q.push([a, b]);
    }
  }
  for (const p of [...ZONES, ...BUILDINGS])
    assert.ok(
      seen.has(key(p.x, p.z)),
      `unreachable: ${"name" in p ? p.name : `interior ${p.x},${p.z}`}`,
    );
  assert.ok(seen.size > 4000);
});
test("physics: crouch clearance prevents standing inside a low ceiling", () => {
  const w = new Physics(),
    b = w.create({ x: 0, y: 1, z: 15 });
  for (let i = 0; i < 40; i++) {
    w.move(b, EMPTY_INPUT);
    w.world.step();
  }
  w.move(b, { ...EMPTY_INPUT, crouch: true });
  w.world.step();
  assert.ok(b.crouching);
  for (let i = 0; i < 40; i++) {
    w.move(b, { ...EMPTY_INPUT, crouch: true });
    w.world.step();
  }
  w.move(b, EMPTY_INPUT);
  assert.equal(b.crouching, false, "can stand in open space");
  w.move(b, { ...EMPTY_INPUT, crouch: true });
  w.world.createCollider(
    RAPIER.ColliderDesc.cuboid(2, 0.1, 2)
      .setTranslation(0, 1.5, 15)
      .setCollisionGroups(0x00010002),
  );
  w.world.step();
  w.move(b, EMPTY_INPUT);
  assert.equal(b.crouching, true, "cannot stand through ceiling");
  w.dispose();
});

test("four-player 12-minute simulation: warnings, exposure, final hunt and authoritative timeout", async () => {
  const g = game();
  g.add("c", "Charlie");
  g.add("d", "Delta");
  for (const id of ["c", "d"]) {
    g.onboard(id);
    g.ready(id);
  }
  assert.equal(g.start("a"), true);
  for (const id of ["a", "b", "c", "d"]) g.loaded(id);
  const phases = new Set<string>(),
    events = new Set<string>(),
    samples: number[] = [];
  const startTime = performance.now();
  for (let i = 0; i < 21610 && g.phase !== "results"; i++) {
    g.step();
    phases.add(g.phase);
    events.add(g.zoneStage);
    samples.push(g.lastTickMs);
  }
  assert.equal(g.phase, "results");
  assert.equal(g.winner, "ghost");
  assert.ok(g.elapsed >= 720 && g.elapsed < 720.1);
  for (const phase of ["hiding", "hunt", "final"]) assert.ok(phases.has(phase));
  assert.ok(events.has("warning"));
  assert.ok(events.has("exposed"));
  samples.sort((a, b) => a - b);
  const report = {
    players: 4,
    simulatedSeconds: g.elapsed,
    ticks: samples.length,
    totalWallMs: performance.now() - startTime,
    meanTickMs: samples.reduce((a, b) => a + b, 0) / samples.length,
    p95TickMs: samples[Math.floor(samples.length * 0.95)],
    maxTickMs: samples.at(-1),
  };
  const fs = await import("node:fs/promises");
  await fs.mkdir("artifacts", { recursive: true });
  await fs.writeFile(
    "artifacts/server-profile.json",
    JSON.stringify(report, null, 2),
  );
  g.dispose();
});
test("all mission types have server-validated completion paths and modest rewards", async () => {
  const { ZONES } = await import("../shared/world");
  for (const type of [
    "Silent Passage",
    "Safehouse",
    "False Trail",
    "District Runner",
    "Search Sweep",
    "Signal Investigation",
    "Intercept",
    "Clean Capture",
  ]) {
    const g = game();
    start(g);
    g.phase = "hunt";
    g.elapsed = 40;
    const ghost = [...g.players.values()].find((p) => p.role === "ghost")!,
      seeker = [...g.players.values()].find((p) => p.role === "seeker")!;
    const p = [
      "Silent Passage",
      "Safehouse",
      "False Trail",
      "District Runner",
    ].includes(type)
      ? ghost
      : seeker;
    p.mission = {
      type,
      title: type,
      zone: 4,
      progress: 0,
      goal: type === "Safehouse" ? 12 : type === "Search Sweep" ? 3 : 1,
      done: false,
    };
    move(g, seeker.id, 0, 15);
    move(g, ghost.id, -28, 27);
    if (type === "Silent Passage") g.step();
    if (type === "Safehouse") for (let i = 0; i < 362; i++) g.step();
    if (type === "False Trail") {
      move(g, seeker.id, -26, 27);
      g.ability(ghost.id);
    }
    if (type === "District Runner") {
      g.zone = 1;
      g.zoneStage = "warning";
      g.zoneTime = 30;
      g.step();
    }
    if (type === "Search Sweep")
      for (let i = 0; i < 3; i++) {
        const z = ZONES[p.mission.zone];
        move(g, p.id, z.x, z.z);
        g.step();
      }
    if (type === "Signal Investigation") {
      move(g, p.id, -28, 27);
      g.ability(p.id);
    }
    if (type === "Intercept" || type === "Clean Capture") {
      move(g, ghost.id, 1, 15);
      if (type === "Intercept") {
        g.zoneStage = "warning";
        g.zoneTime = 30;
      }
      g.capture(seeker.id);
    }
    assert.equal(p.mission.done, true, type);
    assert.equal(p.mission.progress, p.mission.goal, type);
    assert.ok(p.cooldown <= 32);
    g.dispose();
  }
});

test("reconciliation restores jump edge and buffering state before replaying unacknowledged input", () => {
  const w = new Physics(),
    b = w.create({ x: 0, y: 1, z: 15 });
  for (let i = 0; i < 40; i++) {
    w.move(b, EMPTY_INPUT);
    w.world.step();
  }
  const acknowledged = w.state(b),
    jump = { ...EMPTY_INPUT, seq: 1, jump: true, x: 0.2 };
  w.move(b, jump);
  const first = w.state(b);
  assert.ok(first.vy > 0);
  w.restore(b, acknowledged);
  w.move(b, jump);
  const replay = w.state(b);
  assert.ok(Math.abs(first.y - replay.y) < 0.001);
  assert.equal(first.vy, replay.vy);
  assert.equal(first.lastJump, replay.lastJump);
  w.dispose();
});
