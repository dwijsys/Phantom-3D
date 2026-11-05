import * as THREE from "three";
import { Physics, RAPIER, type Body } from "../shared/physics";
import { type Snapshot, type Input, TICK, type Player } from "../shared/types";
import { makeWorld, character, material } from "./world";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { generatedCover, GATE } from "../shared/procedural";
import { ZONES, zoneAt } from "../shared/world";
import { Audio } from "./audio";
export type Settings = {
  quality: "low" | "medium" | "high";
  scale: number;
  sensitivity: number;
  volume: number;
  adaptive: boolean;
};
export class View {
  scene = new THREE.Scene();
  mapSeed = 0;
  cover = new THREE.Group();
  coverAsset: THREE.BufferGeometry = new THREE.BoxGeometry(
    1.6,
    1.5,
    1.6,
  ).translate(0, 0.75, 0);
  coverMaterial: THREE.Material = material("#755d44");
  coverLoaded = false;
  gate = new THREE.Mesh(
    new THREE.BoxGeometry(GATE.w, GATE.h, GATE.d),
    new THREE.MeshStandardMaterial({
      color: "#d9a453",
      roughness: 0.8,
      transparent: true,
    }),
  );
  camera = new THREE.PerspectiveCamera(60, 1, 0.08, 180);
  renderer: THREE.WebGLRenderer;
  physics = new Physics();
  body?: Body;
  audio = new Audio();
  avatars = new Map<string, ReturnType<typeof character>>();
  signals = new Map<string, THREE.Mesh>();
  signalPool: THREE.Mesh[] = [];
  signalGeometry = new THREE.TorusGeometry(1, 0.04, 6, 24);
  keys = new Set<string>();
  yaw = 0;
  pitch = 0.28;
  shoulder = 1;
  acc = 0;
  last = 0;
  time = 0;
  seq = 0;
  pending: Input[] = [];
  snapshot?: Snapshot;
  id = "";
  practice = false;
  playing = false;
  paused = false;
  offset = new THREE.Vector3();
  visual = new THREE.Vector3();
  camTarget = new THREE.Vector3();
  send?: (type: string, data?: unknown) => void;
  onAction?: (action: string) => void;
  onPause?: () => void;
  onError?: (text: string) => void;
  zoneTiles: THREE.InstancedMesh[] = [];
  actions = new Map<string, { kind: string; until: number }>();
  jumpQueued = false;
  steps = 0;
  footTime = 0;
  frames = 0;
  fps = 0;
  frameMs = 0;
  metricTime = 0;
  autoScale = 1;
  reconciliations = 0;
  settings: Settings;
  constructor(
    public canvas: HTMLCanvasElement,
    settings: Settings,
  ) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor("#101f36");
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.scene.fog = new THREE.FogExp2("#152940", 0.009);
    this.scene.add(new THREE.HemisphereLight("#b5d6ff", "#36444f", 2.1));
    const sun = new THREE.DirectionalLight("#d4deff", 2.5);
    sun.position.set(-20, 45, 15);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {
      left: -45,
      right: 45,
      top: 45,
      bottom: -45,
      near: 1,
      far: 100,
    });
    sun.shadow.bias = -0.001;
    this.scene.add(sun);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    makeWorld(this.scene);
    this.scene.add(this.cover);
    this.gate.position.set(GATE.x, GATE.y, GATE.z);
    this.gate.visible = false;
    this.scene.add(this.gate);
    new GLTFLoader().load(
      "/models/cover.glb",
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !this.coverLoaded) {
            this.coverAsset.dispose();
            this.coverAsset = obj.geometry;
            this.coverMaterial = obj.material as THREE.Material;
            this.coverLoaded = true;
          }
        });
        this.renderCover();
      },
      undefined,
      () =>
        this.onError?.(
          "Cover assets could not be loaded. Reload to restore the district.",
        ),
    );
    for (let zone = 0; zone < ZONES.length; zone++) {
      const tiles = [];
      for (let x = -46; x < 48; x += 4)
        for (let z = -46; z < 48; z += 4)
          if (zoneAt(x, z) === zone) tiles.push([x, z]);
      const m = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(3.9, 3.9),
        new THREE.MeshBasicMaterial({
          color: "#e6b453",
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        }),
        tiles.length,
      );
      const o = new THREE.Object3D();
      tiles.forEach(([x, z], i) => {
        o.position.set(x, 0.14, z);
        o.rotation.x = -Math.PI / 2;
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.visible = false;
      this.zoneTiles.push(m);
      this.scene.add(m);
    }
    this.applySettings(settings);
    this.resize();
    window.addEventListener("resize", () => this.resize());
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.resetInput();
      this.paused = true;
      this.onError?.(
        "Graphics context lost. Reload to restore rendering; your room can reconnect for 20 seconds.",
      );
    });
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement).matches("input,select,textarea")) return;
      if (this.playing) {
        if (["Space", "ControlLeft", "ControlRight", "Tab"].includes(e.code))
          e.preventDefault();
        if (e.code === "Escape") {
          this.onPause?.();
          return;
        }
        if (document.pointerLockElement !== canvas || this.paused) return;
        this.keys.add(e.code);
        if (!e.repeat) {
          if (e.code === "Space") this.jumpQueued = true;
          if (e.code === "KeyQ") {
            this.send?.("ability");
            this.onAction?.("ability");
            if (this.practice) this.audio.play("ability");
          }
          if (e.code === "KeyE") {
            e.preventDefault();
            this.send?.("capture");
            if (
              !this.practice &&
              this.snapshot?.players.some(
                (p) => p.id === this.id && p.role === "seeker",
              )
            )
              this.actions.set(this.id, {
                kind: "capture",
                until: this.time + 0.25,
              });
            if (
              this.practice &&
              this.body &&
              Math.hypot(
                this.body.body.translation().x - 3,
                this.body.body.translation().z - 10,
              ) < 3
            ) {
              this.onAction?.("interact");
              this.audio.play("capture");
            }
          }
          if (e.code === "KeyV") this.shoulder *= -1;
        }
      }
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.resetInput());
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement === canvas && this.paused) {
        document.exitPointerLock();
        return;
      }
      if (document.pointerLockElement !== canvas) {
        this.resetInput();
        if (this.playing && !this.paused) this.onPause?.();
      }
    });
    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement === canvas) {
        this.yaw -= e.movementX * 0.002 * this.settings.sensitivity;
        this.yaw =
          ((((this.yaw + Math.PI) % (Math.PI * 2)) + Math.PI * 2) %
            (Math.PI * 2)) -
          Math.PI;
        this.pitch = Math.max(
          -0.3,
          Math.min(
            1.1,
            this.pitch + e.movementY * 0.002 * this.settings.sensitivity,
          ),
        );
        if (Math.abs(e.movementX) > 2) this.onAction?.("camera");
      }
    });
    canvas.addEventListener("click", () => {
      this.audio.unlock();
      if (this.playing && !this.paused)
        void canvas
          .requestPointerLock()
          .catch(() =>
            this.onError?.("Click the game again to enable mouse control."),
          );
    });
    requestAnimationFrame((t) => this.frame(t));
  }
  applySettings(s: Settings) {
    this.settings = s;
    this.audio.volume = s.volume;
    this.renderer.shadowMap.enabled = s.quality === "high";
    this.autoScale = 1;
    this.resize();
  }
  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    const q =
      this.settings.quality === "low"
        ? 0.75
        : this.settings.quality === "medium"
          ? 1
          : 1.25;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.5) *
        q *
        this.settings.scale *
        this.autoScale,
    );
    this.renderer.setSize(innerWidth, innerHeight, false);
  }
  renderCover() {
    for (const child of this.cover.children) {
      if (child instanceof THREE.InstancedMesh) child.dispose();
    }
    this.cover.clear();
    const boxes = generatedCover(this.mapSeed);
    if (!boxes.length) return;
    const instances = new THREE.InstancedMesh(
      this.coverAsset,
      this.coverMaterial,
      boxes.length,
    );
    const transform = new THREE.Object3D();
    boxes.forEach((box, i) => {
      transform.position.set(box.x, 0, box.z);
      transform.updateMatrix();
      instances.setMatrixAt(i, transform.matrix);
    });
    instances.castShadow = true;
    instances.receiveShadow = true;
    this.cover.add(instances);
  }
  setMap(seed: number) {
    if (this.mapSeed === seed) return;
    if (this.body) {
      this.physics.remove(this.body);
      this.body = undefined;
    }
    this.physics.dispose();
    this.physics = new Physics(seed);
    this.mapSeed = seed;
    this.gate.visible = false;
    this.renderCover();
  }
  start(id: string, practice = false) {
    if (practice) this.setMap(0);
    this.resetInput();
    if (this.body) this.physics.remove(this.body);
    this.body = this.physics.create({ x: 0, y: 1, z: 10 });
    this.physics.world.step();
    this.id = id;
    this.practice = practice;
    this.playing = true;
    this.paused = false;
    this.seq = 0;
    this.pending = [];
    this.offset.set(0, 0, 0);
    this.visual.set(0, 1, 10);
    this.yaw = 0;
    this.pitch = 0.25;
    this.snapshot = undefined;
    this.camera.position.set(0, 4, 16);
  }
  stop() {
    this.playing = false;
    this.practice = false;
    this.resetInput();
    this.pending = [];
    this.snapshot = undefined;
    if (document.pointerLockElement) document.exitPointerLock();
    for (const a of this.avatars.values()) this.scene.remove(a.root);
    this.avatars.clear();
    for (const m of this.signals.values()) {
      this.scene.remove(m);
      this.signalPool.push(m);
    }
    this.signals.clear();
    this.actions.clear();
  }
  resetInput() {
    this.keys.clear();
    this.jumpQueued = false;
    this.acc = 0;
  }
  receive(s: Snapshot) {
    this.snapshot = s;
    this.physics.setGate(s.gateState === "closed");
    this.gate.visible = s.gateState === "warning" || s.gateState === "closed";
    this.gate.material.opacity = s.gateState === "warning" ? 0.3 : 1;
    this.gate.material.depthWrite = s.gateState !== "warning";
    if (!this.playing || this.practice || !this.body) return;
    const p = s.players.find((p) => p.id === this.id);
    if (!p) return;
    this.seq = Math.max(this.seq, p.ack);
    const b = this.body,
      old = b.body.translation();
    this.pending = this.pending.filter((i) => i.seq > p.ack);
    this.physics.restore(b, p);
    for (const i of this.pending)
      if (!p.captured && !(p.role === "seeker" && s.phase === "hiding"))
        this.physics.move(b, i);
    const pos = b.body.translation();
    const error = new THREE.Vector3(
      old.x - pos.x,
      old.y - pos.y,
      old.z - pos.z,
    );
    if (error.length() < 3) this.offset.add(error);
    else this.offset.set(0, 0, 0);
    this.reconciliations++;
  }
  input(): Input {
    const enabled = !this.paused && document.pointerLockElement === this.canvas;
    const axis = (a: string, b: string) =>
      (enabled && this.keys.has(a) ? 1 : 0) -
      (enabled && this.keys.has(b) ? 1 : 0);
    const jump = enabled && (this.jumpQueued || this.keys.has("Space"));
    this.jumpQueued = false;
    const forward = axis("KeyW", "KeyS"),
      right = axis("KeyD", "KeyA"),
      len = Math.max(1, Math.hypot(forward, right));
    return {
      seq: ++this.seq,
      x: (-Math.sin(this.yaw) * forward + Math.cos(this.yaw) * right) / len,
      z: (-Math.cos(this.yaw) * forward - Math.sin(this.yaw) * right) / len,
      yaw: this.yaw,
      sprint:
        enabled && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")),
      crouch:
        enabled &&
        (this.keys.has("ControlLeft") || this.keys.has("ControlRight")),
      jump,
    };
  }
  frame(t: number) {
    requestAnimationFrame((t) => this.frame(t));
    const rawDt = (t - this.last) / 1000 || 0.016;
    const dt = Math.min(rawDt, 0.1);
    this.last = t;
    this.time += dt;
    this.frames++;
    this.metricTime += rawDt;
    if (this.metricTime >= 1) {
      this.fps = this.frames / this.metricTime;
      this.frameMs = 1000 / this.fps;
      this.frames = 0;
      this.metricTime = 0;
      if (this.settings.adaptive && this.playing) {
        const prev = this.autoScale;
        this.autoScale = Math.max(
          0.65,
          Math.min(
            1,
            this.autoScale + (this.fps < 45 ? -0.05 : this.fps > 58 ? 0.02 : 0),
          ),
        );
        if (prev !== this.autoScale) this.resize();
      }
    }
    if (this.playing && this.body) {
      this.acc += dt;
      let ticks = 0;
      while (this.acc >= TICK && ticks++ < 4) {
        this.acc -= TICK;
        const i = this.input(),
          p = this.snapshot?.players.find((p) => p.id === this.id);
        const active =
          this.practice ||
          (this.snapshot &&
            ["hiding", "hunt", "final"].includes(this.snapshot.phase));
        if (active) {
          if (
            !p?.captured &&
            !(p?.role === "seeker" && this.snapshot?.phase === "hiding")
          )
            this.physics.move(this.body, i);
          if (!this.practice) {
            this.send?.("input", i);
            this.pending.push(i);
            if (this.pending.length > 120) this.pending.shift();
          } else {
            if (Math.hypot(i.x, i.z) > 0.1) this.onAction?.("move");
            if (i.sprint && Math.hypot(i.x, i.z) > 0.1)
              this.onAction?.("sprint");
            if (this.body.crouching) this.onAction?.("crouch");
            if (this.body.vy > 1) this.onAction?.("jump");
          }
          this.physics.world.step();
        }
      }
      this.offset.multiplyScalar(Math.exp(-dt * 12));
      const p = this.body.body.translation();
      this.visual.lerp(
        new THREE.Vector3(p.x, p.y, p.z).add(this.offset),
        1 - Math.exp(-dt * 24),
      );
      this.updateCharacters(dt);
      const self = this.snapshot?.players.find((p) => p.id === this.id);
      let focus = this.visual.clone();
      if (self?.captured) {
        const target =
          this.snapshot?.players.find(
            (p) => !p.captured && p.role === "ghost",
          ) ?? this.snapshot?.players.find((p) => p.id !== this.id);
        if (target) focus.set(target.x, target.y, target.z);
      }
      const target = focus.add(
        new THREE.Vector3(0, this.body.crouching ? 0.35 : 0.55, 0),
      );
      const desired = new THREE.Vector3(
        Math.sin(this.yaw) * 5.2 * Math.cos(this.pitch) +
          Math.cos(this.yaw) * this.shoulder * 0.65,
        1 + Math.sin(this.pitch) * 5.2,
        Math.cos(this.yaw) * 5.2 * Math.cos(this.pitch) -
          Math.sin(this.yaw) * this.shoulder * 0.65,
      ).add(target);
      const delta = desired.clone().sub(target),
        length = delta.length();
      delta.normalize();
      const hit = this.physics.world.castRay(
        new RAPIER.Ray(target, delta),
        length,
        true,
        undefined,
        0x00020001,
      );
      if (hit)
        desired
          .copy(target)
          .addScaledVector(delta, Math.max(0.35, hit.timeOfImpact - 0.25));
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * 20));
      this.camera.lookAt(target);
      this.footTime += dt;
      if (
        !this.paused &&
        this.body.grounded &&
        Math.hypot(this.body.vx, this.body.vz) > 1 &&
        this.footTime > (this.body.crouching ? 0.6 : 0.35)
      ) {
        this.audio.play("step");
        this.footTime = 0;
      }
    } else {
      const a = this.time * 0.018;
      this.camera.position.set(
        39 + Math.sin(a) * 7,
        25 + Math.sin(a * 0.6) * 2,
        48 + Math.cos(a) * 3,
      );
      this.camera.lookAt(0, 2, -7);
    }
    this.zoneTiles.forEach((m, i) => {
      m.visible =
        this.playing &&
        !this.practice &&
        this.snapshot?.zone === i &&
        this.snapshot.zoneStage !== "quiet";
      if (m.visible) {
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.color.set(
          this.snapshot?.zoneStage === "exposed" ? "#ef7369" : "#f0cd69",
        );
        mat.opacity = 0.07 + (Math.sin(this.time * 3) + 1) * 0.025;
      }
    });
    const beacon = this.scene.getObjectByName("practice-beacon");
    if (beacon) beacon.visible = this.playing && this.practice;
    this.renderer.render(this.scene, this.camera);
  }
  updateCharacters(dt: number) {
    const players = this.practice
      ? [
          {
            id: this.id,
            role: "ghost",
            ...this.visual,
            captured: false,
            yaw: this.yaw,
            moving: Math.hypot(this.body!.vx, this.body!.vz),
            crouching: this.body!.crouching,
            grounded: this.body!.grounded,
            action: "",
          },
        ]
      : (this.snapshot?.players ?? []);
    const ids = new Set(players.map((p) => p.id));
    for (const [id, a] of this.avatars)
      if (!ids.has(id)) {
        this.scene.remove(a.root);
        this.avatars.delete(id);
      }
    for (const p of players) {
      let a = this.avatars.get(p.id);
      if (a && a.role !== p.role) {
        this.scene.remove(a.root);
        this.avatars.delete(p.id);
        a = undefined;
      }
      if (!a) {
        a = character(p.role);
        a.root.visible = false;
        this.avatars.set(p.id, a);
        this.scene.add(a.root);
      }
      const visible = !p.captured && Math.abs(p.x) < 100;
      const appeared = visible && !a.root.visible;
      a.root.visible = visible;
      // Never interpolate toward the hidden-position sentinel (999, 999).
      // Newly visible players must start at their actual position.
      if (!visible) continue;
      if (p.id === this.id) {
        a.root.position.copy(this.visual);
        a.root.rotation.y = this.yaw;
      } else {
        if (appeared) {
          a.root.position.set(p.x, p.y, p.z);
          a.root.rotation.y = p.yaw;
        }
        a.root.position.lerp(
          new THREE.Vector3(p.x, p.y, p.z),
          1 - Math.exp(-dt * 15),
        );
        const d = Math.atan2(
          Math.sin(p.yaw - a.root.rotation.y),
          Math.cos(p.yaw - a.root.rotation.y),
        );
        a.root.rotation.y += d * (1 - Math.exp(-dt * 15));
      }
      const action = this.actions.get(p.id);
      const actionKind =
        action && action.until > this.time ? action.kind : p.action;
      const speed = p.moving,
        phase = this.time * (speed > 5 ? 13 : 9);
      a.limbs.forEach((l, i) => {
        let angle = p.grounded
          ? Math.sin(phase + (i % 2 ? Math.PI : 0)) *
            Math.min(0.8, speed * 0.12)
          : i < 2
            ? -0.5
            : 0.3;
        if (actionKind === "capture" && i < 2) angle = -1.5;
        if (actionKind === "ability" && i < 2) angle = -2;
        l.rotation.x = THREE.MathUtils.lerp(
          l.rotation.x,
          angle,
          1 - Math.exp(-dt * 12),
        );
      });
      if (p.grounded && !a.grounded) a.landUntil = this.time + 0.14;
      a.grounded = p.grounded;
      a.torso.position.y = 0.1 + Math.sin(this.time * 2) * 0.015;
      a.torso.rotation.x = p.crouching ? 0.3 : 0;
      a.root.scale.y = THREE.MathUtils.lerp(
        a.root.scale.y,
        p.crouching ? 0.7 : a.landUntil > this.time ? 0.92 : 1,
        1 - Math.exp(-dt * 14),
      );
    }
    const live = new Set<string>();
    for (const s of this.snapshot?.signals ?? []) {
      live.add(s.id);
      let m = this.signals.get(s.id);
      if (!m) {
        m =
          this.signalPool.pop() ??
          new THREE.Mesh(
            this.signalGeometry,
            material(s.kind === "echo" ? "#72d9f5" : "#ffc676", true),
          );
        m.material = material(s.kind === "echo" ? "#72d9f5" : "#ffc676", true);
        m.rotation.x = Math.PI / 2;
        this.signals.set(s.id, m);
        this.scene.add(m);
      }
      m.position.set(s.x, 0.15, s.z);
      m.scale.setScalar(1 + (this.time % 1) * 2);
    }
    for (const [id, m] of this.signals)
      if (!live.has(id)) {
        this.scene.remove(m);
        this.signalPool.push(m);
        this.signals.delete(id);
      }
  }
  metrics() {
    return {
      fps: Math.round(this.fps),
      frameMs: +this.frameMs.toFixed(2),
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      resolution: this.renderer
        .getDrawingBufferSize(new THREE.Vector2())
        .toArray(),
      reconciliations: this.reconciliations,
    };
  }
}
