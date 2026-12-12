# ChoreQuest

Turn family chores into quests. Parents manage assignments and rewards; children
complete quests, earn XP, customize avatars and trade upcoming responsibilities.

ChoreQuest now runs on **Node.js 22, TypeScript, Express 5, Prisma 6 and SQLite**,
with the existing React/Vite frontend. The canonical image builds the frontend
and serves it with the compiled `server/dist/server.js` application. Password/PIN
login, rotating refresh sessions, role checks, WebSockets, durable Web Push and
local-midnight maintenance run in Node. Public registration is disabled.

## ✨ Features at a glance

| | |
|---|---|
| 🗡️ **Quest Board** | Daily quest carousel with animated cards, themed boards, tap to complete or attach photo proof |
| ⭐ **XP, Ranks & Streaks** | Earn XP per quest, climb 8 rank tiers from Apprentice to Mythic, build daily streaks |
| 🎭 **Custom Avatars** | Full SVG editor: 9 head shapes, 20 hair styles, 15 eye styles, 14 mouths, 3 body shapes, 12 hats, 7 gear items (equip multiple at once), 7 face extras, 6 outfit patterns — with idle animations |
| 🐾 **Pets** | 6 companion pets (cat, dog, dragon, owl, bunny, phoenix) that earn XP from all sources and level up through 8 tiers. Feed, pet, and play with your companions daily for bonus XP. Customise with pet accessories (crown, party hat, bow, bandana, halo, flower) |
| 🛒 **Avatar Shop** | Unlock avatar items by spending XP, reaching streaks, earning lifetime XP, or random quest drops — with rarity tiers from common to legendary |
| 🎰 **Daily Spin Wheel** | Animated bonus wheel (1–25 XP) unlocked by finishing all daily quests |
| 🏪 **Treasure Shop** | Parents create categorised rewards, kids filter by category and redeem with XP — full approval workflow |
| 📋 **Wishlist** | Kids add wishlist items with links & images; parents convert them into rewards |
| 🔄 **Quest Trading** | Siblings propose quest swaps through the calendar, with real-time notifications |
| 🏆 **Leaderboard** | Weekly XP rankings with quest counts, streak display, ranks, and pet levels |
| 📅 **Calendar** | Weekly view with auto-generated recurring assignments |
| 🎉 **Seasonal Events** | Time-limited XP multiplier events that compound when overlapping |
| 🏖️ **Vacation Mode** | Set vacation periods that pause quests and preserve streaks |
| 📊 **Progress Charts** | 30-day daily charts showing XP earned, quests completed, and completion rates |
| 🐣 **Pet Interactions** | Feed, pet, or play with your companion up to 3 times daily for 1–3 bonus pet XP each |
| 🎊 **Party Page** | Family hub with bulletin board, member avatars, ranks, pets, progress rings, shoutouts, and emotes |
| 📢 **Bulletin Board** | Parents post announcements (with optional pinning) delivered via push notifications to all kids |
| 💬 **Quest Feedback** | Parents leave feedback comments on completed quests, delivered as push notifications to kids |
| 🏅 **Tiered Achievements** | Bronze, Silver, and Gold achievement tiers grouped by category — downloadable SVG badges for sharing |
| ❄️ **Streak Freeze** | Automatic streak protection: miss a day and your streak is saved once per month |
| 💬 **Shoutouts & Emotes** | Send kudos to family members or broadcast avatar emotes (dance, wave, cheer, flex, sparkle, high-five) |
| 🎨 **Themes** | 8 colour themes (Quest Blue, Dragon Fire, Enchanted Forest, Arctic, Rose Gold, Galaxy, Sunshine, Fairy Dust), dark/light/auto mode, and 6 quest board skins |
| 🔔 **Push Notifications** | Web Push (VAPID) — quest assigned, verified, achievements, trades, pet level-ups, and more |
| 📱 **Installable PWA** | Add to home screen on any device for a native app experience |
| 🛡️ **Admin Tools** | User management, API keys, invite codes, and full audit log |

## Supported tools

- Node.js 22; backend pnpm **10.34.6**, existing lockfile (Prisma/client 6.19.3).
- Frontend npm with its existing package-lock; no package-manager conversion.
- Linux Docker and Compose >= **2.24.4** for supported container deployment.
- Python 3.12 **only for offline recovery/legacy compatibility tests**. Neither
  Python nor FastAPI/Uvicorn/SQLAlchemy/Pydantic is required in the runtime image.

## Deployment boundaries

Repository changes do not authorize production cutover. The default production
Compose project is **chorequest-node-production**, with private named `database`
and `uploads` volumes, a project bridge, and **127.0.0.1:8124 -> 8122/TCP**.
It never mounts the old `./data` directory, joins `proxy` by default, or uses the
old `chorequest` container identity. Keep one application writer; do not scale
replicas or run Python and Node against the same SQLite file.

