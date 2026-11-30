// Creates the ContosoHealth database in SQL Server and fills it with demo data.
// Run it with: npm run db:setup
// Add the optional read-only user for GitHub Copilot with: npm run db:setup -- --with-read-only-copilot
// Running it again deletes the database and creates it again, so it is also the way to reset the data.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { readSqlServer } from "../src/config.ts";
import { describeConnectionError, loadMssql, toPoolConfig } from "../src/data/mssqlClient.ts";
import type { MssqlConnectionPool, MssqlDriver, MssqlPoolConfig } from "../src/data/mssqlClient.ts";
import { isMain } from "./lib/is-main.ts";

const databaseFolder = resolve(import.meta.dirname, "..", "database");

const masterScripts = ["00-create-database.sql", "01-logins.sql"];

const databaseScripts = [
  "02-schema.sql",
  "03-seed.sql",
  "04-views-and-procedures.sql",
  "05-users-and-permissions.sql",
  "06-copilot-database-instructions.sql",
];

const readOnlyCopilotScript = "optional/07-copilot-read-only-execution.sql";

const databaseName = "ContosoHealth";

/** Splits a script into batches on lines that contain only GO, like sqlcmd and SQL Server Management Studio do. */
export function splitBatches(sql: string): string[] {
  const batches: string[] = [];
  let current: string[] = [];
  for (const line of sql.split(/\r?\n/)) {
    if (/^\s*go\s*$/i.test(line)) {
      batches.push(current.join("\n"));
      current = [];
    } else {
      current.push(line);
    }
  }
  batches.push(current.join("\n"));
  return batches.map((batch) => batch.trim()).filter((batch) => batch !== "");
}

/**
 * Replaces sqlcmd variables such as $(APP_DB_PASSWORD) with their values.
 * Single quotes in values are doubled, because the variables are used inside SQL strings.
 * Throws if the script uses a variable that has no value.
 */
export function applyVariables(sql: string, variables: Record<string, string>): string {
  return sql.replace(/\$\(([A-Za-z_][A-Za-z0-9_]*)\)/g, (_match, name: string) => {
    const value = variables[name];
    if (value === undefined) {
      throw new Error(`The script uses $(${name}), but there is no value for it.`);
    }
    return value.replaceAll("'", "''");
  });
}

function requireSetting(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(`${name} is not set. Run npm run setup:env to create a .env file, or add ${name} to .env.`);
  }
  return value.trim();
}

/** Migrations are run after the numbered scripts, in name order. Their .rollback.sql partners are not. */
function migrationScripts(): string[] {
  const folder = join(databaseFolder, "migrations");
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder)
    .filter((name) => name.endsWith(".sql") && !name.endsWith(".rollback.sql"))
    .sort()
    .map((name) => `migrations/${name}`);
}

function isStillStarting(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : "";
  return code === "ESOCKET" || code === "ETIMEOUT" || /upgrade mode|starting up/i.test(message);
}

async function connect(mssql: MssqlDriver, config: MssqlPoolConfig): Promise<MssqlConnectionPool> {
  const attempts = 12;
  for (let attempt = 1; ; attempt += 1) {
    const pool = new mssql.ConnectionPool(config);
    try {
      return await pool.connect();
    } catch (error) {
      await pool.close().catch(() => undefined);
      if (attempt === attempts || !isStillStarting(error)) {
        throw error;
      }
      if (attempt === 1) {
        console.log(`Waiting for SQL Server at ${config.server}:${config.port}. If it is not running, start it with: docker compose up -d`);
      }
      await delay(5000);
    }
  }
}

async function runScript(pool: MssqlConnectionPool, script: string, variables: Record<string, string>): Promise<void> {
  const sql = applyVariables(readFileSync(join(databaseFolder, script), "utf8"), variables);
  const batches = splitBatches(sql);
  for (const [index, batch] of batches.entries()) {
    try {
      await pool.request().batch(batch);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${script} failed in batch ${index + 1} of ${batches.length}: ${message}`);
    }
  }
  console.log(`  Ran ${script}`);
}

async function main(): Promise<void> {
  const withReadOnlyCopilot = process.argv.includes("--with-read-only-copilot");
  const server = readSqlServer(process.env);
  if (server.database !== databaseName) {
    throw new Error(`The database scripts create a database called ${databaseName}. Set SQL_DATABASE=${databaseName} in .env.`);
  }

  const adminUser = process.env.SQL_ADMIN_USER?.trim() || "sa";
  const adminPassword = requireSetting(
    "SQL_ADMIN_PASSWORD (or MSSQL_SA_PASSWORD)",
    process.env.SQL_ADMIN_PASSWORD || process.env.MSSQL_SA_PASSWORD,
  );
  const variables = {
    APP_DB_PASSWORD: requireSetting("APP_DB_PASSWORD", process.env.APP_DB_PASSWORD),
    DEMO_DBA_PASSWORD: requireSetting("DEMO_DBA_PASSWORD", process.env.DEMO_DBA_PASSWORD),
  };

  const mssql = await loadMssql();
  const settingsFor = (database: string) => ({ ...server, database, user: adminUser, password: adminPassword });

  console.log(`Setting up ${databaseName} on ${server.server}:${server.port} as ${adminUser}.`);
  let pool: MssqlConnectionPool | null = null;
  try {
    pool = await connect(mssql, toPoolConfig(settingsFor("master"), 1));
    for (const script of masterScripts) {
      await runScript(pool, script, variables);
    }
    await pool.close();

    pool = await connect(mssql, toPoolConfig(settingsFor(databaseName), 1));
    const scripts = [
      ...databaseScripts,
      ...(withReadOnlyCopilot ? [readOnlyCopilotScript] : []),
      ...migrationScripts(),
    ];
    for (const script of scripts) {
      await runScript(pool, script, variables);
    }

    const result = await pool.request().query(`SELECT
    (SELECT COUNT(*) FROM dbo.Plans) AS Plans,
    (SELECT COUNT(*) FROM dbo.Providers) AS Providers,
    (SELECT COUNT(*) FROM dbo.Members) AS Members,
    (SELECT COUNT(*) FROM dbo.Claims) AS Claims,
    (SELECT COUNT(*) FROM dbo.ClaimEvents) AS ClaimEvents;`);
    const counts = (result.recordset?.[0] ?? {}) as Record<string, number>;
    console.log("");
    console.log("Rows in each table:");
    for (const [table, count] of Object.entries(counts)) {
      console.log(`  ${table.padEnd(12)} ${count}`);
    }
    console.log("");
    console.log("Done. Next: npm run db:check, then npm start");
    console.log("SQL Server Management Studio: sign in as contoso_demo_dba with DEMO_DBA_PASSWORD from .env.");
  } catch (error) {
    if (error instanceof Error && /failed in batch/.test(error.message)) {
      throw error;
    }
    throw new Error(describeConnectionError(error, server.server, server.port, adminUser));
  } finally {
    await pool?.close().catch(() => undefined);
  }
}

if (isMain(import.meta.filename)) {
  main().catch((error: unknown) => {
    console.error(`Database set-up stopped: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
