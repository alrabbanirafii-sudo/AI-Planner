import { NextResponse } from "next/server";
import { getOrCreateSettings } from "@/db";
import {
  LlmError,
  resolveEffectiveConfig,
  testProviderConnection,
} from "@/lib/llm";
import { PROVIDER_PRESETS } from "@/lib/providers";
import { validateProviderBaseUrl } from "@/lib/security";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      provider?: string;
      model?: string;
      apiKey?: string;
      baseUrl?: string;
    };

    const current = getOrCreateSettings();
    const provider =
      body.provider && body.provider in PROVIDER_PRESETS
        ? body.provider
        : current.provider;

    const effective = resolveEffectiveConfig({
      provider,
      model: body.model?.trim() || current.model,
      apiKey: body.apiKey?.trim() || current.apiKey,
      baseUrl: body.baseUrl?.trim() || current.baseUrl,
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
