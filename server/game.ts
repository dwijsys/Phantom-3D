import { Physics, type Body } from "../shared/physics";
import {
  EMPTY_INPUT,
  TICK,
  CAPTURE_RANGE,
  type CaptureResult,
  type Input,
  type Player,
  type Phase,
  type Snapshot,
  type Signal,
  type Mission,
} from "../shared/types";
import { SPAWNS, ZONES, zoneAt } from "../shared/world";
import { randomInt } from "node:crypto";
import { GATE } from "../shared/procedural";
import { chooseExposureZone } from "./director";
export const GHOST_MISSIONS = [
  "Silent Passage",
  "Safehouse",
  "False Trail",
  "District Runner",
];
export const SEEKER_MISSIONS = [
  "Search Sweep",
  "Signal Investigation",
  "Intercept",
  "Clean Capture",
];
export class Game {
  physics = new Physics();
  players = new Map<string, Player>();
  bodies = new Map<string, Body>();
  queues = new Map<string, Input[]>();
  phase: Phase = "lobby";
  host = "";
  elapsed = 0;
  phaseTime = 0;
  duration = 720;
  headStart = 30;
  loadingLimit = 25;
  tick = 0;
  winner = "";
  zone = -1;
  zoneStage: Snapshot["zoneStage"] = "quiet";
  zoneTime = 0;
  nextZone = 100;
  recentZones: number[] = [];
  mapSeed = 0;
  gateState: "open" | "warning" | "closed" = "open";
  signals: Signal[] = [];
  captureCd = new Map<string, number>();
  lastSeq = new Map<string, number>();
  missionIndex = new Map<string, number>();
  missionWait = new Map<string, number>();
  loadTimeout = false;
  lastTickMs = 0;
  constructor(
    public code: string,
    public seekerCount = 1,
  ) {}
  add(id: string, name: string) {
    if (this.players.size >= 4 || this.phase !== "lobby")
      throw Error("Room is full or a match is already running.");
    if (!/^[\p{L}\p{N} _-]{2,16}$/u.test(name))
      throw Error("Use 2–16 letters, numbers, spaces, underscores or dashes.");
    const p: Player = {
      id,
      name,
      role: "ghost",
      ready: false,
      onboarded: false,
      loaded: false,
      connected: true,
      captured: false,
      ...SPAWNS[this.players.size],
      yaw: 0,
      stamina: 100,
      cooldown: 0,
      charges: 3,
      ack: 0,
      moving: 0,
      crouching: false,
      grounded: false,
      coyote: 0,
      buffer: 0,
      lastJump: false,
      vx: 0,
      vy: 0,
      vz: 0,
      captures: 0,
      mission: null,
      revealed: 0,
      action: "",
    };
    this.players.set(id, p);
    this.bodies.set(id, this.physics.create(p));
    this.queues.set(id, []);
    if (!this.host) this.host = id;
    return p;
  }
  remove(id: string) {
    const b = this.bodies.get(id);
    if (b) this.physics.remove(b);
    this.bodies.delete(id);
    this.players.delete(id);
    this.queues.delete(id);
    this.lastSeq.delete(id);
    this.captureCd.delete(id);
    this.missionIndex.delete(id);
    this.missionWait.delete(id);
    if (this.host === id)
      this.host =
        [...this.players.values()].find((p) => p.connected)?.id ??
        [...this.players.keys()][0] ??
        "";
    this.checkWin();
  }
  onboard(id: string) {
    const p = this.players.get(id);
    if (p && this.phase === "lobby") p.onboarded = true;
  }
  ready(id: string) {
    const p = this.players.get(id);
    if (p?.onboarded && this.phase === "lobby") p.ready = !p.ready;
  }
  start(id: string) {
    if (
      id !== this.host ||
      this.phase !== "lobby" ||
      this.players.size < 2 ||
      ![...this.players.values()].every((p) => p.ready && p.connected)
    )
      return false;
    this.elapsed = 0;
    this.phaseTime = 0;
    this.winner = "";
    this.phase = "loading";
    this.zoneStage = "quiet";
    this.zone = -1;
    this.zoneTime = 0;
    this.nextZone = 100;
    this.recentZones = [];
    this.signals = [];
    this.mapSeed = randomInt(1, 0x7fffffff);
    this.gateState = "open";
    for (const body of this.bodies.values()) this.physics.remove(body);
    this.bodies.clear();
    this.physics.dispose();
    this.physics = new Physics(this.mapSeed);
    const roster = [...this.players.values()].sort(() => Math.random() - 0.5);
    roster.forEach((p, i) => {
      p.role =
        i < Math.min(this.seekerCount, roster.length - 1) ? "seeker" : "ghost";
      p.captured = false;
      p.loaded = false;
      p.captures = 0;
      p.charges = 3;
      p.cooldown = 0;
      p.revealed = 0;
      p.action = "";
      p.mission = null;
      p.ack = 0;
      this.lastSeq.delete(p.id);
      this.captureCd.delete(p.id);
      this.queues.set(p.id, []);
      Object.assign(p, SPAWNS[i]);
      const b = this.physics.create(p);
      this.bodies.set(p.id, b);
      this.missionIndex.set(p.id, 0);
      this.assignMission(p);
    });
    return true;
  }
  loaded(id: string) {
    const p = this.players.get(id);
    if (p && this.phase === "loading") {
      p.loaded = true;
      if ([...this.players.values()].every((p) => p.loaded && p.connected)) {
        this.phase = "hiding";
        this.phaseTime = 0;
      }
    }
  }
  lobby(id: string) {
    if (id !== this.host || this.phase !== "results") return;
    this.phase = "lobby";
    this.phaseTime = 0;
    for (const p of this.players.values()) {
      p.ready = false;
      p.captured = false;
      p.mission = null;
    }
  }
  input(id: string, data: unknown) {
    if (!data || typeof data !== "object") return;
    const d = data as Input;
    if (
      !Number.isSafeInteger(d.seq) ||
      d.seq < 0 ||
      d.seq > (this.lastSeq.get(id) ?? 0) + 180 ||
      ![d.x, d.z, d.yaw].every(Number.isFinite) ||
      Math.abs(d.x) > 1 ||
      Math.abs(d.z) > 1 ||
      Math.abs(d.yaw) > 1000 ||
      d.seq <= (this.lastSeq.get(id) ?? -1)
    )
      return;
    const q = this.queues.get(id);
    if (!q || q.length >= 8) return;
    this.lastSeq.set(id, d.seq);
    q.push({
      seq: d.seq,
      x: d.x,
      z: d.z,
      yaw: d.yaw,
      sprint: !!d.sprint,
      crouch: !!d.crouch,
      jump: !!d.jump,
    });
  }
  active() {
    return ["hiding", "hunt", "final"].includes(this.phase);
  }
  ability(id: string) {
    const p = this.players.get(id);
    if (
      !p ||
      p.captured ||
      !p.connected ||
      !this.active() ||
      p.cooldown > 0 ||
      (p.role === "seeker" && this.phase === "hiding")
    )
      return false;
    if (p.role === "ghost") {
      if (p.charges <= 0) return false;
      p.charges--;
      p.cooldown = 24;
      this.signals.push({
        id: `echo-${this.tick}-${id}`,
        x: p.x,
        z: p.z,
        expires: this.elapsed + 8,
        kind: "echo",
      });
      if (
        p.mission?.type === "False Trail" &&
        [...this.players.values()].some(
          (q) => q.role === "seeker" && Math.hypot(p.x - q.x, p.z - q.z) < 20,
        )
      )
        this.complete(p);
    } else {
      p.cooldown = 32;
      for (const g of this.players.values())
        if (
          g.role === "ghost" &&
          !g.captured &&
          Math.hypot(g.x - p.x, g.z - p.z) < 18
        )
          this.signals.push({
            id: `pulse-${this.tick}-${g.id}`,
            x: Math.round(g.x / 6) * 6,
            z: Math.round(g.z / 6) * 6,
            expires: this.elapsed + 3,
            kind: "pulse",
          });
      if (
        p.mission?.type === "Signal Investigation" &&
        zoneAt(p.x, p.z) === p.mission.zone
      )
        this.complete(p);
    }
    p.action = "ability";
    return true;
  }
  capture(id: string): CaptureResult {
    const p = this.players.get(id);
    if (!p || !p.connected || p.captured) return "unavailable";
    if (p.role !== "seeker") return "seeker-only";
    if (this.phase === "hiding") return "hiding";
    if (!["hunt", "final"].includes(this.phase)) return "unavailable";
    if ((this.captureCd.get(id) ?? 0) > this.elapsed) return "cooldown";
    p.action = "capture";
    const nearby = [...this.players.values()]
      .filter(
        (g) =>
          g.role === "ghost" &&
          !g.captured &&
          Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z) <= CAPTURE_RANGE,
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z),
      );
    if (!nearby.length) return "out-of-range";
    const target = nearby.find((g) =>
      this.physics.visible(
        { x: p.x, y: p.y + 0.2, z: p.z },
        { x: g.x, y: g.y + 0.2, z: g.z },
      ),
    );
    if (!target) return "blocked";
    // Only a successful capture consumes the cooldown. A miss must not lock
    // out the next key press when the Seeker reaches a Ghost.
    this.captureCd.set(id, this.elapsed + 0.65);
    target.captured = true;
    p.captures++;
    if (p.mission?.type === "Intercept" && this.zoneStage !== "quiet")
      this.complete(p);
    if (
      p.mission?.type === "Clean Capture" &&
      !this.signals.some((s) => s.kind === "pulse")
    )
      this.complete(p);
    this.checkWin();
    return "captured";
  }
  assignMission(p: Player) {
    const i = this.missionIndex.get(p.id) ?? 0;
    const type = (p.role === "ghost" ? GHOST_MISSIONS : SEEKER_MISSIONS)[i % 4];
    // Seed objectives along with the world while keeping the destination out
    // of the player's current zone and independent of their role.
    const offset = 1 + ((this.mapSeed + i) % (ZONES.length - 1));
    const zone = (zoneAt(p.x, p.z) + offset) % ZONES.length;
    p.mission = {
      type,
      title: type,
      zone,
      progress: 0,
      goal: type === "Safehouse" ? 12 : type === "Search Sweep" ? 3 : 1,
      done: false,
    };
  }
  complete(p: Player) {
    if (p.mission && !p.mission.done) {
      p.mission.done = true;
      p.mission.progress = p.mission.goal;
      p.cooldown = Math.max(0, p.cooldown - 5);
      this.missionWait.set(p.id, 8);
    }
  }
  missions(p: Player, input: Input) {
    const m = p.mission;
    if (!m) return;
    if (m.done) {
      const wait = (this.missionWait.get(p.id) ?? 0) - TICK;
      this.missionWait.set(p.id, wait);
      if (wait <= 0) {
        this.missionIndex.set(p.id, (this.missionIndex.get(p.id) ?? 0) + 1);
        this.assignMission(p);
      }
      return;
    }
    const inZone = zoneAt(p.x, p.z) === m.zone;
    if (m.type === "Silent Passage") {
      if (input.sprint) {
        m.progress = 0;
        m.zone = (zoneAt(p.x, p.z) + 2) % ZONES.length;
      } else if (inZone) this.complete(p);
    }
    if (m.type === "Safehouse") {
      if (
        inZone &&
        p.revealed <= 0 &&
        ![...this.players.values()].some(
          (s) =>
            s.role === "seeker" &&
            Math.hypot(s.x - p.x, s.z - p.z) < 24 &&
            this.physics.visible(s, p),
        ) &&
        !this.signals.some(
          (s) => s.kind === "pulse" && Math.hypot(s.x - p.x, s.z - p.z) < 8,
        )
      )
        m.progress += TICK;
      else m.progress = 0;
      if (m.progress >= m.goal) this.complete(p);
    }
    if (m.type === "Search Sweep" && inZone) {
      m.progress++;
      m.zone = (m.zone + 2) % ZONES.length;
      if (m.progress >= m.goal) this.complete(p);
    }
    if (m.type === "District Runner") {
      if (this.zoneStage === "warning") {
        m.zone = (this.zone + 3) % ZONES.length;
        if (zoneAt(p.x, p.z) === m.zone) this.complete(p);
      }
    }
  }
  step() {
    const start = performance.now();
    this.tick++;
    this.phaseTime += TICK;
    if (this.phase === "loading" && this.phaseTime > this.loadingLimit) {
      this.phase = "lobby";
      this.loadTimeout = true;
      for (const p of this.players.values()) p.ready = false;
    }
    if (this.active()) {
      this.elapsed += TICK;
      // The gate warns for ten seconds, then closes only if its clearance is empty.
      // It always reopens, and open ground around both ends remains traversable.
      const cycle = this.elapsed % 100;
      const occupied = [...this.players.values()].some(
        (p) =>
          !p.captured &&
          Math.abs(p.x - GATE.x) < GATE.w / 2 + 1.2 &&
          Math.abs(p.z - GATE.z) < 1.6,
      );
      const gateState =
        cycle >= 50 && cycle < 60
          ? "warning"
          : cycle >= 60 &&
              cycle < 80 &&
              (!occupied || this.gateState === "closed")
            ? "closed"
            : "open";
      if (gateState !== this.gateState) {
        this.gateState = gateState;
        this.physics.setGate(gateState === "closed");
      }
      if (this.phase === "hiding" && this.elapsed >= this.headStart)
        this.phase = "hunt";
      if (this.phase === "hunt" && this.elapsed >= this.duration - 120)
        this.phase = "final";
      if (this.zoneStage === "quiet" && this.elapsed >= this.nextZone) {
        const seed = [...this.code].reduce(
          (n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0,
          this.tick,
        );
        this.zone = chooseExposureZone(
          this.players.values(),
          this.recentZones,
          seed,
        );
        this.recentZones.push(this.zone);
        if (this.recentZones.length > 2) this.recentZones.shift();
        this.zoneStage = "warning";
        this.zoneTime = 30;
      }
      if (this.zoneStage !== "quiet") {
        this.zoneTime -= TICK;
        if (this.zoneTime <= 0) {
          if (this.zoneStage === "warning") {
            this.zoneStage = "exposed";
            this.zoneTime = 20;
          } else {
            this.zoneStage = "quiet";
            this.nextZone = this.elapsed + (this.phase === "final" ? 10 : 55);
          }
        }
      }
      for (const p of this.players.values()) {
        p.action = "";
        p.cooldown = Math.max(0, p.cooldown - TICK);
        p.revealed = Math.max(0, p.revealed - TICK);
        const q = this.queues.get(p.id)!;
        const input = q.shift() ?? { ...EMPTY_INPUT, seq: p.ack, yaw: p.yaw };
        p.ack = input.seq;
        const allowed =
          p.connected &&
          !p.captured &&
          !(p.role === "seeker" && this.phase === "hiding");
        const i = allowed
          ? input
          : { ...EMPTY_INPUT, seq: input.seq, yaw: p.yaw };
        const b = this.bodies.get(p.id)!;
        const pos = this.physics.move(b, i);
        Object.assign(p, pos, {
          yaw: i.yaw,
          coyote: b.coyote,
          buffer: b.buffer,
          lastJump: b.lastJump,
          stamina: b.stamina,
          grounded: b.grounded,
          crouching: b.crouching,
          vx: b.vx,
          vy: b.vy,
          vz: b.vz,
          moving: allowed ? Math.hypot(b.vx, b.vz) : 0,
        });
        if (p.y < -10) {
          b.body.setTranslation(SPAWNS[0], true);
          b.vy = 0;
        }
        if (
          p.role === "ghost" &&
          !p.captured &&
          this.zoneStage === "exposed" &&
          zoneAt(p.x, p.z) === this.zone
        )
          p.revealed = 1;
        if (allowed) this.missions(p, i);
      }
      for (const signal of this.signals)
        if (signal.kind === "echo") {
          const next = {
            x: signal.x + Math.sin(this.elapsed * 1.7) * TICK * 2,
            y: 1,
            z: signal.z + Math.cos(this.elapsed * 1.7) * TICK * 2,
          };
          if (this.physics.visible({ x: signal.x, y: 1, z: signal.z }, next)) {
            signal.x = next.x;
            signal.z = next.z;
          }
        }
      this.signals = this.signals.filter((s) => s.expires > this.elapsed);
      this.checkWin();
      if (this.elapsed >= this.duration && this.active()) this.finish("ghost");
    }
    this.physics.world.step();
    this.lastTickMs = performance.now() - start;
  }
  checkWin() {
    if (!this.active()) return;
    const list = [...this.players.values()];
    if (!list.some((p) => p.role === "seeker")) this.finish("ghost");
    else if (!list.some((p) => p.role === "ghost" && !p.captured))
      this.finish("seeker");
  }
  finish(winner: string) {
    this.phase = "results";
    this.winner = winner;
    this.phaseTime = 0;
  }
  snapshot(viewer?: string): Snapshot {
    const v = this.players.get(viewer ?? "");
    return {
      code: this.code,
      mapSeed: this.mapSeed,
      gateState: this.gateState,
      host: this.host,
      phase: this.phase,
      players: [...this.players.values()].map((p) => {
        const hidden =
          v?.role === "seeker" &&
          p.role === "ghost" &&
          !p.captured &&
          (this.phase === "hiding" ||
            (p.revealed <= 0 &&
              (!this.physics.visible(
                { x: v.x, y: v.y + 0.3, z: v.z },
                { x: p.x, y: p.y + 0.3, z: p.z },
              ) ||
                Math.hypot(v.x - p.x, v.z - p.z) > 34)));
        return {
          ...p,
          mission: p.id === viewer ? p.mission : null,
          ...(hidden ? { x: 999, y: 0, z: 999 } : {}),
        };
      }),
      remaining: Math.max(0, this.duration - this.elapsed),
      elapsed: this.elapsed,
      zone: this.zone,
      zoneStage: this.zoneStage,
      zoneTime: this.zoneTime,
      winner: this.winner,
      signals: this.phase === "hiding" ? [] : this.signals,
      tick: this.tick,
      serverMs: this.lastTickMs,
    };
  }
  dispose() {
    this.physics.dispose();
  }
}
