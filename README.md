# daybook.

A fast, keyboard-friendly task manager, with a backend built from scratch: Next.js, Express, PostgreSQL and Google sign-in.

**Live demo:** _coming soon_ · click **Try as guest** to look around without signing up.

## Highlights

- **Google sign-in without an auth library:** OAuth 2.0 authorization code flow with PKCE and `state`, and server-side sessions stored in Postgres, so sign-out takes effect immediately
- **Per-user authorization, tested by attacking it:** every query is scoped to the signed-in user, and the API tests try to read, edit and overwrite another user's data
- **Optimistic UI with one sync endpoint:** changes show instantly and are saved in order through a single transactional `POST /changes`; failed saves fall back to what the server has
- **PostgreSQL with hand-written SQL:** parameterized queries, transactions, upserts and numbered migrations, without an ORM
- **Guest mode:** a private sandbox with sample data, rate-limited and cleaned up after 7 days
- **285 tests:** frontend logic, plus the API against a real test database

## Stack

- **Frontend:** Next.js 16, React 19, TypeScript, CSS Modules
- **Backend:** Node.js, Express 5, PostgreSQL 17, zod
- **Auth:** Google OAuth 2.0 (PKCE), cookie sessions
- **Testing:** Vitest, supertest
- **Tooling:** Docker Compose, ESLint

## Why I built it

I'm a frontend developer, and I wanted to understand what happens on the other side of the API. So I took a task app I'd built and gave it a real backend, one piece at a time: REST routes, then a database, migrations, authentication and authorization. I didn't use a backend-as-a-service or an auth library, so each of those pieces is built and tested in this repo.

## Features

- **Views:** All tasks (Overdue, Today, No date, then every upcoming day), Today, History and Projects
- **Quick add:** type `Pay rent tomorrow p1 #home every month` and the date, priority, project and repeat rule are picked out of the title
- **Recurring tasks and subtasks**, undo from a toast, and accent-insensitive search with highlights
- **Shortcuts:** `q` to add a task, `/` to search
- **Dark and light themes**, keyboard and screen-reader friendly

<details>
<summary><strong>How it works</strong></summary>

### Syncing changes

Every change in the UI is a pure function (`app/lib/mutations.ts`) that returns the rows it inserted or changed. The app applies them right away, then sends them to `POST /changes`, which writes them in one transaction with `INSERT ... ON CONFLICT DO UPDATE`. One endpoint covers every action (add, edit, complete, delete, undo). Saves run one at a time, so an edit never reaches the server before its create. If a save fails, the app reloads what the server has instead of showing changes that weren't saved. Deletes are soft (`deleted_at`), which keeps undo simple.

### Authentication

1. `GET /auth/google` creates a random `state` and a PKCE code verifier, stores them in short-lived HttpOnly cookies, and redirects to Google.
2. Google sends the browser back to `/auth/google/callback`. The server checks `state` against the cookie (login CSRF protection), exchanges the code with the verifier, and reads the user from the ID token.
3. The server creates a session (32 random bytes, stored with an expiry) and sets it as an `HttpOnly`, `SameSite=Lax` cookie.

Guest sign-in creates a user with no Google account and the same kind of session.

### Authorization

Every task and project has a `user_id`. The owner comes from the session, never from the request body, and every query filters by it, including the upsert: `ON CONFLICT ... DO UPDATE ... WHERE tasks.user_id = $13` turns an attempt to overwrite someone else's row into a no-op. Another user's task answers `404`, not `403`, so ids don't reveal what exists.

### Data model

```
users ─┬─< sessions
       ├─< projects ─< tasks (project_id, ON DELETE SET NULL)
       └─< tasks ─< tasks (parent_id: subtasks)
```

Schema changes are numbered SQL files in `server/migrations/`, applied in order by a small runner that records what has run and wraps each file in a transaction.

</details>

<details>
<summary><strong>Run it locally</strong></summary>

You'll need Node 20+, Yarn 1 and Docker.

```bash
yarn install
cd server && yarn install
```

Create `server/.env`:

```
DATABASE_URL=postgres://postgres:test@localhost:5433/daybook_dev
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:4000/auth/google/callback
```

The Google values come from an OAuth client in Google Cloud Console, with that redirect URI allowed. Guest sign-in works without real ones, but all three must be set.

```bash
cd server
docker compose up -d   # Postgres on port 5433
yarn migrate           # create the tables
yarn dev               # API on http://localhost:4000

cd ..
yarn dev               # app on http://localhost:3000
```

### Tests

```bash
yarn test              # frontend logic
cd server && yarn test # API, against a separate daybook_test database
```

The API tests need the Docker database running; they create and migrate `daybook_test` themselves.

</details>
