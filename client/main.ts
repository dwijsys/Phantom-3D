import "./style.css";
import { Client, type Room } from "@colyseus/sdk";
import { initPhysics } from "../shared/physics";
import {
  type Snapshot,
  type Player,
  type CaptureResult,
} from "../shared/types";
import { ZONES, zoneAt } from "../shared/world";
import { View, type Settings } from "./view";
import { zoneAlert } from "./zone-alert";
const app = document.querySelector<HTMLElement>("#app")!,
  canvas = document.querySelector<HTMLCanvasElement>("#world")!;
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const read = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
let settings: Settings = {
  quality: "medium",
  scale: 1,
  sensitivity: 1,
  volume: 0.45,
  adaptive: true,
};
try {
  settings = { ...settings, ...JSON.parse(read("hush-settings", "{}")) };
} catch {}
let view: View,
  room: Room | undefined,
  state: Snapshot | undefined,
  screen = "home",
  previous = "home",
  busy = false,
  intentional = false,
  latency = 0,
  lastPhase = "",
  lastZone = "",
  lastGate = "",
  lobbyKey = "",
  connectionEpoch = 0,
  tutorial = new Set<string>(),
  introAfter: (() => void) | undefined;
const steps = [
  ["move", "Move through the district", "W A S D"],
  ["camera", "Look around", "MOUSE"],
  ["sprint", "Sprint while moving", "SHIFT"],
  ["crouch", "Lower your profile", "CTRL"],
  ["jump", "Clear a gap", "SPACE"],
  ["ability", "Cast an Echo Decoy", "Q"],
  ["interact", "Approach the blue beacon and interact", "E"],
];
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string) {
  const el = document.querySelector<HTMLElement>("#toast")!;
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4500);
}
const brand = `<div class="brand"><img class="brand-mark" src="/favicon.svg" alt="" width="43" height="43"><span>HUSH<small>DESKTOP EDITION</small></span></div>`;
const header = () =>
  `<header>${brand}<div class="top-status"><i></i> THE FORGOTTEN DISTRICT <span>01 / NIGHTFALL</span></div><button class="icon" data-action="settings" aria-label="Settings">⚙</button></header>`;
const button = (label: string, action: string, cls = "") =>
  `<button class="${cls}" data-action="${action}">${label}</button>`;
