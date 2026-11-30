import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import type { AppConfig } from "./config.ts";
import { createMemoryRepository } from "./data/memoryRepository.ts";
import { createMssqlClient, describeConnectionError } from "./data/mssqlClient.ts";
import type { ClaimRepository } from "./data/repository.ts";
import { loadSeedData } from "./data/seed.ts";
import { createSqlRepository } from "./data/sqlRepository.ts";
import { createLogger } from "./logger.ts";

const logger = createLogger();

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
  const server = createServer(createApp({ repository, logger, storage: config.storage }));

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      logger.error(`Port ${config.port} is already in use. Stop the other app or set PORT to a different number.`);
    } else {
      logger.error("The web server stopped", { error: error.message });
    }
    process.exit(1);
  });

  server.listen(config.port, () => {
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : config.port;
    logger.info("Contoso Health is running", { url: `http://localhost:${port}`, port, storage: config.storage });
  });

  function stop(signal: string): void {
    logger.info("Contoso Health is stopping", { signal });
    server.close(() => {
      repository.close().finally(() => process.exit(0));
    });
    server.closeAllConnections();
    setTimeout(() => process.exit(0), 3000).unref();
  }

  process.once("SIGINT", () => stop("SIGINT"));
  process.once("SIGTERM", () => stop("SIGTERM"));
}

start().catch((error: unknown) => {
  logger.error("Contoso Health could not start", { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
});
