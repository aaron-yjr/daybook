import type { Changes } from "./mutations";
import { parseSnapshot, type Project, type Snapshot, type Task } from "./tasks";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const SIGN_IN_URL = `${API_URL}/auth/google`;

export type User = { id: string; email: string | null; name: string | null };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { ...init, credentials: "include" });
  if (!response.ok) {
    throw new ApiError(response.status, `${init?.method ?? "GET"} ${path} failed: ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  const body: { data: T } = await response.json();
  return body.data;
}

export const isSignedOut = (error: unknown) => error instanceof ApiError && error.status === 401;

export const isRateLimited = (error: unknown) => error instanceof ApiError && error.status === 429;

export async function fetchMe(): Promise<User | null> {
  try {
    return await request<User>("/auth/me");
  } catch (error) {
    if (isSignedOut(error)) return null;
    throw error;
  }
}

export function signInAsGuest() {
  return request<User>("/auth/guest", { method: "POST" });
}

export function signOut() {
  return request<void>("/auth/signout", { method: "POST" });
}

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
