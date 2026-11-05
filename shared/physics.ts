import RAPIER from "@dimforge/rapier3d-compat";
import { BOXES, type Vec } from "./world";
import { generatedCover, GATE } from "./procedural";
import { TICK, type Input } from "./types";
export { RAPIER };
let initialized: Promise<void> | undefined;
export const initPhysics = () => (initialized ??= RAPIER.init());
export interface Body {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
  vx: number;
  vz: number;
  vy: number;
  grounded: boolean;
  crouching: boolean;
  stamina: number;
  coyote: number;
  buffer: number;
  lastJump: boolean;
}
export type MotionState = Vec &
  Pick<
    Body,
    | "vx"
    | "vy"
    | "vz"
    | "stamina"
    | "grounded"
    | "crouching"
    | "coyote"
    | "buffer"
    | "lastJump"
  >;
export class Physics {
  world = new RAPIER.World({ x: 0, y: -22, z: 0 });
  gate?: RAPIER.Collider;
  constructor(seed = 0) {
    this.world.timestep = TICK;
    for (const b of [...BOXES, ...generatedCover(seed)])
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2)
          .setTranslation(b.x, b.y, b.z)
          .setCollisionGroups(0x00010002),
      );
  }
  setGate(closed: boolean) {
    if (closed && !this.gate) {
      this.gate = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(GATE.w / 2, GATE.h / 2, GATE.d / 2)
          .setTranslation(GATE.x, GATE.y, GATE.z)
          .setCollisionGroups(0x00010002),
      );
    } else if (!closed && this.gate) {
      this.world.removeCollider(this.gate, true);
      this.gate = undefined;
    }
  }
  create(p: Vec): Body {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        p.x,
        p.y,
        p.z,
      ),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(0.5, 0.35).setCollisionGroups(0x00020001),
      body,
    );
    const controller = this.world.createCharacterController(0.025);
    controller.enableAutostep(0.3, 0.25, true);
    controller.enableSnapToGround(0.18);
    controller.setMaxSlopeClimbAngle(Math.PI / 4);
    controller.setMinSlopeSlideAngle(Math.PI / 3);
    return {
      body,
      collider,
      controller,
      vx: 0,
      vz: 0,
      vy: 0,
      grounded: false,
      crouching: false,
      stamina: 100,
      coyote: 0,
      buffer: 0,
      lastJump: false,
    };
  }
  remove(b: Body) {
    this.world.removeCharacterController(b.controller);
    this.world.removeRigidBody(b.body);
  }
  state(b: Body): MotionState {
    return {
      ...b.body.translation(),
      vx: b.vx,
      vy: b.vy,
      vz: b.vz,
      stamina: b.stamina,
      grounded: b.grounded,
      crouching: b.crouching,
      coyote: b.coyote,
      buffer: b.buffer,
      lastJump: b.lastJump,
    };
  }
  restore(b: Body, p: MotionState) {
    b.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    for (const key of [
      "vx",
      "vy",
      "vz",
      "stamina",
      "coyote",
      "buffer",
    ] as const)
      b[key] = p[key];
    b.grounded = p.grounded;
    b.crouching = p.crouching;
    b.lastJump = p.lastJump;
    b.collider.setShape(new RAPIER.Capsule(p.crouching ? 0.25 : 0.5, 0.35));
    this.world.propagateModifiedBodyPositionsToColliders();
  }
  move(b: Body, i: Input, dt = TICK) {
    let p = b.body.translation();
    if (i.crouch !== b.crouching) {
      const canStand =
        i.crouch ||
        !this.world.intersectionWithShape(
          { x: p.x, y: p.y + 0.65, z: p.z },
          { x: 0, y: 0, z: 0, w: 1 },
          new RAPIER.Capsule(0.11, 0.34),
          undefined,
          0x00020001,
          b.collider,
          b.body,
        );
      if (canStand) {
        const change = i.crouch ? -0.25 : 0.25;
        b.collider.setShape(new RAPIER.Capsule(i.crouch ? 0.25 : 0.5, 0.35));
        b.body.setTranslation({ x: p.x, y: p.y + change, z: p.z }, true);
        b.crouching = i.crouch;
        p = b.body.translation();
      }
    }
    const len = Math.hypot(i.x, i.z),
      run = i.sprint && !b.crouching && b.stamina > 1 && len > 0.01;
    const speed = b.crouching ? 2.2 : run ? 7 : 4.4;
    const factor = Math.min(1, dt * (len > 0 ? 18 : 24));
    b.vx += ((i.x / Math.max(1, len)) * speed - b.vx) * factor;
    b.vz += ((i.z / Math.max(1, len)) * speed - b.vz) * factor;
    b.stamina = Math.max(0, Math.min(100, b.stamina + (run ? -19 : 13) * dt));
    b.coyote = b.grounded ? 0.1 : Math.max(0, b.coyote - dt);
    b.buffer = Math.max(0, b.buffer - dt);
    if (i.jump && !b.lastJump) b.buffer = 0.12;
    b.lastJump = i.jump;
    if (b.buffer > 0 && b.coyote > 0 && !b.crouching) {
      b.vy = 8;
      b.buffer = 0;
      b.coyote = 0;
      b.grounded = false;
    }
    b.vy = Math.max(-25, b.vy - 22 * dt);
    b.controller.computeColliderMovement(
      b.collider,
      { x: b.vx * dt, y: b.vy * dt, z: b.vz * dt },
      undefined,
      0x00020001,
      (c) => c.handle !== b.collider.handle,
    );
    const m = b.controller.computedMovement();
    b.grounded = b.controller.computedGrounded();
    if (b.grounded && b.vy < 0) b.vy = 0;
    if (m.y < 0.001 && b.vy > 0) b.vy = 0;
    b.body.setTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z }, true);
    this.world.propagateModifiedBodyPositionsToColliders();
    return b.body.translation();
  }
  visible(a: Vec, b: Vec) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    return !this.world.castRay(
      new RAPIER.Ray(a, { x: dx / d, y: dy / d, z: dz / d }),
      d,
      true,
      undefined,
      0x00020001,
    );
  }
  dispose() {
    this.world.free();
  }
}
