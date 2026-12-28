# Deploy runbook — the baseline cutover

> # ⛔ SUPERSEDED 2026-08-08 — DO NOT FOLLOW THIS
>
> **This runbook deploys to Render. KEYFLOW OS does not run on Render.**
> Production is the production server (address in the owner's records),
> a Hetzner VPS running Docker Compose from
> `/opt/keyflowos`. The Render workspace was deleted on 2026-08-08.
>
> **To deploy:** `ssh` to the box, then `./scripts/deploy.sh <git-ref>`.
> It refuses an `.env.production` the API would refuse at boot, backs up,
> verifies the dump, tags rollback images, builds, migrates before traffic, and
> waits (up to 90 s) for `/healthz` to report status ok, the API reachable and
> the hash it just built; otherwise it exits 1 with the rollback.
>
> **First deploy of a changed deploy.sh.** Bash keeps reading the deploy.sh it
> started with, and the script's own `git checkout` replaces that file under
> it, so `./scripts/deploy.sh <git-ref>` used to run the box's *previous*
> deploy.sh to the end: the ref's changes to deploy.sh (the `.env.production`
> preflight and the bounded `/healthz` wait among them) did not apply to the
> deploy that shipped them. deploy.sh now re-runs the ref's own copy after the
> checkout, but only a copy that already has that step can do it. If the box's
> copy does not (`grep -q DEPLOY_REEXEC scripts/deploy.sh` fails), update the
> checkout by hand and run with no ref:
>
> ```bash
> cd /opt/keyflowos
> git status --porcelain | grep -v '^??'   # must print nothing: tracked edits exist only on this box
> git fetch origin main && git checkout -B main FETCH_HEAD
> ./scripts/deploy.sh                       # no ref: it deploys this checkout
> ```
>
> **The banner that used to be here is itself a lesson.** It said production had
> **29 tables** as of 2026-08-03 and a schema frozen since 2025-11-30. A `pg_dump`
> of the real production on 2026-08-08 contained **443 tables**, with 24
> migrations applied and current. That 29-table reading was almost certainly
> taken against the *Render* database — an environment that had no `DATABASE_URL`
> and never served a request. Two measurements, two databases, and for five days
> the wrong one was believed.
>
> Everything below describes an environment that no longer exists. Kept for the
> migration-history archaeology in the later sections, which is still accurate.
> See `docs/CRITICAL_ANALYSIS_2026-08.md` and `render.yaml` for where production
> actually is.
>
> Part 2 (`migrate resolve --applied 0_baseline`) is therefore **wrong for
> production as it stands** — it would assert 404 tables exist that do not, and
> Prisma would believe it permanently. `scripts/prepare-production-db.ps1`
> refuses to run there, by design.
>
> Part 1 (local cleanup) is done and remains correct. The rest of this file
> stays as the procedure for a database that genuinely matches the baseline.

## Deploy by approval

The current way to deploy main (V1-FU-DEPLOY-ON-APPROVAL). No terminal and no
`ssh` session: the owner starts a workflow and approves it.

**How the owner runs it**

1. GitHub → **Actions** → **Deploy production** → **Run workflow**. Leave the
   branch on `main` (any other branch is refused) and press **Run workflow**.
   There is nothing to type: the workflow takes no inputs.
2. The `preflight` job reads the head of main and requires the `ci-cd.yml`
   run for that exact commit to have finished with `CI verdict (gating jobs)`
   successful. If CI is red, still running or never ran, the run stops here
   and nothing is deployed. Its summary names the commit.
3. The run then waits. Open it, press **Review deployments**, tick
   **Production** and press **Approve and deploy**. Approving deploys the
   commit the preflight named. To cancel, press **Reject**.
4. The `deploy` job asks the server to deploy that commit. The server runs
   `scripts/deploy.sh main` (the same script as the manual path: its own CI
   gate, `.env.production` preflight, verified backup, rollback tags, build,
   migrate, health wait) and refuses any commit other than the approved one.
   Allow up to an hour; a normal deploy is much shorter.
5. The `verify` job prints the commit production's `/api/healthz` reports and
   fails unless it is the approved commit and `scripts/deploy-drift-check.sh`
   finds zero drift against it. It runs whenever the deploy request was sent,
   also when the `deploy` job failed, was cancelled or timed out. When the
   server answered the request (success, or a definite refusal or failure)
   it decides within a few minutes. When the outcome is unknown (the
   connection was lost, the job timed out or was cancelled) it first waits
   for the server, polling for up to 45 minutes, because the detached deploy
   may still be finishing. A green run means production is running what was
   approved.

**What must be configured (repository settings, checked by nobody else)**

- Environment `Production`: **Required reviewers** on, with the owner as the
  required reviewer; **Allow administrators to bypass configured protection
  rules** off; **Deployment branches** restricted to the branch `main`.
