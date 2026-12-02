/** RFC 9457 problem documents with the platform's `BK_P_*` codes (PLATFORM.md §8). */
import { PlatformErrorCode } from "@brandkit/platform-contract";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

type Code = (typeof PlatformErrorCode)[keyof typeof PlatformErrorCode];

export interface ProblemIssue {
  path: string;
  code: string;
  message: string;
}

const STATUS: Record<Code, ContentfulStatusCode> = {
  [PlatformErrorCode.Unauthenticated]: 401,
  [PlatformErrorCode.Forbidden]: 403,
  [PlatformErrorCode.NotFound]: 404,
  [PlatformErrorCode.CustomerNotFound]: 404,
  [PlatformErrorCode.CustomerNotActive]: 409,
  [PlatformErrorCode.Conflict]: 409,
  [PlatformErrorCode.Validation]: 422,
  [PlatformErrorCode.PreconditionFailed]: 412,
  [PlatformErrorCode.RateLimited]: 429,
  [PlatformErrorCode.Internal]: 500,
};

const TITLE: Record<number, string> = {
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  412: "Precondition Failed",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

/** Thrown by handlers; `app.onError` turns it into a problem response. */
export class ProblemError extends Error {
  readonly status: ContentfulStatusCode;

  constructor(
    readonly code: Code,
    readonly detail: string,
    readonly options: { issues?: ProblemIssue[]; headers?: Record<string, string> } = {},
  ) {
    super(detail);
    this.name = "ProblemError";
    this.status = STATUS[code];
  }
}

export function problemResponse(
  c: Context,
  code: Code,
  detail: string,
  options: {
    status?: ContentfulStatusCode;
    issues?: ProblemIssue[];
    headers?: Record<string, string>;
  } = {},
) {
  const status = options.status ?? STATUS[code];
  return c.json(
    {
      type: "about:blank",
      title: TITLE[status] ?? "Error",
      status,
      code,
      detail,
      ...(options.issues === undefined ? {} : { issues: options.issues }),
    },
    status,
    { ...options.headers, "content-type": "application/problem+json" },
  );
}

export const notFound = (what: string) =>
  new ProblemError(PlatformErrorCode.NotFound, `${what} not found.`);

export const conflict = (detail: string) => new ProblemError(PlatformErrorCode.Conflict, detail);

export const validationError = (issues: ProblemIssue[]) =>
  new ProblemError(PlatformErrorCode.Validation, "The request is invalid.", { issues });

/** One validation issue at a dotted body path. */
export const invalid = (
  path: string,
  message: string,
  code: string = PlatformErrorCode.Validation,
) => validationError([{ path, code, message }]);
