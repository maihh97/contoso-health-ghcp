import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatPence, parsePoundsToPence } from "../src/domain/money.ts";

describe("parsePoundsToPence", () => {
  test("reads whole pounds", () => {
    assert.equal(parsePoundsToPence("45"), 4500);
  });

  test("reads pounds and pence", () => {
    assert.equal(parsePoundsToPence("45.50"), 4550);
  });

  test("reads pounds with one decimal place", () => {
    assert.equal(parsePoundsToPence("45.5"), 4550);
  });
});

describe("formatPence", () => {
  test("shows pence as pounds with two decimal places", () => {
    assert.equal(formatPence(4550), "£45.50");
  });

  test("groups thousands with a comma", () => {
    assert.equal(formatPence(150000), "£1,500.00");
  });
});
