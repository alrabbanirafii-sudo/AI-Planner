import type { ProviderId } from "@/types/planner";
import { AgyCliError, callAntigravityCli } from "./antigravity-cli";
import { getEnvFallbackKey, PROVIDER_PRESETS } from "./providers";
import { validateProviderBaseUrl } from "./security";

export type ThinkingDepth = "minimal" | "low" | "medium" | "high";

export interface LlmConfig {
  provider: ProviderId;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export interface LlmCallOptions {
  config: LlmConfig;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  thinkingLevel?: ThinkingDepth;
  onChunk?: (accumulatedText: string, charCount: number) => void;
  signal?: AbortSignal;
}

export class LlmError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = "LlmError";
    this.status = status;
  }
}

export function resolveEffectiveConfig(raw: {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl: string;
}): LlmConfig {
  const provider = (
    raw.provider in PROVIDER_PRESETS ? raw.provider : "gemini"
  ) as ProviderId;
  const preset = PROVIDER_PRESETS[provider];
  const resolvedKey = raw.apiKey.trim() || getEnvFallbackKey(provider);

  return {
    provider,
    model: raw.model.trim() || preset.defaultModel,
    apiKey: resolvedKey,
    baseUrl: raw.baseUrl.trim() || preset.defaultBaseUrl,
  };
}

export function hasUsableCredentials(config: LlmConfig): boolean {
  const preset = PROVIDER_PRESETS[config.provider];
  if (!preset.requiresApiKey) return true;
  return config.apiKey.trim().length > 0;
}

export function resolveExecutionDecision(
  settingsRow: {
    provider: string;
    model: string;
    apiKey: string;
    baseUrl: string;
    executionMode?: string;
  },
  overrideUseSimulation?: boolean
): {
  config: LlmConfig;
  useSimulation: boolean;
  missingCredentials: boolean;
} {
  const config = resolveEffectiveConfig(settingsRow);
  const mode = settingsRow.executionMode || "auto";
  const hasCreds = hasUsableCredentials(config);

  if (overrideUseSimulation === true || mode === "simulation") {
    return { config, useSimulation: true, missingCredentials: false };
  }

  if (mode === "live") {
    return {
      config,
      useSimulation: false,
      missingCredentials: !hasCreds,
    };
  }

  return {
    config,
    useSimulation: !hasCreds,
    missingCredentials: false,
  };
}

export function tryParseJsonCandidate<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    // Strip trailing commas before closing } or ] as a safe repair
    const withoutTrailingCommas = text.replace(/,\s*([}\]])/g, "$1");
    if (withoutTrailingCommas !== text) {
      try {
        return JSON.parse(withoutTrailingCommas) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function extractJsonFromText<T>(rawText: string): T {
  const cleaned = rawText.replace(/^\uFEFF/, "").trim();

  const direct = tryParseJsonCandidate<T>(cleaned);
  if (direct !== null) return direct;

  // Strip markdown fences if the model wrapped JSON in ```json ... ```
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    const fenced = tryParseJsonCandidate<T>(fenceMatch[1].trim());
    if (fenced !== null) return fenced;
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = cleaned.slice(firstBrace, lastBrace + 1);
    const sliced = tryParseJsonCandidate<T>(candidate);
    if (sliced !== null) return sliced;
  }

  throw new LlmError(
    "Format JSON dari model AI tidak lengkap atau terpotong. Silakan klik ulang untuk mencoba lagi.",
    502
  );
}

export interface LlmRawResult {
  text: string;
  truncated: boolean;
}

function buildGeminiThinkingConfig(
  model: string,
  depth: ThinkingDepth
): Record<string, unknown> {
  const lower = model.toLowerCase();
  const isPro = lower.includes("pro");

  if (lower.includes("2.5")) {
    const budget =
      depth === "minimal"
        ? isPro
          ? 1024
          : 0
        : depth === "low"
        ? 1024
        : depth === "medium"
        ? 4096
        : 8192;
    return { thinkingBudget: budget };
  }

  // Gemini 3 / 3.5 / 4 models use qualitative thinkingLevel
  const level = depth === "minimal" && isPro ? "low" : depth;
  return { thinkingLevel: level };
}

function buildGeminiRequestBody(
  options: LlmCallOptions,
  includeThinking: boolean
): Record<string, unknown> {
  const { config, systemPrompt, userPrompt, jsonMode, temperature, maxTokens, thinkingLevel } =
    options;

  const generationConfig: Record<string, unknown> = {
    temperature: temperature ?? 0.4,
    maxOutputTokens: maxTokens ?? 16384,
  };
  if (jsonMode) {
    generationConfig.responseMimeType = "application/json";
  }
  if (includeThinking && thinkingLevel) {
    generationConfig.thinkingConfig = buildGeminiThinkingConfig(
      config.model,
      thinkingLevel
    );
  }

  return {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: userPrompt }],
      },
    ],
    generationConfig,
  };
}

