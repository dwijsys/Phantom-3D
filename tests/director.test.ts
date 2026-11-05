import test from "node:test";
import assert from "node:assert/strict";
import { chooseExposureZone } from "../server/director";
import { ZONES } from "../shared/world";
import type { Player } from "../shared/types";

const player = (x: number, z: number, role: Player["role"]): Player =>
  ({
    x,
    z,
    role,
    connected: true,
    captured: false,
  }) as Player;

test("director avoids recent zones and nearby chases, deterministically", () => {
  const players = [
    player(0, 0, "ghost"),
    player(1, 1, "seeker"),
    player(29, 25, "ghost"),
  ];
  for (let seed = 1; seed < 100; seed++) {
    const choice = chooseExposureZone(players, [1, 2], seed);
    assert.ok(choice >= 0 && choice < ZONES.length);
    assert.ok(![0, 1, 2].includes(choice));
    assert.equal(choice, chooseExposureZone(players, [1, 2], seed));
    // Team labels cannot influence the event selection.
    assert.equal(
      choice,
      chooseExposureZone(
        players.map((p) => ({
          ...p,
          role: p.role === "ghost" ? "seeker" : "ghost",
        })),
        [1, 2],
        seed,
      ),
    );
  }
});

test("director ignores disconnected and captured players and varies ties", () => {
  const absent = { ...player(29, 25, "ghost"), connected: false };
  const captured = { ...player(29, 25, "ghost"), captured: true };
  const picks = new Set<number>();
  for (let seed = 1; seed <= 128; seed++) {
    const pick = chooseExposureZone([], [1, 2], seed);
    assert.equal(pick, chooseExposureZone([absent, captured], [1, 2], seed));
    picks.add(pick);
  }
  assert.ok(picks.size > 1);
});
