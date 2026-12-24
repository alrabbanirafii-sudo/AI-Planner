import { NextResponse } from "next/server";
import { getOrCreateSettings } from "@/db";
import {
  LlmError,
  resolveExecutionDecision,
  type LlmConfig,
} from "@/lib/llm";

export interface ProgressEvent {
  step: number;
  total: number;
  label: string;
  detail?: string;
}

export type ProgressReporter = (event: ProgressEvent) => void;

export class ApiActionError extends Error {
  status: number;
  code: string;
  userMessage?: string;

  constructor(code: string, status = 400, userMessage?: string) {
    super(userMessage || code);
    this.name = "ApiActionError";
    this.status = status;
    this.code = code;
    this.userMessage = userMessage;
  }
}

export function resolveReadyExecution(overrideUseSimulation?: boolean): {
  config: LlmConfig;
  useSimulation: boolean;
  preferredAgent: string;
} {
  const settingsRow = getOrCreateSettings();
  const { config, useSimulation, missingCredentials } =
    resolveExecutionDecision(settingsRow, overrideUseSimulation);

  if (missingCredentials) {
    throw new ApiActionError(
      "API_KEY_REQUIRED",
      400,
      "Mode AI Live aktif tetapi API key belum diisi. Masukkan API key di Settings atau ubah mode ke Otomatis / Mode Template."
    );
  }

  return {
    config,
    useSimulation,
    preferredAgent: settingsRow.preferredAgent || "Antigravity",
  };
}

export function createThrottledProgress(
  report: ProgressReporter,
  intervalMs = 380
): ProgressReporter {
  let lastAt = 0;
  return (event: ProgressEvent) => {
    const now = Date.now();
    if (now - lastAt < intervalMs && event.step < event.total) {
      return;
    }
    lastAt = now;
    report(event);
  };
}

function serializeRouteError(err: unknown): {
  status: number;
  body: { error: string; message?: string };
} {
  if (err instanceof ApiActionError) {
    return {
      status: err.status,
      body: err.userMessage
        ? { error: err.code, message: err.userMessage }
        : { error: err.code },
    };
  }
  if (err instanceof LlmError) {
    return {
      status: err.status,
      body: { error: err.message },
    };
  }
  const msg = err instanceof Error ? err.message : "Terjadi kesalahan server.";
  return {
    status: 500,
    body: { error: msg },
  };
}

/**
 * Serves live SSE progress events when the client asks for text/event-stream,
 * while remaining backward-compatible with plain JSON callers.
 */
export async function createSseOrJsonResponse<T>(
  request: Request,
  handler: (report: ProgressReporter, signal: AbortSignal) => Promise<T>
): Promise<Response> {
  const accept = request.headers.get("accept") || "";
  const url = new URL(request.url);
  const wantsStream =
    accept.includes("text/event-stream") ||
    url.searchParams.get("stream") === "1";

  if (!wantsStream) {
    try {
      const payload = await handler(() => {}, request.signal);
      return NextResponse.json(payload);
    } catch (err) {
      const { status, body } = serializeRouteError(err);
      return NextResponse.json(body, { status });
    }
  }

  const encoder = new TextEncoder();
  const abortController = new AbortController();
  let closed = request.signal.aborted;
  if (request.signal.aborted) {
    abortController.abort();
  }
  const onAbort = () => {
    closed = true;
    abortController.abort();
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      request.signal.addEventListener("abort", onAbort, { once: true });

      const sendEvent = (data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
          abortController.abort();
        }
      };

      const report: ProgressReporter = (ev) => {
        sendEvent({ type: "progress", ...ev });
      };

      try {
        const payload = await handler(report, abortController.signal);
        sendEvent({ type: "done", payload });
      } catch (err) {
        const { status, body } = serializeRouteError(err);
        sendEvent({
          type: "error",
          status,
          error: body.error,
          message: body.message,
        });
      } finally {
        request.signal.removeEventListener("abort", onAbort);
        if (!closed) {
          try {
            controller.close();
          } catch {
            // Stream already closed by client abort
          }
        }
      }
    },
    cancel() {
      closed = true;
      request.signal.removeEventListener("abort", onAbort);
      abortController.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