- No automation holds a token of the reviewer's account. The approval is only
  a person's decision if only a person can give it; an agent or a script that
  can act as the reviewer can approve its own deploy.
- The secrets `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `DEPLOY_USER` and
  `DEPLOY_KNOWN_HOSTS` exist only on that environment, and the repository
  variable `PROD_BASE_URL` is set.

**While it runs**

- **Do not cancel the `deploy` job after "Check the deploy key" has passed.**
  The server runs the deploy detached from the connection, so a cancel, a job
  timeout or a dropped connection does not stop it: the deploy runs to its own
  end and only the reporting is lost. That is deliberate (a deploy killed in
  the middle of a migration or a restart is worse than one that finishes),
  and it means cancelling is not a way to stop a deploy. The `verify` job
  then waits for the deploy (up to 45 minutes, a poll every 30 seconds) and
  reports what production ends up running. That long wait applies only when
  the outcome is unknown. When the server answered, also with a refusal or a
  failed deploy, nothing is still running and `verify` reports and fails
  within a few minutes.
- Only one run deploys at a time. A run holds the
  `deploy-production` concurrency group until it ends, the wait for approval
  and the wait in `verify` included, and a newer run queues behind it. GitHub
  keeps only one queued run per group, so a third dispatch cancels the queued
  second run. Reject a run you are not going to approve; if an earlier run is
  still waiting in `verify`, cancel the run to deploy again. The server also
  takes its own lock and refuses a second deploy while one is running.
- Merge-queue timing: after a merge-queue merge, the head of main has two
  `ci-cd.yml` runs, the `merge_group` run (finished) and the `push` run (just
  started). The newest decides, so `preflight` refuses until the push run is
  green. Wait for CI on main, then run the workflow again.
- The Actions log is public, so it carries only the step headings of
  `scripts/deploy.sh`, its `FAILED` line and the result, with escape
  sequences and control characters removed. The full output is on the
  server, in a file only the deploy user can read:
  `/var/log/keyflowos-deploy/deploy-<time>-<commit>-<n>.log`, one per run,
  the newest 30 kept. A request the server refused because main was not the
  requested commit is filed as `refused-<time>-<commit>-<n>.log` instead (the
  newest 10 kept), so wrong requests cannot push deploy logs out. The
  `deploy` step prints the file's name. What the ssh
  client itself writes to stderr (a connection error, a host key mismatch)
  does appear in the Actions log.
- The server is reached on the default ssh port 22. Another port is not
  supported: there is no secret for one and the ssh arguments are pinned.

**What can go wrong, and what it means**

- *main moved since preflight.* Something merged between the preflight and the
  approval. Nothing was deployed. Run the workflow again and approve the new
  commit. If it merges in the seconds after that check, the server itself
  refuses (`FAILED: main is ..., but DEPLOY_EXPECT_SHA asks for ...`), also
  before the backup and the build.
- *The server did not answer the key check.* The deploy key, the host key or
  the connection is wrong. Nothing was deployed.
- *refused: a deploy is already running on the server.* Wait for it; `verify`
  of that run reports the result.
- *`deploy` is red.* The log shows the last step heading and the `FAILED` or
  result line; the full output and the rollback commands are in the log file
  on the server.
- *`verify` is red.* Production is not reporting the approved commit. Treat
  it as a failed deploy; the job prints the commit production does report.

**What the workflow is allowed to do on the server**

The workflow (`.github/workflows/deploy-production.yml`) holds a deploy key
that exists only as secrets of the `Production` environment, which releases
them only after the required reviewer approves. On the server that key is
bound to a forced command, `scripts/deploy-by-key.sh`, so whatever the
workflow sends, the server accepts exactly two requests:

- `ping` answers `deploy-key-ok` and changes nothing;
- `deploy <commit>` (a full 40-character commit SHA) runs
  `scripts/deploy.sh main` with `DEPLOY_EXPECT_SHA` set to that commit.

Anything else is answered `refused`. The key cannot open a shell or run
another command, and it cannot choose a ref: it deploys main, and the server
refuses any commit other than the approved one (if main is not exactly that
commit, `scripts/deploy.sh` stops before the backup, the build and the
restart). A deploy started this way always goes through the CI gate of
`scripts/deploy.sh`: the wrapper starts it with an empty environment plus a
fixed list (`PATH`, `HOME`, `USER`, `LOGNAME`, `LANG`, `DEPLOY_EXPECT_SHA`),
so `DEPLOY_SKIP_CI_CHECK`, `DEPLOY_BACKUP_DIR` and anything else a caller
might set do not reach it, and the server's defaults apply. The workflow
checks the server's host key against a pinned copy, reads no ssh
configuration, and removes the key file when the job ends, whether it passed
or failed. `scripts/ci/deploy-production-workflow.spec.mjs` and
`scripts/tests/deploy-by-key.spec.mjs` pin these properties in CI.

**Bootstrap (once), and changing the wrapper later**

The key's line in the deploy user's `authorized_keys` has this shape:

```
command="/opt/keyflowos/scripts/deploy-by-key.sh",restrict <key type> <public key>
```

1. The first deploy that brings `scripts/deploy-by-key.sh` to the server is a
   manual one: `ssh` to the server and run `./scripts/deploy.sh main`.
2. Check what the wrapper needs, as the deploy user, in the deploy checkout
   and under the environment the wrapper gives `scripts/deploy.sh` (an empty
   one plus a fixed `PATH`; `SAFE_PATH` in `scripts/deploy-by-key.sh` is the
   one place that list is defined):

   ```bash
   env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin sh -c 'command -v docker git flock setsid nohup tail getent iconv'
   env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin tail --version | head -n 1
   env -i PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME="$HOME" docker compose --env-file .env.production -f docker-compose.production.yml config -q
   ```

   The first must print eight paths, the second must say GNU coreutils (the
   wrapper uses `flock`, `setsid`, `nohup`, `getent`, `iconv` and GNU
   `tail --pid`), and the third must print nothing and exit 0. They run under
   `env -i` because variables supplied only by an interactive shell (a
   profile, an exported token, a `DOCKER_HOST`) are not present in a
   key-driven deploy: a compose file that resolves by hand can still fail
   there, and this shows it before the first approved deploy does.
3. Create the log directory once, owned by the deploy user:

   ```bash
   install -d -m 700 -o <deploy user> /var/log/keyflowos-deploy
   ```

   (The wrapper creates it itself, mode 0700, when the deploy user may write
   to `/var/log`. A directory that already exists is used only if the deploy
   user owns it and it has mode 0700; the wrapper never changes the mode of
   an existing directory, it refuses. To keep the logs elsewhere, end the
   forced command with `--log-dir <absolute directory>`; it cannot be set
   from the client.)
4. Check that the server does not kill a user's processes when their last
   session ends, which would defeat the detached deploy:

   ```bash
   systemd-analyze cat-config systemd/logind.conf | grep -i KillUserProcesses
   ```

   No uncommented line, or `KillUserProcesses=no`, is right (it is the
   default). With `KillUserProcesses=yes` a deploy would die with its ssh
   connection unless the deploy user is listed in `KillExcludeUsers` (root is
   by default) or has lingering enabled (`loginctl enable-linger <user>`).
5. Only then the owner edits the `authorized_keys` line to the shape above.
   Until then the key keeps doing what its current line says and the
   workflow's `deploy` request is refused.
6. Check from the Actions side by running the workflow up to the ping, or
   from any machine holding the key: the request `ping` answers
   `deploy-key-ok`, anything else answers `refused`.

`scripts/deploy-by-key.sh` is part of the checkout it deploys, so a merged
change to it takes effect with the deploy that ships it. Review changes to it
as changes to what the deploy key may do.

**The manual path stays valid**

`ssh` to the server and `./scripts/deploy.sh <git-ref>` (first block of this
file) still works and is the fallback when GitHub Actions is unavailable, when
a ref other than main must be deployed, or when `DEPLOY_SKIP_CI_CHECK=1` is
needed on purpose. The approval workflow cannot set that flag.
`DEPLOY_EXPECT_SHA=<full sha> ./scripts/deploy.sh main` gives a manual deploy
the same "this commit or nothing" guarantee.

Every command below was rehearsed on 2026-08-03 against a throwaway PostgreSQL
container built to match production exactly: all 433 tables present,
`_prisma_migrations` listing the 19 archived migrations, and no `0_baseline`
row. Nothing here is inferred.

Commands are written for **PowerShell**, the shell on this machine. Bash
equivalents are given where the syntax differs — in PowerShell,
`VAR="x" command` is a parse error, not an environment variable.

---

## The one rule

**Do Part 2 before you `git push`.**

`git push` auto-deploys — `render.yaml` sets `branch: main` and does not disable
`autoDeploy` — and that deploy now runs `prisma migrate deploy` as a pre-deploy
step. There are 30 unpushed commits on `main` right now.

## What you need

- The production `DATABASE_URL`, from the Render dashboard:
  **keyflowos service → Environment → `DATABASE_URL`**.
- Your local checkout, on `main`, with `packages/db/prisma/migrations/0_baseline`
  present. (This is the only place that folder exists until a deploy succeeds —
  see the note in Part 2 on why Render's Shell cannot do this.)
- Docker running, for Part 1 only.

---

## Part 1 — Local database cleanup

Safe, reversible, and independent of production. Do it first.

### 1.1 See what is currently wrong

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS\packages\db
$env:DATABASE_URL = "postgresql://keyflow:keyflow@localhost:5432/keyflow?schema=public"
npx prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel prisma/schema.prisma
```

