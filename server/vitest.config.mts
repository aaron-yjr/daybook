import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.env.TEST_DATABASE_URL ??= "postgres://postgres:test@localhost:5433/daybook_test";

export default defineConfig({
    resolve: { alias: { "@": fileURLToPath(new URL("../", import.meta.url)) } },
    test: {
        include: ["test/**/*.test.ts"],
        globalSetup: ["test/global-setup.ts"],
        fileParallelism: false,
        env: {
            DATABASE_URL: process.env.TEST_DATABASE_URL,
            GOOGLE_CLIENT_ID: "test-client",
            GOOGLE_CLIENT_SECRET: "test-secret",
            GOOGLE_REDIRECT_URI: "http://localhost:4000/auth/google/callback",
            GUEST_SIGN_INS_PER_HOUR: "3",
        },
    },
});
