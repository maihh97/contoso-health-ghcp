// The tools and message handling for the Contoso Health MCP server. They are kept apart from
// stdin and stdout (see server.ts) so they are easy to test.
// Every tool only reads data. Results never include names, email addresses, dates of birth or
// claim notes (house rules 1 and 2): the fields to return are listed one by one, so a new
// personal field on a claim can never leak by accident.
import type { ClaimFilter, ClaimRepository } from "../data/repository.ts";
import { allowedTransitions, claimStatuses, isClaimRef, isClaimStatus, isDecision, isMemberRef, statusLabel } from "../domain/claimRules.ts";
import { formatPence } from "../domain/money.ts";
import type { Claim, ClaimStatus } from "../domain/types.ts";

export const serverInfo = { name: "contoso-health", title: "Contoso Health claims", version: "1.0.0" };

/** MCP protocol versions this server understands, newest first. */
export const supportedProtocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export type JsonRpcId = string | number | null;

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
};

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

type Arguments = Record<string, unknown>;

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const toolDefinitions = [
  {
    name: "claim_status_rules",
    title: "Claim status rules",
    description:
      "Explains the Contoso Health claim statuses: the label members see, the statuses a claim can move to next, and which statuses are final or are decisions. Give a status to see just that one.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: [...claimStatuses], description: "Optional. One status, for example InReview." },
      },
      additionalProperties: false,
    },
    annotations: { title: "Claim status rules", ...readOnly },
  },
  {
    name: "find_claims",
    title: "Find claims",
    description:
      "Lists Contoso Health claims for a member, a status or both, newest first, with amounts in pounds. Never includes names, email addresses, dates of birth or claim notes.",
    inputSchema: {
      type: "object",
      properties: {
        memberRef: { type: "string", pattern: "^CH-\\d{6}$", description: "Optional. A member reference, for example CH-100004." },
        status: { type: "string", enum: [...claimStatuses], description: "Optional. Only claims with this status." },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20, description: "Optional. The most claims to return. The default is 20." },
      },
      additionalProperties: false,
    },
    annotations: { title: "Find claims", ...readOnly },
  },
  {
    name: "get_claim",
    title: "Get a claim",
    description:
      "Returns one Contoso Health claim and its status history, by claim reference. Never includes names, email addresses, dates of birth or claim notes.",
    inputSchema: {
      type: "object",
      properties: {
        claimRef: { type: "string", pattern: "^CLM-\\d{6}$", description: "A claim reference, for example CLM-001001." },
      },
      required: ["claimRef"],
      additionalProperties: false,
    },
    annotations: { title: "Get a claim", ...readOnly },
  },
  {
    name: "list_plans",
    title: "List plans",
    description: "Lists the Contoso Health plans, the most each one pays per claim (in pounds) and the treatments each one does not cover.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { title: "List plans", ...readOnly },
  },
];

