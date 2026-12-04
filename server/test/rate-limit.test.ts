import { afterAll, beforeEach, expect, it } from "vitest";
import { pool } from "../src/db";
import { api, resetDatabase } from "./helpers";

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
