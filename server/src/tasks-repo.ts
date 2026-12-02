import type { Task } from "@/app/lib/tasks";
import { pool } from "./db";
import type { TaskInput } from "./validate-task";
import dayjs from "dayjs";

export async function listTasks(): Promise<Task[]> {
    const {rows} = await pool.query<Task>(
        `SELECT *
         FROM tasks
         WHERE deleted_at IS NULL
         ORDER BY created_at
        `
    );
    return rows;
}

export async function getTask(id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`
        SELECT *
        FROM tasks
        WHERE id = $1
          AND deleted_at IS NULL
    `, [id]);
    return rows[0];
}

export async function createTask(input: TaskInput): Promise<Task> {
    const {rows} = await pool.query<Task>(`
        INSERT INTO tasks (title, description, project_id, due_date, priority, recurrence, parent_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
    `, [input.title, input.description, input.project_id, input.due_date, input.priority, input.recurrence, input.parent_id]);

    return rows[0];
}

export async function updateTask(id: string, input: TaskInput): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`
                UPDATE tasks
                SET title       = $2,
                    description = $3,
                    project_id  = $4,
                    due_date    = $5,
                    priority    = $6,
                    recurrence  = $7,
                    parent_id   = $8,
                    updated_at  = now()
                WHERE id = $1
                  AND deleted_at IS NULL
                RETURNING *`
        , [id, input.title, input.description, input.project_id, input.due_date, input.priority, input.recurrence, input.parent_id]);
    return rows[0];
}

export async function deleteTask(id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`UPDATE tasks
                                           SET deleted_at = now(),
                                               updated_at = now()
                                           WHERE (id = $1
                                               OR parent_id = $1)
                                             AND deleted_at IS NULL
                                           RETURNING *`, [id]);
    return rows.find(row => row.id === id);
}

export async function completeTask(id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`UPDATE tasks
                                           SET completed_at = now(),
                                               updated_at   = now()
                                           WHERE (id = $1
                                               OR parent_id = $1)
                                             AND deleted_at IS NULL
                                             AND completed_at IS NULL
                                           RETURNING *`, [id]);
    return rows.find(row => row.id === id);
}

export async function reopenTasks(id: string): Promise<Task | undefined>  {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Reopen the task and the subtasks that were completed together with it (same completed_at).
        const { rows } = await client.query<Task>(`UPDATE tasks
                                           SET completed_at = null,
                                               updated_at   = now()
                                           WHERE (id = $1 OR parent_id = $1)
                                             AND deleted_at IS NULL
                                             AND completed_at = (SELECT completed_at FROM tasks WHERE id = $1)
                                           RETURNING *`, [id]);

        // If the task is a subtask, reopen its parent too, because the parent isn't "all done" any more.
        // No parent → the subquery is NULL → matches nothing. Its rows aren't needed.
        await client.query(`UPDATE tasks
                                           SET completed_at = null,
                                               updated_at   = now()
                                           WHERE id = (SELECT parent_id FROM tasks WHERE id = $1)
                                             AND deleted_at IS NULL
                                             AND completed_at IS NOT NULL
                                           RETURNING *`, [id]);

        await client.query("COMMIT");
        return rows.find(row => row.id === id);
    } catch (e) {
        await client.query("ROLLBACK");
        throw e;
    } finally {
        client.release();
    }
}