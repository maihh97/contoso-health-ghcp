import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, resolve, sep } from "node:path";
import type { StorageMode } from "./config.ts";
import type { ClaimRepository } from "./data/repository.ts";
import {
  claimStatuses,
  checkTreatmentCover,
  isClaimRef,
  isClaimStatus,
  isMemberRef,
  isTreatmentType,
  maxNotesLength,
  statusLabel,
  validateNewClaim,
} from "./domain/claimRules.ts";
import type { NewClaimInput } from "./domain/claimRules.ts";
import type { Claim, ClaimEvent, Member, Plan } from "./domain/types.ts";
import type { Logger } from "./logger.ts";

export interface AppOptions {
  repository: ClaimRepository;
  logger: Logger;
  storage: StorageMode;
  /** Folder with the web pages. Defaults to public/ next to src/. */
  publicDir?: string;
}

export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  params: string[];
}

interface Route {
  method: "GET" | "POST" | "PATCH";
  pattern: RegExp;
  handle: (context: RouteContext) => Promise<void>;
}

type JsonObject = Record<string, unknown>;

/** An error the person calling the API can fix, with a status code and a plain-English message. */
class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const defaultPublicDir = resolve(import.meta.dirname, "..", "public");

const maxBodyBytes = 10 * 1024;

const securityHeaders: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

const genericErrorMessage = "Sorry, something went wrong on our side. Please try again later.";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(json),
    "Cache-Control": "no-store",
  });
  res.end(json);
}

function sendNotFound(res: ServerResponse): void {
  sendJson(res, 404, { error: "Not found." });
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readJsonBody(req: IncomingMessage): Promise<JsonObject> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "Send the request body as JSON.");
  }
  if (Number(req.headers["content-length"] ?? 0) > maxBodyBytes) {
    throw new HttpError(413, "The request body is too large.");
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) {
      throw new HttpError(413, "The request body is too large.");
    }
    chunks.push(buffer);
  }

  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") {
    return {};
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
  if (!isJsonObject(body)) {
    throw new HttpError(400, "The request body must be a JSON object.");
  }
  return body;
}

function readText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readWholeNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d{1,9}$/.test(value.trim()) && Number(value) > 0) {
    return Number(value);
  }
  return null;
}

function readNewClaimInput(body: JsonObject): NewClaimInput {
  return {
    treatmentType: readText(body.treatmentType),
    providerId: readWholeNumber(body.providerId),
    amount: typeof body.amount === "number" ? String(body.amount) : readText(body.amount),
    notes: readText(body.notes),
  };
}

function toClaimView(claim: Claim) {
  return {
    claimRef: claim.claimRef,
    memberRef: claim.memberRef,
    treatmentType: claim.treatmentType,
    providerId: claim.providerId,
    providerName: claim.providerName,
    amountPence: claim.amountPence,
    status: claim.status,
    statusLabel: statusLabel[claim.status],
    submittedOn: claim.submittedOn,
    lastUpdatedOn: claim.lastUpdatedOn,
    decisionOn: claim.decisionOn,
    notes: claim.notes,
  };
}

function toClaimListItem(claim: Claim) {
  return {
    claimRef: claim.claimRef,
    memberRef: claim.memberRef,
    treatmentType: claim.treatmentType,
    providerName: claim.providerName,
    amountPence: claim.amountPence,
    status: claim.status,
    statusLabel: statusLabel[claim.status],
    submittedOn: claim.submittedOn,
    lastUpdatedOn: claim.lastUpdatedOn,
  };
}

function toEventView(event: ClaimEvent) {
  return {
    status: event.status,
    statusLabel: statusLabel[event.status],
    occurredOn: event.occurredOn,
    note: event.note,
  };
}

function toMemberView(member: Member) {
  return {
    memberRef: member.memberRef,
    fullName: member.fullName,
    planCode: member.planCode,
    joinedOn: member.joinedOn,
  };
}

function decodePathPart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
}

function pathOf(rawUrl: string | undefined): string {
  try {
    return new URL(rawUrl ?? "/", "http://localhost").pathname;
  } catch {
    return "(unreadable path)";
  }
}

function isMissingFile(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  return code === "ENOENT" || code === "EISDIR" || code === "ENOTDIR";
}

