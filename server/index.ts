import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { initPhysics } from "../shared/physics";
import { PhantomRoom } from "./room";
await initPhysics();
const allowed = (
  process.env.ALLOWED_ORIGINS ?? "http://localhost:5173,http://127.0.0.1:5173"
)
  .split(",")
  .map((s) => s.trim());
const server = new Server({
  gracefullyShutdown: false,
  express: (app) => {
    app.get("/health", (_req, res) =>
      res.json({ ok: true, game: "PHANTOM 3D", uptime: process.uptime() }),
    );
  },
  transport: new WebSocketTransport({
    maxPayload: 8192,
    verifyClient: ({ origin }, done) =>
      done(!origin || allowed.includes(origin), 403, "Origin not allowed"),
  }),
  greet: false,
});
server.define("phantom", PhantomRoom);
await server.listen(Number(process.env.PORT) || 2567, "0.0.0.0");
console.log(`PHANTOM 3D listening on port ${Number(process.env.PORT) || 2567}`);
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await server.gracefullyShutdown(false);
    process.exit(0);
  });
