import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SqlSettings } from "../src/config.ts";
import { createMssqlClient, describeConnectionError, toPoolConfig } from "../src/data/mssqlClient.ts";
import type {
  MssqlConnectionPool,
  MssqlDriver,
  MssqlPoolConfig,
  MssqlTransaction,
} from "../src/data/mssqlClient.ts";

const settings: SqlSettings = {
  server: "localhost",
  port: 1433,
  database: "ContosoHealth",
  user: "contoso_app",
  password: "not-a-real-password",
  trustServerCertificate: true,
};

/** A pretend mssql package that records what the client asks it to do. */
function createFakeDriver(options: { failQuery?: boolean } = {}) {
  const log: string[] = [];
  const configs: MssqlPoolConfig[] = [];

  class ConnectionPool {
    constructor(config: MssqlPoolConfig) {
      configs.push(config);
    }
    async connect() {
      log.push("connect");
      return this;
    }
    request() {
      return new Request(this);
    }
    async close() {
      log.push("close");
    }
  }

  class Transaction {
    constructor(_pool: MssqlConnectionPool) {}
    async begin() {
      log.push("begin");
      return this;
    }
    async commit() {
      log.push("commit");
    }
    async rollback() {
      log.push("rollback");
    }
  }

  class Request {
    readonly parent: MssqlConnectionPool | MssqlTransaction;
    constructor(parent: MssqlConnectionPool | MssqlTransaction) {
      this.parent = parent;
    }
    input(name: string, type: unknown, value: unknown) {
      log.push(`input ${name} ${String(type)} ${String(value)}`);
      return this;
    }
    async query(command: string) {
      log.push(`query ${this.parent instanceof Transaction ? "in transaction" : "on pool"}: ${command}`);
      if (options.failQuery) {
        throw new Error("Invalid object name 'dbo.Missing'.");
      }
      return { recordset: [{ Answer: 42 }] };
    }
    async batch(command: string) {
      return this.query(command);
    }
  }

  const driver: MssqlDriver = {
    ConnectionPool,
    Transaction,
    Request,
    VarChar: (length?: number) => `VarChar(${length})`,
    NVarChar: (length?: number) => `NVarChar(${length})`,
    Int: "Int",
    DateTime2: (scale?: number) => `DateTime2(${scale})`,
    Bit: "Bit",
    MAX: 65535,
  };
  return { driver, log, configs };
}

describe("mssql client", () => {
  test("always encrypts the connection and passes on the certificate setting", () => {
    const config = toPoolConfig({ ...settings, trustServerCertificate: false });
    assert.equal(config.options.encrypt, true);
    assert.equal(config.options.trustServerCertificate, false);
    assert.equal(config.database, "ContosoHealth");
  });

  test("runs queries with typed parameters and returns the rows", async () => {
    const fake = createFakeDriver();
    const client = await createMssqlClient(settings, fake.driver);

    const rows = await client.query<{ Answer: number }>("SELECT 42 AS Answer WHERE @Ref = @Ref;", [
      { name: "Ref", type: "varchar", length: 12, value: "CLM-001001" },
      { name: "Note", type: "nvarchar", value: null },
      { name: "Count", type: "int", value: 3 },
      { name: "When", type: "datetime2", value: new Date("2026-11-12T09:30:00.000Z") },
      { name: "Flag", type: "bit", value: true },
    ]);

    assert.deepEqual(rows, [{ Answer: 42 }]);
    assert.equal(fake.configs[0]?.options.encrypt, true);
    assert.deepEqual(fake.log.slice(0, 6), [
      "connect",
      "input Ref VarChar(12) CLM-001001",
      "input Note NVarChar(65535) null",
      "input Count Int 3",
      `input When DateTime2(0) ${String(new Date("2026-11-12T09:30:00.000Z"))}`,
      "input Flag Bit true",
    ]);
  });

  test("commits a transaction when the work succeeds", async () => {
    const fake = createFakeDriver();
    const client = await createMssqlClient(settings, fake.driver);

    const answer = await client.transaction(async (tx) => (await tx.query<{ Answer: number }>("SELECT 42 AS Answer;"))[0]);

    assert.deepEqual(answer, { Answer: 42 });
    assert.deepEqual(fake.log.slice(1), ["begin", "query in transaction: SELECT 42 AS Answer;", "commit"]);
  });

  test("rolls a transaction back when the work fails", async () => {
    const fake = createFakeDriver({ failQuery: true });
    const client = await createMssqlClient(settings, fake.driver);

    await assert.rejects(client.transaction((tx) => tx.query("SELECT 1 FROM dbo.Missing;")), /Invalid object name/);
    assert.equal(fake.log.at(-1), "rollback");
    assert.ok(!fake.log.includes("commit"));
  });

  test("closes the connection pool", async () => {
    const fake = createFakeDriver();
    const client = await createMssqlClient(settings, fake.driver);
    await client.close();
    assert.equal(fake.log.at(-1), "close");
  });
});

describe("describeConnectionError", () => {
  test("suggests starting Docker when SQL Server cannot be reached", () => {
    const error = Object.assign(new Error("Failed to connect to localhost:1433 - Could not connect (sequence)"), {
      code: "ESOCKET",
    });
    assert.match(describeConnectionError(error, "localhost", 1433, "contoso_app"), /docker compose up -d/);
  });

  test("suggests checking the passwords when the login fails", () => {
    const error = Object.assign(new Error("Login failed for user 'contoso_app'."), { code: "ELOGIN" });
    assert.match(describeConnectionError(error, "localhost", 1433, "contoso_app"), /npm run db:setup/);
  });

  test("explains what to do about an untrusted certificate", () => {
    const error = new Error("self-signed certificate in certificate chain");
    assert.match(describeConnectionError(error, "localhost", 1433, "contoso_app"), /SQL_TRUST_SERVER_CERTIFICATE=true/);
  });
});