/** Creates the request handler for the Contoso Health API and web pages. */
export function createApp({ repository, logger, storage, publicDir = defaultPublicDir }: AppOptions): RequestHandler {
  const webRoot = resolve(publicDir);

  async function requirePlan(member: Member): Promise<Plan> {
    const plan = await repository.getPlan(member.planCode);
    if (!plan) {
      throw new Error(`Plan ${member.planCode} is missing.`);
    }
    return plan;
  }

  async function getHealth({ res }: RouteContext): Promise<void> {
    sendJson(res, 200, { status: "ok", storage });
  }

  async function getPlans({ res }: RouteContext): Promise<void> {
    sendJson(res, 200, { plans: await repository.listPlans() });
  }

  async function getProviders({ res }: RouteContext): Promise<void> {
    sendJson(res, 200, { providers: await repository.listProviders() });
  }

  async function getMembers({ res }: RouteContext): Promise<void> {
    sendJson(res, 200, { members: await repository.listMembers() });
  }

  async function getMember({ res, params }: RouteContext): Promise<void> {
    const memberRef = params[0] ?? "";
    const member = isMemberRef(memberRef) ? await repository.getMember(memberRef) : null;
    if (!member) {
      sendJson(res, 404, { error: "We could not find that member." });
      return;
    }
    sendJson(res, 200, { member: toMemberView(member) });
  }

  async function getClaims({ res, url }: RouteContext): Promise<void> {
    const memberRef = url.searchParams.get("memberRef")?.trim() || undefined;
    const status = url.searchParams.get("status")?.trim() || undefined;

    if (status !== undefined && !isClaimStatus(status)) {
      sendJson(res, 400, { error: `Status must be one of: ${claimStatuses.join(", ")}.` });
      return;
    }
    if (memberRef !== undefined && !isMemberRef(memberRef)) {
      sendJson(res, 200, { claims: [] });
      return;
    }

    const claims = await repository.listClaims({ memberRef, status });
    sendJson(res, 200, { claims: claims.map(toClaimListItem) });
  }

  async function getClaim({ res, params }: RouteContext): Promise<void> {
    const claimRef = params[0] ?? "";
    const claim = isClaimRef(claimRef) ? await repository.getClaim(claimRef) : null;
    if (!claim) {
      sendJson(res, 404, { error: "We could not find that claim." });
      return;
    }
    const events = await repository.listClaimEvents(claimRef);
    sendJson(res, 200, { claim: toClaimView(claim), events: events.map(toEventView) });
  }

  async function submitClaim({ req, res }: RouteContext): Promise<void> {
    const body = await readJsonBody(req);
    const memberRef = readText(body.memberRef).trim();
    const member = isMemberRef(memberRef) ? await repository.getMember(memberRef) : null;
    if (!member) {
      sendJson(res, 404, { error: "We could not find that member." });
      return;
    }

    const plan = await requirePlan(member);
    const input = readNewClaimInput(body);
    const provider = input.providerId === null ? null : await repository.getProvider(input.providerId);
    const result = validateNewClaim({ ...input, providerId: provider ? provider.id : null }, member, plan);
    const errors = result.ok ? [] : [...result.errors];
    if (provider && isTreatmentType(input.treatmentType) && provider.treatmentType !== input.treatmentType) {
      errors.push("That clinic does not offer this treatment. Choose another clinic.");
    }
    if (!result.ok || !provider || errors.length > 0) {
      sendJson(res, 400, { errors });
      return;
    }

    const notes = input.notes.trim();
    const claim = await repository.createClaim({
      memberRef: member.memberRef,
      providerId: provider.id,
      treatmentType: provider.treatmentType,
      amountPence: result.amountPence,
      notes: notes === "" ? null : notes,
    });
    sendJson(res, 201, { claim: toClaimView(claim) });
  }

  async function checkCover({ req, res }: RouteContext): Promise<void> {
    const body = await readJsonBody(req);
    const memberRef = readText(body.memberRef).trim();
    const member = isMemberRef(memberRef) ? await repository.getMember(memberRef) : null;
    if (!member) {
      sendJson(res, 404, { error: "We could not find that member." });
      return;
    }

    const plan = await requirePlan(member);
    const amount = typeof body.amount === "number" ? String(body.amount) : readText(body.amount);
    const result = checkTreatmentCover(
      { treatmentType: readText(body.treatmentType), amount },
      member,
      plan,
    );
    sendJson(res, 200, {
      plan: {
        name: plan.name,
        perClaimLimitPence: plan.perClaimLimitPence,
        excludedTreatments: plan.excludedTreatments,
      },
      result,
    });
  }

  async function changeClaimStatus({ req, res, params }: RouteContext): Promise<void> {
    const claimRef = params[0] ?? "";
    const body = await readJsonBody(req);
    const to = body.status;
    if (!isClaimStatus(to)) {
      sendJson(res, 400, { error: `Status must be one of: ${claimStatuses.join(", ")}.` });
      return;
    }
    const note = readText(body.note).trim();
    if (note.length > maxNotesLength) {
      sendJson(res, 400, { error: `Notes must be ${maxNotesLength} characters or fewer.` });
      return;
    }

    const result = isClaimRef(claimRef)
      ? await repository.updateStatus(claimRef, to, note === "" ? null : note)
      : ({ ok: false, reason: "not-found" } as const);
    if (!result.ok) {
      if (result.reason === "not-found") {
        sendJson(res, 404, { error: "We could not find that claim." });
        return;
      }
      sendJson(res, 409, {
        error: `A claim that is "${statusLabel[result.from]}" cannot change to "${statusLabel[to]}".`,
      });
      return;
    }

    const from = result.from;
    logger.info("claim status changed", { claimRef, from, to });
    sendJson(res, 200, { claim: toClaimView(result.claim) });
  }

  const routes: Route[] = [
    { method: "GET", pattern: /^\/api\/health$/, handle: getHealth },
    { method: "GET", pattern: /^\/api\/plans$/, handle: getPlans },
    { method: "GET", pattern: /^\/api\/providers$/, handle: getProviders },
    { method: "GET", pattern: /^\/api\/members$/, handle: getMembers },
    { method: "GET", pattern: /^\/api\/members\/([^/]+)$/, handle: getMember },
    { method: "GET", pattern: /^\/api\/claims$/, handle: getClaims },
    { method: "POST", pattern: /^\/api\/claims$/, handle: submitClaim },
    { method: "POST", pattern: /^\/api\/cover-check$/, handle: checkCover },
    { method: "GET", pattern: /^\/api\/claims\/([^/]+)$/, handle: getClaim },
    { method: "PATCH", pattern: /^\/api\/claims\/([^/]+)\/status$/, handle: changeClaimStatus },
  ];

  async function serveStaticFile(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const pathname = decodePathPart(url.pathname);

    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const filePath = resolve(webRoot, relativePath);
    const contentType = contentTypes[extname(filePath).toLowerCase()];
    if (pathname.includes("\0") || !filePath.startsWith(webRoot + sep) || contentType === undefined) {
      sendNotFound(res);
      return;
    }

    let content: Buffer;
    try {
      content = await readFile(filePath);
    } catch (error) {
      if (isMissingFile(error)) {
        sendNotFound(res);
        return;
      }
      throw error;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": content.length,
      "Cache-Control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : content);
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
    } catch {
      sendJson(res, 400, { error: "The address of the request is not valid." });
      return;
    }
    const method = req.method ?? "GET";

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const matches = routes.filter((candidate) => candidate.pattern.test(url.pathname));
      const match = matches.find((candidate) => candidate.method === method);
      if (match) {
        const params = (match.pattern.exec(url.pathname) ?? []).slice(1).map(decodePathPart);
        await match.handle({ req, res, url, params });
        return;
      }
      if (matches.length > 0) {
        res.setHeader("Allow", [...new Set(matches.map((candidate) => candidate.method))].join(", "));
        sendJson(res, 405, { error: "Method not allowed." });
        return;
      }
      sendNotFound(res);
      return;
    }

    if (method === "GET" || method === "HEAD") {
      await serveStaticFile(req, res, url);
      return;
    }
    sendNotFound(res);
  }

  return (req, res) => {
    const requestId = randomUUID();
    for (const [name, value] of Object.entries(securityHeaders)) {
      res.setHeader(name, value);
    }
    res.setHeader("X-Request-Id", requestId);

    route(req, res).catch((error: unknown) => {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
        return;
      }
      logger.error("request failed", {
        requestId,
        path: pathOf(req.url),
        error: error instanceof Error ? error.message : String(error),
      });
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, 500, { error: genericErrorMessage, requestId });
    });
  };
}
