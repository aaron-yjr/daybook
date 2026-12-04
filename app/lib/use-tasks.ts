"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchMe,
  fetchSnapshot,
  isSignedOut,
  sendChanges,
  signInAsGuest as apiSignInAsGuest,
  signOut as apiSignOut,
  type User,
} from "./api";
import {
  isLive,
  localDate,
  newId,
  type Snapshot,
  type SubtaskDraft,
  type TaskDraft,
} from "./tasks";
import * as mutations from "./mutations";
import type { Changes, Clock, DeleteUndo, ToggleUndo } from "./mutations";

const emptySnapshot: Snapshot = { version: 7, tasks: [], projects: [] };

const clock = (): Clock => ({ now: new Date().toISOString(), today: localDate(), newId });

export function useTasks() {
  const [data, setData] = useState<Snapshot>(emptySnapshot);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  // undefined while loading, null when nobody is signed in.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const currentData = useRef(data);
  const canSave = useRef(false);
  // Saves run one at a time, in order: an edit must never reach the server before its create.
  const saving = useRef<Promise<void>>(Promise.resolve());
  // Deleted tasks stay in the snapshot as tombstones; the app only sees live ones.
  const tasks = useMemo(() => data.tasks.filter(isLive), [data.tasks]);

  useEffect(() => {
    // Strict Mode runs effects twice in development; the first run's result is ignored.
    let cancelled = false;
    fetchMe()
      .then(async (me) => {
        if (cancelled) return;
        setUser(me);
        if (!me) return; // the app shows the sign-in screen
        const loaded = await fetchSnapshot();
        if (cancelled) return;
        currentData.current = loaded;
        setData(loaded);
        canSave.current = true;
      })
      .catch((error) => {
        if (cancelled) return;
        if (isSignedOut(error)) {
          setUser(null);
          return;
        }
        setStorageError(
          "Daybook couldn't reach the server, so your tasks couldn't be loaded. You can work in this temporary session, but nothing will be saved.",
        );
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Applies a mutation's changed rows right away (optimistic), then sends them to the server.
  function commit(changes: Changes) {
    const next = mutations.applyChanges(currentData.current, changes);
    currentData.current = next;
    setData(next);
    if (!canSave.current) return;
    saving.current = saving.current
      .then(() => sendChanges(changes))
      .then(
        () => setStorageError(""),
        (error) => {
          // The session expired or was signed out elsewhere: back to the sign-in screen.
          if (isSignedOut(error)) {
            canSave.current = false;
            setUser(null);
            return;
          }
          setStorageError(
            "Daybook couldn't save your latest changes to the server. They're still here, but may be lost when you reload.",
          );
        },
      );
  }

  // Throws if the server can't be reached, so the sign-in screen can say so.
  async function signInAsGuest() {
    const me = await apiSignInAsGuest();
    const loaded = await fetchSnapshot();
    currentData.current = loaded;
    setData(loaded);
    canSave.current = true;
    setStorageError("");
    setUser(me);
  }

  async function signOut() {
    // Let pending saves finish first, so sign-out doesn't cut one off.
    await saving.current;
    try {
      await apiSignOut();
    } finally {
      canSave.current = false;
      currentData.current = emptySnapshot;
      setData(emptySnapshot);
      setStorageError("");
      setUser(null);
    }
  }

  function saveTask(draft: TaskDraft, id?: string, subtasks?: SubtaskDraft[]) {
    const { changes, ...saved } = mutations.saveTask(
      currentData.current,
      draft,
      id,
      subtasks,
      clock(),
    );
    commit(changes);
    return saved;
  }

  function toggleTask(id: string): ToggleUndo | null {
    const toggled = mutations.toggleTask(currentData.current, id, clock());
    if (!toggled) return null;
    commit(toggled.changes);
    return toggled.undo;
  }

  function undoToggle(undo: ToggleUndo) {
    commit(mutations.undoToggle(currentData.current, undo, clock()).changes);
  }

  function deleteTask(id: string): DeleteUndo | null {
    const deleted = mutations.deleteTask(currentData.current, id, clock());
    if (!deleted) return null;
    commit(deleted.changes);
    return deleted.undo;
  }

  function undoDelete(undo: DeleteUndo) {
    commit(mutations.undoDelete(currentData.current, undo, clock()).changes);
  }

  function saveProject(name: string, id?: string) {
    const saved = mutations.saveProject(currentData.current, name, id, clock());
    commit(saved.changes);
    return saved.id;
  }

  function deleteProject(id: string) {
    commit(mutations.deleteProject(currentData.current, id, clock()).changes);
  }

  return {
    ...data,
    tasks,
    ready,
    user,
    signInAsGuest,
    signOut,
    storageError,
    saveTask,
    toggleTask,
    undoToggle,
    deleteTask,
    undoDelete,
    saveProject,
    deleteProject,
  };
}
