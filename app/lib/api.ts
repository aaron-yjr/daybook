import type { Changes } from "./mutations";
import { parseSnapshot, type Project, type Snapshot, type Task } from "./tasks";

// Inlined into the browser bundle at build time (only NEXT_PUBLIC_ variables are).
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

// Calls the API and returns its `data`. Throws on a network failure or a non-2xx status.
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  if (!response.ok) throw new Error(`${init?.method ?? "GET"} ${path} failed: ${response.status}`);
  if (response.status === 204) return undefined as T;
  const body: { data: T } = await response.json();
  return body.data;
}

// Loads every live task and project, validated by the same checks as saved local data.
export async function fetchSnapshot(): Promise<Snapshot> {
  const [tasks, projects] = await Promise.all([
    request<Task[]>("/tasks"),
    request<Project[]>("/projects"),
  ]);
  return parseSnapshot(JSON.stringify({ version: 7, tasks, projects }));
}

export function sendChanges(changes: Changes) {
  return request<void>("/changes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
}
