import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { describe, test } from "node:test";
import { createMemoryRepository } from "../src/data/memoryRepository.ts";
import { createMcpHandler } from "../src/mcp/contosoHealthMcp.ts";
import type { JsonRpcResponse, ToolResult } from "../src/mcp/contosoHealthMcp.ts";
import { loadTestSeed, repoRoot } from "./helpers.ts";

const mcp = createMcpHandler(createMemoryRepository(loadTestSeed()));

async function callTool(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const response = await mcp.handleMessage({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });
  return response?.result as unknown as ToolResult;
}

function textOf(result: ToolResult): string {
  return result.content[0]?.text ?? "";
}

describe("Contoso Health MCP server", () => {
  test("agrees a protocol version and says that it offers tools", async () => {
    const response = await mcp.handleMessage({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } },
    });
    assert.equal(response?.result?.protocolVersion, "2025-06-18");
    assert.deepEqual(response?.result?.capabilities, { tools: { listChanged: false } });
  });

  test("lists four tools, and every one only reads data", async () => {
    const response = await mcp.handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const { tools } = response?.result as unknown as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["claim_status_rules", "find_claims", "get_claim", "list_plans"],
    );
    assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  });

  test("finds a member's claims without any personal data", async () => {
    const text = textOf(await callTool("find_claims", { memberRef: "CH-100004" }));
    assert.equal(JSON.parse(text).total, 9);
    assert.doesNotMatch(text, /Taylor Example|@|fullName|email|dateOfBirth|notes/i);
  });

  test("explains a status, including when it is final", async () => {
    const { statuses } = JSON.parse(textOf(await callTool("claim_status_rules", { status: "Paid" })));
    assert.deepEqual(statuses, [{ status: "Paid", label: "Paid", canMoveTo: [], isFinal: true, isDecision: false }]);
  });

  test("gives a plain-English error for a claim reference in the wrong format", async () => {
    const result = await callTool("get_claim", { claimRef: "12345" });
    assert.equal(result.isError, true);
    assert.match(textOf(result), /CLM-001001/);
  });

  test("answers an unknown method or tool with a JSON-RPC error", async () => {
    const unknownMethod = await mcp.handleMessage({ jsonrpc: "2.0", id: 3, method: "resources/list" });
    assert.equal(unknownMethod?.error?.code, -32601);
    const unknownTool = await mcp.handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "delete_claim" } });
    assert.equal(unknownTool?.error?.code, -32602);
  });

  test("talks MCP over stdin and stdout, one message per line", async () => {
    const child = spawn(process.execPath, [resolve(repoRoot, "src", "mcp", "server.ts")], {
      env: { ...process.env, DB_MODE: "memory" },
    });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
    });
    const closed = new Promise((done) => child.on("close", done));
    child.stdin.end(
      [
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } } },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_plans", arguments: {} } },
      ]
        .map((message) => JSON.stringify(message))
        .join("\n") + "\n",
    );
    await closed;
    const responses = output.trim().split("\n").map((line) => JSON.parse(line) as JsonRpcResponse);
    assert.deepEqual(
      responses.map((response) => response.id),
      [1, 2],
    );
    assert.equal(responses[0]?.result?.protocolVersion, "2025-11-25");
  });
});
