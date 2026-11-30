import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createEnvFileContent, createPassword } from "../scripts/setup-env.ts";
import { readRepoFile } from "./helpers.ts";

describe("setup-env", () => {
  test("excludes local environment files and presenter files from Git while keeping the example", () => {
    const rules = readRepoFile(".gitignore").split(/\r?\n/);
    for (const pattern of [".env", ".env.*", "!.env.example", ".copilot-logs/", "demo-kit/"]) {
      assert.ok(rules.includes(pattern), pattern);
    }
    assert.ok(rules.indexOf("!.env.example") > rules.indexOf(".env.*"));
  });

  test("creates strong passwords that are safe in .env files and shells", () => {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const password = createPassword();
      assert.ok(password.length >= 20, password);
      assert.match(password, /[A-Z]/);
      assert.match(password, /[a-z]/);
      assert.match(password, /[0-9]/);
      assert.match(password, /^[A-Za-z][A-Za-z0-9!_-]+$/);
    }
    assert.notEqual(createPassword(), createPassword());
  });

  test("writes every setting the app, Docker and the database scripts need", () => {
    let count = 0;
    const content = createEnvFileContent(() => `Example-Password-${++count}`);
    for (const line of [
      "PORT=3000",
      "DB_MODE=sql",
      "SQL_SERVER=localhost",
      "SQL_PORT=1433",
      "SQL_DATABASE=ContosoHealth",
      "SQL_TRUST_SERVER_CERTIFICATE=true",
      "MSSQL_SA_PASSWORD=Example-Password-1",
      "APP_DB_USER=contoso_app",
      "APP_DB_PASSWORD=Example-Password-2",
      "DEMO_DBA_USER=contoso_demo_dba",
      "DEMO_DBA_PASSWORD=Example-Password-3",
    ]) {
      assert.ok(content.split("\n").includes(line), line);
    }
  });
});
