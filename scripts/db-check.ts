// Checks that the app can sign in to SQL Server and read claims.
// Run it with: npm run db:check
import { loadSqlSettings } from "../src/config.ts";
import { createMssqlClient, describeConnectionError } from "../src/data/mssqlClient.ts";
import type { SqlClient } from "../src/data/sqlClient.ts";

async function main(): Promise<void> {
  const settings = loadSqlSettings(process.env);
  let client: SqlClient;
  try {
    client = await createMssqlClient(settings);
  } catch (error) {
    throw new Error(describeConnectionError(error, settings.server, settings.port, settings.user));
  }

  try {
    const [count] = await client.query<{ ClaimCount: number }>("SELECT COUNT(*) AS ClaimCount FROM dbo.Claims;");
    const newest = await client.query<{ ClaimRef: string }>(
      "SELECT TOP (3) c.ClaimRef FROM dbo.Claims AS c ORDER BY c.SubmittedOn DESC, c.ClaimRef DESC;",
    );
    console.log(`Connected to ${settings.database} on ${settings.server}:${settings.port} as ${settings.user}.`);
    console.log(`Claims: ${count?.ClaimCount ?? 0}`);
    console.log(`Newest claims: ${newest.map((row) => row.ClaimRef).join(", ") || "none"}`);
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(`Database check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
