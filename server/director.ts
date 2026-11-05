import { ZONES, zoneAt } from "../shared/world";
import type { Player } from "../shared/types";

// Exposure is already a team-asymmetric mechanic, so do not select zones by
// ghost location. Use both teams' activity equally and protect active chases.
export function chooseExposureZone(
  players: Iterable<Player>,
  recent: readonly number[],
  seed: number,
): number {
  const active = [...players].filter((p) => p.connected && !p.captured);
  const chases = new Set<number>();
  for (const p of active) {
    for (const other of active) {
      if (
        p.role !== other.role &&
        Math.hypot(p.x - other.x, p.z - other.z) < 12
      ) {
        chases.add(zoneAt(p.x, p.z));
        chases.add(zoneAt(other.x, other.z));
      }
    }
  }
  const candidates = ZONES.map((_, i) => i).filter(
    (i) => !recent.slice(-2).includes(i) && !chases.has(i),
  );
  const pool = candidates.length
    ? candidates
    : ZONES.map((_, i) => i).filter((i) => !recent.slice(-2).includes(i));
  let n = seed >>> 0;
  n ^= n << 13;
  n ^= n >>> 17;
  n ^= n << 5;
  return pool[(n >>> 0) % pool.length];
}
