import type { PoolClient } from "pg";
import type { Project } from "@/app/lib/tasks";
import { pool } from "./db";
import type { Changes, TaskRow } from "./validate-changes";

export async function listProjects(): Promise<Project[]> {
    const { rows } = await pool.query<Project>(`SELECT id, name FROM projects ORDER BY name`);
    return rows;
}

// Writes one frontend action's rows in a single transaction: all of them, or none.
export async function applyChanges({ tasks, projects, removedProjects }: Changes): Promise<void> {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");

        // Projects first, so a task can point at a project created in the same action.
        for (const project of projects) {
            await client.query(`
                INSERT INTO projects (id, name)
                VALUES ($1, $2)
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
            `, [project.id, project.name]);
        }

        // Parents before subtasks, so a new subtask's parent_id already exists.
        const ordered = [...tasks].sort((a, b) => Number(a.parent_id !== null) - Number(b.parent_id !== null));
        for (const task of ordered) {
            await upsertTask(client, task);
        }

        // Last, so the tasks above have already moved out of the project. ON DELETE SET NULL
        // would cover any that didn't.
        if (removedProjects.length > 0) {
            await client.query(`DELETE FROM projects WHERE id = ANY($1)`, [removedProjects]);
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
// parent_id never change after a task is created, so they're left out of the SET list.
async function upsertTask(client: PoolClient, task: TaskRow) {
    await client.query(`
        INSERT INTO tasks (id, title, description, project_id, due_date, priority, recurrence,
                           parent_id, completed_at, created_at, updated_at, deleted_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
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
    `, [
        task.id, task.title, task.description, task.project_id, task.due_date, task.priority,
        task.recurrence, task.parent_id, task.completed_at, task.created_at, task.updated_at,
        task.deleted_at,
    ]);
}