function extractGeminiCandidateText(candidate: {
  content?: { parts?: Array<{ text?: string; thought?: boolean }> };
}): string {
  const parts = candidate?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part) => !part?.thought)
    .map((part) => part?.text || "")
    .join("");
}

async function readGeminiSseStream(
  res: Response,
  onChunk: (accumulatedText: string, charCount: number) => void
): Promise<LlmRawResult> {
  if (!res.body) {
    throw new LlmError("Stream respon Gemini tidak tersedia.", 502);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let lastFinishReason = "";

  const processEventBlock = (block: string) => {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) return;

    const rawJson = dataLines.join("\n");
    if (rawJson === "[DONE]") return;

    const parsed = tryParseJsonCandidate<{
      candidates?: Array<{
        finishReason?: string;
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    }>(rawJson);

    const candidate = parsed?.candidates?.[0];
    if (!candidate) return;
    if (candidate.finishReason) {
      lastFinishReason = candidate.finishReason;
    }

    const delta = extractGeminiCandidateText(candidate);
    if (delta) {
      accumulated += delta;
      onChunk(accumulated, accumulated.length);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";
    for (const block of blocks) {
      processEventBlock(block);
    }
  }

  if (buffer.trim()) {
    processEventBlock(buffer);
  }

  const finalText = accumulated.trim();
  if (!finalText) {
    throw new LlmError(
      `Gemini mengembalikan respon kosong (${lastFinishReason || "EMPTY_STREAM"}).`,
      502
    );
  }

  return {
    text: finalText,
    truncated: lastFinishReason === "MAX_TOKENS",
  };
}

async function fetchWithTransientRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2,
  callerSignal?: AbortSignal
): Promise<Response> {
  let attempt = 0;
  while (true) {
    if (callerSignal?.aborted) {
      throw new LlmError("Permintaan dibatalkan oleh pengguna.", 499);
    }

    let res: Response;
    const timeoutSignal = AbortSignal.timeout(120_000);
    const combinedSignal = callerSignal
      ? AbortSignal.any([timeoutSignal, callerSignal])
      : timeoutSignal;

    try {
      res = await fetch(url, {
        ...init,
        signal: combinedSignal,
      });
    } catch (err) {
      if (callerSignal?.aborted) {
        throw new LlmError("Permintaan dibatalkan oleh pengguna.", 499);
      }
      if (
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError")
      ) {
        throw new LlmError(
          "Permintaan ke model AI terlalu lama (timeout). Coba ulangi atau gunakan model lebih cepat seperti gemini-3.5-flash-lite di Settings.",
          504
        );
      }
      throw err;
    }

    if (res.status === 503 && attempt < maxRetries) {
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1400));
      continue;
    }

    if (res.status === 429 && attempt < maxRetries) {
      const errPeek = await res.clone().text().catch(() => "");
      // Do not burn extra requests or delay on daily quota exhaustion
      if (/PerDay|GenerateRequestsPerDay|limit:\s*0|current quota/i.test(errPeek)) {
        return res;
      }
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1400));
      continue;
    }
    return res;
  }
}

