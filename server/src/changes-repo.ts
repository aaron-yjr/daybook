import type { PoolClient } from "pg";
import type { Project } from "@/app/lib/tasks";
import { pool } from "./db";
import type { Changes, TaskRow } from "./validate-changes";

export async function listProjects(user_id: string): Promise<Project[]> {
    const { rows } = await pool.query<Project>(
        `SELECT id, name FROM projects WHERE user_id = $1 ORDER BY name`, [user_id]);
    return rows;
}

// Writes one frontend action's rows in a single transaction: all of them, or none.
export async function applyChanges({ tasks, projects, removedProjects }: Changes, user_id: string): Promise<void> {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        // Projects first, so a task can point at a project created in the same action.
        for (const project of projects) {
            await client.query(`
                INSERT INTO projects (id, name, user_id)
                VALUES ($1, $2, $3)
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
                WHERE projects.user_id = $3
            `, [project.id, project.name, user_id]);
        }

        // Parents before subtasks, so a new subtask's parent_id already exists.
        const ordered = [...tasks].sort((a, b) => Number(a.parent_id !== null) - Number(b.parent_id !== null));
        for (const task of ordered) {
            await upsertTask(client, task, user_id);
        }

        // Last, so the tasks above have already moved out of the project. ON DELETE SET NULL
        // would cover any that didn't.
        if (removedProjects.length > 0) {
            await client.query(`DELETE FROM projects WHERE id = ANY($1) AND user_id = $2`, [removedProjects, user_id]);
        }

        await client.query("COMMIT");
    } catch (e) {
        await client.query("ROLLBACK");
        throw e;
    } finally {
        client.release();
    }
}

// Inserts the task, or updates it if a row with that id already exists. id, created_at and
// parent_id never change after a task is created, so they're left out of the SET list, and so is
// user_id. The WHERE makes the update a no-op when the existing row belongs to someone else.
async function upsertTask(client: PoolClient, task: TaskRow, user_id: string) {
    await client.query(`
        INSERT INTO tasks (id, title, description, project_id, due_date, priority, recurrence,
                           parent_id, completed_at, created_at, updated_at, deleted_at, user_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        ON CONFLICT (id) DO UPDATE SET
            title        = EXCLUDED.title,
            description  = EXCLUDED.description,
            project_id   = EXCLUDED.project_id,
            due_date     = EXCLUDED.due_date,
            priority     = EXCLUDED.priority,
            recurrence   = EXCLUDED.recurrence,
            completed_at = EXCLUDED.completed_at,
            updated_at   = EXCLUDED.updated_at,
            deleted_at   = EXCLUDED.deleted_at
        WHERE tasks.user_id = $13
    `, [
        task.id, task.title, task.description, task.project_id, task.due_date, task.priority,
        task.recurrence, task.parent_id, task.completed_at, task.created_at, task.updated_at,
        task.deleted_at, user_id
    ]);
}
