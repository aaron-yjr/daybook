import express, { type ErrorRequestHandler } from "express";
import { parseBody, TaskInput } from "./validate-task";
import { HttpError } from "./http-error";
import { send } from "@/server/src/send";
import { pool } from "./db"
import {
    completeTask,
    createTask,
    deleteTask,
    getTask,
    listTasks,
    reopenTasks,
    updateTask
} from "@/server/src/tasks-repo";
import { applyChanges, listProjects } from "./changes-repo";
import { Changes } from "./validate-changes";
import { authRouter, SESSION_COOKIE } from "./auth";
import cookieParser from "cookie-parser";
import { z } from "zod";
import { getSessionUser } from "@/server/src/users-repo";

const app = express();

// CORS: the browser only lets the page on FRONTEND_ORIGIN read our responses if we say so.
// For a JSON POST it first sends an OPTIONS "preflight" asking permission, answered here.
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", FRONTEND_ORIGIN);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    // Lets the page send its session cookie with fetch (it must also pass credentials: "include").
    res.setHeader("Access-Control-Allow-Credentials", "true");
    if (req.method === "OPTIONS") {
        res.sendStatus(204);
        return;
    }
    next();
});

app.use(express.json());
app.use(cookieParser());   // fills req.cookies from the Cookie header
app.use("/auth", authRouter);

app.get("/health/db", async (req, res) => {
    await pool.query("SELECT 1");
    send(res, {ok: true});
});

app.use(async (req, res, next) => {
    const sessionId = req.cookies[SESSION_COOKIE];
    const user = sessionId ? await getSessionUser(sessionId) : undefined;
    if (!user) {
        throw new HttpError(401, "Not signed in");
    }
    res.locals.user = user;
    next();
})

app.get("/projects", async (req, res) => {
    send(res, await listProjects(res.locals.user.id));
});

// The frontend's sync route: it sends the rows each action changed (see app/lib/mutations.ts),
// and they're written in one transaction. 204 = done, nothing to send back.
app.post("/changes", async (req, res) => {
    const changes = parseBody(Changes, req.body);
    await applyChanges(changes, res.locals.user.id);
    res.sendStatus(204);
});

app.param("id", (req, res, next, id) => {
    // if id isn't a valid UUID → throw a 404
    if (!z.uuid().safeParse(id).success) {
        throw new HttpError(404, "Task not found");
    }
    next();
});

app.get("/tasks", async (req, res) => {
    const tasks = await listTasks(res.locals.user.id);
    send(res, tasks);
});

app.get("/tasks/:id", async (req, res) => {
    const task = await getTask(req.params.id, res.locals.user.id);
    if (!task || task.deleted_at) {
        throw new HttpError(404, "Task not found");
    }
    send(res, task);
});

app.post("/tasks", async (req, res) => {
    // Shape check: throws a 400 with per-field errors if the body is wrong.
    const sanitisedTask = parseBody(TaskInput, req.body);

    // Data rule: a parent must exist, not be deleted, and be top-level (subtasks are one level deep).
    if (sanitisedTask.parent_id !== null) {
        const parent = await getTask(sanitisedTask.parent_id, res.locals.user.id);
        if (!parent || parent.parent_id !== null) {
            throw new HttpError(400, "Invalid task", {parent_id: "task with parent_id cannot be found"});
        }
    }

    const taskResponse = await createTask(sanitisedTask, res.locals.user.id);
    send(res, taskResponse, 201);
})

app.put("/tasks/:id", async (req, res) => {
    const taskToUpdate = await getTask(req.params.id, res.locals.user.id);
    if (!taskToUpdate) {
        throw new HttpError(404, "Task not found");
    }

    const sanitisedTask = parseBody(TaskInput, req.body);

    if (sanitisedTask.parent_id !== taskToUpdate.parent_id) {
        throw new HttpError(400, "Invalid task", {parent_id: "can't be changed"});
    }

    const updatedTask = await updateTask(req.params.id, sanitisedTask, res.locals.user.id);
    if (!updatedTask) {
        throw new HttpError(404, "Task not found");
    }

    send(res, updatedTask);
});

app.delete("/tasks/:id", async (req, res) => {
    const taskToDelete = await getTask(req.params.id, res.locals.user.id);

    if (!taskToDelete) {
        throw new HttpError(404, "Task not found");
    }

    const deletedTasks = await deleteTask(req.params.id, res.locals.user.id);
    if (!deletedTasks) {
        throw new HttpError(404, "Task not found");
    }

    send(res, deletedTasks, 200);
});

app.post("/tasks/:id/complete", async (req, res) => {
    const taskToComplete = await getTask(req.params.id, res.locals.user.id);

    if (!taskToComplete) {
        throw new HttpError(404, "Task not found");
    }

    if (taskToComplete.completed_at) {
        send(res, taskToComplete);
        return;
    }

    const completedTasks = await completeTask(req.params.id, res.locals.user.id);
    if (!completedTasks) {
        throw new HttpError(404, "Task not found");
    }

    send(res, completedTasks);
})

app.post("/tasks/:id/reopen", async (req, res) => {
    const taskToReopen = await getTask(req.params.id, res.locals.user.id);

    if (!taskToReopen) {
        throw new HttpError(404, "Task not found");
    }

    const completedAt = taskToReopen.completed_at;

    if (!completedAt) {
        send(res, taskToReopen);
        return;
    }

    const reopenedTask = await reopenTasks(req.params.id, res.locals.user.id);
    if (!reopenedTask) {
        throw new HttpError(404, "Task not found");
    }

    send(res, reopenedTask);
})

// Error handler: must come after every route. Express sends anything a route throws here.
// It has 4 parameters (err, req, res, next); that's how Express knows it's an error handler.
const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
    // Cases 1 and 2: errors we threw on purpose. They carry their own status, message and fields.
    if (err instanceof HttpError) {
        res.status(err.status).json({error: {message: err.message, fields: err.fields}});
        return;
    }

    // Case 3: anything else is a bug in our code.
    console.error(err);                                                     // for you: the full error in the server terminal
    res.status(500).json({error: {message: "Something went wrong"}});   // for the client: nothing about our code
};
app.use(errorHandler);

app.listen(4000, () => {
    console.log("App listening on port 4000");
});