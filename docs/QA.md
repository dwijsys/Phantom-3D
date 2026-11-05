# QA report — HUSH

Cloud validation date: 30 October 2026. Source, dependencies, builds, simulation tests and browser tests were created and run inside Codex Cloud. The repository began with an empty `sample.html`.

## Current acceptance status

The game is playable in the cloud test environment. The user has supplied deployed Render URLs, but public HTTPS/WSS remains unverified from this environment; Render management access is unavailable. Windows 11 / Radeon 740M performance is not measured. These remain release acceptance requirements.

| Gate                  | Evidence                                                                                                                                                                                                               | Status                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Movement and camera   | Rapier grounding, acceleration, jump, wall collision/sliding, stamina, crouch/standing clearance and jump-state reconciliation tests; browser movement, look, sprint, crouch and jump                                  | Passed automated checks; subjective feel on target hardware unverified                  |
| Multiplayer           | Independent Colyseus clients over real WebSockets; server permissions, readiness, roles, acknowledged movement, reconnection and host transfer; independent Chromium browser contexts                                  | Passed cloud checks                                                                     |
| Complete match        | 21,600 fixed steps simulate a full 720-second four-player match; head start, hunt, final hunt, zone events, timeout result; browser capture, results and rematch                                                       | Passed                                                                                  |
| Map and missions      | All eight zone centers and eight building interiors are connected to the plaza in a capsule-clearance navigation grid; all eight mission types complete through server rules; capture line of sight and exposure tests | Passed automated checks; exhaustive human balance/playtesting unverified                |
| Performance           | Live browser metrics and full-duration server profile; batched architecture, instanced geometry, shared character geometry, pooled effects and adjustable render scale                                                 | Measured in cloud; hardware target unverified                                           |
| Production deployment | Lockfile installation, TypeScript check, Vite/esbuild bundles, compiled backend health and production-bundle browser tests                                                                                             | Passed locally in cloud; public Render HTTPS/WSS and Render restart behavior unverified |
| Final QA              | 18 automated tests, browser smoke flow, production dependency audit                                                                                                                                                    | See current run records below                                                           |

## Automated tests

`npm test`: **18 passed, 0 failed, 0 skipped**. Coverage includes:

- Character grounding, movement, stamina, jumping, crouching, walls and ceiling clearance.
- Onboarding/ready gate, host-only start, four-player cap and loading synchronization/timeout.
- Hidden Ghost coordinates during the head start, Seeker confinement and release, authoritative timeout and rematch reset.
- Capture phase/role/range/line-of-sight/cooldown checks, immediate retry after a miss, nearest-target selection and duplicate-capture prevention.
- Real WebSocket capture feedback and synchronized results after a single capture request.
- Hidden avatars snap to their current position when revealed, rather than interpolating from sentinel coordinates.
- Warehouse exposure alerts for Seekers and Ghosts, no early occupant disclosure, and updated counts after exit/capture.
- Decoy charges/cooldown, Pulse range, zone exposure without elimination, and all eight mission completion paths.
- Rejection of nonfinite/excessive movement intent, position injection, sequence abuse and oversized input queues.
- Map connectivity to all required zone centers and building interiors.
- Full 12-minute four-player simulation and accurate jump-state restoration before prediction replay.
- Real WebSocket room creation/joining, results synchronization, rematch, reconnect and host departure. This test injects **60 ms outbound message delay** and omits every fifth movement input. This is application-message impairment, not a claim of kernel-level packet-loss or Internet testing.

`npm run test:browser` uses two independent Chromium contexts against compiled production bundles. It checks all seven interactive tutorial actions, settings, creation/join by code, ready/intro, role assignment, a real 30-second head start, movement, Ghost-coordinate withholding, browser-refresh and automatic live-socket reconnect, capture-miss feedback, timed zone warning/exposure UI, single-key Seeker capture, synchronized results, and return to lobby for rematch. Browser errors fail the test. Screenshots and current results are in `artifacts/` (ignored generated files).

## Performance evidence

The browser uses Chromium's SwiftShader **software renderer** in Linux cloud, with two contexts active. It is not equivalent to a Radeon 740M. Low measured frame rates here do not establish target-hardware performance, and 60 FPS is not claimed. Frame-rate measurement uses actual elapsed frame time; rendering and physics time caps do not inflate this metric.

Current measured values are appended below from the latest successful run. Framebuffer resolution reflects adaptive resolution and preset scaling. Browser heap values exclude some WebAssembly/GPU allocations. The four-player server profile measures simulation CPU cost in one room, not production capacity under concurrent room load.

### Initial foreground baseline (29 October)

