# Render deployment

The repository includes `render.yaml` for one Free Node Web Service and one free Static Site, using Render-provided `onrender.com` domains. Deployment is not yet performed: this Codex session has no Render connector or injected Render credentials. No public URL has been verified. All commands below are cloud/hosting operations, not instructions to run software on the player's computer.

## Required authorization

A Render account must be authorized to deploy this repository, and the implemented source must be available on a branch that Render can read. The current work is in the cloud checkout; no push is implied by the presence of a local build. Use Render's GitHub integration or a securely configured Render deployment credential. Never place credentials in chat, source, frontend environment variables, or build output.

## Provision

1. Publish the reviewed source to the intended GitHub branch and create a Blueprint in Render using `render.yaml`.
2. The backend blueprint specifies the Free plan, as requested. The Static Site is also free; use the default `onrender.com` domains for both services. Free web services can spin down when idle, so the first room request may require a cold start and retry. Free-tier resource and monthly usage limits apply. Do not scale beyond one instance; distributed room storage is not implemented.
3. Set backend `ALLOWED_ORIGINS` to the actual frontend HTTPS origin, without a trailing slash. Multiple exact origins can be comma-separated.
4. Set frontend `VITE_SERVER_URL` to `wss://` plus the actual backend public hostname. This is a build-time setting; rebuild the Static Site after changing it. Do not use Render's private service hostname for browsers.
5. Deploy backend and frontend. The backend builds with `npm ci --include=dev && npm run build:server`; starts with `npm start`; uses Render's injected `PORT`; and answers `/health`. The frontend builds with `npm ci --include=dev && npm run build:client` and publishes `dist`.

Automatic deploys are disabled intentionally because restarting the single in-memory server ends ongoing rooms. Coordinate releases between sessions. SIGTERM/SIGINT closes Colyseus gracefully. Client reconnection is bounded and offers a fresh room when a server restart destroys the old one.

## Production acceptance

- Request the backend HTTPS `/health` endpoint and verify `ok: true`.
- Load the Static Site over HTTPS and confirm a WSS connection without mixed-content or origin errors.
- Create and join a room from separate desktop browsers, onboard, ready, and start.
- Verify hiding, remote movement, captures, the authoritative timer, results, and rematch.
- Refresh one player and reconnect within 20 seconds. Verify ownership transfer when the host leaves.
- Restart the backend during a disposable test room and confirm both clients can leave the failed reconnection state and create a fresh room.
- Profile Low and Medium on the target Windows/Radeon laptop. Cloud software rendering is not equivalent hardware evidence.

`BASE_URL=https://<frontend> npm run test:browser` can exercise browser smoke checks from a suitably network-authorized cloud runtime. Public HTTPS/WSS, platform restart behavior and target hardware acceptance remain unverified until deployed.

## HUSH release

Deploy the frontend and backend together: the room type is now `hush`. Existing rooms end when the backend restarts. Browser settings and reconnect tokens use the new `hush-` storage keys, so players choose their preferences again after this release. The blueprint names new services `hush` and `hush-server`; existing deployments keep their assigned hostnames unless explicitly migrated. Set endpoint and origin variables to the actual deployed hostnames.
