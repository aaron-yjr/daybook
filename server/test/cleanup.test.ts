import { afterAll, beforeEach, expect, it } from "vitest";
import { applyChanges } from "../src/changes-repo";
import { cleanUp } from "../src/cleanup";
import { pool } from "../src/db";
import { sampleChanges } from "../src/sample-data";
import { createGuestUser, createSession, GUEST_DAYS } from "../src/users-repo";
import { resetDatabase, signIn } from "./helpers";

beforeEach(resetDatabase);
afterAll(() => pool.end());

async function backdate(userId: string, days: number) {
    await pool.query("UPDATE users SET created_at = now() - make_interval(days => $2) WHERE id = $1", [userId, days]);
}

it("deletes old guests with everything they own, and keeps everyone else", async () => {
    const oldGuest = await createGuestUser();
    await applyChanges(sampleChanges(), oldGuest.id);
    await createSession(oldGuest.id);
    await backdate(oldGuest.id, GUEST_DAYS + 1);

    const newGuest = await createGuestUser();
    const { user: googleUser } = await signIn("alice");
    await backdate(googleUser.id, 365);

    const result = await cleanUp();
    expect(result.guests).toBe(1);

    const { rows: users } = await pool.query("SELECT id FROM users ORDER BY created_at");
    expect(users.map((u) => u.id).sort()).toEqual([newGuest.id, googleUser.id].sort());

    const { rows: leftovers } = await pool.query(
        "SELECT (SELECT count(*) FROM tasks WHERE user_id = $1)::int AS tasks, (SELECT count(*) FROM projects WHERE user_id = $1)::int AS projects, (SELECT count(*) FROM sessions WHERE user_id = $1)::int AS sessions",
        [oldGuest.id],
    );
    expect(leftovers[0]).toEqual({ tasks: 0, projects: 0, sessions: 0 });
});

it("deletes expired sessions only", async () => {
    const { user } = await signIn("alice");
    const expired = await createSession(user.id);
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1", [expired.id]);

    const result = await cleanUp();
    expect(result.sessions).toBe(1);

    const { rows } = await pool.query("SELECT id FROM sessions WHERE user_id = $1", [user.id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).not.toBe(expired.id);
});
