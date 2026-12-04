import { randomUUID } from "node:crypto";
import { seedSnapshot } from "@/app/lib/tasks";
import type { Changes } from "./validate-changes";

// A new guest's starting tasks and projects: the frontend's sample data, ready for applyChanges.
// The samples have fixed ids ("sample-0", "personal"), but ids are primary keys shared by *all*
// users, so every guest needs fresh uuids, with project_id and parent_id pointing at the new ones.
export function sampleChanges(): Changes {
    const { tasks, projects } = seedSnapshot();
    const newIds = new Map<string, string>();

    // Returns the new uuid for a sample id: the same old id must always get the same new one.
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