function success(data: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function failure(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function claimView(claim: Claim) {
  return {
    claimRef: claim.claimRef,
    memberRef: claim.memberRef,
    status: claim.status,
    statusLabel: statusLabel[claim.status],
    treatmentType: claim.treatmentType,
    provider: claim.providerName,
    amount: formatPence(claim.amountPence),
    submittedOn: claim.submittedOn,
    lastUpdatedOn: claim.lastUpdatedOn,
    decisionOn: claim.decisionOn,
  };
}

function statusRule(status: ClaimStatus) {
  const next = allowedTransitions[status];
  return { status, label: statusLabel[status], canMoveTo: [...next], isFinal: next.length === 0, isDecision: isDecision(status) };
}

/** Runs one tool. Returns undefined when there is no tool with that name. */
export async function callTool(repository: ClaimRepository, name: string, args: Arguments): Promise<ToolResult | undefined> {
  const statusHelp = `status must be one of: ${claimStatuses.join(", ")}.`;
  switch (name) {
    case "claim_status_rules": {
      const status = args.status;
      if (status !== undefined && !isClaimStatus(status)) return failure(statusHelp);
      const statuses: readonly ClaimStatus[] = status === undefined ? claimStatuses : [status];
      return success({ statuses: statuses.map(statusRule) });
    }
    case "find_claims": {
      const { memberRef, status, limit = 20 } = args;
      if (memberRef !== undefined && (typeof memberRef !== "string" || !isMemberRef(memberRef))) {
        return failure("memberRef must look like CH-100004.");
      }
      if (status !== undefined && !isClaimStatus(status)) return failure(statusHelp);
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        return failure("limit must be a whole number from 1 to 50.");
      }
      const filter: ClaimFilter = {};
      if (memberRef !== undefined) filter.memberRef = memberRef;
      if (status !== undefined) filter.status = status;
      const claims = [...(await repository.listClaims(filter))].sort((a, b) => b.submittedOn.localeCompare(a.submittedOn));
      return success({ total: claims.length, shown: Math.min(limit, claims.length), claims: claims.slice(0, limit).map(claimView) });
    }
    case "get_claim": {
      const { claimRef } = args;
      if (typeof claimRef !== "string" || !isClaimRef(claimRef)) return failure("claimRef must look like CLM-001001.");
      const claim = await repository.getClaim(claimRef);
      if (claim === null) return failure(`There is no claim ${claimRef}.`);
      const events = await repository.listClaimEvents(claimRef);
      const history = events.map((event) => ({ status: event.status, statusLabel: statusLabel[event.status], on: event.occurredOn }));
      return success({ claim: claimView(claim), history });
    }
    case "list_plans": {
      const plans = await repository.listPlans();
      return success({
        plans: plans.map((plan) => ({
          code: plan.code,
          name: plan.name,
          perClaimLimit: formatPence(plan.perClaimLimitPence),
          notCovered: plan.excludedTreatments,
        })),
      });
    }
    default:
      return undefined;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJsonRpcId(value: unknown): value is JsonRpcId {
  return typeof value === "string" || typeof value === "number" || value === null;
}

export interface McpHandler {
  /** Answers one JSON-RPC message. Returns undefined for notifications, which get no answer. */
  handleMessage(message: unknown): Promise<JsonRpcResponse | undefined>;
  /** Answers one line of JSON from stdin: a single message or a batch. */
  handleLine(line: string): Promise<JsonRpcResponse | JsonRpcResponse[] | undefined>;
}

export function createMcpHandler(repository: ClaimRepository): McpHandler {
  function initializeResult(params: Arguments) {
    const requested = params.protocolVersion;
    const protocolVersion =
      typeof requested === "string" && supportedProtocolVersions.includes(requested) ? requested : supportedProtocolVersions[0];
    return {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo,
      instructions:
        "Read-only tools for Contoso Health claims, plans and claim rules. Results never include names, email addresses, dates of birth or claim notes.",
    };
  }

  async function run(method: string, params: Arguments): Promise<Pick<JsonRpcResponse, "result" | "error">> {
    switch (method) {
      case "initialize":
        return { result: initializeResult(params) };
      case "ping":
        return { result: {} };
      case "tools/list":
        return { result: { tools: toolDefinitions } };
      case "tools/call": {
        const name = typeof params.name === "string" ? params.name : "";
        const args = isObject(params.arguments) ? params.arguments : {};
        try {
          const result = await callTool(repository, name, args);
          return result === undefined ? { error: { code: -32602, message: `Unknown tool: ${name}` } } : { result };
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          return { result: failure(`Contoso Health could not read the data: ${reason}`) };
        }
      }
      default:
        return { error: { code: -32601, message: `Method not found: ${method}` } };
    }
  }

  async function handleMessage(message: unknown): Promise<JsonRpcResponse | undefined> {
    if (isObject(message) && message.method === undefined && ("result" in message || "error" in message)) {
      return undefined; // A reply to a request. This server never sends requests, so there is nothing to do.
    }
    if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } };
    }
    const isNotification = !("id" in message);
    const id = isJsonRpcId(message.id) ? message.id : null;
    const outcome = await run(message.method, isObject(message.params) ? message.params : {});
    return isNotification ? undefined : { jsonrpc: "2.0", id, ...outcome };
  }

  async function handleLine(line: string): Promise<JsonRpcResponse | JsonRpcResponse[] | undefined> {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: send each message as one line of JSON." } };
    }
    if (Array.isArray(message)) {
      const answers = await Promise.all(message.map(handleMessage));
      const responses = answers.filter((answer): answer is JsonRpcResponse => answer !== undefined);
      return responses.length > 0 ? responses : undefined;
    }
    return handleMessage(message);
  }

  return { handleMessage, handleLine };
}
