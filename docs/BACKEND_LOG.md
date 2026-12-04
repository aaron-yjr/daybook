# Backend Learning Log

## 2026-11-05: Stage 0
- Done: read `server/src/index.ts`, started the server, explained the `GET /tasks` request → route → JSON response flow. Stage 0 complete.
- Stuck on / next: start Stage 1 (send requests with curl, read status codes).
- Concepts that clicked: route, req/res, `req.params`, `find`, why a server keeps running (Ctrl+C to stop).
- Need revisiting: URL params are always strings (`"2"`, not `2`); `find` returns `undefined` when nothing matches (that comes back in Stage 2).

## 2026-11-05: Stage 1
- Done: opened /tasks in browser + DevTools, ran `curl -i` on /tasks/1 and /tasks/999, explained why 200 + `{}` for a missing task is wrong. Stage 1 complete.
- Stuck on / next: Stage 2, fix the 404 in `GET /tasks/:id`.
- Concepts that clicked: HTTP methods, status code families (2xx/4xx/5xx), headers vs body, `Content-Type`, reading `curl -i` output.
- Side quests (Stage 1): `304 Not Modified` + `ETag` (Express + browser caching, not Next.js; safe because the browser always revalidates); `JSON.stringify` drops `undefined` keys, so `{ data: undefined }` becomes `{}`.

