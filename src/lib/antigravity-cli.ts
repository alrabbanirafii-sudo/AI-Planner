import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export class AgyCliError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "AgyCliError";
    this.status = status;
  }
}

export interface AgyCliStatus {
  installed: boolean;
  disabled: boolean;
  version: string;
  binaryPath: string;
}

interface ResolvedBinary {
  binary: string;
  useCmdWrapper: boolean;
}

const SAFE_MODEL_REGEX = /^[A-Za-z0-9][A-Za-z0-9._:/ ()-]{0,119}$/;

export function validateAgyModelName(rawModel: string): string {
  const cleaned = rawModel.trim();
  if (!cleaned || !SAFE_MODEL_REGEX.test(cleaned)) {
    throw new AgyCliError("Nama model Antigravity CLI tidak valid.", 400);
  }
  return cleaned;
}

function resolveAgyBinary(): ResolvedBinary | null {
  if (process.env.ALLOW_LOCAL_ANTIGRAVITY_CLI === "false") {
    return null;
  }

  if (process.platform === "win32") {
    try {
      const out = execFileSync("where.exe", ["agy"], {
        encoding: "utf8",
        timeout: 2000,
        stdio: ["ignore", "pipe", "ignore"],
      });
      const lines = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const exeLine = lines.find((l) => /\.exe$/i.test(l));
      if (exeLine) {
        return { binary: exeLine, useCmdWrapper: false };
      }
      const cmdLine = lines.find((l) => /\.(cmd|bat)$/i.test(l));
      if (cmdLine) {
        return { binary: cmdLine, useCmdWrapper: true };
      }
      if (lines[0]) {
        return { binary: lines[0], useCmdWrapper: false };
      }
    } catch {
      // Fallback to common user install locations below
    }

    const candidates = [
      path.join(/*turbopackIgnore: true*/ os.homedir(), ".local", "bin", "agy.exe"),
      path.join(
        /*turbopackIgnore: true*/ process.env.LOCALAPPDATA || "",
        "Programs",
        "antigravity-cli",
        "agy.exe"
      ),
      path.join(
        /*turbopackIgnore: true*/ process.env.LOCALAPPDATA || "",
        "Antigravity",
        "bin",
        "agy.exe"
      ),
    ];

    for (const candidate of candidates) {
      if (candidate && fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
        return { binary: candidate, useCmdWrapper: false };
      }
    }
    return null;
  }

  try {
    const out = execFileSync("which", ["agy"], {
      encoding: "utf8",
      timeout: 2000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (out) {
      return { binary: out.split(/\r?\n/)[0].trim(), useCmdWrapper: false };
    }
  } catch {
    return null;
  }

  return null;
}

export function detectAgyCli(): AgyCliStatus {
  if (process.env.ALLOW_LOCAL_ANTIGRAVITY_CLI === "false") {
    return {
      installed: false,
      disabled: true,
      version: "",
      binaryPath: "",
    };
  }

  const resolved = resolveAgyBinary();
  if (!resolved) {
    return {
      installed: false,
      disabled: false,
      version: "",
      binaryPath: "",
    };
  }

  let version = "";
  try {
    const out = resolved.useCmdWrapper
      ? execFileSync("cmd.exe", ["/d", "/s", "/c", resolved.binary, "--version"], {
          encoding: "utf8",
          timeout: 3000,
          stdio: ["ignore", "pipe", "ignore"],
          windowsHide: true,
        })
      : execFileSync(resolved.binary, ["--version"], {
          encoding: "utf8",
          timeout: 3000,
          stdio: ["ignore", "pipe", "ignore"],
          windowsHide: true,
        });
    version =
      out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find(Boolean) || "";
  } catch {
    version = "";
  }

  return {
    installed: true,
    disabled: false,
    version,
    binaryPath: resolved.binary,
  };
}

export function parseAgyStreamOutput(stdout: string): {
  text: string;
  errorMessage?: string;
} {
  let finalResponse = "";
  const streamedParts: string[] = [];
  const plainLines: string[] = [];
  let errorMessage = "";

  const lines = stdout.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    let parsed: Record<string, unknown> | null = null;
    try {
      const candidate: unknown = JSON.parse(line);
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      plainLines.push(line);
      continue;
    }

    if (!parsed) {
      plainLines.push(line);
      continue;
    }

    if (typeof parsed.response === "string" && parsed.response.trim()) {
      finalResponse = parsed.response;
    } else if (parsed.structured_output !== undefined && parsed.structured_output !== null) {
      finalResponse =
        typeof parsed.structured_output === "string"
          ? parsed.structured_output
          : JSON.stringify(parsed.structured_output);
    } else if (typeof parsed.text === "string") {
      streamedParts.push(parsed.text);
    } else if (typeof parsed.delta === "string") {
      streamedParts.push(parsed.delta);
    } else if (typeof parsed.content === "string") {
      streamedParts.push(parsed.content);
    } else if (
      parsed.message &&
      typeof parsed.message === "object" &&
      !Array.isArray(parsed.message) &&
      typeof (parsed.message as Record<string, unknown>).content === "string"
    ) {
      streamedParts.push((parsed.message as Record<string, unknown>).content as string);
    }

    const errObj =
      parsed.error && typeof parsed.error === "object"
        ? (parsed.error as Record<string, unknown>)
        : null;
    if (
      parsed.status === "ERROR" ||
      typeof parsed.error === "string" ||
      typeof errObj?.message === "string"
    ) {
      errorMessage =
        (typeof errObj?.message === "string" && errObj.message) ||
        (typeof parsed.error === "string" && parsed.error) ||
        (typeof parsed.message === "string" && parsed.message) ||
        "Antigravity CLI mengembalikan error.";
    }
  }

  const text = (
    finalResponse ||
    streamedParts.join("") ||
    plainLines.join("\n")
  ).trim();

  return {
    text,
    errorMessage: errorMessage || undefined,
  };
}

function mapAgyFailure(
  rawDetail: string,
  safeModel: string
): AgyCliError {
  const lower = rawDetail.toLowerCase();

  if (
    lower.includes("not logged in") ||
    lower.includes("authenticate") ||
    lower.includes("unauthorized") ||
    lower.includes("sign in") ||
    lower.includes("login required")
  ) {
    return new AgyCliError(
      "Akun Antigravity CLI belum login. Jalankan 'agy' di terminal lalu login menggunakan Continue with Google.",
      401
    );
  }

  if (
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("429") ||
    lower.includes("resource_exhausted")
  ) {
    return new AgyCliError(
      "Kuota Antigravity CLI sedang penuh atau terkena rate limit. Coba pilih model lebih ringan (misal gemini-4-hydrogen-medium) atau tunggu reset kuota.",
      429
    );
  }

  if (
    lower.includes("unknown model") ||
    lower.includes("not found") ||
    lower.includes("invalid model") ||
    lower.includes("not available")
  ) {
    return new AgyCliError(
      `Model '${safeModel}' tidak tersedia di akun Antigravity CLI kamu. Jalankan 'agy models' di terminal untuk melihat daftar slug model yang aktif.`,
      400
    );
  }

  const trimmed = rawDetail.trim().slice(0, 320);
  return new AgyCliError(
    trimmed
      ? `Antigravity CLI gagal: ${trimmed}`
      : "Antigravity CLI gagal menghasilkan respon.",
    502
  );
}

export async function callAntigravityCli(params: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  timeoutMs?: number;
  onChunk?: (accumulatedText: string, charCount: number) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; truncated: boolean }> {
  if (process.env.ALLOW_LOCAL_ANTIGRAVITY_CLI === "false") {
    throw new AgyCliError(
      "Provider Antigravity CLI dinonaktifkan melalui ALLOW_LOCAL_ANTIGRAVITY_CLI=false.",
      403
    );
  }

  const resolved = resolveAgyBinary();
  if (!resolved) {
    throw new AgyCliError(
      "Antigravity CLI (agy) belum terinstall di komputer ini. Buka Settings untuk menyalin perintah instalasi PowerShell lalu login dengan akun Google AI Pro kamu.",
      400
    );
  }

  const safeModel = validateAgyModelName(params.model);
  const sandboxDir = path.join(/*turbopackIgnore: true*/ os.tmpdir(), "ai-planner-agy-sandbox");
  fs.mkdirSync(/*turbopackIgnore: true*/ sandboxDir, { recursive: true });

  const constraints = [
    "Respond directly with the requested content only.",
    "Do NOT run shell commands, do NOT read or write files, and do NOT invoke tools.",
    ...(params.jsonMode
      ? ["Output MUST be valid JSON only, with no prose before or after the JSON object."]
      : []),
  ].join(" ");

  const combinedPrompt = [
    "[SYSTEM INSTRUCTIONS]",
    params.systemPrompt.trim(),
    constraints,
    "",
    "[USER PROMPT]",
    params.userPrompt.trim(),
  ].join("\n");

  const agyArgs = ["--model", safeModel, "-p", "--output-format", "stream-json"];
  const timeoutMs = params.timeoutMs ?? 180_000;

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdoutBuf = "";
    let stderrBuf = "";

    const child = resolved.useCmdWrapper
      ? spawn("cmd.exe", ["/d", "/s", "/c", resolved.binary, ...agyArgs], {
          cwd: sandboxDir,
          shell: false,
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
        })
      : spawn(resolved.binary, agyArgs, {
          cwd: sandboxDir,
          shell: false,
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
        });

    const cleanup = () => {
      clearTimeout(timer);
      if (params.signal) {
        params.signal.removeEventListener("abort", onAbort);
      }
    };

    const fail = (err: AgyCliError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onAbort = () => {
      try {
        child.kill();
      } catch {
        // Ignore kill error
      }
      fail(new AgyCliError("Permintaan ke Antigravity CLI dibatalkan.", 499));
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore kill error
      }
      fail(
        new AgyCliError(
          `Antigravity CLI melebihi batas waktu (${Math.round(timeoutMs / 1000)} detik). Coba pilih model yang lebih cepat (misal gemini-4-hydrogen-medium).`,
          504
        )
      );
    }, timeoutMs);

    if (params.signal) {
      if (params.signal.aborted) {
        onAbort();
        return;
      }
      params.signal.addEventListener("abort", onAbort, { once: true });
    }

    child.stdout.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf8");
      if (params.onChunk) {
        const partial = parseAgyStreamOutput(stdoutBuf);
        if (partial.text) {
          params.onChunk(partial.text, partial.text.length);
        }
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderrBuf += chunk.toString("utf8");
    });

    child.on("error", (err) => {
      fail(mapAgyFailure(err.message, safeModel));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanup();

      const parsed = parseAgyStreamOutput(stdoutBuf);
      if ((code !== null && code !== 0) || parsed.errorMessage) {
        const detail = [parsed.errorMessage, stderrBuf].filter(Boolean).join(" ").trim();
        reject(mapAgyFailure(detail, safeModel));
        return;
      }

      if (!parsed.text) {
        reject(new AgyCliError("Antigravity CLI mengembalikan respon kosong.", 502));
        return;
      }

      resolve({
        text: parsed.text,
        truncated: false,
      });
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE if process exits early before consuming stdin
    });
    child.stdin.write(combinedPrompt, "utf8");
    child.stdin.end();
  });
}
