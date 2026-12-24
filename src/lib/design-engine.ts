import {
  callLlmTextWithMeta,
  extractJsonFromText,
  LlmError,
  type LlmConfig,
} from "@/lib/llm";
import {
  DESIGN_SYSTEM_PROMPT,
  type DesignGenerationOutput,
} from "@/lib/prompts";
import {
  createThrottledProgress,
  type ProgressReporter,
} from "@/lib/sse-server";

interface DesignMetaCandidate {
  projectTitle?: string;
  screenName?: string;
  summary?: string;
  suggestedNextScreens?: string[];
}

function stripOuterCodeFences(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^<<<HTML>>>\s*/i, "");
  cleaned = cleaned.replace(/<<<END_HTML>>>\s*$/i, "");
  cleaned = cleaned.replace(/<<<END>>>\s*$/i, "");

  const fullFence = cleaned.match(/^```(?:html)?\s*\r?\n([\s\S]*?)\r?\n?```\s*$/i);
  if (fullFence && fullFence[1]) {
    return fullFence[1].trim();
  }
  cleaned = cleaned.replace(/^```(?:html)?\s*/i, "");
  cleaned = cleaned.replace(/\s*```\s*$/i, "");
  return cleaned.trim();
}

function normalizeGeneratedHtml(raw: string): string {
  const cleaned = stripOuterCodeFences(raw);
  const firstCloseIdx = cleaned.toLowerCase().indexOf("</html>");
  if (firstCloseIdx !== -1) {
    return cleaned.slice(0, firstCloseIdx + "</html>".length).trim();
  }
  return cleaned;
}

function parseMetaBlock(
  metaPart: string,
  fallback: {
    projectTitle: string;
    screenName: string;
    summary: string;
  }
): {
  projectTitle: string;
  screenName: string;
  summary: string;
  suggestedNextScreens: string[];
} {
  const cleanedMeta = metaPart.replace(/<<<META>>>/gi, "").trim();
  if (!cleanedMeta) {
    return { ...fallback, suggestedNextScreens: [] };
  }

  try {
    const parsed = extractJsonFromText<DesignMetaCandidate>(cleanedMeta);
    return {
      projectTitle: parsed.projectTitle?.trim() || fallback.projectTitle,
      screenName: parsed.screenName?.trim() || fallback.screenName,
      summary: parsed.summary?.trim() || fallback.summary,
      suggestedNextScreens: Array.isArray(parsed.suggestedNextScreens)
        ? parsed.suggestedNextScreens.map((s) => String(s).trim()).filter(Boolean)
        : [],
    };
  } catch {
    return { ...fallback, suggestedNextScreens: [] };
  }
}

export function parseDesignOutput(
  rawText: string,
  fallback: {
    projectTitle: string;
    screenName: string;
    summary: string;
  }
): DesignGenerationOutput {
  const trimmed = rawText.trim();
  const htmlMarkerMatch = trimmed.match(/<<<HTML>>>/i);

  if (htmlMarkerMatch && htmlMarkerMatch.index !== undefined) {
    const metaPart = trimmed.slice(0, htmlMarkerMatch.index);
    const htmlPart = normalizeGeneratedHtml(
      trimmed.slice(htmlMarkerMatch.index + htmlMarkerMatch[0].length)
    );
    const meta = parseMetaBlock(metaPart, fallback);
    if (htmlPart.length < 20) {
      throw new LlmError(
        "Model AI tidak mengembalikan kode HTML desain yang lengkap.",
        502
      );
    }
    return {
      ...meta,
      html: htmlPart,
    };
  }

  // Fallback 1: direct <!DOCTYPE html or <html block without <<<HTML>>> marker
  const docStartMatch = trimmed.match(/<!doctype\s+html|<html[\s>]/i);
  if (docStartMatch && docStartMatch.index !== undefined) {
    const metaPart = trimmed.slice(0, docStartMatch.index);
    const htmlPart = normalizeGeneratedHtml(trimmed.slice(docStartMatch.index));
    const meta = parseMetaBlock(metaPart, fallback);
    if (htmlPart.length >= 20) {
      return {
        ...meta,
        html: htmlPart,
      };
    }
  }

  // Fallback 2: legacy JSON { ..., "html": "..." }
  try {
    const legacyJson = extractJsonFromText<Partial<DesignGenerationOutput>>(trimmed);
    if (legacyJson.html && legacyJson.html.trim().length >= 20) {
      return {
        projectTitle: legacyJson.projectTitle?.trim() || fallback.projectTitle,
        screenName: legacyJson.screenName?.trim() || fallback.screenName,
        summary: legacyJson.summary?.trim() || fallback.summary,
        suggestedNextScreens: Array.isArray(legacyJson.suggestedNextScreens)
          ? legacyJson.suggestedNextScreens
              .map((s) => String(s).trim())
              .filter(Boolean)
          : [],
        html: normalizeGeneratedHtml(legacyJson.html),
      };
    }
  } catch {
    // Handled below
  }

  throw new LlmError(
    "Format HTML desain dari model AI tidak lengkap. Silakan coba klik ulang.",
    502
  );
}

