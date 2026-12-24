import path from "node:path";
import { connection, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, getOrCreateSettings } from "@/db";
import { settings } from "@/db/schema";
import { detectAgyCli } from "@/lib/antigravity-cli";
import { encryptSecret } from "@/lib/crypto";
import { PROVIDER_PRESETS } from "@/lib/providers";
import { validateProviderBaseUrl } from "@/lib/security";
import { serializeSettings } from "@/lib/serializers";
import type { ExecutionMode, ProviderId, ThemeMode } from "@/types/planner";

export async function GET(request: Request) {
  await connection();
  const refreshAgy =
    new URL(request.url).searchParams.get("refreshAgy") === "1";
  const row = getOrCreateSettings();
  return NextResponse.json({
    settings: serializeSettings(row),
    presets: Object.values(PROVIDER_PRESETS),
    agyCliInfo: detectAgyCli(refreshAgy),
    mcpInfo: {
      serverPath: path.join(process.cwd(), "mcp", "server.mjs"),
      dbPath: path.join(process.cwd(), "data", "ai-planner.db"),
    },
  });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as {
      provider?: string;
      model?: string;
      apiKey?: string;
      clearApiKey?: boolean;
      githubToken?: string;
      clearGithubToken?: boolean;
      baseUrl?: string;
      theme?: string;
      preferredAgent?: string;
      executionMode?: string;
    };

    const current = getOrCreateSettings();
    const nextProvider = (
      body.provider && body.provider in PROVIDER_PRESETS
        ? body.provider
        : current.provider
    ) as ProviderId;

    const preset = PROVIDER_PRESETS[nextProvider];
    const nextModel =
      typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : nextProvider !== current.provider
        ? preset.defaultModel
        : current.model;

    const rawBaseUrl =
      typeof body.baseUrl === "string"
        ? body.baseUrl.trim()
        : nextProvider !== current.provider
        ? preset.defaultBaseUrl
        : current.baseUrl;

    const getHost = (urlStr: string): string => {
      try {
        return new URL(urlStr).host.toLowerCase();
      } catch {
        return "";
      }
    };
    const hostChangedForCustom =
      nextProvider === current.provider &&
      nextProvider === "custom" &&
      rawBaseUrl &&
      getHost(rawBaseUrl) !== getHost(current.baseUrl);

    let nextApiKey = current.apiKey;
    if (body.clearApiKey) {
      nextApiKey = "";
    } else if (typeof body.apiKey === "string" && body.apiKey.trim()) {
      nextApiKey = body.apiKey.trim();
    } else if (nextProvider !== current.provider || hostChangedForCustom) {
      nextApiKey = "";
    }

    let nextGithubToken = current.githubToken;
    if (body.clearGithubToken) {
      nextGithubToken = "";
    } else if (typeof body.githubToken === "string" && body.githubToken.trim()) {
      nextGithubToken = body.githubToken.trim();
    }

    const nextBaseUrl = rawBaseUrl
      ? validateProviderBaseUrl(rawBaseUrl, nextProvider)
      : "";

    const nextTheme: ThemeMode =
      body.theme === "light" || body.theme === "dark"
        ? body.theme
        : (current.theme as ThemeMode);

    const nextAgent =
      typeof body.preferredAgent === "string" && body.preferredAgent.trim()
        ? body.preferredAgent.trim()
        : current.preferredAgent;

    const nextExecutionMode: ExecutionMode =
      body.executionMode === "auto" ||
      body.executionMode === "simulation" ||
      body.executionMode === "live"
        ? body.executionMode
        : (current.executionMode as ExecutionMode) || "auto";

    const db = getDb();
    db.update(settings)
      .set({
        provider: nextProvider,
        model: nextModel,
        apiKey: encryptSecret(nextApiKey),
        githubToken: encryptSecret(nextGithubToken),
        baseUrl: nextBaseUrl,
        theme: nextTheme,
        preferredAgent: nextAgent,
        executionMode: nextExecutionMode,
        updatedAt: Date.now(),
      })
      .where(eq(settings.id, "default"))
      .run();

    const updated = getOrCreateSettings();
    return NextResponse.json({
      settings: serializeSettings(updated),
      presets: Object.values(PROVIDER_PRESETS),
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan pengaturan.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
