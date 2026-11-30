// Creates a .env file with settings for SQL Server in Docker and new random passwords.
// Run it with: npm run setup:env
import { randomInt } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isMain } from "./lib/is-main.ts";

export const envFilePath = resolve(import.meta.dirname, "..", ".env");

// Letters and digits that are easy to tell apart, plus symbols that are safe in .env files, Docker and shells.
const upperCase = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const lowerCase = "abcdefghijkmnopqrstuvwxyz";
const digits = "23456789";
const symbols = "!-_";

function randomCharacter(characters: string): string {
  return characters.charAt(randomInt(characters.length));
}

/** A strong random password with upper case and lower case letters, digits and the symbols ! - _. */
export function createPassword(length = 24): string {
  if (length < 20) {
    throw new Error("Passwords must be at least 20 characters long.");
  }
  const all = upperCase + lowerCase + digits + symbols;
  const characters = [
    randomCharacter(upperCase),
    randomCharacter(digits),
    randomCharacter(symbols),
    ...Array.from({ length: length - 4 }, () => randomCharacter(all)),
  ];
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1);
    [characters[index], characters[other]] = [characters[other] as string, characters[index] as string];
  }
  // Start with a letter, so that no tool mistakes the password for an option such as -x.
  return randomCharacter(lowerCase) + characters.join("");
}

export function createEnvFileContent(newPassword: () => string = createPassword): string {
  return [
    "# Contoso Health settings for this computer. Created by npm run setup:env.",
    "# Keep this file private. It is listed in .gitignore, so git does not commit it.",
    "PORT=3000",
    "DB_MODE=sql",
    "SQL_SERVER=localhost",
    "SQL_PORT=1433",
    "SQL_DATABASE=ContosoHealth",
    "SQL_TRUST_SERVER_CERTIFICATE=true",
    "",
    "# The SQL Server system administrator (sa) in Docker. npm run db:setup uses it to create the database.",
    `MSSQL_SA_PASSWORD=${newPassword()}`,
    "",
    "# The login the app uses.",
    "APP_DB_USER=contoso_app",
    `APP_DB_PASSWORD=${newPassword()}`,
    "",
    "# Your login for SQL Server Management Studio.",
    "DEMO_DBA_USER=contoso_demo_dba",
    `DEMO_DBA_PASSWORD=${newPassword()}`,
    "",
  ].join("\n");
}

function main(): void {
  if (existsSync(envFilePath)) {
    console.log("There is already a .env file, so nothing was changed.");
    console.log("To start again with new passwords, delete .env and the SQL Server container (docker compose down -v), then run npm run setup:env.");
    return;
  }
  writeFileSync(envFilePath, createEnvFileContent(), { mode: 0o600, flag: "wx" });
  console.log("Created .env with new random passwords.");
  console.log("Your SQL Server Management Studio login is contoso_demo_dba. Its password is DEMO_DBA_PASSWORD in .env.");
  console.log("Next: docker compose up -d, then npm run db:setup");
}

if (isMain(import.meta.filename)) {
  main();
}
