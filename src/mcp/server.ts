// Contoso Health MCP server. Start it with: node src/mcp/server.ts
// It speaks MCP (JSON-RPC 2.0) over stdin and stdout, one JSON message per line. Only MCP messages
// may go to stdout, so log messages go to stderr. It uses the same storage as the app: the
// built-in demo data, or SQL Server when DB_MODE=sql.
import { createInterface } from "node:readline";
import { loadConfig } from "../config.ts";
import type { AppConfig } from "../config.ts";
import { createMemoryRepository } from "../data/memoryRepository.ts";
import { createMssqlClient, describeConnectionError } from "../data/mssqlClient.ts";
import type { ClaimRepository } from "../data/repository.ts";
import { loadSeedData } from "../data/seed.ts";
import { createSqlRepository } from "../data/sqlRepository.ts";
import { createLogger } from "../logger.ts";
import { createMcpHandler } from "./contosoHealthMcp.ts";

const logger = createLogger((line) => {
  process.stderr.write(`${line}\n`);
});

// The same as openRepository in src/server.ts.
async function openRepository(config: AppConfig): Promise<ClaimRepository> {
  if (config.sql === null) {
    return createMemoryRepository(await loadSeedData());
  }
  const { server, port, user } = config.sql;
  try {
    return createSqlRepository(await createMssqlClient(config.sql));
  } catch (error) {
    throw new Error(describeConnectionError(error, server, port, user));
  }
}

async function start(): Promise<void> {
  const config = loadConfig();
  const repository = await openRepository(config);
  const mcp = createMcpHandler(repository);
  logger.info("The Contoso Health MCP server is ready", { storage: config.storage });

  // Answer messages one at a time, in the order they arrive.
  let queue: Promise<void> = Promise.resolve();
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  lines.on("line", (line) => {
    if (line.trim() === "") return;
    queue = queue
      .then(async () => {
        const response = await mcp.handleLine(line);
        if (response !== undefined) process.stdout.write(`${JSON.stringify(response)}\n`);
      })
      .catch((error: unknown) => {
        logger.error("Could not answer a message", { error: error instanceof Error ? error.message : String(error) });
      });
  });

  // When the client closes stdin, finish the last answers and close the storage.
  lines.on("close", () => {
    void queue.then(() => repository.close()).catch(() => undefined);
  });
}

start().catch((error: unknown) => {
  logger.error("The Contoso Health MCP server could not start", { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
});
