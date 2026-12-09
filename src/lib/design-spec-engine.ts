import {
  callLlmTextWithMeta,
  extractJsonFromText,
  LlmError,
  type LlmConfig,
} from "@/lib/llm";
import { createThrottledProgress, type ProgressReporter } from "@/lib/sse-server";
import type { DesignStylePreset } from "@/types/planner";

export interface DesignSpecGenerationOutput {
  summary: string;
  markdown: string;
  externalPrompt: string;
}

const STYLE_LABELS: Record<DesignStylePreset, string> = {
  auto: "Otomatis menyesuaikan karakter domain aplikasi (hindari gradasi ungu generik)",
  clean: "Clean Minimalist (latar terang bersih, garis tipis presisi, 1 warna aksen tegas)",
  dark: "Modern Dark Workbench (surface gelap berlapis, teks kontras tinggi, aksen tajam)",
  editorial: "Warm Editorial (kertas hangat #F7F6F2, hierarki tipografi kuat, nuansa klasik modern)",
};

const DESIGN_SPEC_SYSTEM_PROMPT = `Kamu adalah Principal Product Designer & Design Systems Lead berbahasa Indonesia.
Tugasmu adalah menyusun spesifikasi desain anti-AI-slop (DESIGN.md) dan Prompt Desain Siap Paste untuk AI Pro eksternal (seperti Claude Pro, Google AI Studio / Stitch, v0, atau Antigravity UI Specialist) berdasarkan PRD proyek.

Aturan ketat format output:
- DILARANG menggunakan karakter em dash (—).
- Keluarkan TEPAT 3 blok penanda berikut:
<<<META>>>
{
  "summary": "Ringkasan 1 kalimat arah visual dan arsitektur komponen UI"
}
<<<DESIGN_MD>>>
# Design System & UI Spec: Nama Proyek
...dokumen DESIGN.md terstruktur dan konkret...
<<<EXTERNAL_PROMPT>>>
...prompt siap paste lengkap untuk Claude Pro / Google AI Pro / Stitch / v0...

Ketentuan isi <<<DESIGN_MD>>>:
1. **Arah Visual & Anti-Slop Rules**: Jelaskan karakter visual spesifik domain (bukan tampilan SaaS generik), prinsip layout, dan hal yang DILARANG (misal: hindari kartu penuh shadow tebal berlebihan, gradasi pelangi generik, teks placeholder Lorem Ipsum).
2. **Design Tokens**:
   - Palet warna lengkap dalam kode HEX (Background Canvas, Surface, Border, Text Primary/Muted, Accent Primary, Success/Warning/Danger) dengan jaminan kontras WCAG AA.
   - Tipografi (pasangan font Google Fonts yang jelas, skala ukuran judul/body/mono).
   - Spacing, radius, dan aturan mobile-first (touch target min 40-44px, bebas horizontal overflow).
3. **Inventaris Layar & Komponen Wajib**: Rincian tiap layar utama dari PRD beserta elemen UI kunci, komponen reusable, dan micro-copy Bahasa Indonesia yang natural.
4. **State Matrix (Empty, Loading, Error, Success)**: Apa yang tampil di setiap state penting agar implementasi tidak kosong/patah.

Ketentuan isi <<<EXTERNAL_PROMPT>>>:
- Tulis prompt siap pakai yang bisa langsung di-paste user ke Claude Pro / Google AI Studio / Stitch / v0.
- Instruksikan AI tujuan menghasilkan kode UI bersih (atau HTML5 + Tailwind Play CDN single-file yang interaktif jika user ingin mem-paste kembali ke preview AI-Planner) dengan token warna, struktur layar, dan state yang persis mengikuti DESIGN.md di atas.`;

function stripOuterFence(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:markdown|md|text)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function parseDesignSpecOutput(
  rawText: string,
  projectTitle: string
): DesignSpecGenerationOutput {
  const trimmed = rawText.trim();
  const designIdx = trimmed.search(/<<<DESIGN_MD>>>/i);
  const promptIdx = trimmed.search(/<<<EXTERNAL_PROMPT>>>/i);

  if (designIdx === -1 || promptIdx === -1) {
    throw new LlmError(
      "Model AI tidak mengembalikan blok <<<DESIGN_MD>>> dan <<<EXTERNAL_PROMPT>>> yang lengkap.",
      502
    );
  }

  const metaRaw = trimmed.slice(0, designIdx).replace(/<<<META>>>/gi, "").trim();
  let summary = `Design System & Prompt Desain anti-slop untuk ${projectTitle}`;
  try {
    const parsed = extractJsonFromText<{ summary?: string }>(metaRaw);
    if (parsed.summary?.trim()) {
      summary = parsed.summary.trim();
    }
  } catch {
    // Use default summary
  }

  const markdown = stripOuterFence(
    trimmed.slice(designIdx + "<<<DESIGN_MD>>>".length, promptIdx)
  );
  const externalPrompt = stripOuterFence(
    trimmed.slice(promptIdx + "<<<EXTERNAL_PROMPT>>>".length)
  );

  if (markdown.length < 40 || externalPrompt.length < 40) {
    throw new LlmError(
      "Spesifikasi DESIGN.md atau Prompt Desain terlalu pendek. Silakan coba ulang.",
      502
    );
  }

  return {
    summary,
    markdown,
    externalPrompt,
  };
}

export async function generateDesignSpec(params: {
  config: LlmConfig;
  projectTitle: string;
  techStackSummary: string;
  idea: string;
  stylePreset: DesignStylePreset;
  prdVersionNumber: number;
  prdMarkdown?: string;
  customInstruction?: string;
  reportProgress?: ProgressReporter;
  signal?: AbortSignal;
}): Promise<DesignSpecGenerationOutput> {
  const report = params.reportProgress ?? (() => {});
  const throttled = createThrottledProgress(report, 380);

  report({
    step: 1,
    total: 2,
    label: "Menyusun DESIGN.md (tokens, layout, state matrix)...",
  });

  const userPrompt = [
    `Proyek: ${params.projectTitle}`,
    `Stack: ${params.techStackSummary || "Sesuai PRD"}`,
    `Ide Awal: ${params.idea}`,
    `Preset Gaya (${params.stylePreset}): ${STYLE_LABELS[params.stylePreset]}`,
    params.prdVersionNumber > 0
      ? `Acuan PRD: Versi ${params.prdVersionNumber}`
      : "",
    params.prdMarkdown
      ? `\nDokumen PRD Acuan:\n"""\n${params.prdMarkdown.slice(0, 7500)}\n"""`
      : "",
    params.customInstruction?.trim()
      ? `\nArahan Desain Tambahan dari User:\n${params.customInstruction.trim()}`
      : "",
    "",
    "Susun <<<META>>>, <<<DESIGN_MD>>>, dan <<<EXTERNAL_PROMPT>>> yang bebas AI slop dan siap ditempel ke Claude Pro / Google AI Pro / Stitch / v0.",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: DESIGN_SPEC_SYSTEM_PROMPT,
    userPrompt,
    jsonMode: false,
    temperature: 0.35,
    maxTokens: 10240,
    thinkingLevel: "low",
    signal: params.signal,
    onChunk: (_acc, chars) => {
      const kb = (chars / 1024).toFixed(1);
      throttled({
        step: 1,
        total: 2,
        label: `Menulis DESIGN.md & Prompt Desain (${kb} KB)...`,
      });
    },
  });

  report({
    step: 2,
    total: 2,
    label: "Menyimpan spesifikasi desain...",
  });

  return parseDesignSpecOutput(res.text, params.projectTitle);
}
