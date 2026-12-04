import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://localhost/daybook_dev";
const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url);

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();

try {
    await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
            name       text PRIMARY KEY,
            applied_at timestamptz NOT NULL DEFAULT now()
        )
    `);

    const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith(".sql")).sort();

    const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));

    for (const file of files) {
        if (applied.has(file)) continue;

        const sql = await readFile(new URL(file, MIGRATIONS_DIR), "utf8");

        try {
            await client.query("BEGIN");
            await client.query(sql);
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
    await client.end();
}
