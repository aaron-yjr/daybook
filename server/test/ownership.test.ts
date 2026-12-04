import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../src/db";
import { api, changes, resetDatabase, signIn, taskRow } from "./helpers";

type Session = Awaited<ReturnType<typeof signIn>>;

let alice: Session;
let mallory: Session;
const projectId = randomUUID();
const task = taskRow({ title: "Alice's task", project_id: projectId });

beforeEach(async () => {
    await resetDatabase();
    alice = await signIn("alice");
    mallory = await signIn("mallory");
    const saved = await api()
        .post("/changes")
        .set("Cookie", alice.cookie)
        .send(changes({ projects: [{ id: projectId, name: "Alice's project" }], tasks: [task] }));
    expect(saved.status).toBe(204);
});
afterAll(() => pool.end());

async function aliceTask() {
    const { rows } = await pool.query("SELECT * FROM tasks WHERE id = $1", [task.id]);
    return rows[0];
}

describe("reading", () => {
    it("lists only your own tasks and projects", async () => {
        const tasks = await api().get("/tasks").set("Cookie", mallory.cookie);
        const projects = await api().get("/projects").set("Cookie", mallory.cookie);
        expect(tasks.body.data).toEqual([]);
        expect(projects.body.data).toEqual([]);

        const own = await api().get("/tasks").set("Cookie", alice.cookie);
        expect(own.body.data.map((t: { id: string }) => t.id)).toEqual([task.id]);
    });

    it("answers 404, not 403, for someone else's task", async () => {
        const response = await api().get(`/tasks/${task.id}`).set("Cookie", mallory.cookie);
        expect(response.status).toBe(404);
    });
});

describe("REST writes on someone else's task", () => {
    it.each([
        ["put", ""],
        ["delete", ""],
        ["post", "/complete"],
        ["post", "/reopen"],
    ] as const)("%s /tasks/:id%s answers 404 and changes nothing", async (method, suffix) => {
        const before = await aliceTask();
        const response = await api()[method](`/tasks/${task.id}${suffix}`)
            .set("Cookie", mallory.cookie)
            .send({ title: "hacked" });
        expect(response.status).toBe(404);
        expect(await aliceTask()).toEqual(before);
    });
});

describe("POST /changes", () => {
    it("can't overwrite someone else's task", async () => {
        const response = await api()
            .post("/changes")
            .set("Cookie", mallory.cookie)
            .send(changes({ tasks: [{ ...task, title: "hacked", deleted_at: new Date().toISOString() }] }));
        expect(response.status).toBe(204);
        const stored = await aliceTask();
        expect(stored.title).toBe("Alice's task");
        expect(stored.deleted_at).toBeNull();
        expect(stored.user_id).toBe(alice.user.id);
    });

    it("can't rename or delete someone else's project", async () => {
        await api()
            .post("/changes")
            .set("Cookie", mallory.cookie)
            .send(changes({ projects: [{ id: projectId, name: "hacked" }], removedProjects: [projectId] }));
        const { rows } = await pool.query("SELECT name, user_id FROM projects WHERE id = $1", [projectId]);
        expect(rows).toEqual([{ name: "Alice's project", user_id: alice.user.id }]);
    });

    it("ignores a user_id sent in the body", async () => {
        const sneaky = { ...taskRow({ title: "Planted" }), user_id: alice.user.id };
        const response = await api().post("/changes").set("Cookie", mallory.cookie).send(changes({ tasks: [sneaky] }));
        expect(response.status).toBe(204);
        const { rows } = await pool.query("SELECT user_id FROM tasks WHERE id = $1", [sneaky.id]);
        expect(rows[0].user_id).toBe(mallory.user.id);
    });

    it("rejects a malformed body with 400", async () => {
        const response = await api()
            .post("/changes")
            .set("Cookie", alice.cookie)
            .send(changes({ tasks: [{ ...task, id: "not-a-uuid" }] }));
        expect(response.status).toBe(400);
    });

    it("saves a parent and its subtask from one request, parent first", async () => {
        const parent = taskRow({ title: "Parent" });
        const child = taskRow({ title: "Child", parent_id: parent.id });
        const response = await api()
            .post("/changes")
            .set("Cookie", alice.cookie)
            .send(changes({ tasks: [child, parent] }));
        expect(response.status).toBe(204);
        const tasks = await api().get("/tasks").set("Cookie", alice.cookie);
        expect(tasks.body.data).toHaveLength(3);
    });
});
