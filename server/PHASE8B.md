# Phase 8B — Node.js runtime standardization

Approved baseline: `1c6ec8fcb7abe7a0b18194dd6750860b4b83c943`, branch `node-js-conversion`.

## Pre-deletion inventory

Captured before any legacy file deletion. The original runtime is recoverable from Git history. Existing untracked review patches are preserved and excluded from the deliverable. No staged/unstaged application changes existed at start.

```json
{
  "baseline": "1c6ec8fcb7abe7a0b18194dd6750860b4b83c943",
  "obsolete_runtime": [
    "backend/__init__.py",
    "backend/achievements.py",
    "backend/auth.py",
    "backend/bootstrap.py",
    "backend/config.py",
    "backend/database.py",
    "backend/dependencies.py",
    "backend/main.py",
    "backend/models.py",
    "backend/rate_limit.py",
    "backend/routers/__init__.py",
    "backend/routers/admin.py",
    "backend/routers/announcements.py",
    "backend/routers/auth.py",
    "backend/routers/avatar.py",
    "backend/routers/calendar.py",
    "backend/routers/chores.py",
    "backend/routers/emotes.py",
    "backend/routers/events.py",
    "backend/routers/notifications.py",
    "backend/routers/pets.py",
    "backend/routers/points.py",
    "backend/routers/progress.py",
    "backend/routers/push.py",
    "backend/routers/rewards.py",
    "backend/routers/rotations.py",
    "backend/routers/shoutouts.py",
    "backend/routers/spin.py",
    "backend/routers/stats.py",
    "backend/routers/uploads.py",
    "backend/routers/vacation.py",
    "backend/routers/wishlist.py",
    "backend/schemas.py",
    "backend/seed.py",
    "backend/services/__init__.py",
    "backend/services/assignment_generator.py",
    "backend/services/pet_leveling.py",
    "backend/services/push.py",
    "backend/services/push_hook.py",
    "backend/services/ranks.py",
    "backend/services/recurrence.py",
    "backend/services/rotation.py",
    "backend/services/stats_helpers.py",
    "backend/websocket_manager.py",
    "Dockerfile (replace)",
    "docker-compose.yml (replace)",
    "requirements.txt",
    "tests/test_initial_admin_setup.py"
  ],
  "obsolete_generated_frontend": [
    "static/apple-touch-icon.png",
    "static/assets/AdminDashboard-DeOi17ly.js",
    "static/assets/AvatarEditor-CDHm65Ky.js",
    "static/assets/Calendar-XN0oj_Lz.js",
    "static/assets/ChoreDetail-D51QS605.js",
    "static/assets/Chores-CVHiDSro.js",
    "static/assets/Events-BO0bVt3w.js",
    "static/assets/KidDashboard-CsK1k5Rf.js",
    "static/assets/KidQuests-BLuOIGAW.js",
    "static/assets/Leaderboard-GVp3Szye.js",
    "static/assets/Login-BjkHYXHg.js",
    "static/assets/Modal-BLmYvWTD.js",
    "static/assets/ParentDashboard-Duc2bYfm.js",
    "static/assets/Party-4Ttmc5eo.js",
    "static/assets/PetLevelBadge-Dq0_iEHR.js",
    "static/assets/Profile-1QxSp57_.js",
    "static/assets/Register-tXMTQw1s.js",
    "static/assets/Rewards-D_Wk8ZQB.js",
    "static/assets/Settings-DsquFLdT.js",
    "static/assets/calendar-CiavmhCq.js",
    "static/assets/camera-Bq_laOck.js",
    "static/assets/check-BDF7XhDu.js",
    "static/assets/chevron-left-CKcbOJDQ.js",
    "static/assets/chevron-right-7thI_uZx.js",
    "static/assets/chevron-up-Cl7D2UhS.js",
    "static/assets/circle-check-CQl8TNSb.js",
    "static/assets/circle-x-DoezbanX.js",
    "static/assets/clock-C9KrCS44.js",
    "static/assets/crosshair-BkU86Aan.js",
    "static/assets/eye-y8hLCQHy.js",
    "static/assets/filter-BgiXaMq6.js",
    "static/assets/flame-BoOmOgew.js",
    "static/assets/heart-SuKfgBYT.js",
    "static/assets/index-B7y1uFwl.js",
    "static/assets/index-BMI42rma.js",
    "static/assets/index-Xndq-TMr.css",
    "static/assets/lock-DK1jATCX.js",
    "static/assets/message-square-CLcSrSYi.js",
    "static/assets/pencil-Cfa4bauc.js",
    "static/assets/pin-DV2moxhW.js",
    "static/assets/plus-BtFgSmWL.js",
    "static/assets/proxy-DKbc6vaK.js",
    "static/assets/questThemeText-CfA0yiV6.js",
    "static/assets/rotate-cw-BEC8SObQ.js",
    "static/assets/save-Be_TDe2R.js",
    "static/assets/scroll-text-k89JTKxw.js",
    "static/assets/send-tYeKxrCs.js",
    "static/assets/shield-D0MMOIg_.js",
    "static/assets/shopping-bag-Bx7PHeM9.js",
    "static/assets/skip-forward-CDZ3pvhL.js",
    "static/assets/slash-DaV1ENrg.js",
    "static/assets/square-D5FcxnVk.js",
    "static/assets/star-Bf5rLmUo.js",
    "static/assets/sword-IpcIZ6qz.js",
    "static/assets/ticket-6leTJR9E.js",
    "static/assets/trash-2-CtfA9r6Z.js",
    "static/assets/tree-palm-CYg_cVek.js",
    "static/assets/triangle-alert-DY7QHAWF.js",
    "static/assets/zap-CUKXAG0K.js",
    "static/favicon-16.png",
    "static/favicon-32.png",
    "static/icon-192.png",
    "static/icon-512.png",
    "static/icon.svg",
    "static/index.html",
    "static/manifest.json",
    "static/sw.js"
  ],
  "retained_assets": "frontend/public and frontend/src; every root static public asset has a canonical frontend/public counterpart; index.html is built from frontend/index.html",
  "offline_tools": [
    "server/scripts/snapshot-state.py",
    "server/scripts/prepare-legacy-auth-db.py",
    "server/scripts/verify-legacy-preparation.py"
  ],
  "source_audits_to_freeze": [
    "server/scripts/audit-business-contracts.py",
    "server/scripts/audit-runtime-contracts.py"
  ],
  "test_only_reference": "SQLAlchemy model mappings; 5 Pydantic value schemas; daily generation/rotation/recurrence/vacation/streak functions only. No HTTP app, auth, startup, jobs or production DB configuration.",
  "historical_evidence": [
    "server/PHASE*.md",
    "server/docs/business-api.md",
    "server/docs/runtime-contracts.md"
  ]
}
```