Expect a report ending in:

```
[*] Changed the `org_assignments` table
  [-] Removed column `is_contact_only`   … and six more
  [*] Altered column `membership_id` (changed from Nullable to Required)
  [*] Altered column `user_id` (changed from Nullable to Required)
```

### 1.2 Apply the cleanup

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS
Get-Content packages\db\prisma\migrations-archive\CLOSE_LOCAL_DRIFT.sql | `
  docker exec -i keyflowos-db-1 psql -U keyflow -d keyflow -v ON_ERROR_STOP=1
```

Bash: `docker exec -i keyflowos-db-1 psql -U keyflow -d keyflow -v ON_ERROR_STOP=1 < packages/db/prisma/migrations-archive/CLOSE_LOCAL_DRIFT.sql`

Expect `BEGIN … DELETE 1 … ALTER TABLE … COMMIT`. A `WARNING: database "keyflow"
has no actual collation version` line is pre-existing and harmless.

This removes an `org_assignments` row named 'Test Payroll Clerk' and the dead
"contact-only assignment" columns, both from abandoned branch `c7ab974a`. The
row is what actually blocks things: `schema.prisma` declares
`org_assignments.membership_id` and `.user_id` NOT NULL while a contact-only row
has both null, so the real schema cannot be applied while it exists.

