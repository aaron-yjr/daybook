import { z } from "zod";

// A full task row, as the frontend's mutations.ts produces it. Unlike TaskInput (what a client
// may send to POST /tasks), every column is here, because the frontend owns ids and timestamps.
const TaskRow = z.object({
    id: z.uuid(),
    title: z.string().trim().min(1),
    description: z.string(),
    project_id: z.uuid().nullable(),
    due_date: z.iso.date().nullable(),
    priority: z.literal([1, 2, 3, 4]).nullable(),
    recurrence: z.object({
        interval: z.int().min(1),
        unit: z.enum(["day", "week", "month", "year"]),
        weekdays: z.array(z.int().min(0).max(6)).optional(),
    }).nullable(),
    parent_id: z.uuid().nullable(),
    completed_at: z.iso.datetime().nullable(),
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
    deleted_at: z.iso.datetime().nullable(),
});

const ProjectRow = z.object({
    id: z.uuid(),
    name: z.string().trim().min(1),
});

// The body of POST /changes: the rows one frontend action inserted or changed, plus the ids of
// projects it removed. The limits keep one request from holding the database for long.
export const Changes = z.object({
    tasks: z.array(TaskRow).max(500),
    projects: z.array(ProjectRow).max(100),
    removedProjects: z.array(z.uuid()).max(100),
});

export type TaskRow = z.infer<typeof TaskRow>;
export type Changes = z.infer<typeof Changes>;
