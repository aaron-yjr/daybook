import pg from "pg";

if (!process.env.DATABASE_URL) {
    throw new Error("Missing DATABASE_URL");
}

pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1184, (value) => new Date(value).toISOString());

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL } );
