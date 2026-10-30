import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Server, type Client as ServerClient } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client, type Room } from "@colyseus/sdk";
import { PhantomRoom } from "../server/room";
import { initPhysics } from "../shared/physics";
import { EMPTY_INPUT, type Snapshot } from "../shared/types";
await initPhysics();
const snapshots = new Map<Room, Snapshot>();
function observe(room: Room) {
  room.reconnection.enabled = false;
  room.onMessage("snapshot", (s: Snapshot) => snapshots.set(room, s));
  room.onMessage("event", () => {});
  room.onMessage("pong", () => {});
  return room;
}
async function until(fn: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw Error("Timed out waiting for network state");
    await new Promise((r) => setTimeout(r, 30));
  }
}
class TestRoom extends PhantomRoom {
  onCreate() {
    super.onCreate();
    this.game.headStart = 0.4;
    this.game.duration = 1.2;
  }
}
test("real WebSockets: two clients, lobby, roles, movement, timer results, rematch, reconnect and host departure", async () => {
  const transport = new WebSocketTransport({ server: createServer() });
  transport.simulateLatency(60);
  const server = new Server({
    transport,
    greet: false,
  });
  server.define("test", TestRoom);
  await server.listen(2569, "127.0.0.1");
  let a: Room | undefined, b: Room | undefined;
  try {
    const client = new Client("ws://127.0.0.1:2569");
    a = observe(await client.create("test", { name: "Alpha" }));
    b = observe(await client.joinById(a.roomId, { name: "Bravo" }));
    await until(() => snapshots.get(a!)?.players.length === 2);
    a.send("ready");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(
      snapshots.get(a)!.players.find((p) => p.id === a!.sessionId)!.ready,
      false,
    );
    for (const r of [a, b]) {
      r.send("onboard");
      r.send("ready");
    }
    await until(
      () => snapshots.get(a!)?.players.every((p) => p.ready) ?? false,
    );
    b.send("start");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(snapshots.get(a)!.phase, "lobby");
    a.send("start");
    await until(() => snapshots.get(a!)?.phase === "loading");
    a.send("loaded");
    b.send("loaded");
    await until(() => snapshots.get(a!)?.phase === "hiding");
    assert.equal(
      snapshots.get(a)!.players.filter((p) => p.role === "seeker").length,
      1,
    );
    let seq = 0;
    const input = setInterval(() => {
      if ((seq + 1) % 5 === 0) {
        seq++;
        return;
      }
      a!.send("input", { ...EMPTY_INPUT, seq: ++seq, x: 0.5 });
    }, 34);
    await until(() => snapshots.get(a!)?.phase === "results");
    clearInterval(input);
    assert.equal(snapshots.get(a)!.winner, "ghost");
    await until(() => snapshots.get(b!)?.phase === "results");
    assert.equal(snapshots.get(b)!.winner, "ghost");
    assert.ok(
      snapshots.get(a)!.players.find((p) => p.id === a!.sessionId)!.ack > 0,
    );
    a.send("lobby");
    await until(() => snapshots.get(a!)?.phase === "lobby");
    const token = b.reconnectionToken;
    const oldId = b.sessionId;
    b.connection.close();
    await until(
      () =>
        snapshots
          .get(a!)
          ?.players.some((p) => p.id === oldId && !p.connected) ?? false,
    );
    b = observe(await client.reconnect(token));
    assert.equal(b.sessionId, oldId);
    await until(
      () =>
        snapshots.get(b!)?.players.some((p) => p.id === oldId && p.connected) ??
        false,
    );
    await a.leave();
    a = undefined;
    await until(() => snapshots.get(b!)?.host === b!.sessionId);
    assert.equal(snapshots.get(b)!.players.length, 1);
  } finally {
    await a?.leave();
    await b?.leave();
    transport.simulateLatency(0);
    await server.gracefullyShutdown(false);
  }
});

test("real WebSockets: a missed capture gives feedback and the next single press captures immediately", async () => {
  let instance: PhantomRoom;
  class CaptureRoom extends PhantomRoom {
    onCreate() {
      super.onCreate();
      instance = this;
      this.game.headStart = 0.1;
    }
  }
  const server = new Server({
    transport: new WebSocketTransport({ server: createServer() }),
    greet: false,
  });
  server.define("capture", CaptureRoom);
  await server.listen(2570, "127.0.0.1");
  const rooms: Room[] = [];
  const results = new Map<Room, string[]>();
  try {
    const client = new Client("ws://127.0.0.1:2570");
    rooms.push(observe(await client.create("capture", { name: "Alpha" })));
    rooms.push(
      observe(await client.joinById(rooms[0].roomId, { name: "Bravo" })),
    );
    for (const r of rooms) {
      results.set(r, []);
      r.onMessage("capture-result", (result: string) =>
        results.get(r)!.push(result),
      );
      r.send("onboard");
      r.send("ready");
    }
    await until(
      () => snapshots.get(rooms[0])?.players.every((p) => p.ready) ?? false,
    );
    rooms[0].send("start");
    await until(() => snapshots.get(rooms[0])?.phase === "loading");
    for (const r of rooms) r.send("loaded");
    await until(() => snapshots.get(rooms[0])?.phase === "hunt");
    const game = instance!.game;
    const seeker = rooms.find(
      (r) => game.players.get(r.sessionId)!.role === "seeker",
    )!;
    const ghost = rooms.find((r) => r !== seeker)!;
    const place = (r: Room, x: number) => {
      const p = game.players.get(r.sessionId)!;
      Object.assign(p, { x, y: 0.9, z: 15 });
      game.bodies.get(p.id)!.body.setTranslation(p, true);
      game.physics.world.step();
    };
    place(seeker, 0);
    place(ghost, 10);
    seeker.send("capture");
    await until(() => results.get(seeker)!.length === 1);
    assert.equal(results.get(seeker)![0], "out-of-range");
    place(ghost, 1);
    seeker.send("capture");
    await until(() => results.get(seeker)!.length === 2);
    assert.equal(results.get(seeker)![1], "captured");
    await until(() =>
      rooms.every((r) => snapshots.get(r)?.phase === "results"),
    );
    assert.equal(game.players.get(ghost.sessionId)!.captured, true);
    assert.equal(game.players.get(seeker.sessionId)!.captures, 1);
    assert.equal(snapshots.get(ghost)!.winner, "seeker");
  } finally {
    for (const r of rooms) await r.leave();
    await server.gracefullyShutdown(false);
  }
});
