import type { Snapshot } from "../shared/types";
import { ZONES, zoneAt } from "../shared/world";

export function zoneAlert(state: Snapshot, viewerId: string) {
  const zone = ZONES[state.zone];
  if (
    !zone ||
    state.zoneStage === "quiet" ||
    !["hiding", "hunt", "final"].includes(state.phase)
  )
    return null;
  const viewer = state.players.find((p) => p.id === viewerId);
  if (!viewer) return null;
  const inside =
    viewer.role === "ghost" &&
    !viewer.captured &&
    zoneAt(viewer.x, viewer.z) === state.zone;
  const seconds = Math.max(0, Math.ceil(state.zoneTime));
  const name = zone.name.toUpperCase();
  if (state.zoneStage === "warning")
    return {
      heading: `${name} EXPOSES IN ${seconds}s`,
      detail: inside
        ? "YOUR HIDING PLACE IS NEXT — LEAVE BEFORE THE COUNTDOWN ENDS!"
        : viewer.role === "seeker"
          ? "Get ready to search. Ghost signals appear when exposure begins."
          : "Find cover in another zone. Escape routes stay open.",
      urgent: inside,
    };
  // Count only currently exposed, uncaptured Ghosts in this zone. Never infer
  // occupants from the hidden-coordinate sentinel or reveal them early.
  const count = state.players.filter(
    (p) =>
      p.role === "ghost" &&
      !p.captured &&
      p.revealed > 0 &&
      Math.abs(p.x) < 100 &&
      zoneAt(p.x, p.z) === state.zone,
  ).length;
  return {
    heading: `${name} EXPOSED — ${seconds}s LEFT`,
    detail:
      viewer.role === "seeker"
        ? count > 0
          ? `${count} ${count === 1 ? "GHOST DETECTED" : "GHOSTS DETECTED"} — HUNT NOW!`
          : "NO GHOSTS DETECTED HERE — KEEP SEARCHING!"
        : inside
          ? "YOUR HIDING PLACE IS EXPOSED — THE SEEKER CAN SEE YOU. MOVE!"
          : "Stay clear of the exposed zone. Keep hiding!",
    urgent: inside || (viewer.role === "seeker" && count > 0),
  };
}
