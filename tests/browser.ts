import { chromium } from "playwright-core";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
  headless: true,
  args: [
    "--no-sandbox",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage",
  ],
});
const errors: string[] = [];
const contexts = await Promise.all([
  browser.newContext({ viewport: { width: 1440, height: 900 } }),
  browser.newContext({ viewport: { width: 1280, height: 800 } }),
]);
const [a, b] = await Promise.all(contexts.map((c) => c.newPage()));
for (const p of [a, b]) {
  p.on("pageerror", (e) => errors.push(e.message));
  // Test-only hook: close the browser's real socket without replacing its
  // transport or reloading the application.
  await p.addInitScript(() => {
    const NativeSocket = window.WebSocket;
    let current: WebSocket;
    (window as any).hushSocketCount = 0;
    window.WebSocket = class extends NativeSocket {
      constructor(...args: ConstructorParameters<typeof WebSocket>) {
        super(...args);
        current = this;
        (window as any).hushSocketCount++;
      }
    };
    (window as any).hushDropSocket = () => current.close();
  });
}
const waitScreen = (p: typeof a, s: string) =>
  p.waitForFunction((s) => (window as any).hushQA?.().screen === s, s, {
    timeout: 30000,
  });
try {
  await a.goto(process.env.BASE_URL ?? "http://127.0.0.1:5173");
  await waitScreen(a, "home");
  assert.equal(await a.title(), "HUSH · Hide. Hunt. Survive.");
  assert.match(await a.locator(".brand").innerText(), /HUSH/);
  for (const icon of [
    "/favicon.svg",
    "/favicon-32.png",
    "/apple-touch-icon.png",
  ]) {
    const response = await a.request.get(new URL(icon, a.url()).href);
    assert.equal(response.status(), 200, `${icon} is served`);
    assert.match(response.headers()["content-type"], /^image\//);
  }
  await a.screenshot({ path: "artifacts/landing.png" });
  await a.locator('[data-action="settings"]').first().click();
  await a.locator("#quality").selectOption("low");
  await a.locator('[data-action="back"]').click();
  await a
    .locator('[data-action="tutorial"]')
    .count()
    .then(async (n) => {
      if (!n) {
        await a.locator('[data-action="help"]').click();
      }
    });
  await a.locator('[data-action="tutorial"]').click();
  await waitScreen(a, "tutorial");
  await a.waitForFunction(() => !!document.pointerLockElement);
  await a.keyboard.down("KeyD");
  await a.waitForTimeout(350);
  await a.keyboard.up("KeyD");
  await a.keyboard.press("KeyE");
  await a.keyboard.down("KeyW");
  await a.waitForTimeout(500);
  await a.keyboard.up("KeyW");
  await a.mouse.move(710, 430);
  await a.mouse.move(750, 450);
  await a.keyboard.down("Shift");
  await a.keyboard.down("KeyW");
  await a.waitForTimeout(350);
  await a.keyboard.up("KeyW");
  await a.keyboard.up("Shift");
  await a.keyboard.down("Control");
  await a.waitForFunction(() =>
    (window as any).hushQA().tutorial.includes("crouch"),
  );
  await a.keyboard.up("Control");
  await a.waitForTimeout(100);
  await a.keyboard.down("Space");
  await a.waitForFunction(() =>
    (window as any).hushQA().tutorial.includes("jump"),
  );
  await a.keyboard.up("Space");
  await a.waitForTimeout(200);
  await a.keyboard.press("KeyQ");
  await a.waitForTimeout(300);
  const practice = await a.evaluate(() => (window as any).hushQA());
  assert.ok(practice.tutorial.includes("move"), "tutorial detects movement");
  assert.ok(practice.tutorial.includes("sprint"));
  assert.ok(practice.tutorial.includes("crouch"));
  assert.ok(practice.tutorial.includes("jump"), JSON.stringify(practice));
  assert.ok(practice.tutorial.includes("ability"));
  assert.ok(practice.tutorial.includes("interact"));
  await a.screenshot({ path: "artifacts/tutorial.png" });
  await a.keyboard.press("Escape");
  await waitScreen(a, "settings");
  await a.locator('[data-action="finish-tutorial"]').click();
  await waitScreen(a, "home");
  await a.locator('[data-action="play"]').click();
  await a.locator("#nickname").fill("CloudAlpha");
  await a.locator('[data-action="create"]').click();
  await waitScreen(a, "lobby");
  // The lobby screen can precede its first authoritative snapshot.
  await a.waitForFunction(() => !!(window as any).hushQA().room);
  const code = await a.evaluate(() => (window as any).hushQA().room);
  assert.match(code, /^[A-Z2-9]{6}$/);
  await b.goto(process.env.BASE_URL ?? "http://127.0.0.1:5173");
  await waitScreen(b, "home");
  await b.locator('[data-action="play"]').click();
  await b.locator("#nickname").fill("CloudBravo");
  await b.locator("#code").fill(code);
  await b.locator('[data-action="join"]').click();
  await waitScreen(b, "lobby");
  await b.locator('[data-action="tutorial"]').click();
  await b.waitForFunction(() => !!document.pointerLockElement);
  await b.keyboard.press("Escape");
  await waitScreen(b, "settings");
  await b.locator('[data-action="finish-tutorial"]').click();
  await waitScreen(b, "lobby");
  for (const p of [a, b]) {
    await p.locator('[data-action="ready"]').click();
    if (await p.locator('[data-action="end-intro"]').count())
      await p.locator('[data-action="end-intro"]').click();
  }
  await a.waitForFunction(() =>
    (window as any).hushQA().players.every((p: any) => p.ready),
  );
  await a.screenshot({ path: "artifacts/lobby.png" });
  await a.locator('[data-action="start"]').click();
  await a.waitForFunction(() => (window as any).hushQA().phase === "hiding");
  await b.waitForFunction(() => (window as any).hushQA().phase === "hiding");
  const roles = await Promise.all(
    [a, b].map((p) => p.evaluate(() => (window as any).hushQA().player.role)),
  );
  assert.notEqual(roles[0], roles[1]);
  const seedA = await a.evaluate(() => (window as any).hushQA().mapSeed);
  const seedB = await b.evaluate(() => (window as any).hushQA().mapSeed);
  for (const p of [a, b])
    await p.waitForFunction(() => (window as any).hushQA().coverLoaded);
  assert.ok(seedA > 0);
  assert.equal(seedA, seedB, "clients share the server-generated layout");
  const ghost = roles[0] === "ghost" ? a : b;
  const seeker = roles[0] === "seeker" ? a : b;
  await ghost.bringToFront();
  await ghost.locator('[data-action="lock"]').click();
  await ghost.waitForFunction(() => !!document.pointerLockElement);
  const before = await ghost.evaluate(() => (window as any).hushQA().position);
  await ghost.keyboard.down("KeyW");
  await ghost.waitForFunction(
    (before) => {
      const p = (window as any).hushQA().position;
      return Math.hypot(p.x - before.x, p.z - before.z) > 1.3;
    },
    before,
    { timeout: 10000 },
  );
  await ghost.keyboard.up("KeyW");
  await ghost.waitForTimeout(500);
  const after = await ghost.evaluate(() => (window as any).hushQA().position);
  assert.ok(
    Math.hypot(after.x - before.x, after.z - before.z) > 1,
    "networked local movement",
  );
  await ghost.screenshot({ path: "artifacts/game.png" });
  const hidden = await seeker.evaluate(
    () =>
      (window as any).hushQA().players.find((p: any) => p.role === "ghost").x,
  );
  assert.equal(hidden, 999, "head-start ghost positions hidden from seeker");
  await ghost.reload();
  await waitScreen(ghost, "home");
  await ghost.locator('[data-action="play"]').click();
  await ghost.locator('[data-action="reconnect"]').click();
  await ghost.waitForFunction(() =>
    ["hiding", "hunt", "final"].includes((window as any).hushQA().phase),
  );
  // Drop the live socket without reloading: automatic reconnect must restore
  // gameplay, not leave a still-running View behind the lobby screen.
  const oldSocketCount = await ghost.evaluate(() => {
    const count = (window as any).hushSocketCount;
    (window as any).hushDropSocket();
    return count;
  });
  await ghost.waitForFunction(
    (count) => (window as any).hushSocketCount > count,
    oldSocketCount,
  );
  await waitScreen(ghost, "game");
  await ghost.waitForFunction(() => (window as any).hushQA().player.connected);
  await ghost.bringToFront();
  await ghost.locator('[data-action="lock"]').click();
  await ghost.waitForFunction(() => !!document.pointerLockElement);
  await ghost.waitForTimeout(3000);
  const metricSamples = [];
  for (let i = 0; i < 5; i++) {
    metricSamples.push(
      await ghost.evaluate(() => (window as any).hushMetrics()),
    );
    await ghost.waitForTimeout(400);
  }
  const gameplayMetrics = {
    ...metricSamples.at(-1),
    fps: Math.round(
      metricSamples.reduce((sum, m) => sum + m.fps, 0) / metricSamples.length,
    ),
    frameMs: +(
      metricSamples.reduce((sum, m) => sum + m.frameMs, 0) /
      metricSamples.length
    ).toFixed(2),
    sampleCount: metricSamples.length,
    foreground: true,
  };
  await ghost.keyboard.press("Escape");
  // Wait through the real 30-second head start, then capture using only player controls.
  await seeker.waitForFunction(
    () => (window as any).hushQA().phase === "hunt",
    undefined,
    { timeout: 40000 },
  );
  await seeker.bringToFront();
  await seeker.locator('[data-action="lock"]').click();
  await seeker.waitForFunction(() => !!document.pointerLockElement);
  await seeker.keyboard.press("KeyE");
  await seeker.waitForFunction(() =>
    document.querySelector("#toast")?.textContent?.includes("Get closer"),
  );
  // The first gate cycle is server-authoritative and must reach both clients.
  for (const p of [a, b])
    await p.waitForFunction(
      () => (window as any).hushQA().gateState === "closed",
      undefined,
      { timeout: 60000 },
    );
  // Observe the real server's first warning/exposure cycle before capturing.
  await seeker.waitForFunction(
    () => !!document.querySelector(".zone-warning.warning"),
    undefined,
    { timeout: 110000 },
  );
  assert.match(await seeker.locator(".zone-warning").innerText(), /EXPOSES IN/);
  assert.doesNotMatch(
    await seeker.locator(".zone-warning").innerText(),
    /GHOSTS? DETECTED/,
  );
  await seeker.waitForFunction(
    () => !!document.querySelector(".zone-warning.exposed"),
    undefined,
    { timeout: 40000 },
  );
  assert.match(
    await seeker.locator(".zone-warning").innerText(),
    /GHOSTS? DETECTED/,
  );
  await seeker.screenshot({ path: "artifacts/exposure.png" });
  const target = await ghost.evaluate(() => (window as any).hushQA().player);
  for (let step = 0; step < 50; step++) {
    const current = await seeker.evaluate(
      () => (window as any).hushQA().player,
    );
    const dx = target.x - current.x,
      dz = target.z - current.z;
    if (Math.hypot(dx, dz) < 2.05) break;
    const key =
      Math.abs(dx) > Math.abs(dz)
        ? dx > 0
          ? "KeyD"
          : "KeyA"
        : dz > 0
          ? "KeyS"
          : "KeyW";
    await seeker.keyboard.down(key);
    await seeker.waitForTimeout(160);
    await seeker.keyboard.up(key);
  }
  await seeker.keyboard.press("KeyE");
  await seeker.waitForFunction(
    () => (window as any).hushQA().phase === "results",
    undefined,
    { timeout: 5000 },
  );
  await ghost.waitForFunction(
    () => (window as any).hushQA().phase === "results",
  );
  await seeker.screenshot({ path: "artifacts/results.png" });
  const host = (await a.locator('[data-action="rematch"]').count()) ? a : b;
  await host.locator('[data-action="rematch"]').click();
  await waitScreen(a, "lobby");
  await waitScreen(b, "lobby");
  await a.waitForTimeout(1200);
  const metrics = gameplayMetrics;
  assert.ok(metrics.drawCalls > 0);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  await writeFile(
    "artifacts/browser-report.json",
    JSON.stringify(
      {
        passed: true,
        roles,
        code,
        practice: practice.tutorial,
        metrics,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify(
      { passed: true, roles, practice: practice.tutorial, metrics, errors },
      null,
      2,
    ),
  );
} catch (error) {
  await a.screenshot({ path: "artifacts/failure.png" });
  await writeFile(
    "artifacts/failure.json",
    JSON.stringify(
      {
        errors,
        body: await a.locator("body").innerText(),
        state: await a.evaluate(() => (window as any).hushQA?.()),
      },
      null,
      2,
    ),
  );
  throw error;
} finally {
  await browser.close();
}