### 1.3 Verify

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS\packages\db
npx prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel prisma/schema.prisma
```

Expect exactly: **`No difference detected.`**

### 1.4 If you want it back

Everything removed is dumped **with data** in the same directory, restore
verified against a real database:

```powershell
Get-Content packages\db\prisma\migrations-archive\ORPHAN_TABLES.sql | `
  docker exec -i keyflowos-db-1 psql -U keyflow -d keyflow
```

---

## Part 2 — Production baseline

This is the step that must happen **before** the push.

### 2.1 Why it cannot run in Render's Shell

`migrate resolve` requires the migration folder to exist on disk — it fails with
`P3017` otherwise (verified). Render's Shell runs the **currently deployed**
code, which still has the old migrations directory and no `0_baseline`. So the
one machine that can do this is yours.

### 2.2 Set the production URL in this terminal only

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS\packages\db
$env:DATABASE_URL = "postgresql://…paste the production url…"
```

Sanity-check you are pointed at production and not your laptop:

```powershell
npx prisma migrate status
```

The real output, captured against a database built to match production:

```
2 migrations found in prisma/migrations
Your local migration history and the migrations table from your database are different:
The last common migration is: null
The migrations have not yet been applied:
0_baseline
20260803190000_flow_session_user_scope
The migrations from the database are not found locally in prisma/migrations:
20250626_add_key_connector_fields
20251128000000_baseline_full_schema
…17 more…
20260803180000_flow_session_user_scope
```

**This exits 1, and that is expected here.** The 19 appear under *"not found
locally"* — **not** as applied — because their folders now live in
`migrations-archive/`, which Prisma does not read. Seeing all 19 names listed is
how you know you are on production: your laptop prints "Database schema is up to
date!" instead. If you see that, fix the URL before continuing.

### 2.3 Prove the baseline is safe to record — do not skip this

`migrate resolve --applied` **asserts** that production's schema already matches
`0_baseline`. It does not check. If the assertion is wrong you have told Prisma
something untrue that it will believe permanently.

So check, rather than assume:

```powershell
npx prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel prisma/schema.prisma
```

**Expected — exactly this and nothing more:**

```
[*] Changed the `flow_sessions` table
  [+] Added column `user_id`
  [+] Added index on columns (business_id, user_id)
