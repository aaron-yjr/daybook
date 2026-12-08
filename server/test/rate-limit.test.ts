import { afterAll, beforeEach, expect, it } from "vitest";
import { pool } from "../src/db";
import { api, changes, resetDatabase, signIn, taskRow } from "./helpers";

beforeEach(resetDatabase);
afterAll(() => pool.end());

it("limits guest sign-ins per client (3 per hour in tests)", async () => {
    for (let i = 0; i < 3; i++) {
        const response = await api().post("/auth/guest");
        expect(response.status).toBe(201);
    }

    const blocked = await api().post("/auth/guest");
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: { message: "Too many guest sign-ins. Try again later." } });

    const { rows } = await pool.query("SELECT count(*)::int AS users FROM users");
    expect(rows[0].users).toBe(3);
});

it("limits saves per user (30 per minute), not per client", async () => {
    const alice = await signIn("alice");
    const bob = await signIn("bob");

    for (let i = 0; i < 30; i++) {
        const response = await api().post("/changes").set("Cookie", alice.cookie).send(changes({}));
        expect(response.status).toBe(204);
    }

    const blocked = await api()
        .post("/changes")
        .set("Cookie", alice.cookie)
        .send(changes({ tasks: [taskRow()] }));
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: { message: "Too many saves. Wait a minute and try again." } });

    const { rows } = await pool.query("SELECT count(*)::int AS tasks FROM tasks");
    expect(rows[0].tasks).toBe(0);

    const other = await api().post("/changes").set("Cookie", bob.cookie).send(changes({ tasks: [taskRow()] }));
    expect(other.status).toBe(204);
});
