> Historical migration evidence. Paths/commands describe that phase. Current runtime/deployment instructions: [root README](../README.md); [Phase 8B](PHASE8B.md).

# Phase 8A — scheduling and attributed quest reversal

Starting branch/commit: `node-js-conversion` /
`32463a13750d8296b297465b76f32639edc7fba7`. Tracked tree started clean;
the existing untracked `phase7.diff` is preserved. Work is local, uncommitted
and unpushed. No homelab, running application, real database/volume, Python
application, production Compose, proxy, tunnel or DNS was accessed or changed.
Tests use synthetic temporary SQLite databases and injected push senders.
The FIX 1 and FIX 2 sections record the independent-review corrections. FIX 2
contains the latest cumulative inventory and validation, superseding earlier
verification counts below.

## Root causes

1. `generateWeek()` previously populated all seven dates using the chore's
   recurrence, without enforcing either chore creation or individual rule
   creation/activation. Creation-time user assignments could lack rule rows,
   and inactive rules could fall back to legacy assignment history, reviving an
   unassigned schedule. This generated retroactive pending work.
2. Calendar/quest-dashboard helpers mixed local `getDay()`/`setDate()` with
   `toISOString().slice(0, 10)`. UTC serialization can turn a local Monday into
   Sunday in Tokyo, or Tuesday late Monday in Chicago. Calendar's local-midnight
   date arithmetic had the same issue. The backend Monday check was correct.
3. The daily checkpoint used a fixed UTC hour. An ordinary tick could skip a
   newly started local day because that UTC slot had already run; startup alone
   had a special reconciliation path. Rotation projection also sliced UTC dates
   rather than interpreting its last-rotation instant in the local timezone.
4. Undo only removed selected point records and clamped balance/current-pet XP.
   It lacked original pet attribution, did not reconcile streaks/achievements,
   left approval notifications live, and had no financial correction history.
   Python explicitly retained lifetime XP; that reference behavior is deliberately
   changed for the requested Phase 8A progress reversal, not accidentally copied.
5. XP charts counted all positive transactions and would continue showing
   reversed XP if compensation rows alone were added. Profile stats/badges were
   also cached without reacting to progression invalidation events.

## Implemented scheduling behavior

- Effective start is the later of local chore creation and individual rule
  creation/last explicit reactivation. Reactivation records a protected date
  without rewriting the rule's original creation timestamp. New creation/edit
  assignments persist rules. Legacy fallback uses the first assignment's actual
  creation provenance, or rotation/chore creation when no rule exists.
- Week views still require a Monday API boundary and return Monday–Sunday data.
  Missing slots are generated only on/after today and the effective start. An
  old calendar view displays persisted history but never manufactures missing
  historical pending work. Existing completed/verified/skipped slots survive;
  exclusions/vacations and explicit inactive rules are honored. Viewing a week
  never advances persisted rotation state. Late-local-day rotation projection
  uses the same local reference date as daily maintenance.
- Daily checkpoint identity is the configured process `TZ` calendar date.
  Local midnight, including 23/25-hour DST days, is its boundary; normal ticks
  and restart reconciliation use the same rule. Separate processes serialize
  checkpoint/generation in the existing SQLite writer transaction. Offline
  startup reconciles **today only**, not every missed day or historical award.
- Maintenance still handles recurrence, rotations, stale streaks and expired
  refresh cleanup. Its boundary now follows local midnight; token lifetimes
  themselves are unchanged. A post-commit `data_changed/assignment` broadcast
  refreshes connected dashboards. Transport failure cannot roll back/replay an
  already committed daily slot.
- `TZ` remains the timezone configuration. Legacy `DAILY_RESET_HOUR` (and Compose
  `STAGING_RESET_HOUR`) remains accepted/validated 0–23 but no longer shifts
  rollover. This is an intentional configuration-semantics change. Set the
  intended IANA timezone before startup; changing household timezone later
  requires review of its date history/checkpoint, not automatic replay.
- `/api/calendar` adds backward-compatible `server_today`. Today's quest pages
  use the server-selected week/day rather than calculating a possibly different
  browser timezone's week. Calendar navigation uses date-only local arithmetic;
  invalid non-Monday requests still fail 400.

## Exact reversal policy

### Attribution and financial effects

Approvals after this patch atomically record original positive transaction IDs,
their total base/event XP, awarded pet identity, relevant notice IDs and whether
the assignment's quest-drop attempt ran. Achievement grants independently record
unlock ID, original bonus transaction/amount, awarded pet and notification ID.
Consumed streak-freeze bridges record their actual qualifying endpoints.