- Browser suite: passed, all seven tutorial actions observed, **0 browser runtime errors**; capture, results and rematch completed through player controls.
- Renderer: Chromium SwiftShader software rendering, Low preset, adaptive framebuffer **755 × 472**, five foreground samples after warmup.
- Frame rate: **6 FPS**, mean sampled frame time **162.06 ms**. This cloud renderer does not meet the 60 FPS target; the target GPU remains untested.
- Render work: **59 draw calls**, **10,926 triangles**, 72 geometries and 17 textures in the sampled view.
- Browser-reported JS heap: **16.88 MiB**; this is not total process/GPU/WASM memory.
- Local WebSocket RTT: **1 ms**. This is loopback latency, not Internet latency.
- Four-player simulation: **21,600 ticks / 720 simulated seconds**, mean tick **0.070 ms**, p95 **0.143 ms**, maximum **6.539 ms** in this run.

Machine-readable evidence: `artifacts/browser-report.json` and `artifacts/server-profile.json`. Screenshots: `artifacts/landing.png`, `tutorial.png`, `lobby.png`, `game.png`, and `results.png`. These are generated local artifacts, not public URLs.

## Build, audit and known limitations

- `npm ci --include=dev`: passed using the committed-format lockfile.
- `npm run build`: TypeScript, Vite and server esbuild succeeded. The cloud smoke frontend was built with an explicit local WebSocket endpoint. Render must rebuild with its actual public WSS endpoint.
- Production backend `/health`: HTTP 200 and `ok: true`.
- `npm audit --omit=dev`: zero known production vulnerabilities at the time checked. The initial Colyseus release was upgraded with its SDK and transport to remove the reported transitive advisory.
- Vite reports a large bundle: approximately 3.10 MB raw / 1.07 MB gzip JavaScript, including Rapier's embedded WASM. A redundant dynamic/static Three.js import warning is non-fatal. Further loading optimization is possible.
- Rapier emits a dependency-internal initialization deprecation warning; physics tests and browser initialization pass.
- Initial browser/physics failures led to fixes for short jump presses, crouch clearance against the floor, pointer-lock/menu races, complete jump-state reconciliation, and stale visual effects on match exit. Earlier failed runs are not counted as passing evidence.
- No external concept image was present in the upload. The original procedural art follows the supplied written art direction.
- Fullscreen, auditory quality, exhaustive map balance, long-duration multi-room load, true WAN conditions, public HTTPS/WSS, Render service restarts, and Windows/Edge/Radeon hardware behavior require further acceptance testing.
- Rooms and scores are in memory. Reconnection lasts 20 seconds; a backend restart ends existing rooms. The initial release uses one backend instance.
- GitHub publication and Render deployment are separate from these local validation results. See repository history for source publication; no public Render deployment has been verified. The free-plan Render blueprint and deployment guide are supplied. The cloud environment's install/start draft was saved, but saving that draft is not environment snapshot publication or Render deployment.

## Capture, stability and exposure update — 30 October 2026

- Reproduced the capture failure before the fix: a miss consumed the hidden 0.65-second cooldown, rejecting the next press even after reaching a Ghost. The regression now passes. One E press captures a nearby unobstructed Ghost, sends the result immediately, and reports why a failed attempt was rejected.
- Fixed automatic reconnect leaving an active match behind the lobby screen; stale room callbacks and outgoing messages are ignored after disconnection. Input/jump state resets on pause, focus loss and match changes. Hidden Ghost avatars no longer interpolate from withheld coordinates. HUD rebuilding is bounded to five updates per second.
- Added named-zone exposure messages, an exposure sound, an emphasized warning for occupants, and live Ghost counts for Seekers only during exposure. Counts exclude captured Ghosts and update when occupants leave.
- `npm test`: **18 passed, 0 failed**. TypeScript and production builds passed.
- The final two-context browser suite passed with **0 runtime errors**, including a real socket drop without reload, missed-capture feedback, the full server-timed warning/exposure cycle, one E-key capture, synchronized results and rematch. `artifacts/exposure.png` records the new banner. An initial attempt to intercept WebSockets through Playwright was incompatible with the SDK; the final test closes the browser's native socket instead.
- Final software-renderer sample: **6 FPS**, **165.07 ms** mean sampled frame time, 59 draw calls, 10,926 triangles, 755 × 472 framebuffer. This is not evidence of improved frame rate or smooth target-hardware performance. The fixes address specific input, rendering-state and connection defects.
- Both frontend and backend need redeployment for the full update. Public Render behavior remains unverified because this environment has neither Render management access nor network access to the supplied public domains.

## HUSH rebrand — 5 November 2026

- Renamed the interface, document metadata, server room type, package, deployment blueprint and diagnostic APIs to HUSH. Added a matching H monogram, SVG favicon, 32-pixel PNG fallback and Apple touch icon.
- `npm test`: 18 passed, 0 failed, 0 skipped. TypeScript and production client/server builds passed.
- Two-context Chromium checks passed against the Vite development frontend and compiled backend, with zero browser runtime errors. Checks included HUSH title/branding and icon responses, tutorial, room creation/join, reconnect, exposure, capture, results and rematch. The test now waits for the first authoritative room snapshot before reading its code.
- Icons were also confirmed in the production build output. Existing bundle-size, mixed Three.js import and Rapier initialization warnings remain nonfatal. Public deployment and target hardware performance remain unverified.
