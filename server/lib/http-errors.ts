// The same file express itself uses, so this also holds in the bundled build.
// @ts-ignore -- express ships no types for it
import Layer from "express/lib/router/layer.js";
import type { NextFunction, Request, Response } from "express";

/**
 * Express 4 ignores a rejected promise from a handler, so a request that failed outside
 * its try block never got an answer and hung until the browser gave up. Rejections now
 * reach the error handler.
 */
export function forwardAsyncErrors(): void {
  if (Layer.prototype.forwardsAsyncErrors) return;
  Layer.prototype.forwardsAsyncErrors = true;
  Layer.prototype.handle_request = function handleRequest(req: Request, res: Response, next: NextFunction) {
    if (this.handle.length > 3) return next();
    try {
      const result = this.handle(req, res, next);
      if (result && typeof result.catch === "function") {
        result.catch((err: unknown) => {
          if (res.headersSent) console.error("[HTTP] Error after the response was sent:", err);
          else next(err ?? new Error("Request failed"));
        });
      }
    } catch (err) {
      next(err);
    }
  };
}

type Rule = [pattern: RegExp, status: number, message?: string];

// What a person sent, or something they can put right. Not a fault in the server.
const CLIENT_FAULTS: Rule[] = [
  [/^Insufficient (?:\w+ )?stock\b/i, 409],
  [/duplicate key value violates unique constraint/i, 409, "That record already exists."],
  [/violates foreign key constraint/i, 400, "A linked record was not found, or this record is still in use."],
  [/null value in column "([^"]+)"/i, 400, "A required field is missing: $1."],
  [/invalid input syntax for type|invalid input value for enum|date\/time field value out of range/i, 400, "One of the values is not in the right format."],
  [/numeric field overflow|out of range for type|value too long for type/i, 400, "One of the values is too large."],
  [/does not belong to this company$/i, 404],
  [/^No values to set$/i, 400, "There is nothing to update."],
  [/^Invalid time value$/i, 400, "One of the dates is not valid."],
];

/** Zod errors reach a handler's catch block as a JSON list of issues. */
function firstIssue(message: string): string | null {
  if (!/^\s*\[\s*\{/.test(message)) return null;
  try {
    const [issue] = JSON.parse(message);
    if (!issue?.message || !issue?.code) return null;
    const field = Array.isArray(issue.path) && issue.path.length ? `${issue.path.join(".")}: ` : "";
    return field + issue.message;
  } catch {
    return null;
  }
}

/** The answer a 500 should have been when the fault was in the request. Null when it was ours. */
export function clientFault(message: unknown): { status: number; message: string } | null {
  if (typeof message !== "string") return null;
  const issue = firstIssue(message);
  if (issue) return { status: 400, message: issue };
  for (const [pattern, status, replacement] of CLIENT_FAULTS) {
    const match = pattern.exec(message);
    if (match) return { status, message: replacement ? replacement.replace("$1", match[1] ?? "") : message };
  }
  return null;
}

/**
 * Many handlers answer every failure with a 500 and the raw error. Till devices and
 * monitoring read that as "the server is down", and database wording reached the screen.
 */
export function explainClientFaults(_req: Request, res: Response, next: NextFunction): void {
  const send = res.json.bind(res);
  res.json = ((body: any) => {
    if (res.statusCode === 500 && body && typeof body === "object") {
      const key = typeof body.message === "string" ? "message" : "error";
      const fault = clientFault(body[key]) ?? clientFault(body.detail);
      if (fault) {
        res.status(fault.status);
        const { error: _raw, detail: _detail, constraint: _constraint, ...rest } = body;
        return send({ ...rest, [key]: fault.message });
      }
    }
    return send(body);
  }) as typeof res.json;
  next();
}