Legacy setup-test methods removed (covered by existing Node setup/auth/bootstrap suites):

- `test_no_environment_values_use_defaults_and_require_password_setup`
- `test_configured_password_supports_normal_first_run_login`
- `test_password_setup_succeeds_and_authenticates_admin`
- `test_password_setup_rejects_mismatched_passwords`
- `test_password_setup_rejects_too_short_password`
- `test_password_setup_is_one_time_only`

## Implementation and retained tooling

The original active Python backend (44 files), root requirements, six-case legacy
setup test, generated root static bundle (67 files), superseded Node-specific
Docker definition/ignore, and two source-only audit scripts are removed: 117
tracked deletions in the raw inventory. Git may display some as renames below.
There is no second backend archive or Python application entrypoint. Ignored
local caches and the existing virtual environment are not deleted or modified.

Public assets remain in frontend/public: five PNG icon copies were byte-identical;
the old icon.svg, manifest.json and sw.js were older generated copies of current
frontend sources. The canonical image builds frontend/index.html/src/public into
/app/static; no source asset is lost by removing root static/.

| Retained material | Classification and reason |
| --- | --- |
| scripts/snapshot-state.py | Necessary offline recovery: unchanged stdlib SQLite backup API, committed WAL capture, integrity/FK checks, upload/configuration backup, permission-protected manifest, refusal to overwrite, restore into NEW location only |
| scripts/prepare-legacy-auth-db.py | Necessary copy-only legacy upgrade: unchanged source snapshot and source preservation, reviewed schema alignment, ID high-water preservation, unknown constraints fail closed |
| scripts/verify-legacy-preparation.py | Necessary offline verification: unchanged integrity/FK/row/schema/date checks, source-fingerprint verification; SQLAlchemy required only on maintenance host |
| tests/fixtures/legacy_python/models.py | Historical test infrastructure: all 28 ORM mappings for cross-language reads and relationship resolution, classes AST-identical to baseline; local DeclarativeBase replaces backend.database import, no engine or default path |
| tests/fixtures/legacy_python/schemas.py | Historical test infrastructure: only five unchanged positive-value/edit schemas, still executed under Pydantic |
| tests/fixtures/legacy_python/maintenance.py | Historical test infrastructure: only actual daily-generation/rotation/recurrence/vacation/streak functions and called helpers; imports rewired locally, caller supplies disposable async DB; no router, scheduler loop, environment, bootstrap, auth or startup |
| tests/fixtures/legacy_python/requirements.txt | Isolated CI/offline test dependencies: exact already-installed SQLAlchemy[asyncio] 2.0.36, aiosqlite 0.20.0, Pydantic 2.10.4, cryptography 50.0.1; no environment changes or dependency upgrades performed |
| tests/fixtures/legacy-*-contracts.json | Historical evidence: full AST business/runtime inventories captured before deletion; complete method/path/role/status comparison retains its assertions, with explicit 410 cleanup exception and original three secure aliases |
| tests/fixtures/legacy_python/provenance.json | Baseline commit and original SHA-256 hashes of all 44 backend files; original source/auditors remain in Git history |
| server/PHASE*.md and docs/business-api.md, runtime-contracts.md | Historical evidence, now prominently labeled; Python contract links use the immutable baseline commit rather than deleted local paths |
| server/src origin comments naming old Python files | Historical provenance/compatibility annotations only, never imports, subprocesses or runtime dependencies |
| frontend/src, frontend/public | Still-required application sources/assets; only the hazardous Calendar cleanup UI is removed |