These records use the existing protected `app_settings` `__runtime_*` namespace:
`__runtime_approval.<assignment>`, `__runtime_achievement.<user>.<achievement>`,
`__runtime_streak_freezes.<user>`, and `__runtime_rule_start.<rule>`. Parent settings
cannot read/write them. Values contain IDs/numerical attribution, not passwords,
tokens or push credentials. They remain in the existing DB backup inventory.
Historical identifier metadata is retained; it is not an additional FK relationship.

Undo verifies the original positive records and reverses their exact recorded
amount, regardless of later chore/event/achievement-price edits. It subtracts
from balance **and net earned XP**, and the pet that actually received the award,
even if another pet is now equipped. It never clamps away a deficit. Unrelated
transactions, redemptions, purchases, manual bonuses and pet interactions remain.

Positive ledger rows are retained. Negative `chore_reversal` and
`achievement_reversal` rows reference the **original positive point transaction
ID**, with the reversing parent as actor. This makes corrections auditable and
allows charts/weekly XP to correct the original earning date, rather than
subtracting an old quest from another week's unrelated earnings. Reapproval
creates a new tracked award cycle; prior corrections remain in history.

**Spent points policy:** if balance is insufficient for all required base/bonus
corrections, return HTTP **409** and roll back everything. Restore sufficient
points through a separately authorized normal operation before retrying. Do not
reverse a purchase, create debt, silently clamp or erase another award.

**Insufficient history policy:** old verified approvals without receipts, altered
award records, incomplete streak history/unknown consumed freezes, or untracked
related legacy achievement grants return **409** with no mutation. An independent
redemption badge need not block reversal. No guessed attribution or automatic
historical receipt backfill is performed. This conservative policy intentionally
limits undo of pre-patch activity; it requires operator review before cutover if
automatic undo of all old approvals is a release requirement.

### Streaks, achievements, pets and dependent rewards

Verified approval dates are the qualifying activity (matching when the existing
streak advance runs), with multiple approvals on one local day counting once.
Reversal recalculates remaining runs and longest run from that activity, vacation
intervals and **recorded** freeze bridges. It does not decrement a counter or
invent a new freeze for a removed day. Existing consumed freeze counters/month
reservations remain consumed; reversal does not refund monthly freeze capacity.
When the last qualifying day disappears, last date becomes null and streak zero.

Badge reconciliation evaluates remaining completions and historical daily
criteria on the unlock day, with surviving historical streak maximum for streak
badges. All tracked badge bonuses are first excluded in a simulated evaluation;
only independently supported badge rewards are added back to establish support
for dependent XP/pet-level badges. This bounded monotone pass prevents self-funded
or circular badge support. Only unsupported tracked unlocks are removed and their
exact bonus/pet XP corrected. Reversal never runs the awarding routine, so it
cannot award/revoke-loop. A subsequent legitimate approval may unlock them once.

Pet levels and ranks derive from corrected XP; the named pet's map/scalar stay
consistent without changing other pets' independent progress. If attributed pet
XP cannot be safely removed, the operation also conflicts atomically.

**Collectible policy:** existing avatar items, milestone cosmetics and random
drops remain owned. The model does not record enough causal dependency to
repossess all such ownership safely. Purchased items, independent spins and pet
interactions are not undone. Each assignment's recorded drop attempt is retained
across undo/reapprove, preventing repeated rerolls to farm new drops. This is an
explicit non-destructive limitation, not a claim that all downstream ownership
can be rewound. No full-table reward deletion or background repair is added.

### State, notifications and transaction safety

The selected assignment becomes pending with completion/verification fields and
proof reference cleared; its feedback and uploaded bytes are retained. Another
child's assignment is untouched. Parent/Admin authorization is unchanged.
Explicit assignment undo can target historical activity, supporting repair of a
middle streak day; legacy chore-only selection retains its existing ambiguity
guard and today-only behavior.

Approval/awaiting-approval and invalidated badge notices are retained as read,
clearly superseded `*_reversed` records. A new `chore_reversed` child notification
is inserted with the domain changes. Existing push fingerprint checks discard
superseded queued notices; reversal notification delivery is queued normally.
Already delivered OS notifications cannot be recalled. No provider is contacted
inside the transaction or in these regression tests.

Owner-only notification/points/user invalidations and the existing chore event
are planned transactionally and delivered only after commit. Connected profile
stats/badges now refresh, rejecting obsolete in-flight responses. Explicit-target
retries of an already reversed pending assignment return 200 without another
deduction or notice. SQLite's existing writer reservation serializes concurrent
reversal/reapproval activity; any required write failure rolls back assignment,
ledger, counters, receipts, notifications and push state together. Ephemeral WS
delivery failures do not undo committed work.