export async function generateDesignWithResilience(params: {
  config: LlmConfig;
  userPrompt: string;
  fallback: {
    projectTitle: string;
    screenName: string;
    summary: string;
  };
  reportProgress?: ProgressReporter;
  stepStart?: number;
  totalSteps?: number;
  signal?: AbortSignal;
}): Promise<DesignGenerationOutput> {
  const stepStart = params.stepStart ?? 1;
  const totalSteps = params.totalSteps ?? 2;
  const report = params.reportProgress ?? (() => {});
  const throttled = createThrottledProgress(report, 380);

  report({
    step: stepStart,
    total: totalSteps,
    label: `Merancang UI "${params.fallback.screenName}"...`,
  });

  const first = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: DESIGN_SYSTEM_PROMPT,
    userPrompt: params.userPrompt,
    jsonMode: false,
    temperature: 0.35,
    maxTokens: 16384,
    thinkingLevel: "low",
    signal: params.signal,
    onChunk: (_acc, chars) => {
      const kb = (chars / 1024).toFixed(1);
      throttled({
        step: stepStart,
        total: totalSteps,
        label: `Menerima kode HTML prototipe (${kb} KB)...`,
      });
    },
  });

  const hasClosingHtml = /<\/html>/i.test(first.text);
  if (!first.truncated && hasClosingHtml) {
    try {
      const parsed = parseDesignOutput(first.text, params.fallback);
      report({
        step: totalSteps,
        total: totalSteps,
        label: "Menyimpan prototipe desain...",
      });
      return parsed;
    } catch {
      // Proceed to recovery retry below
    }
  } else {
    try {
      // If slightly missing </html>, check if parse succeeded meaningfully when not truncated
      if (!first.truncated) {
        const parsed = parseDesignOutput(first.text, params.fallback);
        report({
          step: totalSteps,
          total: totalSteps,
          label: "Menyimpan prototipe desain...",
        });
        return parsed;
      }
    } catch {
      // Proceed to recovery retry
    }
  }

  report({
    step: stepStart,
    total: totalSteps,
    label: "Melengkapi kode HTML prototipe (percobaan ulang otomatis)...",
  });

  const second = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: DESIGN_SYSTEM_PROMPT,
    userPrompt: [
      params.userPrompt,
      "",
      "CATATAN PENTING: Pastikan output diawali <<<META>>> dan <<<HTML>>>, lalu tulis kode HTML5 ringkas namun lengkap sampai tag penutup </html> tanpa terpotong.",
    ].join("\n"),
    jsonMode: false,
    temperature: 0.2,
    maxTokens: params.config.provider === "gemini" ? 24576 : 8192,
    thinkingLevel: "low",
    signal: params.signal,
    onChunk: (_acc, chars) => {
      const kb = (chars / 1024).toFixed(1);
      throttled({
        step: stepStart,
        total: totalSteps,
        label: `Menerima kode HTML ulang (${kb} KB)...`,
      });
    },
  });

  const parsedSecond = parseDesignOutput(second.text, params.fallback);
  report({
    step: totalSteps,
    total: totalSteps,
    label: "Menyimpan prototipe desain...",
  });
  return parsedSecond;
}