The three recovery utilities are byte-identical to the approved baseline. Their
existing disposable-data tests remain. The Python setup unittest's six cases are
already covered by Node HTTP auth/setup and integration/bootstrap tests (default
Admin/passwordless setup; configured password; success; mismatched/short password;
one-time setup). No Vitest case is removed. Existing SQLAlchemy read, scheduler
comparison and Pydantic validation cases now consume isolated historical fixtures
instead of importing a removed web application. The test-only reference cannot
serve HTTP and never enters any Docker target's allowlisted build context.

## Canonical runtime and Docker design

Application entrypoint: Node 22 executes **server/dist/server.js** after the
existing TypeScript build. Root Dockerfile is authoritative, replacing the Python
image and the separate server/Dockerfile.node. Root .dockerignore retains the
strict allowlist; tests, recovery files, .venv, secrets, DBs, backups and review
patches never enter the build context. Frontend npm and backend pnpm frozen
lockfiles, Node 22, pnpm 10.34.6, native bcrypt/sharp/Prisma, non-root USER node,
OpenSSL/CA/tzdata, Node healthcheck and graceful shutdown are retained.

The separate provisioner target preserves exclusive SQLite initialization and
explicit Prisma deploy/status. The runtime contains compiled code plus production
dependencies and built frontend; it never calls a provisioner or migration CLI.
No runtime table creation, import, restoration, reset or migration is added.
Single-writer operation remains mandatory; bootstrap/catalog checks remain intact.

Default root production Compose uses project **chorequest-node-production**,
project-owned database/uploads volumes, private bridge, init, read-only root,
cap_drop ALL, no-new-privileges, bounded tmpfs, 75s stop grace and an app-only
unless-stopped restart policy. It publishes **127.0.0.1:8124 -> 8122/TCP**.
It has no bind to ./data, no old chorequest container_name, no external network,
and no automatic provisioning on startup. A private NODE_* env-file is required:
independent NODE_SECRET_KEY and NODE_VAPID_CONTACT are mandatory, cookies default
secure, initial identity defaults Admin/Administrator, initial password is optional.
A missing database fails startup; no user database is implicitly adopted.

