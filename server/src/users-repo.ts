import { randomBytes } from "node:crypto";
import { pool } from "./db";

export type User = { id: string; email: string | null; name: string | null };

// How long a sign-in lasts before the user has to sign in again.
export const SESSION_DAYS = 30;

// Finds the user by their Google id, or creates them on first sign-in. Email and name are
// refreshed every time, because people can change them on Google.
export async function upsertGoogleUser(googleId: string, email: string, name: string | null): Promise<User> {
    const { rows } = await pool.query<User>(`
        INSERT INTO users (google_id, email, name)
        VALUES ($1, $2, $3)
        ON CONFLICT (google_id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name
        RETURNING id, email, name
    `, [googleId, email, name]);
    return rows[0];
}

// Creates a session and returns its id, the value that goes in the cookie. 32 random bytes
// can't be guessed, which is the whole point: anyone holding this id *is* the user.
export async function createSession(userId: string): Promise<{ id: string; expiresAt: Date }> {
    const id = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await pool.query(`INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`, [id, userId, expiresAt]);
    return { id, expiresAt };
}

// The user a session id belongs to, or undefined if there's no such session or it has expired.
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