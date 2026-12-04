import type { Task } from "@/app/lib/tasks";
import { pool } from "./db";
import type { TaskInput } from "./validate-task";

// Every query here filters by user_id: a task that belongs to someone else behaves exactly
// like one that doesn't exist (the routes answer 404, not 403).

export async function listTasks(user_id: string): Promise<Task[]> {
    const {rows} = await pool.query<Task>(
        `SELECT *
         FROM tasks
         WHERE deleted_at IS NULL
           AND user_id = $1
         ORDER BY created_at
        `, [user_id]
    );
    return rows;
}

export async function getTask(id: string, user_id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`
        SELECT *
        FROM tasks
        WHERE id = $1
          AND deleted_at IS NULL
          AND user_id = $2
    `, [id, user_id]);
    return rows[0];
}

export async function createTask(input: TaskInput, user_id: string): Promise<Task> {
    const {rows} = await pool.query<Task>(`
        INSERT INTO tasks (title, description, project_id, due_date, priority, recurrence, parent_id, user_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
    `, [input.title, input.description, input.project_id, input.due_date, input.priority, input.recurrence, input.parent_id, user_id]);

    return rows[0];
}

export async function updateTask(id: string, input: TaskInput, user_id: string): Promise<Task | undefined> {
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
                  AND user_id = $9
                RETURNING *`
        , [id, input.title, input.description, input.project_id, input.due_date, input.priority, input.recurrence, input.parent_id, user_id]);
    return rows[0];
}

export async function deleteTask(id: string, user_id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`UPDATE tasks
                                           SET deleted_at = now(),
                                               updated_at = now()
                                           WHERE (id = $1
                                               OR parent_id = $1)
                                             AND deleted_at IS NULL
                                             AND user_id = $2
                                           RETURNING *`, [id, user_id]);
    return rows.find(row => row.id === id);
}

export async function completeTask(id: string, user_id: string): Promise<Task | undefined> {
    const {rows} = await pool.query<Task>(`UPDATE tasks
                                           SET completed_at = now(),
                                               updated_at   = now()
                                           WHERE (id = $1
                                               OR parent_id = $1)
                                             AND deleted_at IS NULL
                                             AND completed_at IS NULL
                                             AND user_id = $2
                                           RETURNING *`, [id, user_id]);
    return rows.find(row => row.id === id);
}

export async function reopenTasks(id: string, user_id: string): Promise<Task | undefined>  {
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
                                             AND user_id = $2
                                           RETURNING *`, [id, user_id]);

        // If the task is a subtask, reopen its parent too, because the parent isn't "all done" any more.
        // No parent → the subquery is NULL → matches nothing. Its rows aren't needed.
        await client.query(`UPDATE tasks
                                           SET completed_at = null,
                                               updated_at   = now()
                                           WHERE id = (SELECT parent_id FROM tasks WHERE id = $1)
                                             AND deleted_at IS NULL
                                             AND completed_at IS NOT NULL
                                             AND user_id = $2
                                           RETURNING *`, [id, user_id]);

        await client.query("COMMIT");
        return rows.find(row => row.id === id);
    } catch (e) {
        await client.query("ROLLBACK");
        throw e;
    } finally {
        client.release();
    }
}
