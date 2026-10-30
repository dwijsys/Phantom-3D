# PHANTOM 3D — Desktop Edition

**HIDE. HUNT. SURVIVE.** An original private-room hide-and-seek game for 2–4 desktop players, built in Codex Cloud. Three.js renders the Forgotten District; Rapier drives shared character physics; Colyseus hosts the authoritative game simulation.

## Play

Open the deployed frontend in Chrome or Edge on a desktop/laptop with a keyboard and mouse. Create a room, share the six-character code, and invite a friend. Complete or skip field training, mark everyone ready, and let the host start. Ghosts get 30 seconds to hide; a match lasts 12 minutes including that head start. Seekers capture with a single E press within 2.35 meters and unobstructed line of sight. Misses show a reason and do not consume the capture cooldown; successful captures update both players immediately. Surviving Ghosts win at timeout. The host can return everyone to the lobby for a rematch.

No install or account is needed to play. Touch-only devices are rejected. The initial empty `sample.html` is retained; `index.html` is the application entry.

| Control      | Action                                 |
| ------------ | -------------------------------------- |
| WASD / mouse | Move / rotate the camera               |
| Shift / Ctrl | Sprint / crouch                        |
| Space        | Jump                                   |
| Q            | Echo Decoy (Ghost) / Pulse (Seeker)    |
| E            | Capture / practice beacon interaction  |
| V            | Switch camera shoulder                 |
| Esc          | Release mouse, pause menu and settings |

The match continues when a player opens settings. A captured Ghost spectates survivors. Refreshing offers reconnection for 20 seconds; expired rooms return to the play menu. Host departure transfers ownership. A backend restart ends in-memory rooms and requires a new room.

## Cloud development

All development and builds can run in the existing Codex Cloud checkout. The player's computer needs no development software. Do not create a Git worktree unless explicitly requested; cloud tasks are already isolated.

Node 22+ is required. In `/workspace/Phantom-3D`:

```sh
npm ci
npm run dev:server
# In a second cloud execution session:
npm run dev
```

The frontend development server uses port 5173 and connects to the same host on port 2567. `VITE_SERVER_URL` overrides this. Production requires an explicit WSS endpoint. `ALLOWED_ORIGINS` is a comma-separated exact list of permitted frontend origins. Shell environment variables must be supplied by the cloud or hosting platform; `.env.example` is documentation, and the backend does not automatically load dotenv files.

```sh
npm test
npm run build
npm start
# With the development servers running and Chromium installed:
npm run test:browser
```

Tests may require the cloud's supported elevated execution because browser, HTTP, WebSocket, and tsx IPC sockets are blocked in the command sandbox. `CHROMIUM_PATH` can select Chromium; `BASE_URL` can target a production frontend for browser tests. Generated screenshots and reports go into ignored `artifacts/`.

## Architecture

- `shared/world.ts`: eight zone centers, architecture and collision descriptions, spawn positions. Building fronts have physical doorways and accessible interiors.
- `shared/physics.ts`: fixed 30 Hz Rapier kinematic capsule controller, acceleration, gravity, jump buffering, coyote time, slope limits, autostep, ground snapping, stamina and crouch clearance.
- `server/game.ts`: deterministic-tick rules, phases, capture validation, abilities, mission progression, zone warnings, and per-viewer snapshots.
- `server/room.ts`: Colyseus private-room transport, player limits, host permissions, input budget, 20-second reconnection and snapshot distribution at 15 Hz.
- `client/view.ts`: input prediction and replay after authoritative acknowledgements, visual correction smoothing, remote interpolation, camera collision, procedural animation, presets and metrics.
- `client/world.ts`: original modular architecture, shared materials, instanced collision geometry, batched decorations, generated sign textures and original characters.
- `client/main.ts`: menus, onboarding, room flow, HUD, settings, reconnect and error states.

Clients send movement intent, never accepted positions, capture outcomes, roles, scores, or mission completion. Inputs have sequence bounds, normalization, finite-number checks, queue caps and message budgets. The server consumes at most one movement input per fixed tick. During the head start, Seekers receive no Ghost positions. During the hunt, obstructed or distant Ghost positions are withheld unless exposed. Pulse gives rounded approximate positions; it does not make hidden Ghost meshes visible. Names are validated server-side and escaped in UI.

## Missions and Moving Hideouts

Ghost missions: Silent Passage, Safehouse, False Trail, District Runner. Seeker missions: Search Sweep, Signal Investigation, Intercept, Clean Capture. One mission is active per player; completion subtracts five seconds from the ability cooldown, then a new mission arrives eight seconds later. Missions never determine the winner. District Runner waits for a warning and points to a separate safe zone.

Each event warns for 30 seconds, exposes a zone for 20 seconds, then rests. Final hunt reduces event spacing. Exposure reveals position but never eliminates or blocks players. The map stays traversable. Ghost decoys have three charges, a 24-second cooldown and eight-second drifting signals; Seeker Pulse has an 18-meter radius and 32-second cooldown.

## Performance

Low/Medium/High select render scale and shadows. Resolution scaling and bounded adaptive resolution are available. Static meshes are batched by material, repeating geometry is instanced, characters reuse geometry, and textures are small procedural signs. There are no downloaded model or music assets. Sound effects are synthesized with Web Audio after interaction.

`window.phantomMetrics()` exposes read-only frame-rate, frame-time, draw-call, triangle, geometry/texture counts, framebuffer size, network RTT, simulation tick time and heap information (where supported). `window.phantomQA()` exposes read-only state for browser tests. Neither API mutates server state.

The Render blueprint uses a Free backend and free Static Site with default `onrender.com` domains. Idle backend cold starts can delay the first room request.

See [deployment instructions](docs/DEPLOYMENT.md), [QA evidence](docs/QA.md), and [third-party licenses](THIRD_PARTY.md). Windows/Radeon 740M performance and public Render operation require validation on those actual targets.

### Exposure alerts

Each zone gets a 30-second warning before a 20-second exposure window. When the Warehouse (or another zone) is exposed, Seekers hear an alert and see the current number of exposed Ghosts there: “WAREHOUSE EXPOSED — 2 GHOSTS DETECTED — HUNT NOW!” Ghosts inside see “YOUR HIDING PLACE IS EXPOSED — MOVE!” The countdown stays on screen; the count updates as Ghosts leave or are caught. No occupant count is shown during the advance warning.
