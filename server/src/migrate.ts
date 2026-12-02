// Brings a database up to date: runs every file in server/migrations/ that hasn't run yet, in name order.
// Usage: yarn migrate
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

// Stage 11 moves this into server/.env. Until then, default to the local database.
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://localhost/daybook_dev";
const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url);

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();

try {
    // The table that remembers what has run. IF NOT EXISTS makes this safe on every run, new database or old.
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name       text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
        )
    `);

    // Every .sql file, sorted by name: 001, 002, 003...
    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();

    // The names that have already run, as a Set so `applied.has(name)` is a quick yes/no.
    const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));

    for (const file of files) {
        // Skip files that already ran; otherwise run `sql` and record `file`, all in one transaction.
        if (applied.has(file)) continue;

        const sql = await readFile(new URL(file, MIGRATIONS_DIR), "utf8");

        try {
            await client.query("BEGIN");
            // run sql
            await client.query(sql);
            // record file
            await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [file]);
            await client.query("COMMIT");
            console.log(`Applied ${file}`)
        } catch (e) {
            await client.query("ROLLBACK");
            throw e;
        }
    }

    console.log("Migrations are up to date.");
} finally {
    // Always close the connection, even after an error, or the script never exits.
    await client.end();
}
