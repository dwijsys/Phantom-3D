import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { View } from "../client/view";
import type { Snapshot, Player } from "../shared/types";

test("a hidden Ghost reappears at its current position, without flying in from hidden coordinates", () => {
  // Exercise scene updates without creating a WebGL renderer.
  const ghost = {
    id: "ghost",
    role: "ghost",
    x: 999,
    y: 0,
    z: 999,
    yaw: 0,
    captured: false,
    moving: 0,
    grounded: true,
    crouching: false,
    action: "",
  } as Player;
  const view: View = Object.assign(Object.create(View.prototype), {
    scene: new THREE.Scene(),
    avatars: new Map(),
    actions: new Map(),
    signals: new Map(),
    practice: false,
    id: "seeker",
    time: 0,
    snapshot: { players: [ghost], signals: [] } as unknown as Snapshot,
  });
  view.updateCharacters(1 / 60);
  const avatar = view.avatars.get(ghost.id)!;
  assert.equal(avatar.root.visible, false);
  Object.assign(ghost, { x: 2, y: 0.9, z: 15 });
  view.updateCharacters(1 / 60);
  assert.equal(avatar.root.visible, true);
  assert.deepEqual(avatar.root.position.toArray(), [2, 0.9, 15]);
  Object.assign(ghost, { x: 999, y: 0, z: 999 });
  view.updateCharacters(0.1);
  assert.equal(avatar.root.visible, false);
  assert.deepEqual(avatar.root.position.toArray(), [2, 0.9, 15]);
  Object.assign(ghost, { x: -3, y: 0.9, z: 10 });
  view.updateCharacters(1 / 60);
  assert.deepEqual(avatar.root.position.toArray(), [-3, 0.9, 10]);
});