async function executeGeminiRequest(
  options: LlmCallOptions,
  includeThinking: boolean
): Promise<LlmRawResult> {
  const { config, onChunk, signal } = options;
  let baseUrl: string;
  try {
    baseUrl = validateProviderBaseUrl(config.baseUrl, config.provider);
  } catch (err) {
    throw new LlmError(
      err instanceof Error ? err.message : "Base URL Gemini tidak valid.",
      400
    );
  }
  const modelName = encodeURIComponent(config.model);
  const useStream = typeof onChunk === "function";
  const url = useStream
    ? `${baseUrl}/models/${modelName}:streamGenerateContent?alt=sse`
    : `${baseUrl}/models/${modelName}:generateContent`;

  const body = buildGeminiRequestBody(options, includeThinking);
  const res = await fetchWithTransientRetry(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.apiKey,
      },
      body: JSON.stringify(body),
    },
    2,
    signal
  );

  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    const apiMsg =
      payload?.error?.message || `Gemini API error (HTTP ${res.status})`;

    // Fallback gracefully if a custom/older Gemini model rejects thinkingConfig
    if (
      res.status === 400 &&
      includeThinking &&
      /thinking/i.test(apiMsg)
    ) {
      return executeGeminiRequest(options, false);
    }

    if (res.status === 429) {
      throw new LlmError(
        `Kuota atau rate limit model Gemini (${config.model}) sedang tercapai sementara. Tunggu sebentar, ganti ke model hemat kuota (misal gemini-3.5-flash-lite) di Settings, atau aktifkan Mode Template.`,
        429
      );
    }

    if (res.status === 503) {
      throw new LlmError(
        `Server Gemini (${config.model}) sedang padat sementara. Tunggu beberapa detik lalu coba klik lagi, atau coba model lain di Settings.`,
        503
      );
    }
    throw new LlmError(apiMsg, res.status);
  }

  if (useStream && onChunk) {
    return readGeminiSseStream(res, onChunk);
  }

  const payload = await res.json().catch(() => null);
  const candidate = payload?.candidates?.[0];
  const finishReason = candidate?.finishReason as string | undefined;
  const text = extractGeminiCandidateText(candidate || {}).trim();

  if (!text) {
    const reason = finishReason || "EMPTY_RESPONSE";
    throw new LlmError(
      `Gemini mengembalikan respon kosong (${reason}).`,
      502
    );
  }

  return {
    text,
    truncated: finishReason === "MAX_TOKENS",
  };
}

async function callGemini(options: LlmCallOptions): Promise<LlmRawResult> {
  if (!options.config.apiKey) {
    throw new LlmError(
      "API Key Gemini belum diisi. Buka Settings untuk memasukkan API key gratis dari Google AI Studio.",
      400
    );
  }

  return executeGeminiRequest(options, Boolean(options.thinkingLevel));
}

