import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createLogger } from "../src/logger.ts";

describe("createLogger", () => {
  test("writes one JSON line per message with the time, level, message and fields", () => {
    const lines: string[] = [];
    const logger = createLogger((line) => lines.push(line));

    logger.info("claim status changed", { claimRef: "CLM-001001", from: "Submitted", to: "InReview" });
    logger.warn("slow request");
    logger.error("request failed", { requestId: "abc" });

    assert.equal(lines.length, 3);
    const [info, warn, error] = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(info?.level, "info");
    assert.equal(info?.msg, "claim status changed");
    assert.equal(info?.claimRef, "CLM-001001");
    assert.ok(!Number.isNaN(Date.parse(String(info?.time))));
    assert.equal(warn?.level, "warn");
    assert.equal(error?.level, "error");
    assert.equal(error?.requestId, "abc");
    assert.ok(lines.every((line) => !line.includes("\n")));
  });
});