External proxy attachment lives only in optional
server/compose.production-proxy.yml, never default or staging. It uses the unique
upstream alias **chorequest-node-production-app:8122**, not old chorequest or generic
app. It must not be activated/retargeted until explicit Phase 8C routing approval.
Named volumes differ from both the old bind directory and staging's volumes, so
root Compose cannot silently become a second writer to the Python deployment.

Staging keeps name chorequest-node-staging, app/provision services, existing image
tags, database/uploads volume keys, project bridge, port 8123, STAGING_* private
file contract and opt-in tools profile. Only build.dockerfile now points to root
Dockerfile. Operators must keep an existing staging instance's exact recorded
project/volume identities; this cleanup does not adopt, rename or recreate them.

## CI and production-image checks

The Node workflow watches root Docker/Compose/ignore inputs and uses the scoped
legacy test requirements rather than obsolete root application requirements.
Removed backend/static/root-requirements paths remain CI trigger guards so adding
legacy files back cannot bypass the anti-reintroduction tests.
It keeps the full Node test/typecheck/build/schema suite and frontend frozen
build. Python setup is solely for offline fixture/recovery verification; it is
not copied into the runtime. Linux container CI now has a **staging/production**
matrix selecting CHOREQUEST_SMOKE_DEPLOYMENT. Both use the same private random
project, temporary env/ephemeral loopback override, exclusive provisioning/refusal,
HTTP/WS/uploads, WAL/FK/native-module checks, SIGTERM, restart discovery/persistence
and scoped cleanup harness. Production supplies synthetic NODE_* settings only;
operator NODE_*/STAGING_* values are filtered from child Compose environments.
Fallback cleanup diagnostics identify only the disposable project and correct
Compose file, with parsing-only non-secret placeholders.

Inside the actual runtime container, the native probe now asserts that no python,
python3 or uvicorn executable exists anywhere on PATH and /app/backend is absent.
Local compiled-runtime probes still test Node with synthetic state; they do not
pretend to prove image contents when no Linux engine is available. New static
checks parse canonical production, staging and the opt-in proxy overlay with the
real Compose CLI and verify one build definition, private storage, loopback port,
hardening, required secrets, absent old entrypoints and fixture isolation.

## Disabled bulk-cleanup policy and cutover blocker

The original operation erased ALL pending rows and ALL exclusions, including
future plans and accepted-trade regeneration protections. No call to it is used
on real data. The Calendar button/request/success state is removed. The guarded
legacy POST path remains for old clients but **always returns 410 Gone**, with no
mutation or success event. Unauthenticated callers still receive 401; kids 403;
parent/admin callers 410. This is an explicit API policy change, not a silent
historical-status or repair redesign. New HTTP regressions snapshot every business
table around calls and preserve verified ledger history, two future weeks,
accepted trades/markers and exclusions, including repeated Calendar generation.

**Production-cutover blocker:** old deployed images still expose destructive
cleanup. Phase 8C must verify the exact new image's absent button and 410 response
before routing production traffic. No replacement cleanup/repair policy is
implemented. Do not use old cleanup for migration or to repair uncertain legacy
history. Phase 8A reversal/409/immutable ledger/pet/achievement/drop safeguards
remain unchanged.

## Verification commands and results

Existing environments only, synthetic temporary SQLite and injected providers.
Backend commands ran from server using existing Node 22/pnpm 10.34.6:

```bash
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm typecheck
pnpm build
pnpm exec vitest run tests/runtime/node-standardization.test.ts tests/runtime/docker-network.test.ts tests/runtime/docker-smoke.test.ts tests/integration/phase8b.test.ts tests/business/rules.test.ts tests/integration/runtime-compat.test.ts tests/integration/business-startup.test.ts tests/integration/deployment-runtime.test.ts tests/integration/business.test.ts
pnpm exec node scripts/verify-schema-engine.mjs
pnpm test
for script in scripts/*.mjs; do node --check "$script"; done
# frontend/
npm ci
npm run build
# repository root
git diff --check
git diff --cached --check
git apply --reverse --check phase8b.diff
```