## 2026-11-05: Stage 2
- Done: `GET /tasks/:id` returns 404 for a missing task (verified with curl: 999 → 404, 1 → 200). Stage 2 complete.
- Stuck on / next: move the error body to the top level, `{ "error": "Task not found" }` instead of `{ "data": { "error": ... } }`. Then Stage 3 (POST).
- Concepts that clicked: `res.status(code).json(...)` chaining; early `return` (sending a response doesn't end the function; sending twice errors).

## 2026-11-06: Stage 3
- Done: `POST /tasks` builds a full `Task` (server sets id/completed_at/created_at/updated_at/deleted_at; client fields default with `??`), responds 201. Verified in Postman: 3 tasks after POST, back to 2 after restart. Stage 3 complete. Error body is now `{ error: { message } }`. Installed dayjs (timestamps via `dayjs().toISOString()`).
- Stuck on / next: Stage 4 (validation). `req.body` can be `undefined` (wrong Content-Type, e.g. Postman form-data), which crashes with a 500; that's the first thing to handle.
- Concepts that clicked: request body, `express.json()` only parses `application/json` (Express 5 leaves `req.body` undefined otherwise), server-owned vs client-owned fields, mass assignment (never spread `req.body`), in-memory data dies on restart.
- Side quests: completing a task should be an action endpoint (`POST /tasks/:id/complete`), not the client sending `completed_at` (Stage 5). Moments (ISO UTC, shown in local time) vs days (`due_date` "YYYY-MM-DD", never converted). Decided to keep ISO strings over epoch, and `due_date` as a day (an optional `due_time` is a possible future feature).

## 2026-11-06: Stage 4
- Done: `server/src/validate-task.ts` (`validateTaskInput(body: unknown)` returns `{ ok, value | errors }`, collecting all field errors). Shape checks: body is an object, title (trimmed, non-empty), description, priority (user wrote it, using `typeof` narrowing), due_date (`isValidDay`: format + real calendar day via `Date.UTC`), project_id/parent_id (string or null), recurrence (null only, deferred). Route: 400 `{ error: { message, fields } }`; data rule for parent_id (exists, not deleted, top-level) in the route; task built only from `result.value`. User tested in Postman: all cases behave. Stage 4 complete.
- Stuck on / next: Stage 5, PATCH + DELETE (soft delete). Also planned: `POST /tasks/:id/complete` and `/reopen` instead of the client sending `completed_at`.
- Concepts that clicked: never trust the client; 400 vs 500; `unknown` vs `any`/`Task` (types are compile-time only, validation runs); `{}` in TS means "any non-nullish value"; narrowing vs `as`; validate then only use the cleaned value (never `req.body` again); shape checks vs data rules.
- Need revisiting: falsy traps (`0 &&` skips the check; compare with `!== null` explicitly). Claude wrote most of the validator and the project_id/parent_id/recurrence additions at the user's request, so it's worth re-reading `validate-task.ts` once to make sure every block makes sense.

## 2026-11-06: Roadmap reorder
- User asked whether hand-written validation is "real" (most TS backends use Zod) and wanted a shared response helper. Decided to do error handling (`HttpError` + error middleware) and Zod **before** PATCH/DELETE. Roadmap is now: Stage 5 = error handling, 5b = Zod, 6 = DELETE/PATCH/complete/reopen.

## 2026-11-06: Stage 5 (error handling)
- Done: `server/src/http-error.ts` (`HttpError(status, message, fields?)`, finished with help); an `errorHandler` (`ErrorRequestHandler`) after all routes in `index.ts`: `HttpError` → its status + `{ error: { message, fields } }`, anything else → `console.error` + 500 "Something went wrong". Tested with a temporary `throw new Error("boom")`. User converted all three hand-written error responses to `throw new HttpError(...)` and re-tested in Postman (404, empty title 400, bad parent 400). Stage 5 complete.
- Stuck on / next: Stage 5b, switch `validate-task.ts` to Zod.
- Concepts that clicked: error middleware (4 params, placed after routes), `throw` ends the function (no forgotten `return`), `instanceof`, two audiences (log the real error, send a generic 500), `JSON.stringify` dropping `undefined` fields.
- Need revisiting: classes / `extends` / `super` / `public` constructor-parameter shorthand. The user found this hard and needed the answer, so it's worth a short review later.

## 2026-11-06: Stage 5b (Zod)
- Done: installed zod 4.6.7. `validate-task.ts` is now a `TaskInput` Zod schema (Claude corrected the user's draft) plus a reusable `parseBody(schema, body)` that returns clean data or throws `HttpError(400, "Invalid task", fields)` (from `z.flattenError`, first message per field; body-level errors go under `fields.body`). `POST /tasks` validates in one line. User ran all 10 Postman cases. Stage 5b complete.
- Stuck on / next: Stage 6, DELETE (soft delete + subtasks, 204), hide deleted in GETs, PATCH with `TaskInput.partial()`, complete/reopen.
- Concepts that clicked: fields in `z.object` are required by default; `.optional()` (undefined), `.nullable()` (null) and `.default()` (fills a missing key) are different, and `.default(null)` still needs `.nullable()`; `z.date()` is a JS Date, not a JSON string (use `z.iso.date()`); `z.literal([...])` vs `z.array`; `z.infer` generates the type; custom messages via `{ error }`.
- Need revisiting: the user's first schema draft mixed these up, so a quick recap of optional/nullable/default before PATCH (where `.partial()` makes everything optional) would help.

## 2026-11-06: Stage 6 (part 1: delete)
- Done: `send(res, data, status = 200)` helper in `server/src/send.ts` (user wrote it) for all success responses, so the API has two exits: `send` → `{ data }`, throw → error handler → `{ error }`. GETs hide deleted tasks (`GET /tasks/:id` 404s on deleted). `DELETE /tasks/:id` soft-deletes the task and its live subtasks with one timestamp, 404s on missing/already deleted, and returns 200 with the deleted task (user's choice over 204). All 10 Postman steps pass.
- Stuck on / next: PATCH with `TaskInput.partial()`, then `POST /tasks/:id/complete` and `/reopen`.
- Concepts that clicked: completed (History) vs deleted (nowhere); re-DELETE → 404, idempotency; YAGNI (no deleted filter until a trash view exists); 204 has no body (Express strips it).
- Need revisiting: changing in place vs copying (`task.x = y` vs `{...task}`). The user's first DELETE changed a copy, so nothing was deleted. Also function syntax (declaration vs `const f = () => {}`), and `.map` (builds a new array) vs `.forEach` (just loops). Claude wrote the final DELETE loop.

## 2026-11-06: Stage 6 (part 2: PUT)
- Done: chose PUT over PATCH (simpler; accepted the lost-update risk across devices, and that missing fields reset to defaults). `PUT /tasks/:id`: 404 on missing/deleted, `parseBody(TaskInput)`, product rule "parent_id can't change via PUT" (user's idea; keeps subtasks one level deep), `Object.assign(taskToUpdate, sanitisedTask, { updated_at })`, returns the updated task. Claude rewrote the route after the user's draft had bugs. All 8 Postman steps pass.
- Stuck on / next: `POST /tasks/:id/complete` and `/reopen` (last Stage 6 item).
- Concepts that clicked: PUT vs PATCH and lost updates; ruling out a hard case with a product rule; `Object.assign` changes in place; Zod strips unknown keys, so copying from the parsed result is safe (unlike `req.body`).
- Need revisiting: **changing in place vs copying, for the second time**. `task = {...}` inside `.map` only rebinds the local variable. Also comparing with raw `req.body` after validation (`null !== undefined`). Worth a short exercise on references before Stage 7.

## 2026-11-10: Stage 6 (part 3: complete/reopen)
- Done: `POST /tasks/:id/complete` (idempotent; completes the task + open live subtasks with one timestamp) and `POST /tasks/:id/reopen` (idempotent; reopens subtasks whose `completed_at` matches the task's saved old time, and reopens a completed parent). Matches the frontend's `toggleTask` (minus recurrence). The user wrote both, with review rounds. Both reopen scenarios pass. **Stage 6 complete; the in-memory phase is done.**
- Stuck on / next: Stage 7 (what a database is). Open question the user raised: should these rules live in the frontend instead (see the next entry).
- Concepts that clicked: POST for actions vs PUT for idempotent replacement; idempotent actions return unchanged; changing in place done right without hints; shared timestamps as "done together" markers.
- Bugs found in review (good tracing practice): `.find` direction (parent vs children), `a || b && c` precedence, clearing a value before comparing against it (save a copy first), checking the wrong variable (`completedAt` vs `parent.completed_at`).
- User declined an extra JS-fundamentals stage; keep explaining references/copies, precedence and truthiness when they come up.

## 2026-11-10: Stage 7
- Done: concepts only. The user predicted the problems with saving to a JSON file (lost update, crash mid-write, scanning everything) and mapped `Task` onto a `tasks` table. Done check passed: the array lives in process memory and is rebuilt from the seed on every start. **Stage 7 complete.**
- Stuck on / next: Stage 8 (install Postgres, SQL by hand).
- Concepts that clicked: database = separate server on disk (Express → Postgres, like Postman → Express); `tasks.filter(...)` ≈ `SELECT ... WHERE`; NULL / `IS NULL`.
- Open for Stage 9: how to store `recurrence`. The user proposed its own table keyed by task id (a valid one-to-one design); the alternative is a `jsonb` column.

## 2026-11-11: Stage 8
- Done: installed Postgres 17 (Homebrew linked it onto PATH; no keg-only step needed), `brew services start`, `createdb daybook_dev` (fixed a `daybook_ev` typo with `dropdb`, checked with `psql -l`). In psql: CREATE TABLE with `uuid DEFAULT gen_random_uuid()`, `NOT NULL`, `DEFAULT now()`/`''`, `CHECK (priority IN (1,2,3,4))`; INSERT (defaults, uuid and CHECK rejections), SELECT, UPDATE ... RETURNING, BEGIN/ROLLBACK, DELETE, ALTER TABLE ADD COLUMN, soft delete with `now()`, WHERE/AND/IS NULL, ORDER BY (NULLs last on ASC). From-memory check passed (`practice_projects`), both practice tables dropped. **Stage 8 complete.**
- Stuck on / next: Stage 9 (design the real schema). Open questions: id generated by Express vs Postgres; recurrence as `jsonb` vs its own table.
- Concepts that clicked: psql waits for `;` (prompts `=#`, `-#`, `(#`, `*#`); backslash commands vs SQL; `''` vs NULL; no ORDER BY = no promised order; WHERE on every UPDATE/DELETE; transactions; migrations as "commits for the database".
- Need revisiting: curly smart quotes break SQL (write SQL in WebStorm); `IS NULL` only in WHERE, never in a column definition; "not deleted" = `deleted_at IS NULL` (flipped it once); `NOT NULL DEFAULT ''` quietly undoes "required"; pasting psql output back into psql.

## 2026-11-30: Stage 9 (in progress) + roadmap change
- Done: schema designed in a sheet, then written as `server/migration/001_create_projects_and_tasks.sql` and run with `psql -f`. Foreign keys: `tasks.project_id → projects(id) ON DELETE SET NULL` (matches `deleteProject`), `tasks.parent_id → tasks(id) ON DELETE CASCADE` (user's choice: a subtask has no meaning without its parent). Steps 1–4 ticked.
- Stuck on / next: the done check (insert a full task row, a subtask, then test a bad project_id, a NULL description and deleting a project). The user forgot psql syntax after the break, so I gave a cheat sheet.
- Concepts that clicked: NULL vs '' (allow NULL only when it means something different); DEFAULT fills a missing column but NOT NULL also blocks an explicit NULL; REFERENCES is separate from CHECK.
- Need revisiting: TS types vs Postgres types (`string` → text/date/uuid, `number` → integer); turning spreadsheet shorthand into exact SQL grammar.
- Roadmap: added **Stage 13b: Run Postgres in Docker** (user asked). Placed after Stage 13 so the swap only changes `DATABASE_URL`.

## 2026-11-30: Stage 9 complete
- Done check passed: inserted a full `Task` row (incl. jsonb recurrence) and a subtask; saw the FK reject a wrong project_id (by accident), the uuid type reject garbage, NOT NULL reject a NULL description, `ON DELETE SET NULL` clear project_id, and `ON DELETE CASCADE` remove the subtask. Predictions were right for both deletes. **Stage 9 complete.**
- Learned: `DELETE n` counts only rows the statement matched, not rows removed or changed by cascades; psql pager (`q` to quit); JSON values need single quotes.
- Next: Stage 10 (migrations). Note: the tables in `daybook_dev` were created by hand with `psql -f`, so the migrate script will need a fresh database (or a drop) the first time.

## 2026-11-30: Stage 10
- Done: renamed the folder to `server/migrations/`. Installed `pg` + `@types/pg`. Claude scaffolded `server/src/migrate.ts` (connect, `CREATE TABLE IF NOT EXISTS schema_migrations`, sorted files, `applied` Set) and `yarn migrate`; the user wrote the loop (skip if applied → BEGIN → run file → INSERT name with `$1` → COMMIT; catch → ROLLBACK + rethrow). First run on the hand-made DB failed (`42P07` "projects already exists") and rolled back, leaving 0 rows. After dropdb/createdb, the old test INSERTs in 001 failed the FK (stale hard-coded uuid) and rolled back; removed them. A fresh DB now gets the full schema from `yarn migrate`. **Stage 10 complete.**
- Concepts that clicked: migration table, skip by name, run + record in one transaction, rebuild from files, never change the schema by hand.
- Need revisiting: SQL injection / `$1` placeholders (gluing `${file}` into SQL; explained with the "form with a box" analogy, revisit in Stage 11); migrations hold schema not data (seed data is separate); `dropdb` fails while a psql session is open.

## 2026-12-01: Stage 11
- Done: `server/.env` with DATABASE_URL (ignored by the root `.env*` rule, checked with `git status`); `--env-file=.env` on the `dev` and `migrate` scripts; `server/src/db.ts` exports a `pg.Pool` and throws at import if DATABASE_URL is missing; `GET /health/db` runs `SELECT 1` → 200 `{"data":{"ok":true}}`; with Postgres stopped → 500 `{"error":{"message":"Something went wrong"}}`. **Stage 11 complete.**
- Bugs hit: `-env-file` (one dash); `connectionString: 'what'` placeholder; an old `tsx watch` process kept its old command without `--env-file` (the fail-fast error caught it); route path `"health/db"` with no leading slash → Express's default HTML 404.
- Concepts that clicked: env vars / `.env`; pool vs client; fail fast at import; `pg` errors aren't `HttpError` → generic 500 branch; "did my code run at all?" debugging.
- Next: Stage 12 (repository layer). Optional polish noted: a catch-all JSON 404 handler.

## 2026-12-01: Stage 12
- Done: `server/src/tasks-repo.ts` with `listTasks()` (live tasks, `ORDER BY created_at`) and `getTask(id)` (`WHERE id = $1 AND deleted_at IS NULL`, returns `rows[0]`, typed `Task | undefined`). Checked with a throwaway `src/try-repo.ts`: 1 live task listed, the deleted one hidden, an unknown id → `undefined`.
- Bug found: `pg` turned `date` into a JS `Date` at local midnight, so '2026-12-02' came back as 2026-12-01T16:00Z (Singapore is UTC+8). Fixed in `db.ts` with type parsers: 1082 (date) → raw string, 1184 (timestamptz) → `new Date(value).toISOString()`. Output now matches the `Task` type.
- Concepts that clicked: repository = array logic translated to SQL; `const { rows }` destructures the result object; `rows[0]` is `undefined` when nothing matched; WebStorm's "Unable to resolve table" is an IDE warning, not a runtime error; reading the `.d.ts` to learn an API.
- Need revisiting: Date vs calendar-day strings (`===` on two Dates compares references).
- Next: Stage 13 (routes use the repository). The "no SQL in route files" check is met there (the array goes away, and `/health/db`'s `SELECT 1` can move into the repo).

## 2026-12-02: Stage 13
- Done: every task route reads/writes Postgres through `tasks-repo.ts`: `listTasks`, `getTask`, `createTask` (INSERT of the 7 input columns; DEFAULTs fill id/timestamps), `updateTask`, `deleteTask` (one UPDATE soft-deletes the task + live subtasks), `completeTask` (one UPDATE, skips already-completed subtasks), `reopenTasks` (two UPDATEs in one transaction on a borrowed `pool.connect()` client). `app.param("id")` turns a non-UUID id into a 404 (was a 500 from Postgres 22P02). Fake array, dayjs and the Task import removed from `index.ts`. Checked: tasks survive a server restart. **Stage 13 complete.**
- Roadmap change: added complete and reopen steps to Stage 13 (the array couldn't go until they were converted).
- Bugs hit: `now()` in the JS values array (it's SQL); values array inside the SQL string; missing `AND deleted_at IS NULL` guards; `AND`/`OR` precedence (brackets); a route that sends nothing on one branch (hangs); `pool.query` inside a transaction (must be `client.query`); `{ rows } = ...` overwriting the first UPDATE's rows; JS Date is milliseconds but Postgres stores microseconds, so match `completed_at` with a subquery, not `$2`.
- Concepts that clicked: DB defaults as one source of truth; `RETURNING *`; `Task | undefined` from UPDATE → 404 check after the write; one statement is atomic; `now()` is fixed per transaction; borrow → BEGIN → COMMIT/ROLLBACK → release.
- Need revisiting: transactions with a pool client; subqueries.
- Leftovers: `/health/db` still has `SELECT 1` in `index.ts` (Stage 12's "no SQL in routes"); `project_id`/`parent_id` in `TaskInput` are `z.string()`, so a non-UUID or unknown id in the body → 500 (22P02 / 23503).
- Next: Stage 13b (Postgres in Docker).

## 2026-12-02: Stage 13b
- Done: Docker Desktop installed (the brew cask needs `sudo`, so it had to run in a real terminal, not `!`). `server/docker-compose.yml`: one `postgres:17` service, `POSTGRES_DB: daybook_dev`, ports `"5433:5432"`, named volume `pgdata`. `docker compose up -d` / `ps` / `logs` → ready. psql to port 5433 → empty; `DATABASE_URL=... yarn migrate` (inline env var beats `--env-file`) built the schema. `.env` now points at 5433, no code changed, so `GET /tasks` → `[]` (a different database). A POSTed task survived `down` + `up -d`. Homebrew Postgres stopped; Docker is the day-to-day database. **Stage 13b complete.**
- Concepts that clicked: image vs container vs volume; port mapping (only one program per port; Postgres inside the box still thinks it's on 5432); `down` keeps volumes, `down -v` deletes data; the same migration files rebuild any database.
- Gotchas: `!` must be the very first character of the message; my `cd` to the repo root broke `yarn migrate` again (run backend commands from `server/`); Docker Desktop must be open for the database to run.
- Next: Stage 14 (connect the frontend to the API). `docker-compose.yml` not committed yet.

## 2026-12-02: Stage 14
- Roadmap change: chose a sync endpoint instead of one REST route per action, because the frontend has projects, recurrence and undo that the Stage 13 routes don't support. `POST /changes` takes the rows `mutations.ts` already produces and upserts them (`INSERT ... ON CONFLICT (id) DO UPDATE SET col = EXCLUDED.col`) in one transaction: projects → tasks (parents first) → removed projects. zod validates full rows (`validate-changes.ts`). Also `GET /projects` and a CORS middleware for http://localhost:3000.
- Frontend: `app/lib/api.ts` (`fetchSnapshot`, `sendChanges`); `use-tasks.ts` loads from the API and `commit()` is optimistic, sending each change set in order through a promise chain. `newId()`'s fallback now makes a real UUID.
- Checked in the browser: tasks load; add/complete/edit send 204s; a task survives an API restart + refresh. With the API off: no crash, saves and loads fail with a banner; a task added while offline is gone after the API comes back (expected: no retry queue). **Stage 14 complete.**
- Concepts that clicked: CORS is enforced by the browser (curl ignores it); optimistic updates; upsert / EXCLUDED; sync endpoint vs REST routes (who owns the rules); start-up order: Docker → API → frontend.
- Notes: the Stage 13 write routes are unused by the app but still a working API; they don't share rules with the app (e.g. completing a recurring task). `__tests__/tasks.test.ts > parseSnapshot > rejects a live subtask of a deleted task` was already failing before this stage.
- Next: Stage 15 (how sign-in works, concepts first).

## 2026-12-03: Stage 15
- Done: walked through authentication vs authorization (401 vs 403/404), stateless HTTP and cookies (HttpOnly, Secure, expiry), the Google OAuth flow step by step, sessions vs JWT (and access + refresh tokens). Cross-origin cookies need `credentials: "include"` + `Access-Control-Allow-Credentials: true` with an exact origin. **Decision: option B, sign-in handled by Express** (recorded in the roadmap). Final check: drew the flow and explained the auth middleware. **Stage 15 complete.**
- Gaps filled in the check: Google redirects straight to the server's /auth/callback (the frontend never sees the code); the server swaps code + client secret with Google, and that is the step that proves identity.
- Concepts that clicked: a stolen cookie = being you; why OAuth returns a one-time code; JWTs can't be revoked because the server keeps no record (denylist = sessions again); big companies build auth in-house, startups use managed services.
- Next: Stage 16 (Google sign-in in Express: Google Cloud OAuth client, users + sessions migration, /auth routes, auth middleware, sign-in/out buttons).

## 2026-12-03: Stage 16
- Done: Google OAuth client (Testing mode, redirect URI http://localhost:4000/auth/google/callback; secrets in server/.env). Migration 002: `users` (google_id UNIQUE) + `sessions` (random text id, user_id FK ON DELETE CASCADE, expires_at). Express sign-in with arctic + cookie-parser in `auth.ts`: /auth/google (state + PKCE cookies, 302 to Google), /auth/google/callback (state check → code exchange → upsert user → session row → HttpOnly SameSite=Lax cookie → redirect to :3000), /auth/me, /auth/signout. Auth middleware in index.ts below /auth and /health/db → 401. CORS Allow-Credentials. Frontend: credentials: "include", sign-in screen (a link, not fetch), name + sign-out button in the topbar. Checked: curl /tasks → 401; signed in through Google; sign out / sign in in the app. **Stage 16 complete.**
- Bugs hit: `req.cookies(...)` (it's an object: brackets); 403 vs 401 (no cookie = unauthenticated = 401); `getState()` / `code as string` in the state check → typeof checks + compare with the cookie (type narrowing).
- Concepts that clicked: HTTP redirects (302 + Location; browsers follow, curl needs -L); state vs login CSRF (the attacker can write the URL but not your cookies); PKCE; middleware order decides what's protected.
- Notes: sessions last 30 days, fixed (no sliding expiry); expired rows aren't cleaned up yet. Existing tasks/projects have no owner yet.
- Next: Stage 17 (per-user data: user_id on tasks/projects, every query filtered, /changes must check ownership).

## 2026-12-04: Stage 17 (per-user data)
- Done: Migration 003 adds `user_id` to tasks and projects (add nullable → backfill with the first user → SET NOT NULL; ON DELETE CASCADE). `user_id` comes from `res.locals.user.id` (the session), never from the body: it's not in the zod schemas, so a client-sent one is stripped. Every query in tasks-repo and changes-repo filters by `user_id`; both upserts end with `DO UPDATE ... WHERE tasks.user_id = $13` (projects: `$3`), and project deletes check the owner. Two-user test with a hand-made user + session ("mallory-session") and curl: her list is `[]`, GET/DELETE on my task → 404, and a `/changes` overwrite → 204 but nothing changed.
- Bugs hit: `REFERENCES user` (reserved word; the table is `users`); `SELECT user_id FROM users` in the backfill silently read the outer `tasks.user_id` (correlated subquery) → NULL; `user_id` destructured from `Changes` (the body) and added to the zod schemas → 400; `user_id = EXCLUDED.user_id` in the SET list would let anyone steal a row; `userId` as a SQL column name.
- Concepts that clicked: owner comes from the session; 404 not 403 (don't leak existence); filtering in the query means no route can forget the check; a session is just a row, so whoever holds the id is that user.
- Notes: `/changes` doesn't check that project_id/parent_id belong to the caller (FK only checks existence). A failed save leaves optimistic changes on screen until reload (added "resync" to Stage 18). Mallory's test user is still in the DB.
- Guest sign-in: migration 004 makes `google_id` and `email` nullable (UNIQUE allows many NULLs; loosening needs no backfill). `createGuestUser()` inserts only `name` (an explicit NULL overrides a default; leaving the column out uses it) and returns `id, email, name`. `POST /auth/guest` creates the user, seeds the frontend's sample data through `applyChanges` with fresh uuids (`newId` maps each sample id to one uuid so project_id/parent_id stay connected), creates a session and sets the cookie (201). POST, not a link: GETs get prefetched. Frontend: "Try as guest" button (fetch, no page change). Tested in the browser: guest sees samples, guest edits survive reload, my account sees none of them. **Stage 17 complete.**
- Next: Stage 18 (pick one: guest cleanup, resync after failed saves, API tests, deploying).
