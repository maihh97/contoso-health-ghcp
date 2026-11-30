import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { loadConfig } from "../src/config.ts";

describe("loadConfig", () => {
  test("uses port 3000 and in-memory data by default", () => {
    assert.deepEqual(loadConfig({}), { port: 3000, storage: "memory", sql: null });
  });

  test("reads the SQL Server settings in sql mode", () => {
    const config = loadConfig({
      PORT: "4000",
      DB_MODE: "sql",
      APP_DB_USER: "contoso_app",
      APP_DB_PASSWORD: "not-a-real-password",
    });
    assert.deepEqual(config, {
      port: 4000,
      storage: "sql",
      sql: {
        server: "localhost",
        port: 1433,
        database: "ContosoHealth",
        user: "contoso_app",
        password: "not-a-real-password",
        trustServerCertificate: true,
      },
    });
  });

  test("explains what to do when sql mode has no login details", () => {
    assert.throws(() => loadConfig({ DB_MODE: "sql" }), /npm run setup:env/);
  });

  test("rejects settings it does not understand", () => {
    assert.throws(() => loadConfig({ DB_MODE: "files" }), /DB_MODE must be memory or sql/);
    assert.throws(() => loadConfig({ PORT: "eighty" }), /PORT must be a whole number/);
    assert.throws(
      () => loadConfig({ DB_MODE: "sql", APP_DB_USER: "a", APP_DB_PASSWORD: "b", SQL_TRUST_SERVER_CERTIFICATE: "yes" }),
      /SQL_TRUST_SERVER_CERTIFICATE must be true or false/,
    );
  });
});