const controls = `<div class="control-grid"><span><kbd>WASD</kbd> Move</span><span><kbd>MOUSE</kbd> Look</span><span><kbd>SHIFT</kbd> Sprint</span><span><kbd>CTRL</kbd> Crouch</span><span><kbd>SPACE</kbd> Jump</span><span><kbd>Q</kbd> Ability</span><span><kbd>E</kbd> Capture / interact</span><span><kbd>V</kbd> Switch shoulder</span><span><kbd>ESC</kbd> Pause / settings</span></div>`;
function render() {
  document.body.dataset.screen = screen;
  if (screen === "home") {
    app.innerHTML = `${header()}<section class="hero"><div class="eyebrow"><span></span> A MULTIPLAYER GAME OF HIDE & SEEK</div><h1>HIDE.<br>HUNT.<br><em>SURVIVE.</em></h1><p>The streets remember. The shadows don't forgive.<br>Enter the Forgotten District. Choose your moment.</p><div class="hero-actions">${button("ENTER THE DISTRICT <span>↗</span>", "play", "primary large")}${button("HOW TO PLAY <span>→</span>", "help", "ghost")}</div><div class="hero-meta"><span>02—04 PLAYERS</span><i></i><span>12 MINUTES</span><i></i><span>ONE DISTRICT</span></div></section><aside class="location"><div class="location-line"></div><small>YOUR NEXT HIDING PLACE</small><h2>The Forgotten<br>District</h2><p>08 zones. Shifting safehouses.<br>Nowhere stays safe forever.</p><span class="coordinates">SECTOR 07 &nbsp; / &nbsp; AFTER DARK</span></aside><footer><span>STAY QUIET. STAY MOVING.</span><nav>${button("REPLAY INTRO", "intro")}${button("CREDITS", "credits")}</nav><span class="desktop">⌨ &nbsp; KEYBOARD + MOUSE</span></footer>`;
  } else if (screen === "play") {
    app.innerHTML = `${header()}<section class="panel menu"><div class="eyebrow">PRIVATE MULTIPLAYER</div><h2>Enter the district.</h2><p>Bring your friends. Leave no trace.</p><label>YOUR CALLSIGN<input id="nickname" maxlength="16" minlength="2" placeholder="Choose a nickname" value="${escape(read("hush-name", ""))}" autocomplete="nickname"></label><div class="menu-buttons">${button("CREATE PRIVATE ROOM <span>↗</span>", "create", "primary")}<div class="divider">OR JOIN YOUR FRIENDS</div><label>ROOM CODE<input id="code" maxlength="6" placeholder="ABCDEF" autocapitalize="characters" spellcheck="false"></label>${button("JOIN ROOM <span>→</span>", "join")}${sessionStorage.getItem("hush-token") ? button("RECONNECT TO LAST ROOM", "reconnect", "ghost") : ""}${button("← BACK", "home", "ghost")}</div><p class="muted">2–4 players · Invite only · No account needed</p></section>`;
  } else if (screen === "lobby" && state) {
    const me = state.players.find((p) => p.id === room?.sessionId);
    app.innerHTML = `${header()}<section class="lobby"><div class="panel lobby-main"><div class="eyebrow">YOUR PRIVATE FREQUENCY</div><h2>Assemble your crew.</h2><p>Everyone enters together. Only one side gets out.</p><div class="room-code"><div><small>ROOM CODE</small><strong>${state.code}</strong></div>${button("COPY CODE ⧉", "copy")}</div><div class="roster">${state.players.map((p) => `<div class="player-row"><div class="avatar-icon">${escape(p.name[0])}</div><div><strong>${escape(p.name)} ${p.id === room?.sessionId ? "<small>YOU</small>" : ""}</strong><small>${p.id === state!.host ? "HOST" : "PLAYER"} · ${p.connected ? "CONNECTED" : "RECONNECTING"}</small></div><span class="ready ${p.ready ? "yes" : ""}">${p.ready ? "READY" : "NOT READY"}</span></div>`).join("")}${Array.from({ length: 4 - state.players.length }, () => '<div class="player-row empty"><span>＋</span> Waiting for a friend…</div>').join("")}</div><div class="lobby-actions">${button(me?.ready ? "UNREADY" : "I’M READY", "ready", "primary")}${state.host === room?.sessionId ? button("START MATCH →", "start", state.players.length < 2 || !state.players.every((p) => p.ready && p.connected) ? "inactive" : "") : ""}</div><p class="muted">${state.players.length}/4 connected · All players must be ready.</p>${button("← LEAVE ROOM", "leave", "ghost")}</div><aside class="panel briefing"><span class="tag">FIELD BRIEFING</span><h3>Know your role.</h3><div class="role-card blue"><span>01 / GHOST</span><h4>Become a rumor.</h4><p>Hide, relocate, and mislead. Survive until the clock runs out.</p><small>Q &nbsp; ECHO DECOY</small></div><div class="role-card red"><span>02 / SEEKER</span><h4>Trust your instincts.</h4><p>Follow the signals. Get close. Capture every Ghost.</p><small>Q &nbsp; SEEKER PULSE</small></div>${button(me?.onboarded ? "REPLAY TRAINING" : "COMPLETE OR SKIP TRAINING", "tutorial", "ghost")}<p class="muted">Roles are assigned when the host starts.</p></aside></section>`;
  } else if (screen === "help" || screen === "credits") {
    app.innerHTML = `${header()}<section class="panel wide"><div class="eyebrow">${screen === "help" ? "FIELD MANUAL" : "ORIGINAL BY DESIGN"}</div><h2>${screen === "help" ? "Silence is a strategy." : "Made for the chase."}</h2>${screen === "help" ? `<p>One Seeker hunts the Ghosts through eight connected zones. Ghosts get a 30-second head start. A match lasts 12 minutes including hiding time. If one Ghost survives, the Ghosts win.</p><div class="info-columns"><div><h3>Moving Hideouts</h3><p>A 30-second warning precedes zone exposure. Ghosts inside become detectable for 20 seconds. Move early; escape routes stay open.</p></div><div><h3>Small advantages</h3><p>Ghosts get three decoys. Pulse reveals an approximate signal within 18 meters. Optional missions shorten your ability cooldown by five seconds.</p></div></div>${controls}${button("INTERACTIVE TRAINING →", "tutorial", "primary")}` : `<p>HUSH · Desktop Edition</p><p>Original district, modular architecture, characters, procedural animation, and synthesized audio created for this project.</p><p>Built with Three.js, Rapier, Colyseus, TypeScript, and Vite. See THIRD_PARTY.md for licenses. No external art or music assets.</p>`}${button("← BACK", "back", "ghost")}</section>`;
  } else if (screen === "settings") {
    app.innerHTML = `${header()}<section class="panel menu"><div class="eyebrow">MAKE IT YOURS</div><h2>Settings.</h2><label>GRAPHICS PRESET<select id="quality">${["low", "medium", "high"].map((q) => `<option value="${q}" ${q === settings.quality ? "selected" : ""}>${q.toUpperCase()}</option>`).join("")}</select></label><label>RESOLUTION SCALE <output id="scale-value">${Math.round(settings.scale * 100)}%</output><input id="scale" type="range" min="0.5" max="1.25" step="0.05" value="${settings.scale}"></label><label>MOUSE SENSITIVITY<input id="sensitivity" type="range" min="0.3" max="2.5" step="0.1" value="${settings.sensitivity}"></label><label>MASTER VOLUME<input id="volume" type="range" min="0" max="1" step="0.05" value="${settings.volume}"></label><label class="check"><input id="adaptive" type="checkbox" ${settings.adaptive ? "checked" : ""}> Adaptive resolution</label><div class="menu-buttons">${button("TOGGLE FULLSCREEN ⛶", "fullscreen")}${button(view.playing ? "RESUME →" : "SAVE & RETURN →", "back", "primary")}${view.playing ? button(view.practice ? "FINISH / SKIP TRAINING" : "LEAVE MATCH", view.practice ? "finish-tutorial" : "leave", "ghost") : ""}</div><p class="muted">Matches continue while paused. Medium is the recommended starting point for integrated graphics.</p></section>`;
  } else if (screen === "intro") {
    app.innerHTML = `<section class="cinematic"><div class="eyebrow">HUSH / THE FORGOTTEN DISTRICT</div><h2 id="story">The Forgotten District was once peaceful.</h2><p id="story-sub">Then the disappearances began.</p><div class="story-progress"><span id="story-progress"></span></div>${button("SKIP INTRO →", "end-intro", "ghost")}</section>`;
    startStory();
  } else if (screen === "game" || screen === "tutorial") {
    app.innerHTML = `<div id="hud"></div><div class="crosshair">·</div><div class="game-bottom"><span><kbd>WASD</kbd> MOVE &nbsp; <kbd>SHIFT</kbd> SPRINT &nbsp; <kbd>CTRL</kbd> CROUCH &nbsp; <kbd>SPACE</kbd> JUMP</span><span><kbd>Q</kbd> ABILITY &nbsp; <kbd>E</kbd> CAPTURE &nbsp; <kbd>ESC</kbd> SETTINGS</span></div><button class="lock-hint" data-action="lock">CLICK TO ENTER · MOUSE TO LOOK</button>${screen === "tutorial" ? '<div id="training" class="panel training"></div>' : ""}`;
    updateHUD();
  } else if (screen === "results" && state) {
    const me = state.players.find((p) => p.id === room?.sessionId),
      won = me?.role === state.winner;
    app.innerHTML = `${header()}<section class="panel results"><div class="eyebrow">DISTRICT SECURED · MATCH COMPLETE</div><h2 class="${state.winner === "ghost" ? "blue-text" : "red-text"}">${state.winner === "ghost" ? "THE GHOSTS SURVIVE." : "THE HUNT IS OVER."}</h2><p>${won ? "You made the difference." : "The district keeps its secrets. Try again."}</p><div class="result-stats"><div><strong>${formatTime(state.elapsed)}</strong><small>TIME IN THE DISTRICT</small></div><div><strong>${state.players.filter((p) => p.captured).length}</strong><small>GHOSTS CAPTURED</small></div></div>${state.players.map((p) => `<div class="player-row"><strong>${escape(p.name)}</strong><span>${p.role.toUpperCase()}</span><span>${p.role === "ghost" ? (p.captured ? "CAPTURED" : "SURVIVED") : `${p.captures} CAPTURES`}</span></div>`).join("")}<div class="menu-buttons">${state.host === room?.sessionId ? button("REMATCH · RETURN TO LOBBY →", "rematch", "primary") : "<p>Waiting for the host to return everyone to the lobby.</p>"}${button("LEAVE ROOM", "leave", "ghost")}</div></section>`;
  }
  if (busy) app.querySelectorAll("button").forEach((b) => (b.disabled = true));
}
function go(next: string) {
  if (next === "settings") {
    previous = screen;
    view.paused = true;
    view.resetInput();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  screen = next;
  render();
}
function formatTime(s: number) {
  return `${Math.floor(Math.max(0, s) / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(Math.max(0, s) % 60)
    .toString()
    .padStart(2, "0")}`;
}
function missionText(p: Player) {
  const m = p.mission;
  if (!m) return "";
  const target = ZONES[m.zone]?.name;
  return (
    {
      "Silent Passage": `Reach ${target} without sprinting.`,
      Safehouse: `Stay undetected in ${target} for 12 seconds.`,
      "False Trail": "Use a decoy within 20 m of a Seeker.",
      "District Runner": `During a warning, reach ${target}.`,
      "Search Sweep": `Investigate ${target}.`,
      "Signal Investigation": `Use Pulse in ${target}.`,
      Intercept: "Capture during a zone warning or exposure.",
      "Clean Capture": "Capture without an active Pulse signal.",
    } as Record<string, string>
  )[m.type];
}
function updateHUD() {
  if (screen === "tutorial") {
    const el = document.querySelector("#training");
    if (el)
      el.innerHTML = `<div class="eyebrow">FIELD TRAINING · ${tutorial.size}/7</div><h3>Learn to disappear.</h3>${steps.map(([id, text, key]) => `<div class="training-step ${tutorial.has(id) ? "done" : ""}"><span>${tutorial.has(id) ? "✓" : "○"}</span><span>${text}</span><kbd>${key}</kbd></div>`).join("")}<p class="muted">Find the blue beacon just east of your starting position. Press Esc to finish or skip training.</p>${button(tutorial.size === 7 ? "COMPLETE TRAINING →" : "SKIP TRAINING →", "finish-tutorial", "primary")}`;
  }
  const hud = document.querySelector("#hud");
  if (!hud) return;
  const p = state?.players.find((p) => p.id === room?.sessionId),
    active = screen === "game" && state && p;
  const role = active ? p.role : "ghost",
    stamina = view.body?.stamina ?? 100;
  const alert = active ? zoneAlert(state!, room?.sessionId ?? "") : null;
  hud.innerHTML = `<div class="hud-top"><div class="hud-role ${role}"><small>${screen === "tutorial" ? "PRACTICE MODE" : p?.captured ? "SPECTATING" : state?.phase === "hiding" ? "HIDING HEAD START" : "YOUR ROLE"}</small><strong>${role.toUpperCase()}</strong><span>${screen === "tutorial" ? "Learn at your own pace" : state?.phase === "hiding" ? (role === "seeker" ? "Wait here. Ghosts are hiding." : "Find cover before the hunt begins.") : p?.captured ? "Follow the surviving Ghosts." : role === "ghost" ? "Stay alive. Keep moving." : "Find and capture every Ghost."}</span></div><div class="timer ${state?.phase === "final" ? "urgent" : ""}"><small>${state?.phase === "hiding" ? "HUNT BEGINS IN" : state?.phase === "final" ? "FINAL HUNT" : "TIME REMAINING"}</small><strong>${screen === "tutorial" ? "∞" : formatTime(state?.phase === "hiding" ? 30 - (state?.elapsed ?? 0) : (state?.remaining ?? 720))}</strong><small>${active ? state!.players.filter((p) => p.role === "ghost" && !p.captured).length : 1} GHOSTS REMAIN</small></div><div class="hud-location"><small>CURRENT ZONE</small><strong>${ZONES[zoneAt(view.visual.x, view.visual.z)].name}</strong><span>${latency} ms · ${view.fps.toFixed(0)} FPS</span></div></div>${alert ? `<div class="zone-warning ${state!.zoneStage}${alert.urgent ? " urgent" : ""}" role="status"><span>◈</span> ${escape(alert.heading)}<small>${escape(alert.detail)}</small></div>` : ""}<div class="hud-bottom"><div class="mission"><small>OPTIONAL OBJECTIVE</small><strong>${active ? (p.mission?.title ?? "Stay focused") : "Your first steps"}</strong><p>${active ? missionText(p) : "Complete the field training checklist."}</p>${active && p.mission ? `<div class="progress"><i style="width:${(p.mission.progress / p.mission.goal) * 100}%"></i></div><small>${p.mission.done ? "COMPLETE · COOLDOWN REDUCED" : `${Math.floor(p.mission.progress)} / ${p.mission.goal}`}</small>` : ""}</div><div class="ability"><kbd>Q</kbd><div><strong>${role === "ghost" ? "ECHO DECOY" : "SEEKER PULSE"}</strong><small>${active && p.cooldown > 0 ? `${Math.ceil(p.cooldown)}s cooldown` : active && role === "ghost" ? `${p.charges} charges remaining` : "READY"}</small></div><div class="stamina"><span>STAMINA</span><div class="progress"><i style="width:${stamina}%"></i></div></div></div></div>`;
  const hint = document.querySelector<HTMLElement>(".lock-hint");
  if (hint)
    hint.style.display =
      document.pointerLockElement === canvas ? "none" : "block";
}
let storyTimer: ReturnType<typeof setInterval> | undefined;
function startStory() {
  clearInterval(storyTimer);
  const lines = [
    [
      "The Forgotten District was once peaceful.",
      "Then the disappearances began.",
    ],
    [
      "Now two groups enter its streets.",
      "The Ghosts must survive. The Seekers must find them.",
    ],
    [
      "But the district is unstable.",
      "Hiding places become exposed. Safe routes change. Every decision matters.",
    ],
    ["When the final countdown begins…", "No hiding place stays safe forever."],
    ["Hide. Hunt. Survive.", "Welcome to the Forgotten District."],
  ];
  let i = 0;
  storyTimer = setInterval(() => {
    if (screen !== "intro") {
      clearInterval(storyTimer);
      return;
    }
    i++;
    if (i >= lines.length) {
      endIntro();
      return;
    }
    document.querySelector("#story")!.textContent = lines[i][0];
    document.querySelector("#story-sub")!.textContent = lines[i][1];
    (document.querySelector("#story-progress") as HTMLElement).style.width =
      `${(i + 1) * 20}%`;
  }, 3500);
}
function endIntro() {
  clearInterval(storyTimer);
  save("hush-intro", "1");
  const after = introAfter;
  introAfter = undefined;
  if (after) after();
  else go(room ? "lobby" : "home");
}
function finishTraining() {
  save("hush-trained", "1");
  room?.send("onboard");
  view.stop();
  go(room ? "lobby" : "home");
}
function nickname() {
  const name = (
    document.querySelector<HTMLInputElement>("#nickname")?.value ??
    read("hush-name", "")
  ).trim();
  if (!/^[\p{L}\p{N} _-]{2,16}$/u.test(name))
    throw Error(
      "Choose a callsign with 2–16 letters, numbers, spaces, underscores or dashes.",
    );
  save("hush-name", name);
  return name;
}
function network() {
  let endpoint = import.meta.env.VITE_SERVER_URL;
  if (!endpoint && import.meta.env.DEV)
    endpoint = `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:2567`;
  if (!endpoint)
    throw Error(
      "Multiplayer endpoint is not configured. Set VITE_SERVER_URL when deploying.",
    );
  if (location.protocol === "https:" && !endpoint.startsWith("wss://"))
    throw Error("A secure WSS game server is required.");
  return new Client(endpoint);
}
function attach(r: Room) {
  connectionEpoch++;
  // Recreate prediction state on the first active snapshot, including when
  // reconnecting without a page reload.
  view.stop();
  r.reconnection.enabled = false;
  room = r;
  intentional = false;
  sessionStorage.setItem("hush-token", r.reconnectionToken);
  view.send = (type, data) => r.send(type, data);
  lastPhase = "";
  lobbyKey = "";
  lastZone = "";
  r.onMessage("snapshot", (s: Snapshot) => {
    if (room !== r) return;
    state = s;
    const zoneKey = `${s.zone}:${s.zoneStage}`;
    if (zoneKey !== lastZone) {
      lastZone = zoneKey;
      const alert = zoneAlert(s, r.sessionId);
      if (alert) {
        view.audio.play(s.zoneStage === "exposed" ? "exposure" : "warning");
        toast(`${alert.heading} · ${alert.detail}`);
      }
    }
    if (
      s.mapSeed &&
      ["loading", "hiding", "hunt", "final"].includes(s.phase) &&
      s.mapSeed !== view.mapSeed
    )
      view.setMap(s.mapSeed);
    if (s.gateState && s.gateState !== lastGate) {
      if (s.gateState === "warning")
        toast(
          "A courtyard gate will close in 10 seconds. Use the open paths around it.",
        );
      else if (s.gateState === "closed")
        toast("Courtyard gate closed. Routes around it remain open.");
      else if (lastGate === "closed") toast("Courtyard gate reopened.");
      lastGate = s.gateState;
    }
    const me = s.players.find((p) => p.id === r.sessionId);
    if (!me) return;
    if (s.phase !== lastPhase) {
      lastPhase = s.phase;
      if (s.phase === "loading") {
        view.start(r.sessionId);
        screen = "game";
        render();
        r.send("loaded");
        toast(
          `You are a ${me.role.toUpperCase()}. ${me.role === "ghost" ? "Survive the hunt." : "Capture every Ghost."}`,
        );
      }
      if (s.phase === "lobby" && !view.practice) {
        view.stop();
        go("lobby");
      }
      if (s.phase === "results") {
        view.stop();
        view.audio.play("win");
        go("results");
      }
      if (s.phase === "hunt")
        toast("The hunt has begun. Seekers are released.");
      if (s.phase === "final") {
        toast("Final hunt. Two minutes remain.");
        view.audio.play("warning");
      }
    }
    if (["hiding", "hunt", "final"].includes(s.phase) && !view.playing) {
      view.start(r.sessionId);
      go("game");
    }
    view.receive(s);
    if (s.phase === "lobby" && screen === "lobby") {
      const key = JSON.stringify([
        s.host,
        s.players.map((p) => [p.id, p.name, p.ready, p.onboarded, p.connected]),
      ]);
      if (key !== lobbyKey) {
        lobbyKey = key;
        render();
      }
    }
  });
  r.onMessage("capture-result", (result: CaptureResult) => {
    if (room !== r || result === "captured") return;
    const messages: Record<Exclude<CaptureResult, "captured">, string> = {
      unavailable: "Capture is available during the hunt.",
      "seeker-only":
        "Only Seekers can capture. As a Ghost, hide or use Q for a decoy.",
      hiding: "Wait for the hiding countdown to finish before capturing.",
      cooldown: "Ghost captured. Wait a moment before catching another.",
      "out-of-range":
        "Get closer to a Ghost (about 2 metres), then press E once.",
      blocked:
        "A wall or obstacle is blocking capture. Get a clear path to the Ghost.",
    };
    toast(messages[result]);
  });
  r.onMessage(
    "event",
    (event: { text?: string; kind: string; id?: string }) => {
      if (room !== r) return;
      if (event.text) toast(event.text);
      if (["capture", "ability"].includes(event.kind)) {
        const actor = state?.players.find((p) => p.id === event.id);
        const pan = actor ? (actor.x - view.visual.x) / 18 : 0;
        view.audio.play(event.kind, pan);
        const a = view.avatars.get(event.id ?? "");
        if (event.id)
          view.actions.set(event.id, {
            kind: event.kind,
            until: view.time + 0.5,
          });
      }
    },
  );
  r.onMessage("pong", (t: number) => {
    if (room !== r) return;
    latency = Math.round(performance.now() - t);
  });
  r.onError((_code, message) => {
    if (room === r) toast(message ?? "Connection error.");
  });
  r.onLeave(() => {
    if (room === r && !intentional) {
      room = undefined;
      view.send = undefined;
      view.resetInput();
      view.paused = true;
      toast("Connection lost. Reconnecting…");
      void reconnect();
    }
  });
  if (read("hush-trained", "") === "1") r.send("onboard");
  go("lobby");
}
let reconnecting = false;
async function reconnect() {
  if (reconnecting) return;
  const token = sessionStorage.getItem("hush-token");
  if (!token) {
    toast("No previous room to reconnect to.");
    return;
  }
  reconnecting = true;
  const epoch = connectionEpoch;
  try {
    for (let i = 0; i < 4; i++) {
      if (epoch !== connectionEpoch) return;
      try {
        const r = await network().reconnect(token);
        if (epoch !== connectionEpoch) {
          await r.leave();
          return;
        }
        attach(r);
        view.paused = false;
        toast("Reconnected to your room.");
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
    if (epoch !== connectionEpoch) return;
    sessionStorage.removeItem("hush-token");
    room = undefined;
    state = undefined;
    view.stop();
    go("play");
    toast("The room is no longer available. Create a new room to play again.");
  } finally {
    reconnecting = false;
  }
}
app.addEventListener("click", async (e) => {
  const action = (e.target as HTMLElement).closest<HTMLElement>("[data-action]")
    ?.dataset.action;
  if (!action) return;
  view?.audio.unlock();
  view?.audio.play("click");
  try {
    if (action === "play" || action === "home") {
      go(action);
      return;
    }
    if (["help", "credits"].includes(action)) {
      previous = screen;
      go(action);
      return;
    }
    if (action === "settings") {
      go("settings");
      return;
    }
    if (action === "back") {
      if (view.playing) {
        view.paused = false;
        go(view.practice ? "tutorial" : "game");
        await canvas.requestPointerLock();
      } else go(room ? "lobby" : previous === "play" ? "play" : "home");
      return;
    }
    if (action === "fullscreen") {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      return;
    }
    if (action === "intro") {
      introAfter = undefined;
      go("intro");
      return;
    }
    if (action === "end-intro") {
      endIntro();
      return;
    }
    if (action === "tutorial") {
      if (state && state.phase !== "lobby") return;
      tutorial = new Set();
      view.start("practice", true);
      view.send = undefined;
      go("tutorial");
      const { Mesh, OctahedronGeometry, MeshBasicMaterial } = await import(
        "three"
      );
      if (!view.scene.getObjectByName("practice-beacon")) {
        const beacon = new Mesh(
          new OctahedronGeometry(0.5),
          new MeshBasicMaterial({ color: "#65dfff" }),
        );
        beacon.position.set(3, 1.4, 10);
        beacon.name = "practice-beacon";
        view.scene.add(beacon);
      }
      if (screen === "tutorial" && !view.paused)
        await canvas.requestPointerLock();
      return;
    }
    if (action === "finish-tutorial") {
      finishTraining();
      if (room) view.send = (type, data) => room!.send(type, data);
      return;
    }
    if (action === "lock") {
      view.paused = false;
      await canvas.requestPointerLock();
      return;
    }
    if (action === "leave") {
      if (view.practice) {
        view.stop();
        go(room ? "lobby" : "home");
        if (room) view.send = (type, data) => room!.send(type, data);
        return;
      }
      intentional = true;
      connectionEpoch++;
      sessionStorage.removeItem("hush-token");
      const r = room;
      room = undefined;
      view.send = undefined;
      state = undefined;
      view.stop();
      await r?.leave();
      go("home");
      return;
    }
    if (action === "copy") {
      await navigator.clipboard.writeText(state!.code);
      toast("Room code copied. Send it to your friends.");
      return;
    }
    if (action === "ready") {
      const p = state?.players.find((p) => p.id === room?.sessionId);
      if (!p?.onboarded) {
        toast("Complete or skip field training before marking ready.");
        (
          app.querySelector('[data-action="tutorial"]') as HTMLButtonElement
        )?.click();
        return;
      }
      if (!read("hush-intro", "") && !p.ready) {
        introAfter = () => {
          go("lobby");
          room?.send("ready");
        };
        go("intro");
      } else room?.send("ready");
      return;
    }
    if (action === "start") {
      room?.send("start");
      return;
    }
    if (action === "rematch") {
      room?.send("lobby");
      return;
    }
    if (action === "reconnect") {
      await reconnect();
      return;
    }
    if (action === "create" || action === "join") {
      const name = nickname(),
        code = document
          .querySelector<HTMLInputElement>("#code")
          ?.value.toUpperCase()
          .trim();
      if (action === "join" && !/^[A-Z2-9]{6}$/.test(code ?? ""))
        throw Error("Enter the six-character room code.");
      busy = true;
      render();
      try {
        const client = network();
        attach(
          action === "create"
            ? await client.create("hush", { name })
            : await client.joinById(code!, { name }),
        );
      } finally {
        busy = false;
        render();
      }
    }
  } catch (error) {
    busy = false;
    render();
    toast(
      error instanceof Error
        ? error.message
        : "Unable to complete this action. Please try again.",
    );
  }
});
app.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (screen !== "settings") return;
  if (el.id === "quality") settings.quality = el.value as Settings["quality"];
  if (["scale", "sensitivity", "volume"].includes(el.id))
    settings[el.id as "scale" | "sensitivity" | "volume"] = Number(el.value);
  if (el.id === "adaptive") settings.adaptive = el.checked;
  save("hush-settings", JSON.stringify(settings));
  view.applySettings(settings);
  const out = document.querySelector("#scale-value");
  if (out) out.textContent = `${Math.round(settings.scale * 100)}%`;
});
async function boot() {
  if (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    matchMedia("(pointer: coarse) and (hover: none)").matches
  ) {
    app.innerHTML =
      '<section class="panel menu"><h2>Desktop only.</h2><p>HUSH requires a desktop or laptop browser with a keyboard and mouse. Open it in Chrome or Edge on Windows.</p></section>';
    return;
  }
  app.innerHTML =
    '<section class="loading-screen"><div class="brand-mark">P∕</div><h2>Building the district.</h2><p>Preparing physics, streets, and shadows…</p></section>';
  try {
    await initPhysics();
    view = new View(canvas, settings);
    view.onAction = (a) => {
      if (view.practice && !tutorial.has(a)) {
        tutorial.add(a);
        updateHUD();
      }
    };
    view.onPause = () => {
      if (view.playing && screen !== "settings") go("settings");
    };
    view.onError = (text) => toast(text);
    render();
    setInterval(() => {
      if (room) room.send("ping", performance.now());
    }, 1000);
    // Network snapshots update state; redraw the HUD at a bounded rate instead
    // of rebuilding its entire DOM for every packet.
    setInterval(() => {
      if (view.playing && !document.hidden) updateHUD();
    }, 200);
    Object.assign(window, {
      hushMetrics: () => ({
        ...view.metrics(),
        latency,
        serverMs: state?.serverMs ?? 0,
        heapBytes: (performance as any).memory?.usedJSHeapSize ?? null,
      }),
      hushQA: () => ({
        screen,
        phase: state?.phase,
        mapSeed: state?.mapSeed,
        coverLoaded: view.coverLoaded,
        gateState: state?.gateState,
        room: state?.code,
        player: state?.players.find((p) => p.id === room?.sessionId),
        players: state?.players,
        position: view.body?.body.translation(),
        tutorial: [...tutorial],
      }),
    });
  } catch (error) {
    app.innerHTML = `<section class="panel menu"><h2>The district couldn't load.</h2><p>${escape(error instanceof Error ? error.message : "WebGL initialization failed.")}</p><p>Enable hardware acceleration in your desktop browser, then reload.</p><button onclick="location.reload()">RETRY</button></section>`;
  }
}
void boot();