## Exact file inventory

Scheduling:

- `src/business/scheduling.ts` — start/activation/legacy guards and local rotation reference.
- `src/business/store.ts` — persisted-instant to local-date helper; UTC storage unchanged.
- `src/business/calendar.ts` — additive `server_today` field.
- `src/business/chores.ts` — durable rule creation/reactivation and lifecycle integration.
- `src/runtime/scheduler.ts` — local-date checkpoint/generation and commit callback.
- `src/runtime/index.ts` — post-commit daily dashboard broadcast.

Gamification, reporting and notifications:

- `src/business/progressState.ts` (new) — protected attribution records.
- `src/business/reversal.ts` (new) — safe atomic reconciliation/conflicts.
- `src/business/gamification.ts` — shared criteria evaluation and grant/freeze recording.
- `src/business/reports.ts` — apply ledger corrections to original earning dates.
- `src/runtime/events.ts` — owner-specific progression invalidation after undo.

Frontend (relative to repository root):

- `frontend/src/utils/calendarDates.js` (new) — date-only local Monday/arithmetic.
- `frontend/src/pages/Calendar.jsx` — correct week serialization/server today.
- `frontend/src/pages/Chores.jsx`, `KidDashboard.jsx`, `ParentDashboard.jsx` — server week/day.
- `frontend/src/pages/Profile.jsx` — refresh progression/badges on invalidation.

Tests:

- `tests/integration/phase8a.test.ts` (new) — deterministic synthetic HTTP/DB/WS cases.
- `tests/business/calendar-dates.test.ts` (new) — real timezone-process frontend helper cases.
- `tests/runtime/scheduler.test.ts` — updated local-midnight contract/dated fixtures.
- `tests/integration/runtime-compat.test.ts` — explicit historical rule creation fixture.
- `tests/integration/business.test.ts` — invalidated XP/badges and badge access assertions.

Documentation: this `PHASE8A.md` and `docs/staging-runbook.md` (local-midnight
configuration note). **No Prisma schema or migration files changed**; migration
inventory remains the existing baseline. No package/lockfile, Python source,
Docker/Compose, auth/authorization endpoint or unrelated UI/layout was changed.

## Original Phase 8A verification (before FIX 1)

Existing Node 22/pnpm 10.34.6 and repository `.venv/Scripts/python.exe` were used;
no global Python/environment, dependency upgrade or new framework was introduced.
Executed commands (from their indicated directories):

```bash
# server/
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm typecheck
pnpm build
pnpm exec vitest run tests/integration/phase8a.test.ts tests/business/calendar-dates.test.ts tests/runtime/scheduler.test.ts tests/integration/business.test.ts
pnpm exec node scripts/verify-schema-engine.mjs
pnpm test
for script in scripts/*.mjs; do node --check "$script"; done
node scripts/docker-smoke.mjs
# frontend/
npm ci
npm run build
# repository root
git diff --check
git status --short
git diff --stat
```

| Check | Actual final result |
| --- | --- |
| Frozen pnpm install / Prisma generation | PASS; existing lockfile unchanged, client 6.19.3 generated |
| Typecheck / backend production build | PASS |
| Full `pnpm test` | **419 passed, 1 skipped, 420 collected; 30 files passed** |
| New two-file focused regression command | **41 passed**: 36 HTTP/database/runtime cases plus 5 real-timezone frontend helper cases |
| Expanded four-file focused command | 91 passed before the final two provenance/rotation additions; those additions subsequently passed in the fresh focused/full runs |
| Schema-engine verifier | PASS: disposable db-push and migrate-deploy, 28 application tables and clean FK checks in each |
| Frontend `npm ci` / `npm run build` | PASS; existing lockfile unchanged, 1,995 modules built; existing large Profile chunk warning |
| Static Compose / smoke regression tests | PASS within the full suite; all 5 real Compose parsing/isolation checks and 37 smoke orchestration/port-safety tests retained |
| JavaScript syntax | PASS, all 9 existing `scripts/*.mjs` checked |
| Linux Docker smoke | **UNAVAILABLE:** failed safely at availability check (`docker_daemon_unavailable`), before allocating any container/network/volume; selected endpoint was the local Docker Desktop Linux pipe, not a homelab context |
| Diff/scope/index | PASS: `git diff --check`, explicit new-file whitespace/newline checks for all 24 files, protected-file comparison; no staged changes |
| Actual Linux CI / browser acceptance / deployment | **NOT RUN** for this uncommitted patch |

