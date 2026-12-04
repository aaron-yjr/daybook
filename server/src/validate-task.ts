import { z } from "zod";
import { HttpError } from "./http-error";

export const TaskInput = z.object({
    title: z.string().trim().min(1),
    description: z.string().default(""),
    priority: z.literal([1, 2, 3, 4], { error: "must be 1, 2, 3, 4 or null" }).nullable().default(null),
    due_date: z.iso.date().nullable().default(null),
    project_id: z.string().nullable().default(null),
    parent_id: z.string().nullable().default(null),
    recurrence: z.null().default(null),
});

export type TaskInput = z.infer<typeof TaskInput>;

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
    const result = schema.safeParse(body);
    if (result.success) return result.data;

    const { formErrors, fieldErrors } = z.flattenError(result.error);
    const fields: Record<string, string> = {};
    for (const [field, messages] of Object.entries(fieldErrors) as [string, string[] | undefined][]) {
        if (messages?.[0]) fields[field] = messages[0];
    }
    if (formErrors[0]) fields.body = formErrors[0];

    throw new HttpError(400, "Invalid task", fields);
}
