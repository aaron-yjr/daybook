import { randomUUID } from "node:crypto";
import { seedSnapshot } from "@/app/lib/tasks";
import type { Changes } from "./validate-changes";

export function sampleChanges(): Changes {
    const { tasks, projects } = seedSnapshot();
    const newIds = new Map<string, string>();

    function newId(oldId: string): string {
        let id = newIds.get(oldId);
        if (!id) {
            id = randomUUID();
            newIds.set(oldId, id);
        }
        return id;
    }

    return {
        projects: projects.map((project) => ({ ...project, id: newId(project.id) })),
        tasks: tasks.map((task) => ({
            ...task,
            id: newId(task.id),
            project_id: task.project_id === null ? null : newId(task.project_id),
            parent_id: task.parent_id === null ? null : newId(task.parent_id),
        })),
        removedProjects: [],
    };
}
