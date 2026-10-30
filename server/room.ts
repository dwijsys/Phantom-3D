import { Room, type Client } from "@colyseus/core";
import { randomInt } from "node:crypto";
import { Game } from "./game";
export class PhantomRoom extends Room {
  maxClients = 4;
  game!: Game;
  budgets = new Map<string, { at: number; n: number }>();
  onCreate() {
    void this.setPrivate(true);
    this.roomId = Array.from(
      { length: 6 },
      () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[randomInt(31)],
    ).join("");
    this.game = new Game(
      this.roomId,
      Math.max(1, Math.min(2, Number(process.env.SEEKERS) || 1)),
    );
    const message = (name: string, fn: (c: Client, d: any) => void) =>
      this.onMessage(name, (c, d) => {
        const b = this.budgets.get(c.sessionId) ?? { at: Date.now(), n: 0 };
        if (Date.now() - b.at > 1000) {
          b.at = Date.now();
          b.n = 0;
        }
        this.budgets.set(c.sessionId, b);
        if (++b.n > 80) return;
        fn(c, d);
      });
    message("input", (c, d) => this.game.input(c.sessionId, d));
    message("onboard", (c) => this.game.onboard(c.sessionId));
    message("ready", (c) => this.game.ready(c.sessionId));
    message("start", (c) => {
      if (this.game.start(c.sessionId)) {
        void this.lock();
        this.broadcast("event", {
          text: "Roles assigned. Prepare to enter the district.",
          kind: "start",
        });
      } else
        c.send("event", {
          text: "Only the host can start, with 2–4 connected and ready players.",
          kind: "notice",
        });
    });
    message("loaded", (c) => this.game.loaded(c.sessionId));
    message("ability", (c) => {
      if (this.game.ability(c.sessionId))
        this.broadcast("event", { kind: "ability", id: c.sessionId });
    });
    message("capture", (c) => {
      const result = this.game.capture(c.sessionId);
      c.send("capture-result", result);
      if (result === "captured") {
        this.broadcast("event", {
          kind: "capture",
          id: c.sessionId,
          text: "A Ghost has been captured.",
        });
        // Deliver the capture/result immediately instead of waiting for the
        // next periodic snapshot. Positions are still server-validated.
        this.sendSnapshots();
      }
    });
    message("lobby", (c) => {
      this.game.lobby(c.sessionId);
      if (this.game.phase === "lobby") void this.unlock();
    });
    message("ping", (c, d) => {
      if (typeof d === "number") c.send("pong", d);
    });
    this.setSimulationInterval(() => {
      this.game.step();
      if (this.game.loadTimeout) {
        this.game.loadTimeout = false;
        void this.unlock();
        this.broadcast("event", {
          text: "Loading timed out. Everyone returned safely to the lobby.",
          kind: "notice",
        });
      }
      if (this.game.tick % 2 === 0) this.sendSnapshots();
    }, 1000 / 30);
  }
  sendSnapshots() {
    for (const c of this.clients)
      c.send("snapshot", this.game.snapshot(c.sessionId));
  }
  onJoin(c: Client, o: any) {
    this.game.add(
      c.sessionId,
      typeof o?.name === "string" ? o.name.trim() : "",
    );
  }
  async onDrop(c: Client) {
    const p = this.game.players.get(c.sessionId);
    if (!p) return;
    p.connected = false;
    p.ready = false;
    this.game.queues.set(c.sessionId, []);
    if (this.game.host === c.sessionId)
      this.game.host =
        [...this.game.players.values()].find((q) => q.connected)?.id ??
        c.sessionId;
    try {
      await this.allowReconnection(c, 20);
      p.connected = true;
    } catch {
      this.game.remove(c.sessionId);
      this.budgets.delete(c.sessionId);
    }
  }
  onLeave(c: Client) {
    this.game.remove(c.sessionId);
    this.budgets.delete(c.sessionId);
  }
  onDispose() {
    this.game.dispose();
  }
}