The existing .venv/Scripts/python.exe -B also compiled all seven remaining Python
files without writing bytecode, verified zero imports of backend/FastAPI/Uvicorn,
verified unchanged historical ORM class ASTs, confirmed byte-identical recovery
utilities, and checked unchanged Node/frontend lockfiles and Prisma schema/history.
Root review artifacts remain untracked; no source or artifact is staged.

Validation completed using the client date **2026-11-08**:

| Check | Actual result |
| --- | --- |
| Frozen backend install / Prisma generation | PASS, unchanged lockfile; client 6.19.3 |
| Typecheck / backend production build | PASS |
| Focused 9-file suite | **152 passed, 0 failed, 1 existing skip; 153 collected** |
| Full backend suite | **463 passed, 0 failed, 1 existing skip; 464 collected, 34 files passed** |
| New regression coverage | **10 added cases**: 6 canonical deployment/reference isolation, 2 production smoke orchestration/cleanup, 2 disabled-cleanup HTTP/UI checks |
| Schema engine | PASS: disposable db-push and migrate-deploy, 28 tables and clean FK checks each |
| Frontend frozen install / build | PASS, 1,995 modules; unchanged locked audit/chunk warnings |
| Static Docker/Compose | PASS: canonical Dockerfile/allowlist assertions, 5 original staging cases plus production/proxy/secret isolation checks; actual Compose CLI, no daemon operations |
| Smoke orchestration | **39 passed**, including all original 37 cases |
| Script parsing | PASS, all 9 existing .mjs scripts |
| Python compatibility/recovery | PASS with isolated fixtures; all 7 remaining .py files compile, original ORM class ASTs preserved, 3 recovery utilities byte-identical |
| Whitespace/scope/patch | Git and complete new-file checks; final patch excludes review artifacts/private state and includes all untracked implementation files; reverse applicability checked without applying |
| Actual Linux image build / runtime Python-absence checks / both container smokes | **NOT RUN locally**: verified local Linux engine unavailable; new CI matrix required |
| Private staging / production / routing / cutover | **NOT RUN or changed** |

The sole skip is the pre-existing Unix-only unwritable-directory startup test on
Windows. Baseline Vitest coverage was 453 pass/1 skip across 32 files; all cases
remain and 10 are added (463 pass/1 skip across 34 files). Removing the obsolete
six-case Python setup runner does not remove a Node test; its scenarios remain in
Node's setup/auth/bootstrap suites. No meaningful check or failure injection was
removed. The initial focused run had 149 pass/3 fail/1 skip: one intentional 410
route-metadata mismatch and two new portable assertion issues (Compose null
inheritance and CRLF ignore patterns). Those were corrected; final focused and
full runs pass, with no new skips.

After the final CI anti-reintroduction guard was strengthened, typecheck and the
full suite were repeated: again **463 passed, 0 failed, 1 existing skip** across
34 files. Canonical Docker stage bodies are byte-for-byte the accepted Node
definition after removing only its obsolete introductory comment. Provenance
SHA-256 values use raw baseline Git blobs, independent of checkout CRLF conversion.

Source search finds no active backend imports/entrypoint, Python application
Docker base, Uvicorn startup, root requirements install, or obsolete Dockerfile
reference in active deployment/CI. Remaining matches are explicitly historical
contract/provenance comments/fixtures/docs, isolated requirements and the container
probe that rejects Python presence. Offline utilities remain available separately.


## Phase 8C prerequisites and rollback

No live host, container, DB, volume, credential, NPM instance, Cloudflare Tunnel,
DNS, proxy upstream or production routing was inspected or changed. Only the
verified local Docker Desktop Linux pipe was queried for engine availability;
it is unavailable. No daemon was started. Therefore **real image builds and
Linux container acceptance for this exact patch are unverified locally**; both
matrix runs in GitHub Actions must pass before deployment approval.