The only skip is the existing Unix-only unwritable-directory startup check on
Windows. No new test was skipped. Each new integration case uses real HTTP/SQLite
state; relevant cases also exercise actual authenticated WS and mock-only push
queue processing, independent Prisma connections, DST process restarts and full
rollback snapshots. Every required scheduling/reversal scenario is covered in
the new integration file, with chart-date correction, drop reroll prevention,
missing award-row conflicts and post-commit transport failure added as guards.

Earlier verification caught a stale badge-export assertion after legitimate
revocation (now correctly 403), and a missing achievement-award row originally
producing 404 (now the consistent atomic 409). The final fresh focused/full runs
passed after all corrections. No failure was suppressed or guard weakened.

Npm reported **12 audit findings (1 low, 4 moderate, 7 high)** in the existing
locked frontend dependency graph. They were not remediated by out-of-scope
upgrades; evaluate their relevance before production cutover. Pnpm also reported
its existing ignored bcrypt install-script warning; native bcrypt verification
and compiled-runtime probes passed with the existing installed/prebuilt module.

The original review artifact contained 24 Phase 8A files. FIX 1 regenerates the
repository-root `phase8a.diff` with the complete original work plus corrections,
excluding the pre-existing `phase7.diff` and the patch itself. Applicability is checked with
`git apply --reverse --check` only; nothing is actually applied, staged or committed.

## Populated database deployment considerations and Phase 8C gates

No live migration is needed or was run: all existing tables/rows remain intact,
and new protected metadata is created only during normal scoped operations.
Before any separately authorized update, take a consistent stopped-writer backup
of SQLite (including WAL), uploads, protected configuration and reviewed image.
Retain one application writer and the intended `TZ`. Do not run provisioning,
`db push`, reset, broad cleanup or a receipt-reconstruction job against existing
state. Review the 409 legacy policy before expecting old approvals to be undoable.

Already persisted historical pending mistakes are not bulk-deleted: their intent
cannot be reconstructed safely from dates alone. New projections do not add any
more. Existing exclusions and decisions survive; any old-row cleanup requires a
separate explicitly reviewed operator action, not this deployment.

Phase 8C still requires independent patch/policy review, green Linux CI of this
patch, isolated staging acceptance of local midnight/reversal/UI persistence and
the existing production migration/rollback/cutover approvals. No browser/live
Docker acceptance is claimed from these API/helper/build checks. Npm's existing
locked frontend graph reports audit vulnerabilities; no unrelated upgrade is
made here. Neither this work nor a passing test suite authorizes production
cutover or Phase 8B Python removal.

## FIX 1: independent review corrections

The original baseline and HEAD remain
`32463a13750d8296b297465b76f32639edc7fba7`. The existing uncommitted Phase 8A work
and `phase7.diff` are preserved. No real database, running deployment, proxy/DNS
or homelab was inspected or changed; no commit, push, merge, reset or deployment
was performed. No dependencies, schema or migration history were changed.

### Findings and precise corrections

1. **Metadata editing — confirmed and fixed.** `QuestCreateModal` sent `once`,
   `requires_photo: false` and `assigned_user_ids: []` on PUT as well as POST.
   The Phase 8A PUT handler interpreted that empty array as unassignment. Editing
   now sends metadata fields only; creation defaults remain on POST. For older
   editors, the backend ignores an empty PUT assignment list and its schedule/
   photo defaults. An omitted list does nothing. Existing nonempty PUT assignment
   behavior remains supported. Intentional removal uses the existing explicit
   POST `/api/chores/{id}/assign` list (including an intentionally empty list),
   or an explicit rule deactivation/deletion. Metadata changes do not update rule
   creation/activation dates, current/future slots or completion/verification.

2. **Local recurrence weekday — confirmed and fixed.** `occurs()` and
   `activeWeekdays()` sliced the UTC date off creation timestamps. They now share
   `scheduleDate()`: a date-only value is already a calendar day and is not shifted;
   a UTC/offset/naive SQLite timestamp is interpreted as an instant and converted
   to the configured local date. Weekly/fortnightly schedules retain their shared
   chore-creation anchor, now in local time. Per-child activation is a lower bound
   on eligibility, not a rebase of the shared weekly weekday/fortnightly phase.
   Custom weekdays remain explicit local weekdays. Metadata edits/reactivation
   do not change that anchor. Rotation calculations receive local dates, keeping
   the same eligible weekdays through Chicago's spring/fall offset transitions.

