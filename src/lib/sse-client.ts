export interface ClientProgressState {
  step: number;
  total: number;
  label: string;
  detail?: string;
}

export class ClientApiError extends Error {
  status: number;
  code: string;
  userMessage?: string;

  constructor(code: string, status = 500, userMessage?: string) {
    super(userMessage || code);
    this.name = "ClientApiError";
    this.status = status;
    this.code = code;
    this.userMessage = userMessage;
  }
}

export async function postWithProgress<T>(
  url: string,
  body: unknown,
  onProgress?: (state: ClientProgressState) => void
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream, application/json",
    },
    body: JSON.stringify(body),
  });

  const contentType = res.headers.get("content-type") || "";

  if (!contentType.includes("text/event-stream") || !res.body) {
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new ClientApiError(
        data.error || "Permintaan gagal.",
        res.status,
        data.message
      );
    }
    return data as T;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalPayload: T | undefined;
  let streamError: ClientApiError | null = null;

  const handleBlock = (block: string) => {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) return;

    const raw = dataLines.join("\n");
    let parsed: {
      type?: string;
      step?: number;
      total?: number;
      label?: string;
      detail?: string;
      payload?: T;
      status?: number;
      error?: string;
      message?: string;
    };
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (parsed.type === "progress" && onProgress) {
      onProgress({
        step: parsed.step ?? 1,
        total: parsed.total ?? 1,
        label: parsed.label || "Memproses...",
        detail: parsed.detail,
      });
    } else if (parsed.type === "done") {
      finalPayload = parsed.payload;
    } else if (parsed.type === "error") {
      streamError = new ClientApiError(
        parsed.error || "Gagal memproses permintaan.",
        parsed.status ?? 500,
        parsed.message
      );
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";
    for (const block of blocks) {
      handleBlock(block);
    }
  }

  if (buffer.trim()) {
    handleBlock(buffer);
  }

  if (streamError) {
    throw streamError;
  }

  if (finalPayload === undefined) {
    throw new ClientApiError(
      "Koneksi stream terputus sebelum selesai. Silakan coba lagi.",
      502
    );
  }

  return finalPayload;
}
