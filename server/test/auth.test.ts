import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../src/db";
import { api, resetDatabase, signIn } from "./helpers";

beforeEach(resetDatabase);
afterAll(() => pool.end());

describe("signed-out requests", () => {
    it.each([
        ["get", "/tasks"],
        ["get", "/projects"],
        ["post", "/changes"],
        ["get", "/tasks/00000000-0000-4000-8000-000000000000"],
    ] as const)("%s %s answers 401", async (method, path) => {
        const response = await api()[method](path);
        expect(response.status).toBe(401);
        expect(response.body).toEqual({ error: { message: "Not signed in" } });
    });

    it("rejects a made-up session id", async () => {
        const response = await api().get("/tasks").set("Cookie", "session=not-a-real-session");
        expect(response.status).toBe(401);
    });

    it("rejects an expired session", async () => {
        const { cookie } = await signIn("alice");
        await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute'");
        const response = await api().get("/tasks").set("Cookie", cookie);
        expect(response.status).toBe(401);
    });

    it("keeps /health/db public", async () => {
        const response = await api().get("/health/db");
        expect(response.status).toBe(200);
    });
});

describe("/auth/me and sign-out", () => {
    it("returns the signed-in user", async () => {
        const { user, cookie } = await signIn("alice");
        const response = await api().get("/auth/me").set("Cookie", cookie);
        expect(response.status).toBe(200);
        expect(response.body.data).toEqual(user);
    });

    it("signing out ends the session for good", async () => {
        const { cookie } = await signIn("alice");
        const signOut = await api().post("/auth/signout").set("Cookie", cookie);
        expect(signOut.status).toBe(204);
        const after = await api().get("/auth/me").set("Cookie", cookie);
        expect(after.status).toBe(401);
    });
});

describe("POST /auth/guest", () => {
    it("creates a signed-in guest with their own sample tasks", async () => {
        const response = await api().post("/auth/guest");
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({ email: null, name: "Guest" });

        const setCookie = response.headers["set-cookie"]?.[0] ?? "";
        expect(setCookie).toMatch(/^session=[\w-]{43};/);
        expect(setCookie).toContain("HttpOnly");
        expect(setCookie).toContain("SameSite=Lax");
        const cookie = setCookie.split(";")[0];

        const tasks = await api().get("/tasks").set("Cookie", cookie);
        const projects = await api().get("/projects").set("Cookie", cookie);
        expect(tasks.body.data.length).toBeGreaterThan(0);
        expect(projects.body.data.length).toBeGreaterThan(0);

        const guestId = response.body.data.id;
        const taskIds = new Set(tasks.body.data.map((task: { id: string }) => task.id));
        const projectIds = new Set(projects.body.data.map((project: { id: string }) => project.id));
        for (const task of tasks.body.data) {
            expect(task.user_id).toBe(guestId);
            if (task.parent_id) expect(taskIds.has(task.parent_id)).toBe(true);
            if (task.project_id) expect(projectIds.has(task.project_id)).toBe(true);
        }
    });

    it("gives every guest fresh ids", async () => {
        const first = await api().post("/auth/guest");
        const second = await api().post("/auth/guest");
        expect(first.body.data.id).not.toBe(second.body.data.id);
        const { rows } = await pool.query("SELECT count(DISTINCT user_id)::int AS owners FROM tasks");
        expect(rows[0].owners).toBe(2);
    });
});
