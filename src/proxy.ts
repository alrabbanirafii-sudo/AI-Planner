import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, verifySameOrigin } from "@/lib/security";

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "local";
  }
  return request.headers.get("x-real-ip") || "local";
}

function getRateLimitRule(
  pathname: string,
  method: string
): { bucket: string; max: number; windowMs: number } | null {
  if (method === "POST" && pathname === "/api/projects") {
    return { bucket: "create-project", max: 20, windowMs: 60_000 };
  }
  if (
    method === "POST" &&
    (/^\/api\/projects\/[^/]+\/(clarify|chat|tasks\/generate|tasks\/enrich|designs\/generate|designs\/import|flows\/generate|design-specs\/generate|design-specs\/import)$/.test(
      pathname
    ) ||
      /^\/api\/designs\/[^/]+\/revise$/.test(pathname) ||
      /^\/api\/tasks\/[^/]+\/prompt$/.test(pathname))
  ) {
    return { bucket: "llm-action", max: 30, windowMs: 60_000 };
  }
  if (method === "POST" && pathname === "/api/templates/import") {
    return { bucket: "template-import", max: 20, windowMs: 60_000 };
  }
  if (method === "POST" && pathname === "/api/settings/test") {
    return { bucket: "settings-test", max: 15, windowMs: 60_000 };
  }
  if (method === "POST" && pathname === "/api/settings/github-test") {
    return { bucket: "github-test", max: 15, windowMs: 60_000 };
  }
  if (method === "POST" && /^\/api\/projects\/[^/]+\/git\/sync-docs$/.test(pathname)) {
    return { bucket: "git-sync", max: 20, windowMs: 60_000 };
  }
  if (method === "POST" && /^\/api\/projects\/[^/]+\/github\/bootstrap$/.test(pathname)) {
    return { bucket: "github-bootstrap", max: 10, windowMs: 60_000 };
  }
  if (method === "POST" && /^\/api\/projects\/[^/]+\/github\/repo$/.test(pathname)) {
    return { bucket: "github-repo", max: 10, windowMs: 60_000 };
  }
  if (method === "POST" && /^\/api\/projects\/[^/]+\/github\/pr$/.test(pathname)) {
    return { bucket: "github-pr", max: 15, windowMs: 60_000 };
  }
  if (
    method === "GET" &&
    (/^\/api\/projects\/[^/]+\/export$/.test(pathname) ||
      /^\/api\/templates\/[^/]+\/export$/.test(pathname))
  ) {
    return { bucket: "export", max: 40, windowMs: 60_000 };
  }
  return null;
}

export function proxy(request: NextRequest) {
  const originRejection = verifySameOrigin(request);
  if (originRejection) {
    return originRejection;
  }

  const requiredToken = process.env.AI_PLANNER_ACCESS_TOKEN?.trim();
  if (requiredToken) {
    const authHeader = request.headers.get("authorization") || "";
    const bearer = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const headerToken = request.headers.get("x-ai-planner-token")?.trim() || "";
    const cookieToken =
      request.cookies.get("ai_planner_token")?.value?.trim() || "";
    const candidate = bearer || headerToken || cookieToken;

    if (!candidate || !timingSafeMatch(candidate, requiredToken)) {
      return NextResponse.json(
        { error: "Akses ditolak: token otorisasi tidak valid." },
        { status: 401 }
      );
    }
  }

  const rule = getRateLimitRule(
    request.nextUrl.pathname,
    request.method.toUpperCase()
  );
  if (rule) {
    const clientIp = getClientIp(request);
    const limited = checkRateLimit(
      `${rule.bucket}:${clientIp}`,
      rule.max,
      rule.windowMs
    );
    if (limited) return limited;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