Independently review this full patch; record built image digests and retain the
old Python image/configuration plus a consistent DB/WAL/uploads/private-config
backup. Verify recovery manifest, permissions, available disk and actual source
paths privately; restore into NEW storage/project only. Rehearse a populated
prepared COPY with one writer and no real notifications. Confirm HTTPS/secure
refresh/WSS/browser push, scheduling/DST, trade persistence, undo/reapproval,
409 failures and disabled cleanup on the reviewed Node image. Existing uncertain
historical assignment/trade attribution remains an operator-review issue, not an
automatic cleanup target. Approve proxy attachment/unique alias and route changes
separately; block writes and stop old workers before adopting reviewed state.
Never mount the original Python database into Node or point a rollback image at
Node-mutated state. This branch removes old build definitions: rollback must use
the recorded original image/configuration/checkout, not rebuild Python from HEAD.

The frontend's unchanged locked graph still reports 12 npm audit findings
(1 low, 4 moderate, 7 high) and the existing Profile chunk warning. No unrelated
upgrade is made. These findings, Linux image acceptance and private browser/
populated-staging acceptance remain review gates; none is claimed resolved by
repository cleanup. No commit, push, merge, PR, deployment, database reset or
actual cutover is performed by this phase.

## Exact complete file inventory

Raw Git inventory against the approved Phase 8A commit (no rename inference): 117 deleted, 24 modified, 14 added; **155 files**. Generated review patches and private/generated state are excluded.

Relocated reference material: backend/models.py -> test-only legacy_python/models.py (Base/import isolation); selected schema/maintenance functions -> test-only schemas.py/maintenance.py; server/Dockerfile.node -> canonical root Dockerfile and its strict ignore -> .dockerignore. Original files are deleted rather than retained as an executable backend. The raw list below intentionally lists old/new paths separately.