3. **Party activity — confirmed and fixed.** Party used raw positive transactions
   while leaderboard/progress already used the corrected `earnedTransactions`.
   It now uses that same source, retaining its existing activity types, cutoff,
   descriptions and response shape. Reversed entries no longer appear as active
   earned XP; original/correction ledger rows remain immutable. A later-week undo
   corrects the original earning date, and a reapproval displays only its new
   active award. Unrelated active awards remain unchanged.

   Achievement notices were already superseded when their tracked unlock was
   revoked. New streak milestone notices additionally store their numeric
   threshold in the existing nullable `reference_id`. Reversal supersedes such
   a notice only when remaining authoritative longest-streak history no longer
   supports that threshold. Still-valid historical milestones remain; old null/
   unstructured milestone references are **not guessed from message text** and
   need operator review if misleading. This reconciliation stays inside the
   reversal transaction, preserving existing push fingerprint cancellation.

4. **Future assignments — intentional behavior retained and protected.** Calendar
   generation still inserts real SQLite assignment rows for eligible future days,
   including subsequent weeks on navigation. These are not virtual previews.
   Creation/individual activation bounds, Monday API organization, no historical
   backfill and the established local-midnight checkpoint remain. Future pending
   slots are visible/tradeable and remain ineligible for completion/verification
   until their scheduled local date.

   Calendar reads no longer delete pending records merely because their owner
   differs from a projected rotation. An occupied rotation day preserves its
   recorded decision. Accepting a trade now atomically records an original-owner
   exclusion and a protected `__runtime_trade.<assignment_id>` boolean marker in
   existing `app_settings`. Thus a deleted notification cannot let projection
   recreate the old owner's slot or let explicit schedule reconciliation erase
   the traded recipient's record. Older surviving acceptance notices provide a
   conservative compatibility fallback. No schema migration is needed.

   Explicit schedule management may remove **ordinary current/future pending**
   rows that the newly selected recurrence no longer permits, then Calendar or
   daily generation persists eligible replacements. It does not remove known
   accepted trades, completed/verified/skipped work, past pending history, or
   explicit exclusions. Unassignment clears ordinary future pending rows and
   disables rules; reactivation retains legitimate earlier history and starts
   at the recorded reactivation date without filling the inactive interval.

### Calendar versus History and legacy-state policy

Calendar contains upcoming persisted pending assignments for planning/trading.
The existing chore-detail History API returns today/bounded past records, not
future slots. History/completion summary counts now also cap their date range at
server today, preventing future plans from appearing as missed work in totals.
New Thursday/Sunday assignments cannot create preceding Monday–Wednesday history;
different children retain their own activation dates. Repeated full/partial-week
requests and startup reconciliation preserve IDs and do not duplicate slots.

No blanket repair, deletion or hiding of pre-existing historical rows is added.
In particular, the latest reactivation date alone cannot prove an older row was
invalid: it may belong to a previous active interval. Existing suspected invalid
past pending assignments require a separately reviewed operator audit on a copy;
none were enumerated because real database access is prohibited in this task.
Likewise, an old accepted trade whose notification was deleted before this fix
has no recoverable trade marker. Calendar reads preserve its row; inspect such
uncertain legacy decisions before bulk explicit schedule changes. New trades
retain durable protection even after notification deletion. Already persisted
old UTC-weekday future rows can be reconciled through reviewed, explicit schedule
management; no startup routine silently rewrites them.

### Exact FIX 1 file inventory

- `frontend/src/components/QuestCreateModal.jsx` — metadata-only edit request.
- `src/business/chores.ts` — legacy empty-PUT guard, explicit future schedule/
  unassignment reconciliation, preservation of exclusions and known trades.
- `src/business/scheduling.ts` — local recurrence anchor helper, non-destructive
  future projection, protected trade-decision lookup and explicit reconciliation.
- `src/runtime/scheduler.ts` — use the same trade/exclusion decisions during daily
  generation; local-midnight/DST checkpoint and maintenance remain intact.
- `src/business/calendar.ts` — atomically persist accepted-trade decisions.
- `src/business/reports.ts` — corrected Party activity and past/today History counts.
- `src/business/gamification.ts` — structured threshold on new streak notices.
- `src/business/reversal.ts` — supersede provably invalid streak milestones only.
- `tests/integration/business-time.test.ts` — update two intentional local-weekday
  expectations; the fixed UTC creation instant is Sunday evening in Chicago.
- `tests/integration/phase8a-fix1.test.ts` (new) — focused real HTTP/SQLite cases.
- `PHASE8A.md` — this updated handoff.

