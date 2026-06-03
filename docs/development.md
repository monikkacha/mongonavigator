# Development

How to run, test, and operate the stack locally.

## Prerequisites

- Docker + `docker compose` plugin (for the bundled MongoDB)
- Node 20+ and npm 10+

## First-time setup

```bash
# Start MongoDB.
docker compose up -d

# Install backend deps.
cd backend && npm install

# Install frontend deps.
cd ../frontend && npm install
```

## Environment variables

Almost zero — MongoNavigator's design avoids env config. The few that exist:

### Backend

| Variable        | Default                       | Purpose                                                                              |
|-----------------|-------------------------------|--------------------------------------------------------------------------------------|
| `PORT`          | `4000`                        | HTTP port the Express app listens on                                                  |
| `CORS_ORIGIN`   | `http://localhost:5173`       | Allowed origin for CORS, used only in dev (`STATIC_DIR` unset)                       |
| `STATIC_DIR`    | unset                         | When set to a path, switches the backend into single-image mode: serves the React bundle from that directory + SPA fallback, skips CORS. The runtime Docker stage sets it to `/app/static`. |
| `MONGO_URI`     | `mongodb://localhost:27017`   | Used **only** by the `npm run seed` script. The running app never reads it — connections come from the UI. |

### Frontend

| Variable / file | Purpose                                                                                      |
|-----------------|----------------------------------------------------------------------------------------------|
| `vite.config.ts` `server.proxy` | Dev-server proxy from `/api` to `http://localhost:4000`. Not configurable via env. |

No `VITE_API_URL` or similar — the frontend always uses **relative `/api`
paths** so it works in dev (proxied) and single-image (same-origin)
without a build-time switch.

### Docker / compose

| Variable        | Default      | Purpose                                              |
|-----------------|--------------|------------------------------------------------------|
| (none required) |              | Mongo data lives in the `mongo_data` named volume.   |

## Daily workflow

Two long-running processes plus the Mongo container. Easiest is one terminal
per service.

```bash
# Mongo (only if not already running).
docker compose up -d

# Backend — port 4000, hot reloads via tsx watch.
cd backend && npm run dev

# Frontend — port 5173, proxies /api → http://localhost:4000.
cd frontend && npm run dev
```

Open <http://localhost:5173>. The Vite dev server proxies `/api/*` to the
backend, so the browser only talks to `5173`.

## The seed script

`backend/scripts/seed.ts` populates three realistic databases against the
configured `MONGO_URI` (defaults to `mongodb://localhost:27017`):

| Database     | Collections                                | Notes                                                                                  |
|--------------|--------------------------------------------|----------------------------------------------------------------------------------------|
| `ecommerce`  | `users` (200), `products` (150), `orders` (300) | Demonstrates `Decimal128` prices, `ObjectId` cross-refs, nested addresses/dimensions |
| `blog`       | `authors` (25), `posts` (80)               | Nested `comments` array, `Long` byte counters                                          |
| `analytics`  | `events` (2000)                            | **Heterogeneous shape per event type** — exercises the messy-keys table fallback       |

The script is idempotent — it drops the three databases at the start of each
run. Faker is seeded (`faker.seed(42)`) so output is deterministic between
runs.

```bash
cd backend && npm run seed
# override the target:
MONGO_URI=mongodb://other-host:27017 npm run seed
```

## Mongo lifecycle

```bash
docker compose up -d          # start
docker compose ps             # status
docker compose logs -f mongo  # tail logs
docker compose down           # stop (data preserved in the mongo_data volume)
docker compose down -v        # stop AND wipe the volume
```

The `mongo-backups/` directory at the repo root is bind-mounted into the
container at `/backups`. Use it for ad-hoc dumps/restores:

```bash
docker exec mongonavigator-mongo mongodump --out /backups/$(date +%F)
docker exec mongonavigator-mongo mongorestore /backups/2026-05-18
```

The healthcheck in `docker-compose.yml` waits for `db.adminCommand('ping')` to
succeed before reporting healthy.

## Common scripts

### Backend (`/backend`)

| Command            | What it does                                   |
|--------------------|-----------------------------------------------|
| `npm run dev`      | `tsx watch src/index.ts` — hot-reloading dev  |
| `npm run build`    | `tsc` → `dist/`                               |
| `npm start`        | Runs the compiled `dist/index.js`             |
| `npm run typecheck`| `tsc --noEmit`                                |
| `npm run seed`     | Seed the three demo databases                 |

### Frontend (`/frontend`)

| Command            | What it does                                   |
|--------------------|-----------------------------------------------|
| `npm run dev`      | Vite dev server (port 5173) with `/api` proxy |
| `npm run build`    | Production bundle in `dist/`                  |
| `npm run preview`  | Serve the built bundle                        |

## Sanity-check the API by hand

The backend speaks EJSON. Plain JSON is accepted for shapes that don't carry
Mongo types; the type-bearing fields are wrapped in `$oid` / `$date` /
`$numberDecimal`.

```bash
API=http://localhost:4000/api

# 1. Open a connection.
CONN=$(curl -s -X POST $API/connections \
  -H 'Content-Type: application/json' \
  -d '{"name":"local","uri":"mongodb://localhost:27017","readOnly":false}')
ID=$(echo "$CONN" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')

# 2. List databases / collections.
curl -s $API/connections/$ID/databases | python3 -m json.tool
curl -s $API/connections/$ID/databases/ecommerce/collections | python3 -m json.tool

# 3. Query.
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/query \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"isActive":true},"limit":5}' \
  | python3 -m json.tool

# 4. Disconnect.
curl -s -X DELETE $API/connections/$ID
```

