import test from "node:test";
import assert from "node:assert/strict";
import { zoneAlert } from "../client/zone-alert";
import { Game } from "../server/game";
import { initPhysics } from "../shared/physics";
await initPhysics();

test("Warehouse exposure warns Seekers and occupants, without leaking Ghosts before exposure", () => {
  const game = new Game("ABCDEF");
  try {
    const seeker = game.add("s", "Seeker");
    const ghost = game.add("g", "Ghost");
    const other = game.add("o", "Other");
    seeker.role = "seeker";
    Object.assign(seeker, { x: 0, y: 0.9, z: 0 });
    Object.assign(ghost, { x: 29, y: 0.9, z: 25 });
    Object.assign(other, { x: 29, y: 0.9, z: 26 });
    for (const p of game.players.values())
      game.bodies.get(p.id)!.body.setTranslation(p, true);
    game.physics.world.step();
    game.phase = "hunt";
    game.zone = 3;
    game.zoneStage = "warning";
    game.zoneTime = 0.01;
    const warning = zoneAlert(game.snapshot(seeker.id), seeker.id)!;
    assert.match(warning.heading, /WAREHOUSE EXPOSES/);
    assert.doesNotMatch(warning.detail, /2 GHOSTS/);
    assert.match(zoneAlert(game.snapshot(ghost.id), ghost.id)!.detail, /LEAVE/);
    game.step();
    assert.equal(game.zoneStage, "exposed");
    assert.match(
      zoneAlert(game.snapshot(seeker.id), seeker.id)!.detail,
      /2 GHOSTS DETECTED/,
    );
    assert.match(
      zoneAlert(game.snapshot(ghost.id), ghost.id)!.detail,
      /YOUR HIDING PLACE IS EXPOSED/,
    );
    assert.equal(zoneAlert(game.snapshot(ghost.id), ghost.id)!.urgent, true);
    ghost.captured = true;
    assert.match(
      zoneAlert(game.snapshot(seeker.id), seeker.id)!.detail,
      /1 GHOST DETECTED/,
    );
    assert.doesNotMatch(
      zoneAlert(game.snapshot(ghost.id), ghost.id)!.detail,
      /THE SEEKER CAN SEE YOU/,
    );
    // Leaving the zone removes its signal even during the brief reveal grace.
    Object.assign(other, { x: 0, z: 0 });
    assert.match(
      zoneAlert(game.snapshot(seeker.id), seeker.id)!.detail,
      /NO GHOSTS DETECTED/,
    );
    assert.equal(zoneAlert(game.snapshot(other.id), other.id)!.urgent, false);
    game.zoneStage = "quiet";
    assert.equal(zoneAlert(game.snapshot(seeker.id), seeker.id), null);
  } finally {
    game.dispose();
  }
});