Other original Phase 8A source/tests remain present. The complete baseline patch
now covers 27 files (20 tracked modifications plus 7 new files), not just these
incremental corrections. No public route, authorization role, request schema,
timezone/configuration variable or SQL schema was added. The milestone reference
is an optional existing response field with new structured attribution.

### FIX 1 regression coverage and execution

The new file has 24 deterministic cases covering legacy/new metadata save bodies
for daily/weekly/custom/once-only schedules; omitted-list safety; explicit rule/
assignment unassignment; intentional future recurrence changes; late Monday
creation with a different UTC date; weekly/fortnightly phase across both Chicago
DST transitions; date-only/UTC/offset/SQLite anchor distinctions; custom rotation
alignment and restarts; Thursday/Sunday future persistence and History totals;
multiple child activation dates/reactivation without inactive-interval backfill;
future trading even after acceptance-notice deletion; no premature action;
exclusions/vacations; Party/ledger/leaderboard/progress consistency through
approval/undo/reapproval and later-week correction; and valid/invalid/legacy
streak milestone notices. The original Phase 8A reversal regressions are retained.

Executed in the existing Node 22/pnpm 10.34.6 environment, using only synthetic
fixtures and the repository's existing Python environment where required:

```bash
# server/
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm typecheck
pnpm build
pnpm exec vitest run tests/integration/phase8a-fix1.test.ts tests/integration/phase8a.test.ts tests/integration/business-time.test.ts tests/business/rules.test.ts
pnpm exec node scripts/verify-schema-engine.mjs
pnpm test
for script in scripts/*.mjs; do node --check "$script"; done
# frontend/
npm ci
npm run build
# root
git diff --check
git status --short
git diff --stat
```

| FIX 1 check | Actual final result |
| --- | --- |
| Frozen pnpm install / Prisma generation | PASS, lockfile unchanged; client 6.19.3 |
| TypeScript / production backend build | PASS |
| Focused four-file command above | **123 passed**, including all **24 new FIX 1 cases** and all 36 original Phase 8A integration cases |
| Full backend suite | **443 passed, 1 skipped, 444 collected; 31 files passed** |
| Schema engine | PASS, independent disposable db-push/deploy; 28 application tables and clean FK checks each |
| Frontend `npm ci` / production build | PASS, 1,995 modules; existing audit/chunk warnings only |
| Real Compose static validation | PASS, all 5 static configuration/isolation cases retained in the full suite; no daemon/container operations |
| Smoke orchestration regressions | PASS, all 37 existing discovery/security/provisioning/cleanup cases retained |
| JavaScript syntax | PASS, all 9 existing `scripts/*.mjs` files |
| Diff/scope checks | PASS, tracked diff and new-file whitespace checks; protected source/configuration unchanged; index empty |
| Linux Docker smoke | **NOT RUN:** local Docker Desktop Linux engine unavailable; checked only the verified local pipe, never a remote/homelab endpoint |
| Actual Linux CI / browser acceptance / deployment | **NOT RUN** for this uncommitted correction |

The sole skip remains the existing Unix-only unwritable-directory test on
Windows. No new case is skipped and no existing safety test was removed or
weakened. The first focused run passed 122 cases (23 new); the explicit rule-
deletion case brought the final focused count to 123. Existing npm audit findings
(12, including 7 high) and the large Profile chunk warning remain outside this
focused correction; no lockfile or dependency upgrade was made.

The regenerated `phase8a.diff` contains all 27 changed/new Phase 8A files relative
to the original Phase 7 baseline, including the original reversal implementation
and its tests. It excludes both patch artifacts and private/generated state.
Reverse applicability is checked without actually applying the patch. Existing
unrelated files and unchanged original Phase 8A files are verified by fingerprints.

### Deployment and independent review gate

No real deployment/migration was performed. Existing populated Node databases
require no schema change; protect DB/WAL, uploads and configuration with the
existing stopped-writer backup procedure before any separately approved update.
Maintain the configured timezone and one writer. Review uncertain old pending/
trade records separately, never run the all-stale cleanup endpoint or reset a
database to adopt this patch. All Phase 8A reversal/409/collectible limitations
remain in force. Independent review, green Linux CI for this exact patch and
isolated populated-staging acceptance remain Phase 8C gates. No Phase 8B cleanup
or production cutover is authorized or claimed.

## FIX 2: final assignment reconciliation and patch cleanup

HEAD/branch remain `32463a13750d8296b297465b76f32639edc7fba7` /
`node-js-conversion`. Existing Phase 8A/FIX 1 source and tests are preserved.
This correction changes only `src/business/chores.ts`, adds
`tests/integration/phase8a-fix2.test.ts`, and updates this handoff. It does not
change the dedicated POST assignment endpoint, schema/migrations, dependencies,
frontend, Python implementation, or Phase 8A reversal/accounting protections.
Only disposable fixture databases are used; no real database, live container,
homelab service or deployment is accessed or changed.

