import type { SqlSettings } from "../config.ts";
import type { SqlClient, SqlParam } from "./sqlClient.ts";

/** The parts of the mssql package that Contoso Health uses. */
export interface MssqlDriver {
  ConnectionPool: new (config: MssqlPoolConfig) => MssqlConnectionPool;
  Transaction: new (pool: MssqlConnectionPool) => MssqlTransaction;
  Request: new (parent: MssqlConnectionPool | MssqlTransaction) => MssqlRequest;
  VarChar: (length?: number) => unknown;
  NVarChar: (length?: number) => unknown;
  Int: unknown;
  DateTime2: (scale?: number) => unknown;
  Bit: unknown;
  MAX: number;
}

export interface MssqlPoolConfig {
  server: string;
  port: number;
  database: string;
  user: string;
  password: string;
  options: { encrypt: boolean; trustServerCertificate: boolean };
  pool?: { max?: number; min?: number; idleTimeoutMillis?: number };
}

export interface MssqlConnectionPool {
  connect(): Promise<MssqlConnectionPool>;
  request(): MssqlRequest;
  close(): Promise<void>;
}

export interface MssqlTransaction {
  begin(): Promise<MssqlTransaction>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export interface MssqlResult {
  recordset?: unknown[];
}

export interface MssqlRequest {
  input(name: string, type: unknown, value: unknown): MssqlRequest;
  query(command: string): Promise<MssqlResult>;
  batch(command: string): Promise<MssqlResult>;
}

/**
 * Loads the mssql package. It is only needed when the app uses SQL Server,
 * so the name is not written as a literal and the tests never load it.
 */
export async function loadMssql(): Promise<MssqlDriver> {
  const name = "mssql";
  try {
    const mssql = (await import(name)).default;
    return mssql as MssqlDriver;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ERR_MODULE_NOT_FOUND") {
      throw new Error("The mssql package is not installed. Run npm install, then try again.");
    }
    throw error;
  }
}

/** Connection settings for one database. encrypt is always on. */
export function toPoolConfig(settings: SqlSettings, poolSize = 10): MssqlPoolConfig {
  return {
    server: settings.server,
    port: settings.port,
    database: settings.database,
    user: settings.user,
    password: settings.password,
    options: { encrypt: true, trustServerCertificate: settings.trustServerCertificate },
    pool: { max: poolSize, min: 0, idleTimeoutMillis: 30_000 },
  };
}

export function toMssqlType(mssql: MssqlDriver, param: SqlParam): unknown {
  switch (param.type) {
    case "varchar":
      return mssql.VarChar(param.length ?? mssql.MAX);
    case "nvarchar":
      return mssql.NVarChar(param.length ?? mssql.MAX);
    case "int":
      return mssql.Int;
    case "datetime2":
      return mssql.DateTime2(0);
    case "bit":
      return mssql.Bit;
  }
}

/** Connects to SQL Server and wraps the connection pool in the small SqlClient interface. */
export async function createMssqlClient(settings: SqlSettings, driver?: MssqlDriver): Promise<SqlClient> {
  const mssql = driver ?? (await loadMssql());
  const pool = new mssql.ConnectionPool(toPoolConfig(settings));
  await pool.connect();

  async function runQuery<T>(
    parent: MssqlConnectionPool | MssqlTransaction,
    text: string,
    params: SqlParam[],
  ): Promise<T[]> {
    const request = new mssql.Request(parent);
    for (const param of params) {
      request.input(param.name, toMssqlType(mssql, param), param.value);
    }
    const result = await request.query(text);
    return (result.recordset ?? []) as T[];
  }

  function transactionClient(transaction: MssqlTransaction): SqlClient {
    const client: SqlClient = {
      query: <T>(text: string, params: SqlParam[] = []) => runQuery<T>(transaction, text, params),
      transaction: <R>(work: (tx: SqlClient) => Promise<R>) => work(client),
      close: async () => {
        throw new Error("Close the main SQL client, not the one inside a transaction.");
      },
    };
    return client;
  }

  return {
    query: <T>(text: string, params: SqlParam[] = []) => runQuery<T>(pool, text, params),

    async transaction<R>(work: (tx: SqlClient) => Promise<R>): Promise<R> {
      const transaction = new mssql.Transaction(pool);
      await transaction.begin();
      try {
        const result = await work(transactionClient(transaction));
        await transaction.commit();
        return result;
      } catch (error) {
        await transaction.rollback().catch(() => undefined);
        throw error;
      }
    },

    close: () => pool.close(),
  };
}

/** Turns a SQL Server connection error into advice a person can act on. */
export function describeConnectionError(error: unknown, server: string, port: number, user: string): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";

  if (/certificate/i.test(message)) {
    return (
      `SQL Server's certificate is not trusted (${message}). ` +
      "For SQL Server on your own computer or in Docker, set SQL_TRUST_SERVER_CERTIFICATE=true in .env."
    );
  }
  if (code === "ELOGIN" || /login failed/i.test(message)) {
    return (
      `SQL Server did not accept the login ${user} (${message}). ` +
      "Check the passwords in .env. If you have not set up the database yet, run npm run db:setup."
    );
  }
  if (code === "ESOCKET" || code === "ETIMEOUT" || /ECONNREFUSED|ENOTFOUND|connect/i.test(message)) {
    return (
      `Could not reach SQL Server at ${server}:${port} (${message}). ` +
      "Is Docker running? Try: docker compose up -d"
    );
  }
  return message;
}
