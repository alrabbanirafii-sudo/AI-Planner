import { NextResponse } from "next/server";

export const ALLOWED_PROJECT_STATUSES = new Set([
  "clarifying",
  "planned",
  "in_progress",
  "completed",
]);

export function isValidProjectStatus(status: string): boolean {
  return ALLOWED_PROJECT_STATUSES.has(status);
}

export function assertMaxLength(
  value: string | undefined,
  max: number,
  label: string
): void {
  if (typeof value === "string" && value.length > max) {
    throw new Error(`${label} maksimal ${max} karakter.`);
  }
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }

  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    return true;
  }

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  const ipv4Candidate = host.startsWith("::ffff:") ? host.slice(7) : host;
  const ipv4Match = ipv4Candidate.match(
    /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
  );
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function validateProviderBaseUrl(
  rawUrl: string,
  provider: string
): string {
  if (provider === "antigravity_cli") {
    return "";
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Base URL provider tidak boleh kosong.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Format Base URL provider tidak valid.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Base URL tidak boleh mengandung kredensial di URL.");
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalEndpoint =
    (provider === "ollama" || provider === "custom") &&
    process.env.ALLOW_LOCAL_OLLAMA !== "false" &&
    parsed.protocol === "http:" &&
    (host === "localhost" || host === "127.0.0.1");

  if (!isLocalEndpoint) {
    if (parsed.protocol !== "https:") {
      throw new Error(
        "Base URL provider wajib menggunakan HTTPS (kecuali Ollama atau Custom lokal localhost/127.0.0.1)."
      );
    }
    if (isPrivateOrLocalHostname(host)) {
      throw new Error(
        "Base URL tidak boleh mengarah ke alamat lokal atau jaringan privat."
      );
    }
  }

  return parsed.toString().replace(/\/+$/, "");
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function verifySameOrigin(request: Request): NextResponse | null {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) {
    return null;
  }

  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Permintaan lintas situs (CSRF) ditolak." },
      { status: 403 }
    );
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return null;
  }

  let originHost = "";
  try {
    originHost = new URL(originHeader).host.toLowerCase();
  } catch {
    return NextResponse.json(
      { error: "Header Origin tidak valid." },
      { status: 403 }
    );
  }

  const allowedExtras = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (allowedExtras.includes(originHeader.toLowerCase())) {
    return null;
  }

  const hostHeader = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (hostHeader && originHost !== hostHeader) {
    return NextResponse.json(
      { error: "Origin permintaan tidak cocok dengan host server." },
      { status: 403 }
    );
  }

  return null;
}

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): NextResponse | null {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] || now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    return NextResponse.json(
      {
        error:
          "Terlalu banyak permintaan dalam waktu singkat. Coba lagi sebentar.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  timestamps.push(now);
  rateBuckets.set(key, timestamps);

  if (rateBuckets.size > 500) {
    for (const [k, vals] of rateBuckets.entries()) {
      if (vals.every((ts) => ts <= cutoff)) {
        rateBuckets.delete(k);
      }
    }
  }

  return null;
}