### Finding 1: confirmed and corrected

The legacy nonempty PUT assignment list disabled omitted rules, but its separate
cleanup deleted only today's pending assignments. Future persisted slots remained
assigned; the old today-only loop also lacked accepted-trade protection.

PUT now loads the chore's assignments and accepted-trade decisions, disables
omitted rules, and calls the existing `reschedulePending()` helper for each
omitted owner. Owners of legacy assignments without rule rows are included.
The helper removes only ordinary pending rows dated today or later. It preserves
valid past pending rows, completed/verified/skipped records, accepted trades and
their existing durable markers. Exclusions and remaining children's assignments
are retained. Calendar generation and daily ticks honor the resulting inactive
rules and do not recreate the removed slots. No historical work is fabricated.

The entire PUT membership path was also reviewed for creation inconsistencies:

- Omitted/null/empty PUT lists still do not change membership; old empty-list
  metadata defaults remain ignored. POST `/assign` retains its intentional empty-
  list unassignment behavior and is unchanged by FIX 2.
- Retained active rules keep their original creation/activation dates and their
  own recurrence/photo settings. A newly added rule starts at its own creation
  date; a reactivated rule uses the existing protected reactivation date without
  rewriting its original creation timestamp. Today's creation now explicitly
  honors `scheduleStarts()`, vacation and exclusion decisions.
- Today's creation uses the actual selected rule's `custom_days`, including an
  explicit null. The previous null-coalescing fallback could incorrectly create
  work using the chore's updated custom weekdays instead.
- PUT used to create a second child's slot on an already occupied rotation day.
  It now respects the existing rotation projection and occupancy, including
  accepted trades. PUT retains rotation order/cadence/checkpoint state; it does
  not redistribute the removed child's turns or rewrite other children's slots.
  Intentional rotation reconfiguration remains the dedicated POST `/assign`
  workflow. Future generation continues to select only active rules.

All metadata, rule/reactivation changes, cleanup, assignment creation and notices
remain inside the existing business writer transaction. A missing requested user
rolls back the entire request, including any newly written activation marker.
The Python PUT's historical today-only cleanup is deliberately corrected for
Phase 8A's persisted future slots; route/body/response contracts remain intact.

### Finding 2: generated patch artifacts excluded

At FIX 2 start, `phase7.diff` and `phase8a.diff` were already staged as added files;
an additional local `phase8a-fix-full.diff` was untracked. Including the two staged
artifacts in an unrestricted cumulative diff explained the reported 29-file
upload. All three are review artifacts, outside the implementation inventory.

Only `phase7.diff` and `phase8a.diff` were removed from the index with
`git rm --cached -- phase7.diff phase8a.diff`. Their local contents and all other
staged changes were verified unchanged by that operation. `phase7.diff` and the
existing `phase8a-fix-full.diff` remain unchanged on disk. No artifact is staged.
The authoritative regenerated deliverable is **`phase8a.diff`**, not the older
`phase8a-fix-full.diff` copy. Its contents include the full current Phase 8A,
FIX 1 and FIX 2 source/tests/documentation against the reviewed Phase 7 baseline.
All `*.diff` artifacts are explicitly excluded, including from patch headers.
New source/test files are included even when untracked. Patch regeneration does
not stage implementation files or apply/reverse any changes.

### Complete cumulative implementation inventory (28 files)

The following list excludes all generated patch artifacts and build outputs:

```text
frontend/src/components/QuestCreateModal.jsx
frontend/src/pages/Calendar.jsx
frontend/src/pages/Chores.jsx
frontend/src/pages/KidDashboard.jsx
frontend/src/pages/ParentDashboard.jsx
frontend/src/pages/Profile.jsx
frontend/src/utils/calendarDates.js
server/PHASE8A.md
server/docs/staging-runbook.md
server/src/business/calendar.ts
server/src/business/chores.ts
server/src/business/gamification.ts
server/src/business/progressState.ts
server/src/business/reports.ts
server/src/business/reversal.ts
server/src/business/scheduling.ts
server/src/business/store.ts
server/src/runtime/events.ts
server/src/runtime/index.ts
server/src/runtime/scheduler.ts
server/tests/business/calendar-dates.test.ts
server/tests/integration/business-time.test.ts
server/tests/integration/business.test.ts
server/tests/integration/phase8a.test.ts
server/tests/integration/phase8a-fix1.test.ts
server/tests/integration/phase8a-fix2.test.ts
server/tests/integration/runtime-compat.test.ts
server/tests/runtime/scheduler.test.ts
```

