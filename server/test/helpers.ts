import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../src/app";
import { pool } from "../src/db";
import { createSession, upsertGoogleUser } from "../src/users-repo";
import type { TaskRow } from "../src/validate-changes";

export const api = () => request(app);

export async function resetDatabase() {
    await pool.query("TRUNCATE users, sessions, tasks, projects CASCADE");
}

export async function signIn(name: string) {
    const user = await upsertGoogleUser(`google-${name}`, `${name}@example.com`, name);
    const session = await createSession(user.id);
    return { user, cookie: `session=${session.id}` };
}

export function taskRow(overrides: Partial<TaskRow> = {}): TaskRow {
    const now = new Date().toISOString();
    return {
        id: randomUUID(),
        title: "Buy milk",
        description: "",
        project_id: null,
        due_date: null,
        priority: null,
        recurrence: null,
        parent_id: null,
        completed_at: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        ...overrides,
    };
}

export function changes(body: { tasks?: TaskRow[]; projects?: { id: string; name: string }[]; removedProjects?: string[] }) {
    return { tasks: [], projects: [], removedProjects: [], ...body };
}
