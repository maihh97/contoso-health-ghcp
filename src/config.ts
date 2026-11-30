export type StorageMode = "memory" | "sql";

export interface SqlSettings {
  server: string;
  port: number;
  database: string;
  user: string;
  password: string;
  trustServerCertificate: boolean;
}

export interface AppConfig {
  port: number;
  storage: StorageMode;
  /** Only set when storage is "sql". */
  sql: SqlSettings | null;
}

export type Environment = Record<string, string | undefined>;

/** Reads the app settings from environment variables. Throws an error with a plain-English message if a setting is wrong. */
export function loadConfig(env: Environment = process.env): AppConfig {
  const port = readPort(env.PORT, 3000, "PORT");
  const storage = readStorageMode(env.DB_MODE);
  return {
    port,
    storage,
    sql: storage === "sql" ? loadSqlSettings(env) : null,
  };
}

/** Reads the SQL Server settings for the app login (APP_DB_USER and APP_DB_PASSWORD). */
export function loadSqlSettings(env: Environment = process.env): SqlSettings {
  const user = readText(env.APP_DB_USER);
  const password = readText(env.APP_DB_PASSWORD);
  if (!user || !password) {
    throw new Error(
      "DB_MODE is sql, but APP_DB_USER or APP_DB_PASSWORD is not set. " +
        "Run npm run setup:env to create a .env file, or set DB_MODE=memory to use the built-in demo data.",
    );
  }
  return { ...readSqlServer(env), user, password };
}

/** Reads where SQL Server is, without any login details. */
export function readSqlServer(env: Environment = process.env): Omit<SqlSettings, "user" | "password"> {
  return {
    server: readText(env.SQL_SERVER) || "localhost",
    port: readPort(env.SQL_PORT, 1433, "SQL_PORT"),
    database: readText(env.SQL_DATABASE) || "ContosoHealth",
    trustServerCertificate: readTrueOrFalse(env.SQL_TRUST_SERVER_CERTIFICATE, true, "SQL_TRUST_SERVER_CERTIFICATE"),
  };
}

function readText(value: string | undefined): string {
  return (value ?? "").trim();
}

function readPort(value: string | undefined, fallback: number, name: string): number {
  const text = readText(value);
  if (text === "") {
    return fallback;
  }
  const port = Number(text);
  if (!/^\d+$/.test(text) || port > 65535) {
    throw new Error(`${name} must be a whole number between 0 and 65535. It is "${text}".`);
  }
  return port;
}

function readStorageMode(value: string | undefined): StorageMode {
  const text = readText(value).toLowerCase();
  if (text === "" || text === "memory") {
    return "memory";
  }
  if (text === "sql") {
    return "sql";
  }
  throw new Error(`DB_MODE must be memory or sql. It is "${readText(value)}".`);
}

function readTrueOrFalse(value: string | undefined, fallback: boolean, name: string): boolean {
  const text = readText(value).toLowerCase();
  if (text === "") {
    return fallback;
  }
  if (text === "true") {
    return true;
  }
  if (text === "false") {
    return false;
  }
  throw new Error(`${name} must be true or false. It is "${readText(value)}".`);
}