```text
A .dockerignore
M .github/workflows/node-migration.yml
M Dockerfile
M README.md
D backend/__init__.py
D backend/achievements.py
D backend/auth.py
D backend/bootstrap.py
D backend/config.py
D backend/database.py
D backend/dependencies.py
D backend/main.py
D backend/models.py
D backend/rate_limit.py
D backend/routers/__init__.py
D backend/routers/admin.py
D backend/routers/announcements.py
D backend/routers/auth.py
D backend/routers/avatar.py
D backend/routers/calendar.py
D backend/routers/chores.py
D backend/routers/emotes.py
D backend/routers/events.py
D backend/routers/notifications.py
D backend/routers/pets.py
D backend/routers/points.py
D backend/routers/progress.py
D backend/routers/push.py
D backend/routers/rewards.py
D backend/routers/rotations.py
D backend/routers/shoutouts.py
D backend/routers/spin.py
D backend/routers/stats.py
D backend/routers/uploads.py
D backend/routers/vacation.py
D backend/routers/wishlist.py
D backend/schemas.py
D backend/seed.py
D backend/services/__init__.py
D backend/services/assignment_generator.py
D backend/services/pet_leveling.py
D backend/services/push.py
D backend/services/push_hook.py
D backend/services/ranks.py
D backend/services/recurrence.py
D backend/services/rotation.py
D backend/services/stats_helpers.py
D backend/websocket_manager.py
M docker-compose.yml
M frontend/src/pages/Calendar.jsx
D requirements.txt
D server/Dockerfile.node
D server/Dockerfile.node.dockerignore
M server/PHASE4.md
M server/PHASE5.md
M server/PHASE6-CI-FIX.md
M server/PHASE6.md
M server/PHASE7.md
M server/PHASE8A.md
A server/PHASE8B.md
A server/compose.production-proxy.yml
M server/compose.staging.yml
M server/docs/business-api.md
M server/docs/staging-runbook.md
M server/prisma/README.md
D server/scripts/audit-business-contracts.py
D server/scripts/audit-runtime-contracts.py
M server/scripts/docker-smoke-diagnostics.mjs
M server/scripts/docker-smoke.mjs
M server/src/business/chores.ts
M server/tests/business/rules.test.ts
A server/tests/fixtures/legacy-business-contracts.json
A server/tests/fixtures/legacy-runtime-contracts.json
A server/tests/fixtures/legacy_python/README.md
A server/tests/fixtures/legacy_python/__init__.py
A server/tests/fixtures/legacy_python/maintenance.py
A server/tests/fixtures/legacy_python/models.py
A server/tests/fixtures/legacy_python/provenance.json
A server/tests/fixtures/legacy_python/requirements.txt
A server/tests/fixtures/legacy_python/schemas.py
M server/tests/integration/business-startup.test.ts
M server/tests/integration/business.test.ts
M server/tests/integration/deployment-runtime.test.ts
A server/tests/integration/phase8b.test.ts
M server/tests/integration/runtime-compat.test.ts
M server/tests/runtime/docker-smoke.test.ts
A server/tests/runtime/node-standardization.test.ts
D static/apple-touch-icon.png
D static/assets/AdminDashboard-DeOi17ly.js
D static/assets/AvatarEditor-CDHm65Ky.js
D static/assets/Calendar-XN0oj_Lz.js
D static/assets/ChoreDetail-D51QS605.js
D static/assets/Chores-CVHiDSro.js
D static/assets/Events-BO0bVt3w.js
D static/assets/KidDashboard-CsK1k5Rf.js
D static/assets/KidQuests-BLuOIGAW.js
D static/assets/Leaderboard-GVp3Szye.js
D static/assets/Login-BjkHYXHg.js
D static/assets/Modal-BLmYvWTD.js
D static/assets/ParentDashboard-Duc2bYfm.js
D static/assets/Party-4Ttmc5eo.js
D static/assets/PetLevelBadge-Dq0_iEHR.js
D static/assets/Profile-1QxSp57_.js
D static/assets/Register-tXMTQw1s.js
D static/assets/Rewards-D_Wk8ZQB.js
D static/assets/Settings-DsquFLdT.js
D static/assets/calendar-CiavmhCq.js
D static/assets/camera-Bq_laOck.js
D static/assets/check-BDF7XhDu.js
D static/assets/chevron-left-CKcbOJDQ.js
D static/assets/chevron-right-7thI_uZx.js
D static/assets/chevron-up-Cl7D2UhS.js
D static/assets/circle-check-CQl8TNSb.js
D static/assets/circle-x-DoezbanX.js
D static/assets/clock-C9KrCS44.js
D static/assets/crosshair-BkU86Aan.js
D static/assets/eye-y8hLCQHy.js
D static/assets/filter-BgiXaMq6.js
D static/assets/flame-BoOmOgew.js
D static/assets/heart-SuKfgBYT.js
D static/assets/index-B7y1uFwl.js
D static/assets/index-BMI42rma.js
D static/assets/index-Xndq-TMr.css
D static/assets/lock-DK1jATCX.js
D static/assets/message-square-CLcSrSYi.js
D static/assets/pencil-Cfa4bauc.js
D static/assets/pin-DV2moxhW.js
D static/assets/plus-BtFgSmWL.js
D static/assets/proxy-DKbc6vaK.js
D static/assets/questThemeText-CfA0yiV6.js
D static/assets/rotate-cw-BEC8SObQ.js
D static/assets/save-Be_TDe2R.js
D static/assets/scroll-text-k89JTKxw.js
D static/assets/send-tYeKxrCs.js
D static/assets/shield-D0MMOIg_.js
D static/assets/shopping-bag-Bx7PHeM9.js
D static/assets/skip-forward-CDZ3pvhL.js
D static/assets/slash-DaV1ENrg.js
D static/assets/square-D5FcxnVk.js
D static/assets/star-Bf5rLmUo.js
D static/assets/sword-IpcIZ6qz.js
D static/assets/ticket-6leTJR9E.js
D static/assets/trash-2-CtfA9r6Z.js
D static/assets/tree-palm-CYg_cVek.js
D static/assets/triangle-alert-DY7QHAWF.js
D static/assets/zap-CUKXAG0K.js
D static/favicon-16.png
D static/favicon-32.png
D static/icon-192.png
D static/icon-512.png
D static/icon.svg
D static/index.html
D static/manifest.json
D static/sw.js
D tests/test_initial_admin_setup.py
```
