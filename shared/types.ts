import type { Vec } from "./world";
export type Role = "ghost" | "seeker";
export type Phase =
  | "lobby"
  | "loading"
  | "hiding"
  | "hunt"
  | "final"
  | "results";
export type Input = {
  seq: number;
  x: number;
  z: number;
  yaw: number;
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
};
export interface Mission {
  type: string;
  title: string;
  zone: number;
  progress: number;
  goal: number;
  done: boolean;
}
export interface Player extends Vec {
  id: string;
  name: string;
  role: Role;
  ready: boolean;
  onboarded: boolean;
  loaded: boolean;
  connected: boolean;
  captured: boolean;
  yaw: number;
  stamina: number;
  cooldown: number;
  charges: number;
  ack: number;
  moving: number;
  crouching: boolean;
  grounded: boolean;
  coyote: number;
  buffer: number;
  lastJump: boolean;
  vy: number;
  vx: number;
  vz: number;
  captures: number;
  mission: Mission | null;
  revealed: number;
  action: string;
}
export interface Signal {
  id: string;
  x: number;
  z: number;
  expires: number;
  kind: "echo" | "pulse" | "exposure";
}
export interface Snapshot {
  code: string;
  mapSeed?: number;
  gateState?: "open" | "warning" | "closed";
  host: string;
  phase: Phase;
  players: Player[];
  remaining: number;
  elapsed: number;
  zone: number;
  zoneStage: "quiet" | "warning" | "exposed";
  zoneTime: number;
  winner: string;
  signals: Signal[];
  tick: number;
  serverMs: number;
}
export const EMPTY_INPUT: Input = {
  seq: 0,
  x: 0,
  z: 0,
  yaw: 0,
  sprint: false,
  crouch: false,
  jump: false,
};
export const TICK = 1 / 30;
export const CAPTURE_RANGE = 2.35;
export type CaptureResult =
  | "captured"
  | "unavailable"
  | "seeker-only"
  | "hiding"
  | "cooldown"
  | "out-of-range"
  | "blocked";
