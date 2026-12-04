import { randomBytes } from "node:crypto";
import { pool } from "./db";

export type User = { id: string; email: string | null; name: string | null };

export const SESSION_DAYS = 30;

export const GUEST_DAYS = 7;

export async function upsertGoogleUser(googleId: string, email: string, name: string | null): Promise<User> {
    const { rows } = await pool.query<User>(`
        INSERT INTO users (google_id, email, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (google_id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name
        RETURNING id, email, name
    `, [googleId, email, name]);
    return rows[0];
}

export async function createSession(userId: string): Promise<{ id: string; expiresAt: Date }> {
    const id = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await pool.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`, [id, userId, expiresAt]);
    return { id, expiresAt };
}

export async function getSessionUser(sessionId: string): Promise<User | undefined> {
    const { rows } = await pool.query<User>(`
        SELECT users.id, users.email, users.name
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.id = $1 AND sessions.expires_at > now()
    `, [sessionId]);
    return rows[0];
}

export async function deleteSession(sessionId: string): Promise<void> {
    await pool.query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
}

export async function createGuestUser(): Promise<User> {
    const { rows } = await pool.query<User>(`
        INSERT INTO users (name)
        VALUES ('Guest')
        RETURNING id, email, name;
    `);
    return rows[0];
}

export async function deleteStaleGuests(days = GUEST_DAYS): Promise<number> {
    const { rowCount } = await pool.query(`
        DELETE FROM users
        WHERE google_id IS NULL
          AND created_at < now() - make_interval(days => $1)
    `, [days]);
    return rowCount ?? 0;
}

export async function deleteExpiredSessions(): Promise<number> {
    const { rowCount } = await pool.query(`DELETE FROM sessions WHERE expires_at <= now()`);
    return rowCount ?? 0;
}
