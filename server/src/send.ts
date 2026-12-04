import type { Response } from "express";

export function send(res: Response, data: unknown, status = 200) {
    res.status(status).json({ data });
}
