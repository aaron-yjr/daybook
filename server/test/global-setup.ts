import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";

export async function setup() {
    const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL!;
    const url = new URL(TEST_DATABASE_URL);
    const name = url.pathname.slice(1);
    if (!/^\w+$/.test(name) || !name.endsWith("_test")) {
        throw new Error(`Refusing to use "${name}" as the test database: its name must end in _test`);
    }

    const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: "/postgres" }).toString() });
    await admin.connect();
    try {
        const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
        if (!rowCount) await admin.query(`CREATE DATABASE ${name}`);
    } finally {
        await admin.end();
    }

    const serverDir = fileURLToPath(new URL("../", import.meta.url));
    execFileSync("node_modules/.bin/tsx", ["src/migrate.ts"], {
        cwd: serverDir,
        env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
        stdio: "pipe",
    });
}
