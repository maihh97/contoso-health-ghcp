import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { applyVariables, splitBatches } from "../scripts/db-setup.ts";
import { readRepoFile, repoRoot } from "./helpers.ts";

describe("splitBatches", () => {
  test("splits a script on lines that contain only GO", () => {
    const sql = "CREATE TABLE dbo.A (Id int);\nGO\nCREATE VIEW dbo.V AS SELECT Id FROM dbo.A;\ngo\n";
    assert.deepEqual(splitBatches(sql), ["CREATE TABLE dbo.A (Id int);", "CREATE VIEW dbo.V AS SELECT Id FROM dbo.A;"]);
  });

  test("allows spaces around GO and Windows line endings", () => {
    assert.deepEqual(splitBatches("SELECT 1;\r\n  Go  \r\nSELECT 2;\r\n"), ["SELECT 1;", "SELECT 2;"]);
  });

  test("does not split on GO inside other words or comments", () => {
    const sql = "SELECT 1 AS Going;\n-- GO here is only a comment\nGOTO Done;";
    assert.deepEqual(splitBatches(sql), [sql]);
  });

  test("leaves out empty batches", () => {
    assert.deepEqual(splitBatches("GO\n\nGO\nSELECT 1;\nGO\n\n"), ["SELECT 1;"]);
  });
});

describe("applyVariables", () => {
  test("replaces sqlcmd variables with their values", () => {
    assert.equal(
      applyVariables("CREATE LOGIN a WITH PASSWORD = N'$(APP_DB_PASSWORD)';", { APP_DB_PASSWORD: "Example-Pass_123" }),
      "CREATE LOGIN a WITH PASSWORD = N'Example-Pass_123';",
    );
  });

  test("doubles single quotes in values", () => {
    assert.equal(applyVariables("N'$(NAME)'", { NAME: "it's" }), "N'it''s'");
  });

  test("throws when a variable has no value", () => {
    assert.throws(() => applyVariables("N'$(MISSING)'", {}), /\$\(MISSING\)/);
  });

  test("leaves scripts without variables unchanged", () => {
    const sql = "SELECT N'$' + N'(NOT_A_VARIABLE)';";
    assert.equal(applyVariables(sql, {}), sql);
  });
});

function sqlFiles(): string[] {
  const top = readdirSync(join(repoRoot, "database")).filter((name) => name.endsWith(".sql"));
  const optional = readdirSync(join(repoRoot, "database", "optional"))
    .filter((name) => name.endsWith(".sql"))
    .map((name) => `optional/${name}`);
  return [...top, ...optional].sort();
}

/** The SQL without its comments and string literals, so that words in them are not mistaken for code. */
function codeOnly(sql: string): string {
  let code = "";
  let index = 0;
  while (index < sql.length) {
    if (sql.startsWith("--", index)) {
      const end = sql.indexOf("\n", index);
      index = end === -1 ? sql.length : end;
    } else if (sql.startsWith("/*", index)) {
      const end = sql.indexOf("*/", index + 2);
      index = end === -1 ? sql.length : end + 2;
    } else if (sql[index] === "'") {
      index += 1;
      while (index < sql.length && !(sql[index] === "'" && sql[index + 1] !== "'")) {
        index += sql[index] === "'" ? 2 : 1;
      }
      index += 1;
      code += "''";
    } else {
      code += sql[index];
      index += 1;
    }
  }
  return code;
}

function constitutionIn(sql: string): string {
  const match = /@name = N'CONSTITUTION\.md',\s*@value = N'((?:[^']|'')*)'/.exec(sql);
  assert.ok(match, "CONSTITUTION.md is set");
  return (match[1] ?? "").replaceAll("''", "'");
}

describe("database scripts", () => {
  const files = sqlFiles();

  test("every script says which database to run it in", () => {
    for (const file of files) {
      assert.match(readRepoFile("database", file), /^-- Run in: (master|ContosoHealth)/, file);
    }
  });

  test("no script has a USE statement, so they also work on Azure SQL Database", () => {
    for (const file of files) {
      assert.doesNotMatch(codeOnly(readRepoFile("database", file)), /^\s*USE\s/im, file);
    }
  });

  test("no script uses SELECT *", () => {
    for (const file of files) {
      assert.doesNotMatch(codeOnly(readRepoFile("database", file)), /SELECT\s+\*/i, file);
    }
  });

  test("passwords appear only in the login scripts, as sqlcmd variables", () => {
    for (const file of files) {
      const variables = [...readRepoFile("database", file).matchAll(/\$\(([A-Za-z_]\w*)\)/g)].map((match) => match[1]);
      const allowed = file === "01-logins.sql" || file === "optional/azure-sql-contained-users.sql";
      if (allowed) {
        assert.deepEqual([...new Set(variables)].sort(), ["APP_DB_PASSWORD", "DEMO_DBA_PASSWORD"], file);
      } else {
        assert.deepEqual(variables, [], file);
      }
    }
  });

  test("the claim summary view has no personal data", () => {
    const sql = readRepoFile("database", "04-views-and-procedures.sql");
    const view = /CREATE OR ALTER VIEW dbo\.vw_ClaimSummary([\s\S]*?)\nGO/.exec(sql)?.[1] ?? "";
    assert.match(view, /m\.MemberRef/);
    assert.doesNotMatch(view, /FullName|Email|DateOfBirth/);
  });

  test("instructions for GitHub Copilot are short enough for extended properties", () => {
    const sql = readRepoFile("database", "06-copilot-database-instructions.sql");
    const values = [...sql.matchAll(/@value = N'((?:[^']|'')*)'/g)].map((match) => match[1] ?? "");
    assert.equal(values.length, 5);
    for (const value of values) {
      assert.ok(value.length < 3000, `${value.slice(0, 40)}... is ${value.length} characters`);
    }
  });

  test("the read-only scripts keep the same rules for GitHub Copilot", () => {
    const rules = constitutionIn(readRepoFile("database", "06-copilot-database-instructions.sql"));
    const readOnly = constitutionIn(readRepoFile("database", "optional", "07-copilot-read-only-execution.sql"));
    const undo = constitutionIn(readRepoFile("database", "optional", "08-undo-read-only-execution.sql"));

    assert.equal(readOnly, `---\nagentExecuteAsUser: copilot_reader\n---\n${rules}`);
    assert.equal(undo, rules);
  });

  test("the rules for GitHub Copilot ask for explicit columns and no personal data", () => {
    const rules = constitutionIn(readRepoFile("database", "06-copilot-database-instructions.sql"));
    assert.match(rules, /^# Contoso Health database: rules for GitHub Copilot/);
    assert.match(rules, /Never use SELECT \*/);
    assert.match(rules, /dbo\.vw_ClaimSummary/);
    assert.match(rules, /FullName, Email or DateOfBirth/);
    assert.match(rules, /CAST\(AmountPence \/ 100\.0 AS decimal\(10,2\)\)/);
  });

  test("the comment and string scanner used by these tests ignores words in comments and strings", () => {
    assert.equal(codeOnly("SELECT 1; -- USE master\nSELECT N'it''s SELECT *';"), "SELECT 1; \nSELECT N'';");
  });
});