async function callOpenAiCompatible(
  options: LlmCallOptions
): Promise<LlmRawResult> {
  const { config, systemPrompt, userPrompt, jsonMode, temperature, maxTokens } =
    options;
  const preset = PROVIDER_PRESETS[config.provider];

  if (preset.requiresApiKey && !config.apiKey) {
    throw new LlmError(
      `API Key untuk ${preset.name} belum diisi. Silakan lengkapi di halaman Settings.`,
      400
    );
  }

  let baseUrl: string;
  try {
    baseUrl = validateProviderBaseUrl(config.baseUrl, config.provider);
  } catch (err) {
    throw new LlmError(
      err instanceof Error ? err.message : "Base URL provider tidak valid.",
      400
    );
  }
  const url = `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = "http://localhost:3000";
    headers["X-Title"] = "AI-Planner";
  }

  const requestBody: Record<string, unknown> = {
    model: config.model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: temperature ?? 0.4,
    max_tokens: maxTokens ?? 8192,
  };

  if (jsonMode && config.provider !== "ollama") {
    requestBody.response_format = { type: "json_object" };
  }

  const res = await fetchWithTransientRetry(
    url,
    {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    },
    2,
    options.signal
  );

  const payload = await res.json().catch(() => null);

  if (!res.ok) {
    const apiMsg =
      payload?.error?.message ||
      payload?.message ||
      `${preset.name} error (HTTP ${res.status})`;
    throw new LlmError(apiMsg, res.status);
  }

  const choice = payload?.choices?.[0];
  const text = choice?.message?.content?.trim() || "";
  if (!text) {
    throw new LlmError(`${preset.name} mengembalikan respon kosong.`, 502);
  }

  options.onChunk?.(text, text.length);

  return {
    text,
    truncated: choice?.finish_reason === "length",
  };
}

async function callLlmRaw(options: LlmCallOptions): Promise<LlmRawResult> {
  if (options.config.provider === "gemini") {
    return callGemini(options);
  }
  if (options.config.provider === "antigravity_cli") {
    try {
      return await callAntigravityCli({
        model: options.config.model,
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        jsonMode: options.jsonMode,
        thinkingLevel: options.thinkingLevel,
        maxTokens: options.maxTokens,
        onChunk: options.onChunk,
        signal: options.signal,
      });
    } catch (err) {
      if (err instanceof AgyCliError) {
        throw new LlmError(err.message, err.status);
      }
      throw err;
    }
  }
  return callOpenAiCompatible(options);
}

export async function callLlmText(options: LlmCallOptions): Promise<string> {
  const result = await callLlmRaw(options);
  return result.text;
}

export async function callLlmTextWithMeta(
  options: LlmCallOptions
): Promise<LlmRawResult> {
  return callLlmRaw(options);
}

export async function callLlmJson<T>(options: LlmCallOptions): Promise<T> {
  const first = await callLlmRaw({ ...options, jsonMode: true });
  try {
    return extractJsonFromText<T>(first.text);
  } catch (firstErr) {
    // Automatic single retry with lower temperature and higher Gemini token headroom
    const retryMaxTokens =
      options.config.provider === "gemini"
        ? Math.max((options.maxTokens ?? 16384) * 2, 32768)
        : options.maxTokens ?? 8192;

    const retryPrompt = [
      options.userPrompt,
      "",
      first.truncated
        ? "CATATAN PENTING: Respons sebelumnya terpotong karena terlalu panjang. Buat isi tetap tajam dan padat agar seluruh JSON selesai tertutup rapi tanpa terpotong."
        : "CATATAN PENTING: Pastikan seluruh respons berupa tepat 1 objek JSON valid tanpa trailing comma, seluruh tanda kutip ganda di dalam string di-escape (\\\"), dan seluruh kurung kurawal serta siku tertutup lengkap.",
    ].join("\n");

    const second = await callLlmRaw({
      ...options,
      userPrompt: retryPrompt,
      jsonMode: true,
      temperature: Math.min(options.temperature ?? 0.4, 0.2),
      maxTokens: retryMaxTokens,
    });

    try {
      return extractJsonFromText<T>(second.text);
    } catch {
      if (second.truncated || first.truncated) {
        throw new LlmError(
          `Output JSON dari ${options.config.model} terpotong karena batas panjang respon. Coba ulangi atau pilih model lebih ringan (misal gemini-3.5-flash-lite) di Settings.`,
          502
        );
      }
      throw firstErr instanceof LlmError
        ? firstErr
        : new LlmError(
            "Model AI mengembalikan JSON yang tidak valid setelah dicoba ulang. Silakan klik lagi.",
            502
          );
    }
  }
}

export async function testProviderConnection(config: LlmConfig): Promise<{
  ok: boolean;
  latencyMs: number;
  reply: string;
}> {
  const start = Date.now();
  const reply = await callLlmText({
    config,
    systemPrompt: "Balas singkat dalam 1 kalimat bahwa koneksi berhasil.",
    userPrompt: "Tes koneksi dari AI-Planner. Balas singkat: Koneksi siap.",
    temperature: 0,
    maxTokens: 512,
    thinkingLevel: "low",
  });

  return {
    ok: true,
    latencyMs: Date.now() - start,
    reply,
  };
}