```

That single delta is precisely what migration `20260803190000` applies during the
deploy, so it is the correct expected state. `No difference detected.` is equally
fine — it means production already has the column.

**Anything else means stop.** Extra tables, missing tables or other columns mean
production's schema is not what `0_baseline` describes, and recording the
baseline would put the bookkeeping permanently out of step with reality. Bring
the difference back here before going further.

### 2.4 Record the baseline

```powershell
npx prisma migrate resolve --applied 0_baseline
```

Expect: **`Migration 0_baseline marked as applied.`**

This writes one bookkeeping row into `_prisma_migrations` and runs **no DDL**.
No table is created, altered or dropped. Your data is untouched.

### 2.5 Verify

```powershell
npx prisma migrate status
```

Expect `0_baseline` to have disappeared from the pending list, leaving:

```
The migrations have not yet been applied:
20260803190000_flow_session_user_scope
```

**Still exit 1, and still correct.** That migration is *meant* to be pending —
Render applies it during the deploy, and it is what puts `flow_sessions.user_id`
on production. `migrate status` only reports "Database schema is up to date!"
after the deploy has run, which is the check in Part 3.

### 2.6 You do NOT need to delete the 19 old rows

Rehearsed end to end: with `0_baseline` recorded alongside all 19 stale rows,
the deploy applies the remaining migration and `migrate status` then reports
**"Database schema is up to date!"** at exit 0, with 21 rows in the table and
`migrate diff` reporting `No difference detected.`

Prisma only applies migrations found on disk; rows describing folders that no
longer exist are inert. Leave them — deleting them is unnecessary risk.

### 2.7 If your production DATABASE_URL is a pooled connection

Check the URL you pasted. If it contains `:6543`, `pgbouncer=true`, or a
`-pooler` host (the Supabase convention), it is a **transaction pooler**.

Prisma Migrate cannot work through one — it takes a session-level advisory lock
— so it hangs or fails rather than applying DDL. `migrate resolve` in 2.4 is
only an INSERT and is unaffected, but the migration that runs during the deploy
is real DDL.

`render.yaml`'s pre-deploy command already handles this: it uses
`${DIRECT_URL:-$DATABASE_URL}`, so if you have `DIRECT_URL` set in Render (it is
in the documented secret list) the deploy uses the direct connection
automatically, and nothing changes if you do not.

For your own commands in 2.3, use the direct URL (`:5432`) if you have one.

### 2.8 Close the terminal, or clear the variable

```powershell
Remove-Item Env:\DATABASE_URL
```

So a later command in the same window cannot hit production by accident.

---

## Part 3 — Push and watch

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS
git log --oneline origin/main..HEAD | Measure-Object -Line   # expect 28
git push origin main
```

Render builds (~several minutes; the server compile needs the `pro` plan's 4GB —
see the comments in `render.yaml`), then runs the pre-deploy command.

**In the deploy log, look for:**

```
2 migrations found in prisma/migrations
Applying migration `20260803190000_flow_session_user_scope`
All migrations have been successfully applied.
```

That is the rehearsed success case — exit 0, and the deploy proceeds to swap in
the new version.

`0_baseline` is skipped because Part 2 recorded it. The second migration is the
session-privacy column, and it is expected to actually run: the baseline
*declares* `flow_sessions.user_id` but `migrate resolve` executes no DDL, so on
production the column arrives here rather than there. On a database that already
has it, both statements are `IF NOT EXISTS` and the migration is a no-op.

If pre-deploy instead prints "No pending migrations to apply", the column was
never created and `sessionScope()` will fail with P2022 on every session read —
stop and check `flow_sessions` before letting the release stand.

**Then check the app:**

```powershell
curl.exe -s https://keyflowos.com/api/healthz
```

Expect `"apiReachable":true` in the body. This is the same route Render uses as
its health check (`healthCheckPath: /api/healthz`).

---

## Part 4 — If something goes wrong

### 4.1 You pushed before doing Part 2

**Your data and schema are safe.** Prisma runs a migration in a transaction, so
the failed attempt rolls back cleanly — the rehearsal confirmed 433 tables still
present and unmodified. Render keeps the **old version serving traffic** because
the pre-deploy step failed, so users see no outage.

In the deploy log:

```
Applying migration `0_baseline`
Error: P3018
Database error code: 42710
ERROR: type "InvoiceStatus" already exists
```

(42710 — a duplicate *type* — rather than the duplicate-*table* 42P07, because
`CREATE TYPE` comes before the first `CREATE TABLE` in the baseline.)

**The catch:** the failure is recorded and is sticky. Every later deploy then
fails with a *different* error until you clear it:

```
Error: P3009
migrate found failed migrations in the target database, new migrations
will not be applied.
```

**Recovery**, from your machine with the production URL set as in 2.2:

```powershell
npx prisma migrate resolve --rolled-back 0_baseline   # clear the failure marker
npx prisma migrate resolve --applied     0_baseline   # record it properly
npx prisma migrate status                             # -> up to date
```

Then redeploy from the Render dashboard (**Manual Deploy → Deploy latest
commit**). Rehearsed end to end: exit 0, 433 tables intact.

### 4.2 The pre-deploy step fails for some other reason

Render aborts the release and keeps the old version live. Read the error in the
deploy log before retrying — the pre-deploy step exists precisely so that a
schema problem blocks the release instead of shipping code against a database
that cannot serve it.

### 4.3 You want to undo the whole cutover

The 19 original migrations are in `packages/db/prisma/migrations-archive/` and
in git history — nothing was deleted. Reverting the commit restores them.
Note that they never worked: `migrate deploy` on a virgin database died on
migration 1 of 19 with `42P01`, which is what prompted the replacement.

---

## Part 5 — Housekeeping, whenever convenient

The running container `keyflowos-db-1` is still on `postgres:16-alpine`.
`docker-compose.yml` now specifies `pgvector/pgvector:pg16` — the alpine image
ships no pgvector, and `AiMemoryEmbedding.embedding` is
`Unsupported("vector(1536)")`. The current container works only because its
volume already carries the extension from some earlier image; a colleague
cloning fresh on the old image gets a database that cannot host the schema.