### FIX 2 regression cases

Ten deterministic HTTP/SQLite cases cover: two-child cleanup across two generated
weeks through PUT and unchanged POST `/assign`; preservation of past pending,
completed, verified and skipped rows; remaining-child identity/content stability;
future trades and their markers after acceptance-notice deletion; today's trade
to an omitted recipient; exclusions; legacy owners without rule rows; Calendar
repeat requests and daily ticks; reactivation without inactive-interval backfill;
metadata-only omitted/null/empty lists; first-time midweek PUT activation with
and without vacation; unchanged rotation state without duplicate today slots;
explicit null custom weekdays; and atomic rollback of metadata/rules/activation
markers/assignments when a requested user does not exist. Original Phase 8A and
FIX 1 regression files are unchanged.

### FIX 2 verification

Commands executed using the existing Node/pnpm dependencies and Python virtual
environment for test helpers; no real `.env` or live database is used:

```bash
# server/
pnpm install --frozen-lockfile
pnpm prisma:generate
pnpm typecheck
pnpm build
pnpm exec vitest run tests/integration/phase8a-fix2.test.ts tests/integration/phase8a-fix1.test.ts tests/integration/phase8a.test.ts tests/integration/business-time.test.ts tests/business/rules.test.ts tests/runtime/docker-network.test.ts
pnpm exec node scripts/verify-schema-engine.mjs
pnpm test
for script in scripts/*.mjs; do node --check "$script"; done
# frontend/
npm run build
# root: both staged and unstaged changes, and the complete regenerated patch
git diff --check
git diff --cached --check
git diff 32463a13750d8296b297465b76f32639edc7fba7 --check
git apply --reverse --check phase8a.diff
git apply --stat phase8a.diff
```

| Final FIX 2 check | Actual result |
| --- | --- |
| Frozen dependency install / Prisma client generation | PASS; lockfile unchanged, client 6.19.3 |
| TypeScript typecheck / backend production build | PASS |
| Focused six-file regression command | **138 passed, 0 failed, 0 skipped; 6 files passed** |
| New FIX 2 regression file | **10 passed, 0 failed, 0 skipped** in focused and full runs |
| Full backend suite | **453 passed, 0 failed, 1 skipped; 454 collected, 32 files passed** |
| Original Phase 8A / FIX 1 integration regressions | All **36 + 24** cases pass unchanged |
| Schema verification | PASS: disposable db-push and migrate-deploy, 28 application tables and clean foreign-key checks each |
| Frontend production build | PASS: 1,995 modules; existing large Profile chunk warning only |
| Static Compose validation | All **5** real CLI parsing/isolation cases pass in focused and full runs; no daemon operations |
| Docker smoke orchestration regressions | All **37** synthetic cases pass in the full suite |
| Script syntax | All **9** existing `scripts/*.mjs` files pass `node --check` |
| Whitespace/scope | PASS: unstaged, staged and cumulative Git checks, new-file whitespace and protected-file comparison |
| Cumulative review patch | **28 implementation files**; includes all new source/tests/docs, excludes every `.diff` artifact; reverse applicability checked without applying |
| Linux container smoke / live staging acceptance | **NOT RUN** in FIX 2; no live Docker/homelab operations performed |

The single skip is the unchanged Unix-only unwritable-directory startup case on
Windows. No tests were removed/weakened or new skips introduced. The initial
three-file run passed 68 tests, including the first 8 FIX 2 cases; the final run
adds both first-time child/vacation cases and the strengthened reactivation
rollback assertion. Expected generic warnings in failure-injection tests are
not test failures. No unrelated dependency upgrades or lockfile edits were made.

Original source/test fingerprints are checked against the FIX 2 starting tree;
only the intended handler, new test and this handoff change. Existing application
staging is preserved, **FIX 2 changes remain unstaged**, and all patch artifacts
remain local/untracked. Review and stage the corrected source/test/handoff before
any future commit, excluding the `.diff` files. HEAD has not moved and no commit,
push, merge, deployment, database reset or Phase 8B work was performed.

This correction adds no schema, migration, API shape or configuration change.
Existing legacy historical/trade-attribution uncertainties documented in FIX 1
remain; there is no automatic historical repair. All original reversal/409/
collectible safeguards remain. Independent review, Linux CI for the exact patch
and separately authorized isolated populated-staging acceptance remain required
before cutover. Local test success is not live deployment acceptance.
