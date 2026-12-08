"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchMe,
  fetchSnapshot,
  isRateLimited,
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
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const currentData = useRef(data);
  const canSave = useRef(false);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const saveFailed = useRef(false);
  const rateLimited = useRef(false);
  const tasks = useMemo(() => data.tasks.filter(isLive), [data.tasks]);

  const [unreachable, setUnreachable] = useState(false);

  async function load(cancelled: () => boolean) {
    let me: User | null | undefined;
    try {
      me = await fetchMe();
      if (cancelled()) return;
      setUnreachable(false);
      setUser(me);
      if (!me) return;
      const loaded = await fetchSnapshot();
      if (cancelled()) return;
      currentData.current = loaded;
      setData(loaded);
      canSave.current = true;
    } catch (error) {
      if (cancelled()) return;
      if (me === undefined || isSignedOut(error)) {
        setUser(null);
        setUnreachable(!isSignedOut(error));
        return;
      }
      setStorageError(
        "Daybook couldn't load your tasks from the server. You can work in this temporary session, but nothing will be saved.",
      );
    } finally {
      if (!cancelled()) setReady(true);
    }
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => load(() => cancelled));
    return () => {
      cancelled = true;
    };
  }, []);

  function retryConnection() {
    return load(() => false);
  }

  function commit(changes: Changes) {
    const next = mutations.applyChanges(currentData.current, changes);
    currentData.current = next;
    setData(next);
    if (!canSave.current) return;
    pending.current += 1;
    saving.current = saving.current
      .then(() => sendChanges(changes))
      .then(
        () => {
          if (!saveFailed.current) setStorageError("");
        },
        (error) => {
          if (isSignedOut(error)) {
            canSave.current = false;
            setUser(null);
            return;
          }
          saveFailed.current = true;
          if (isRateLimited(error)) rateLimited.current = true;
          setStorageError(
            "Daybook couldn't save your latest changes to the server. They're still here, but may be lost when you reload.",
          );
        },
      )
      .then(() => {
        pending.current -= 1;
        if (pending.current === 0 && saveFailed.current && canSave.current) return resync();
      });
  }

  async function resync() {
    try {
      const loaded = await fetchSnapshot();
      if (pending.current > 0 || !canSave.current) return;
      saveFailed.current = false;
      currentData.current = loaded;
      setData(loaded);
      setStorageError(
        rateLimited.current
          ? "You're making changes faster than Daybook can save them, so it went back to what's saved on the server. Wait a minute and try again."
          : "Daybook couldn't save some changes, so it went back to what's saved on the server.",
      );
      rateLimited.current = false;
    } catch {
    }
  }

  async function signInAsGuest() {
    const me = await apiSignInAsGuest();
    const loaded = await fetchSnapshot();
    currentData.current = loaded;
    setData(loaded);
    canSave.current = true;
    saveFailed.current = false;
    setStorageError("");
    setUnreachable(false);
    setUser(me);
  }

  async function signOut() {
    await saving.current;
    try {
      await apiSignOut();
    } finally {
      canSave.current = false;
      saveFailed.current = false;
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
    unreachable,
    retryConnection,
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