```powershell
cd C:\Users\sachd\Downloads\KEYFLOWOS
docker compose up -d --force-recreate db
```

Same PostgreSQL major version, so the existing data directory keeps working.

---

## After this, the normal workflow

Schema changes finally have a working path:

```powershell
# 1. edit packages/db/prisma/schema.prisma
cd C:\Users\sachd\Downloads\KEYFLOWOS\packages\db
$env:DATABASE_URL = "postgresql://keyflow:keyflow@localhost:5432/keyflow?schema=public"
npx prisma migrate dev --name describe_the_change    # writes a migration file
# 2. commit the generated folder with your code change
# 3. push — Render's pre-deploy applies it to production
```

Stop using `prisma db push` outside throwaway databases. It writes no migration,
which is how the history drifted far enough that `migrate deploy` could not
build a database at all, and it drops columns and tables `schema.prisma` no
longer declares — this repo has already demonstrated a database holding twelve
such objects.

`apps/server/src/schema-migration-coverage.spec.ts` guards the two defects that
caused this, with no database required: a model with no `CREATE TABLE`, and a
migration touching a table before an earlier migration creates it.

---

## Operator Backfills

### Memory classification backfill (`MEM-CLASS-BACKFILL`, D-254 / D-257)

Rows written before `MEM-CLASS-COLUMNS` (`P125`) have `data_class IS NULL` across
`ai_memories`, `temporal_flow_memories`, and `ai_memory_embeddings`. The backfill
command (`apps/server/scripts/memory-class-backfill.ts`) classifies legacy rows
using the exact canonical P125 provenance classifiers (`memory-classification.ts`),
leaving `UNCLASSIFIED` where provenance is insufficient, and never overwrites or
downgrades rows that already have a non-null `data_class`.

> [!IMPORTANT]
> **Dry-run first; `--apply` requires explicit owner authority (D-254).**
> Never run `--apply` against production without explicit owner sign-off and a
> verified backup.

#### 1. Dry-run report (default — writes nothing to Postgres)

From a repo checkout in `apps/server` (with `DATABASE_URL` set):

```bash
# Dry-run across all businesses and all 3 memory tables (writes NOTHING)
pnpm backfill:memory-class

# Optional: scope dry-run to a single business or table
pnpm backfill:memory-class --business-id=<business_id>
pnpm backfill:memory-class --table=ai_memories
```

On the production host, the `api` container image (`Dockerfile` target `server`) ships `apps/server/dist` and `packages/db/dist` without `apps/server/scripts/` or `apps/server/src/`. Mount both directories read-only from the repo checkout into `/app/apps/server` (mirroring `docs/development/owner-membership-backfill.md`):

```bash
docker compose --env-file .env.production -f docker-compose.production.yml run --rm -T \
  -v "$PWD/apps/server/scripts:/app/apps/server/scripts:ro" \
  -v "$PWD/apps/server/src:/app/apps/server/src:ro" \
  -w /app/apps/server \
  api pnpm backfill:memory-class
```

(Pass `--apply`, `--batch-size=200`, `--business-id=<id>`, `--cursor=...`, etc. after `pnpm backfill:memory-class`.)

The command prints a structured JSON report containing **only counts per table,
per `data_class` (`GENERAL`, `REVENUE`, `PERSONAL`, `SECRET_BEARING`,
`UNCLASSIFIED`), per `businessId`, and resumable cursors (`nextCursor`)** — zero
memory content, summaries, titles, or PII are ever printed.

#### 2. Apply in bounded batches (explicit owner authority only, D-254)

```bash
# Apply in batches of 200 (default), idempotently (WHERE data_class IS NULL)
pnpm backfill:memory-class --apply --batch-size=200

# Optional: scope apply to a single business
pnpm backfill:memory-class --apply --business-id=<business_id> --batch-size=200

# Optional: cap batches per invocation for progressive rollout
pnpm backfill:memory-class --apply --batch-size=200 --max-batches=25
```

#### 3. Resuming an interrupted apply

Every run prints `nextCursor` (per-table last processed `id`) and `completed`
(`true` when all targeted tables are drained). If a run is interrupted or capped
via `--max-batches`, resume from the reported cursor:

```bash
# Multi-table resume using nextCursor JSON from the previous run
pnpm backfill:memory-class --apply --batch-size=200 \
  --cursor='{"ai_memories":"<last_id>"}'

# Single-table resume using --after-id
pnpm backfill:memory-class --apply --table=ai_memory_embeddings \
  --after-id=<last_id> --batch-size=200
```

Applying is idempotent (`WHERE id = ... AND business_id = ... AND data_class IS NULL`),
so a second `--apply` run updates `0` rows.

#### 4. Post-apply verification counts

Re-run the dry-run command and verify `totals.scanned === 0` (and confirm with
read-only SQL counts):

