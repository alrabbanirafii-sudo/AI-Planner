import { NextResponse } from "next/server";
import { getOrCreateSettings } from "@/db";
import {
  LlmError,
  resolveEffectiveConfig,
  testProviderConnection,
} from "@/lib/llm";
import { PROVIDER_PRESETS } from "@/lib/providers";
import { validateProviderBaseUrl } from "@/lib/security";
import type { ProviderId } from "@/types/planner";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      provider?: string;
      model?: string;
      apiKey?: string;
      baseUrl?: string;
    };

    const current = getOrCreateSettings();
    const currentProvider = (
      current.provider in PROVIDER_PRESETS ? current.provider : "gemini"
    ) as ProviderId;
    const provider = (
      body.provider && body.provider in PROVIDER_PRESETS
        ? body.provider
        : currentProvider
    ) as ProviderId;

    const getHost = (urlStr: string): string => {
      try {
        return new URL(urlStr).host.toLowerCase();
      } catch {
        return "";
      }
    };

    const candidateBaseUrl =
      body.baseUrl?.trim() ||
      (provider === currentProvider
        ? current.baseUrl
        : PROVIDER_PRESETS[provider].defaultBaseUrl);

    const storedBaseUrl =
      current.baseUrl || PROVIDER_PRESETS[currentProvider].defaultBaseUrl || "";
    const canReuseStoredKey =
      provider !== "antigravity_cli" &&
      provider === currentProvider &&
      Boolean(getHost(candidateBaseUrl)) &&
      getHost(candidateBaseUrl) === getHost(storedBaseUrl);

    const effective = resolveEffectiveConfig({
      provider,
      model:
        body.model?.trim() ||
        (provider === currentProvider
          ? current.model
          : PROVIDER_PRESETS[provider].defaultModel),
      apiKey: body.apiKey?.trim() || (canReuseStoredKey ? current.apiKey : ""),
      baseUrl: candidateBaseUrl,
    });

    if (effective.provider === "antigravity_cli") {
      effective.baseUrl = "";
    } else {
      try {
        effective.baseUrl = validateProviderBaseUrl(
          effective.baseUrl,
          effective.provider
        );
      } catch (validationErr) {
        return NextResponse.json(
          {
            error:
              validationErr instanceof Error
                ? validationErr.message
                : "Base URL tidak valid.",
          },
          { status: 400 }
        );
      }
    }

    const result = await testProviderConnection(effective);
    return NextResponse.json({
      ...result,
      provider: effective.provider,
      model: effective.model,
    });
  } catch (err) {
    if (err instanceof LlmError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Gagal menguji koneksi provider.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
