import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSeedData, seedFilePath } from "../src/data/seed.ts";
import type { SeedData, SeedFile } from "../src/data/seed.ts";
import type { Member, Plan } from "../src/domain/types.ts";

export const repoRoot = resolve(import.meta.dirname, "..");

/** A fixed "now" so that tests do not depend on the date they run. */
export const fixedNow = new Date("2026-11-12T09:30:00.000Z");

export function readSeedFileSync(): SeedFile {
  return JSON.parse(readFileSync(seedFilePath, "utf8")) as SeedFile;
}

export function loadTestSeed(now: Date = fixedNow): SeedData {
  return buildSeedData(readSeedFileSync(), now);
}

export function readRepoFile(...parts: string[]): string {
  return readFileSync(resolve(repoRoot, ...parts), "utf8").replace(/\r\n/g, "\n");
}

export const plusPlan: Plan = {
  code: "PLUS",
  name: "Plus",
  perClaimLimitPence: 150000,
  excludedTreatments: [],
};

export const testMember: Member = {
  memberRef: "CH-900001",
  fullName: "Test Example",
  email: "test.example@example.com",
  dateOfBirth: "1980-01-01",
  planCode: "PLUS",
  joinedOn: "2020-01-01",
};