```bash
pnpm backfill:memory-class
# Expect: "mode": "dry-run", "completed": true, "totals": { "scanned": 0, "updated": 0, ... }
```

```sql
SELECT 'ai_memories' AS tbl, data_class, count(*) FROM ai_memories GROUP BY 1, 2
UNION ALL
SELECT 'temporal_flow_memories', data_class, count(*) FROM temporal_flow_memories GROUP BY 1, 2
UNION ALL
SELECT 'ai_memory_embeddings', data_class, count(*) FROM ai_memory_embeddings GROUP BY 1, 2
ORDER BY 1, 2;
```

---

## Production Background Scheduler Flags (`KEY-CRONS-FLAGS`, ruling `crons`)

> [!IMPORTANT]
> **Never set `DISABLE_SCHEDULERS=1` (or `KF_DISABLE_SCHEDULERS=1`) in production.**
> Those global kill switches also stop core operational schedulers — invoice overdue
> transitions (`InvoiceOverdueScheduler`), booking reminders (`BookingsService`),
> recurring invoices (`RecurringInvoiceService`), and recurring expenses
> (`RecurringExpenseService`).

Set the five narrow producer flags below in `.env.production` for the next permitted
deploy so KEY cortex crons and non-essential analytical / intelligence background
producers stay silenced while all core operational schedulers keep running:

```bash
KEY_CRONS_DISABLED=1
GROWTH_INTELLIGENCE_SCHEDULER_DISABLED=1
MOMENTUM_SCHEDULER_DISABLED=1
ANALYTICS_SCHEDULER_DISABLED=1
INTELLIGENCE_SCANS_DISABLED=1
```

---

## KEY Safe Mode (`KEY_SAFE_MODE`, `RR-KEY-SAFE-MODE`)

Set `KEY_SAFE_MODE=1` in `.env.production` (and restart the API/worker processes) to enter partial safe mode without taking KEY reads or chat answers offline:

```bash
KEY_SAFE_MODE=1
```

- **What keeps working:** Identity, authority checks, audit, read-only (`effectClass: 'READ'`) KEY tools, chat answers, and all human/manual routes (`manualEquivalentRoute`).
- **What is refused fail-closed:** Every tool not proved read-only by `isReadOnlyTool` (in both `AiOversightService.evaluate` and `KeyCortexToolLoopService.handleToolCalls`), every action-boundary proposal (`deriveControlRequirement` returns `DENY` with code `SAFE_MODE`), and all KEY autonomous crons (`keyCronsDisabled()` becomes `true`).
- **Precedence:** If `KEY_DISABLED=1` is also set, `KEY_DISABLED` wins (safe mode is ignored).
- **Observability:** Both API and worker processes log `[boot] KEY_SAFE_MODE=on|off (raw=..., key_disabled=...)` at startup. To exit safe mode, unset `KEY_SAFE_MODE` (or set `KEY_SAFE_MODE=0`) and restart.

---

## Migration Set B Rehearsal (`MIGRATION-SET-B`, Owner Ruling: Option A — Synthetic Snapshot)

Rehearsed on **2026-12-13** against an ephemeral `pgvector/pgvector:pg16` database (authorized by the owner under Option A: synthetic production-like snapshot; zero production hosts touched) at `origin/main@faff7f1a1`:

1. **Pre-hold baseline applied:** All 25 pre-hold migrations (`0_baseline` through `20261101000000_contact_partial_identity_uniques`) applied cleanly with `prisma migrate deploy` and `CREATE EXTENSION IF NOT EXISTS vector;`.
2. **Synthetic production-like snapshot seeded (Trinidad & Tobago / TTD):**
   - `users`: 2 · `businesses`: 2 (`Port of Spain Dental Studio`, `Caribbean Spice Goods Ltd`) · `contacts`: 5 · `products`: 4 · `invoices`: 3 · `invoice_items`: 3 · `expenses`: 3 · `warehouses`: 1 · `inventory_stocks`: 2.
   - Pre-migration checksums: `SUM(invoices.total) = 2153.53`, `SUM(expenses.amount) = 1635.62`, `SUM(inventory_stocks.quantity) = 200`, `contacts.email = keisha@example.tt,devon@example.tt,nadia@example.tt,tariq@example.tt,simone@example.tt`.
3. **Single deploy migration pass (`prisma migrate deploy` — same command run by `scripts/deploy.sh`):**
   - All **22 V1 hold-set migrations** (`20261120000000_v1_hold_set` through `20261212190000_eg018_decimal_money_final`, covering `VAT-BASICS`, `DECIMALS-SERVER` / EG-018 batches 1–final, `MEM-CLASS-COLUMNS`, `proposal_carries_money`, `push_subscription_multi_business`, `add_subscription_pending_status`, `business_public_listing`, `tenant_rls_defense_in_depth`, `contacts_search_vector_trigger`, and `universal_tenant_rls_all_business_tables`) applied cleanly in one pass.
   - `prisma migrate status` reported **47/47 migrations applied** (`Database schema is up to date!`).