The root `Dockerfile` is the single build definition for runtime and explicit
provisioner targets. Containers run as `node`, with read-only root filesystems,
all capabilities dropped, no new privileges, a bounded /tmp and 75-second stop
grace. SQLite/WAL and uploads persist in the two named volumes. Startup checks
an already provisioned database; it **does not create tables, reset or migrate**.
Bootstrap and catalog insertion are idempotent and preserve existing accounts.

Staging remains opt-in with `server/compose.staging.yml`, its original project/
volume interface, STAGING_* private env contract and loopback port **8123**. It
builds the same root Dockerfile. Continue managing an existing staging project
with its exact recorded project name and private file; do not rename or replace
its volumes with the production defaults. See the [staging runbook](server/docs/staging-runbook.md).

## Fresh installation only

These are operator-run commands for a **new isolated Node project**, after
approval. Never run provisioning against an imported database or an existing
Python installation. Select a private directory outside this checkout and an
unused project/port. Do not print or commit the environment file.

```bash
umask 077
mkdir "$HOME/chorequest-node-private"
node --input-type=module -e 'import {writeFileSync} from "node:fs"; import {randomBytes} from "node:crypto"; writeFileSync(process.argv[1], `NODE_SECRET_KEY=${randomBytes(32).toString("hex")}\nNODE_TZ=America/Chicago\nNODE_VAPID_CONTACT=mailto:REPLACE@example.com\n`, {flag:"wx", mode:0o600})' "$HOME/chorequest-node-private/production.env"
```

Privately review the timezone/contact and optional initial credentials before
starting. Keep initial setup restricted to the operator until its password is
created. The contact is for VAPID, not a notification delivery address.

```bash
node_env="$HOME/chorequest-node-private/production.env"
dc() { docker compose --project-name chorequest-node-production --env-file "$node_env" -f docker-compose.yml "$@"; }
dc --profile tools config --quiet
dc build app provision
# FRESH volume only: exclusive creation refuses any existing database file.
dc --profile tools run --rm provision
dc up -d --wait --scale app=1 app
curl --fail http://127.0.0.1:8124/api/health
```

A healthy process is not complete deployment acceptance. Configure private HTTPS,
verify login/refresh/WSS/browser push and rehearse recovery before exposing it.
Initial admin defaults to **Admin / Administrator**, always role admin. With no
NODE_ADMIN_PASSWORD, the restricted first-run screen creates a password; there
is no known/default usable password. A supplied password preserves first-run
login. Bootstrap never overwrites credentials or creates a second administrator
when users already exist. Users are created by administrators.

## Existing Node upgrade

Record the existing project's image IDs, project name, volume names, private
configuration and timezone. Stop its writer under a separately approved
maintenance plan and take a verified database/WAL, uploads and configuration
snapshot. Rebuild the reviewed image and start **the same project and volumes**;
skip `provision`. Never use `down --volumes`, `migrate reset`, live `db push`, or
copy the root defaults over an established staging/production project. An absent
or incompatible database must fail startup rather than silently become empty.

## Former Python installation

Keep the existing Python deployment untouched until an approved Phase 8C cutover.
Its exact source/configuration is retained in Git history and operator backups.
Use the [offline preparation guide](server/prisma/README.md) to snapshot and
prepare a **new copy**; review integrity, foreign keys, schema and authentication
compatibility. Populate new isolated volumes explicitly, with writers stopped,
and **do not provision over the copied database**. Validate the populated copy
and recovery first. This repository provides no automatic live import/cutover.
Rollback restores into a NEW project/volume using the original image/configuration
and verified backup; never point the old writer at a Node-modified database.

## Private configuration

Root production Compose translates these private variables into the Node runtime:

| Private Compose variable | Runtime setting / default |
| --- | --- |
| NODE_SECRET_KEY | SECRET_KEY, required; generate independently, >=16 characters, rejects known weak values |
| NODE_ADMIN_USERNAME / NODE_ADMIN_DISPLAY_NAME | INITIAL_ADMIN_USERNAME / DISPLAY_NAME, Admin / Administrator |
| NODE_ADMIN_PASSWORD | INITIAL_ADMIN_PASSWORD, optional; no usable default password |
| NODE_COOKIE_SECURE | COOKIE_SECURE, true; use true through HTTPS |
| NODE_CORS_ORIGINS | CORS_ORIGINS, comma separated; empty denies cross-origin requests |
| NODE_TZ | TZ, UTC default; explicitly keep the installation's timezone |
| NODE_ACCESS_TOKEN_EXPIRE_MINUTES | ACCESS_TOKEN_EXPIRE_MINUTES, 15 |
| NODE_REFRESH_TOKEN_EXPIRE_DAYS | REFRESH_TOKEN_EXPIRE_DAYS, 30 |
| NODE_VAPID_CONTACT | VAPID_CLAIM_EMAIL, required mailto contact |
| NODE_PORT | Loopback publication, 8124 |
| NODE_RESET_HOUR | Legacy DAILY_RESET_HOUR, 0; accepted but rollover is local midnight |