The forbidden-operator guard:

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/query \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"$where":"this.age > 18"}}'
# → {"error":"Forbidden operator \"$where\" at $where"}
```

## Single-image Docker workflow

The repo ships a multi-stage `Dockerfile` that bundles the built React
frontend and the compiled backend into one Express process. This is the same
artifact we'd hand to anyone wanting to deploy MongoNavigator — one container, one
port, no separate nginx.

### Build it

```bash
docker build -t mongonavigator .
```

Stages:
1. `frontend-build` runs `npm ci && npm run build` in `frontend/`.
2. `backend-build` runs `npm ci && npm run build` in `backend/`.
3. `runtime` installs **production deps only** for the backend, then copies
   `backend/dist` and `frontend/dist` (the latter into `/app/static`).

The runtime image is ~150 MB (`node:20-alpine` base). Anything not needed at
runtime is gone — Vite, tsx, TypeScript, ESLint, faker, dev `@types/*` —
because none of those are reachable from a `dependencies` import.

### Run the standalone container

```bash
docker run --rm -p 4000:4000 mongonavigator
# Open http://localhost:4000
```

The bundled backend boots in **single-image mode**:
- `STATIC_DIR=/app/static` → Express serves the React bundle itself with an
  SPA fallback for non-`/api/*` paths.
- CORS middleware is skipped (frontend and backend are same-origin).
- Hashed assets ship with `Cache-Control: public, max-age=31536000,
  immutable`; `index.html` is `no-cache` so new deploys roll out immediately.

The user still needs a reachable MongoDB. Pass the URI from the connection
form in the UI — the backend never embeds it.

### Bundled stack via docker-compose

The `mongonavigator` service is hidden behind the `app` profile so the default
`docker compose up -d` keeps doing what it always did (just Mongo for the
dev workflow):

```bash
# Default: just Mongo.
docker compose up -d

# Mongo + the bundled app, building if needed.
docker compose --profile app up -d --build

# Stop the app only.
docker compose --profile app down
```

Inside the `app` profile, the MongoNavigator container can reach the bundled
Mongo at the service hostname `mongo`. **Use
`mongodb://mongo:27017` in the connection form** when connecting to the
in-compose Mongo. From a browser on the host you'd of course still type
`mongodb://localhost:27017` if you were running the app outside compose.

### Rebuild + reset

```bash
docker compose --profile app down            # stop containers (data kept)
docker compose --profile app build --no-cache mongonavigator
docker compose --profile app up -d
```

To wipe Mongo data too: `docker compose --profile app down -v` (removes the
`mongo_data` volume).

### When to use which workflow

| Goal                                | Workflow                                |
|-------------------------------------|-----------------------------------------|
| Editing code with HMR               | `docker compose up -d` + `npm run dev`  |
| Smoke-testing the production build  | `docker compose --profile app up -d --build` |
| Shipping to a teammate / server     | `docker build -t mongonavigator .` → push    |

## Troubleshooting

**Connection works in the frontend but writes return 403.** The connection was
created with `readOnly: true`. Remove and re-add the saved connection with the
toggle off.

**"Address already in use :::4000" when starting the backend.** An orphan `tsx
watch` process is still holding the port. Find and kill it:
`lsof -ti:4000 | xargs kill -9` (or `pgrep -af 'tsx.*index.ts'`).

**Hard reload of the explorer page lands me back on `/`.** The route is
`/explorer/:localId`. If `localId` isn't in `mongonavigator.savedConnections.v1`
(localStorage), the page redirects. Most often this is because the saved
connection was removed in another tab. Add it again.

**Monaco editor still looks light in dark mode.** Hard reload — the theme is
applied on mount and shouldn't drift, but a stale tab from before the theme
fix won't have re-rendered the editor.

**The backend container restarts and my open tabs go blank for a moment.**
Expected — the in-memory connection map is gone. The explorer page detects the
missing session and silently re-establishes the connection. If you see
"Connection failed" instead, the Mongo URI itself is unreachable.

**Watch panel says "The $changeStream stage is only supported on replica
sets".** The bundled `docker-compose.yml` runs a standalone mongod, which
doesn't support change streams. To enable them, edit `docker-compose.yml` to
add `command: ["--replSet","rs0","--bind_ip_all"]` to the mongo service,
`docker compose down && docker compose up -d`, then once-only run:

```bash
docker exec mongonavigator-mongo mongosh --quiet \
  --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
```

After that, watch mode works against `mongodb://localhost:27017/?replicaSet=rs0`.

## Further reading

- [`architecture.md`](architecture.md) — system design, invariants, full
  API surface table
- [`features.md`](features.md) — every shipped feature with workflow +
  files touched
- [`frontend.md`](frontend.md) — routes, layout, stores, hooks, design
  system
- [`backend.md`](backend.md) — endpoint-by-endpoint reference with example
  requests / responses
- [`relationship-graph.md`](relationship-graph.md) — the BFS, heuristics,
  renderer
- [`roadmap.md`](roadmap.md) — what shipped, what's deferred