4. **Post-migration integrity & idempotency verified:**
   - **Row counts:** `users=2, businesses=2, contacts=5, products=4, invoices=3, invoice_items=3, expenses=3, inventory_stocks=2` (100% unchanged).
   - **Decimal & sample values:** `SUM(invoices.total) = 2153.53`, `SUM(expenses.amount) = 1635.62`, `SUM(inventory_stocks.quantity) = 200`, all 5 contact emails unchanged (zero rounding drift across all 13 `eg018_decimal_money_*` migrations).
   - **Column types & features:** `invoices.total`, `expenses.amount`, and `products.price` migrated to `NUMERIC(18,4)`; `businesses.vat_number` (`text`) present and verified via round-trip write (`123456-TT`); `contacts.search_vector` backfilled on `5/5` seeded rows; PostgreSQL Row-Level Security enabled on **347** public tables.
   - **Idempotency:** Second `prisma migrate deploy` exited 0 with `No pending migrations to apply.`
   - **Coverage spec:** `apps/server/src/schema-migration-coverage.spec.ts` passed (`4/4`).

### Final V1 Rehearsal Refresh (`2026-12-28`, `origin/main@af6bc72dbf`, 57/57 Migrations + `proof:release0` MET)

Re-rehearsed on **2026-12-28** at `origin/main@af6bc72dbf` (after all remaining V1 schema migrations landed, including `20261217010000_force_tenant_rls_and_strict_mode`, `20261227010000_rr_key_undoable_actions`, and `20261227020000_rr_business_cash_runway_target`) against a fresh ephemeral PostgreSQL 16.16 + `pgvector 0.6.0` database (`mig_set_b_20261228`; zero production hosts touched):

1. **Pre-hold baseline & synthetic snapshot:** Applied all 25 pre-hold migrations (`0_baseline` through `20261101000000_contact_partial_identity_uniques`), then seeded the exact TTD snapshot (`users=2, businesses=2, contacts=5, products=4, invoices=3, invoice_items=3, expenses=3, warehouses=1, inventory_stocks=2`; `SUM(invoices.total) = 2153.53`, `SUM(expenses.amount) = 1635.62`, `SUM(inventory_stocks.quantity) = 200`).
2. **Single-pass `prisma migrate deploy` (exact `scripts/deploy.sh` command):** Applied all **32 V1 hold-set + post-hold migrations** (`20261120000000_v1_hold_set` through `20261227020000_rr_business_cash_runway_target`) in one clean pass (`prisma migrate status`: **57/57 migrations applied**, `Database schema is up to date!`; second `prisma migrate deploy`: idempotent `No pending migrations to apply.`).
3. **Zero drift & V1 column verification:**
   - All 9 table row counts, decimal sums (`2153.53`, `1635.62`), stock quantity (`200`), and all 5 contact emails 100% identical post-migration.
   - `invoices.total`, `expenses.amount`, and `products.price` verified `NUMERIC(18,4)`; `businesses.vat_number` (`text`) and `businesses.cash_runway_target_months` (`double precision`) verified via round-trip update/read (`123456-TT`, `6`); `key_undoable_actions` table live; `contacts.search_vector` populated `5/5`; PostgreSQL Row-Level Security **enabled AND forced (`FORCE ROW LEVEL SECURITY`) on 360/360** public tenant tables.
4. **Server migration coverage & Release 0 exit proof on the migrated snapshot (`mig_set_b_20261228`):**
   - `apps/server/src/schema-migration-coverage.spec.ts`: **4/4 PASS**.
   - `apps/server/src/core/config/release0-proof-coverage.spec.ts`: **19/19 PASS**.
   - `proof:release0` / `run-manifests.mjs` at exact head `af6bc72dbf`: **39/39 Release 0 manifests SATISFIED**, `vitest exit 0`, `0` unexplained skips, `0` missing suites (31/39 in the full single-pass run + 8/8 (`530/530` tests) immediately re-verified for the 8 manifests whose 900s report-age window elapsed on the 2-core devbox; CI `Proof Manifests & Release 0` job on `af6bc72dbf` also passed `MET` in 6m51s).

### Single Production Migration Deploy Procedure (Step 8 — Owner Approval Only)

When the owner authorizes production deploy via **GitHub Actions → Deploy production → Approve and deploy** (D-239/D-240):

1. `scripts/deploy.sh` takes and verifies a pre-migration `pg_dump` backup automatically.
2. `scripts/deploy.sh` runs `prisma migrate deploy` inside the new API container before routing traffic, applying the exact rehearsed 32-migration V1 hold + post-hold set (up to 57/57 applied) in one pass.
3. No manual SQL or separate migration step is required on the production VPS.