DATABASE_URL is fixed inside Compose to `file:/app/data/chorequest.db`; uploads
use `/app/data/uploads`. Direct development uses an absolute `file:` SQLite URL,
SECRET_KEY, HOST/PORT, UPLOAD_DIR and optional STATIC_DIR. The runtime validates
configuration without logging secrets. VAPID keys are generated once in private
settings and persist in SQLite; optional direct-runtime VAPID_PUBLIC_KEY and
VAPID_PRIVATE_KEY overrides must be a valid matching pair. Protect those keys,
refresh sessions, configuration files and backups; never include them in Git.

## HTTPS, WebSockets and push

Terminate HTTPS at an explicitly approved proxy, enable secure cookies, and
forward HTTP/1.1 WebSocket Upgrade/Connection for `/ws/`. Preserve the browser's
Origin; configure exact CORS origins for a cross-origin frontend. Use the same
public origin for frontend/API where possible. No proxy or DNS changes happen
from Compose. A proxy container's loopback is its own, not the Docker host's.

`server/compose.production-proxy.yml` is an **optional, inactive** attachment to
the external `proxy` network. Review it before explicitly combining it with the
root Compose file; route only to unique **chorequest-node-production-app:8122**,
never generic `app` or old `chorequest`. Do not retarget NPM/Cloudflare/DNS before
acceptance and a stopped-writer cutover plan. The default production configuration
has no external network attachment. The project bridge permits outbound push.
Web Push requires browser permission and a trusted HTTPS/PWA context; real device
acceptance remains separate from tests with injected providers.

## Scheduling, reversal and the disabled bulk cleanup

Schedules follow the configured local calendar and roll over at local midnight,
including DST. Child activation dates prevent historical backfill; upcoming
assignments remain persisted, visible and tradeable. Repeated Calendar requests
and scheduler restarts preserve existing decisions, exclusions and trades.

Quest reversal is transactional: original ledger records remain immutable;
attributed XP/achievement corrections, streak/pet reconciliation, safe reapproval
and drop protections are retained. Undo returns HTTP **409** for insufficient
spendable points or unverifiable historical attribution, without partial changes.

**Pre-cutover safety issue:** the former Calendar Clean Up operation erased all
pending assignments and exclusions. The button is removed and authenticated
parent/admin calls to `/api/chores/cleanup-all-stale` now return **410 Gone** without
mutation. No replacement historical-status/repair policy is introduced. Old
images still contain the hazardous operation; require the reviewed Node image
and verify its 410 response before cutover. Never use legacy bulk cleanup as a
migration or historical-data repair tool.

## Backup and recovery

Keep [snapshot-state.py](server/scripts/snapshot-state.py) and the tested
[recovery procedure](server/docs/staging-state-recovery.md). On the maintenance
host, Python 3.12's sqlite3 backup API captures committed WAL state, verifies
integrity/FKs, and includes uploads/private configuration in a permission-protected
manifest. Require stopped-writer acknowledgement and never overwrite a destination.
Restore only into a NEW private location/project, verify manifest and application
behavior, and keep the original source/backup intact. Legacy preparation and its
cross-language verification are offline-only tools; see [Prisma maintenance](server/prisma/README.md).

## Development and regression checks

Use the existing repository environments; production does not need Python.
Compatibility/recovery tests use the isolated, pinned manifest below and a Python
3.12 maintenance interpreter (on Windows, the existing `.venv/Scripts/python.exe`).
Set CHOREQUEST_TEST_PYTHON to its explicit path on Linux/CI if needed. No FastAPI,
Uvicorn, or old backend is required. Do not use the development database for tests.

```bash
# Maintenance/test host only, using its existing interpreter/environment:
# <existing-python> -m pip install -r server/tests/fixtures/legacy_python/requirements.txt
cd server
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm exec node scripts/verify-schema-engine.mjs
pnpm typecheck
pnpm build
pnpm test
# CLI-only Compose tests require Docker Compose, not a daemon.
# Full disposable Linux acceptance (only on an authorized isolated engine):
# CHOREQUEST_SMOKE_DEPLOYMENT=staging node scripts/docker-smoke.mjs
# CHOREQUEST_SMOKE_DEPLOYMENT=production node scripts/docker-smoke.mjs
cd ../frontend
npm ci
npm run build
cd ..
git diff --check
```

For development, explicitly provision a NEW scratch SQLite file with
`node server/scripts/initialize-sqlite.mjs /absolute/new-scratch.db`, then set
DATABASE_URL/SECRET_KEY and apply `pnpm exec prisma migrate deploy` from server
to that new scratch file before `pnpm dev`. Use `npm run dev` from frontend.
Never initialize or reset an existing file. The full suite uses temporary
SQLite and injected push providers, including historical SQLAlchemy/Pydantic
fixtures without an executable Python web application. Historical phase reports
are evidence, not current deployment instructions. See [Phase 8B](server/PHASE8B.md)
for inventory, regression results and Phase 8C gates.
