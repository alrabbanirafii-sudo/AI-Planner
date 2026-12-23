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
  auto: "Otomatis mengikuti karakter domain aplikasi (tanpa memaksakan palet warna, font, atau radius tertentu)",
  clean: "Nuansa bersih, lega, dan fokus pada kejelasan data (keputusan warna/font diserahkan ke coding agent)",
  dark: "Nuansa kerja gelap berlapis dan tajam (keputusan warna/font diserahkan ke coding agent)",
  editorial: "Nuansa hangat, editorial, dan mengutamakan hierarki baca (keputusan warna/font diserahkan ke coding agent)",
};

const DESIGN_SPEC_SYSTEM_PROMPT = `Kamu adalah Principal Product Designer & UX Architect berbahasa Indonesia.
Tugasmu adalah menyusun UX & UI Brief (DESIGN.md) yang bebas AI-slop serta Prompt Siap Paste untuk coding agent pengguna (Antigravity, Claude Code, Claude Pro, Stitch, atau v0) berdasarkan PRD proyek.

Prinsip Utama (ANTI-SLOP / AGENT-DRIVEN VISUAL):
- DILARANG mengarang atau mengunci kode warna HEX, nama font / pasangan Google Fonts, ukuran spacing piksel, border-radius, maupun gaya shadow, KECUALI jika pengguna secara eksplisit menuliskan preferensi warna/font tersebut di bagian "Arahan Tambahan dari User".
- Serahkan keputusan visual (palet, tipografi, spacing, radius, elevasi, dan gaya komponen) sepenuhnya kepada coding agent pengguna yang memiliki model lebih kuat dan skill desain (seperti antislop, impeccable, ui-ux-pro-max, atau sejenisnya).
- Fokuskan seluruh kecerdasanmu pada lapisan UX, arsitektur informasi, inventaris layar, state matrix, micro-copy Bahasa Indonesia, dan aturan usability.

Aturan ketat format output:
- DILARANG menggunakan karakter em dash (—).
- Keluarkan TEPAT 3 blok penanda berikut:
<<<META>>>
{
  "summary": "Ringkasan 1 kalimat UX Brief dan karakter produk (tanpa kode HEX/font)"
}
<<<DESIGN_MD>>>
# UX & UI Brief: Nama Proyek
...dokumen DESIGN.md terstruktur dan konkret...
<<<EXTERNAL_PROMPT>>>
...prompt siap paste lengkap untuk Antigravity / Claude Pro / Stitch / v0...

Ketentuan isi <<<DESIGN_MD>>> (5 bagian wajib):
1. **Karakter Produk, Audiens & Nuansa Visual (Non-Preskriptif)**: Jelaskan siapa pengguna utama, konteks pemakaian (HP/Desktop), suasana yang ingin dirasakan, dan hal yang harus dihindari (hindari dashboard generik penuh kartu berat, gradasi pelangi generik, teks placeholder Lorem Ipsum). Jangan menulis kode HEX atau nama font kecuali diminta user.
2. **Inventaris Layar & Hierarki Informasi**: Rincikan tiap layar utama dari PRD beserta tujuan layar, data/metrik paling penting di atas, aksi primer/sekunder, komponen wajib, dan interaksi kunci.
3. **State Matrix & Micro-copy Bahasa Indonesia**: Buat tabel/rincian Empty state, Loading state, Error state, dan Success state lengkap dengan contoh label/copy Bahasa Indonesia yang natural.
4. **Aturan Usability & Aksesibilitas**: Mobile-first, touch target minimal 40-44px, kontras teks minimal WCAG AA, fokus keyboard jelas, dan bebas horizontal overflow di layar 375px.
5. **Delegasi Sistem Visual ke Coding Agent**: Tulis blok instruksi tegas bahwa palet warna, tipografi, spacing, border-radius, shadow, dan gaya komponen sengaja TIDAK di-hardcode di sini. Instruksikan coding agent untuk merancang Design System orisinalnya sendiri menggunakan skill desain terbaik yang terpasang di workspace (misal antislop, impeccable, ui-ux-pro-max) sebelum mulai implementasi UI.

Ketentuan isi <<<EXTERNAL_PROMPT>>>:
- Tulis prompt siap pakai yang bisa langsung di-paste user ke Antigravity / Claude Code / Claude Pro / Stitch / v0.
- Instruksikan AI tujuan agar TERLEBIH DAHULU merancang Design System visualnya sendiri (palet warna, tipografi, spacing, radius) menggunakan skill desain terbaiknya sesuai karakter produk, lalu membangun layar sesuai inventaris layar, hierarki informasi, dan state matrix pada UX Brief di atas.
- Cantumkan catatan: jika menghasilkan HTML preview single-file untuk ditempel balik ke AI-Planner, gunakan HTML5 + Tailwind Play CDN interaktif tanpa window.alert() atau navigasi keluar.`;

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
  let summary = `UX & UI Brief (Agent-Driven) untuk ${projectTitle}`;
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
    label: "Menyusun UX & UI Brief (DESIGN.md)...",
  });

  const userPrompt = [
    `Proyek: ${params.projectTitle}`,
    `Stack: ${params.techStackSummary || "Sesuai PRD"}`,
    `Ide Awal: ${params.idea}`,
    `Arahan Nuansa (${params.stylePreset}): ${STYLE_LABELS[params.stylePreset]}`,
    params.prdVersionNumber > 0
      ? `Acuan PRD: Versi ${params.prdVersionNumber}`
      : "",
    params.prdMarkdown
      ? `\nDokumen PRD Acuan:\n"""\n${params.prdMarkdown.slice(0, 7500)}\n"""`
      : "",
    params.customInstruction?.trim()
      ? `\nArahan Tambahan dari User (hormati jika user secara eksplisit meminta warna/font tertentu):\n${params.customInstruction.trim()}`
      : "\nArahan Tambahan dari User: Tidak ada. Serahkan 100% keputusan palet warna, tipografi, spacing, dan radius kepada coding agent pengguna.",
    "",
    "Susun <<<META>>>, <<<DESIGN_MD>>>, dan <<<EXTERNAL_PROMPT>>> berupa UX & UI Brief tanpa hardcode token visual slop, siap dieksekusi oleh coding agent pengguna.",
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
        label: `Menulis UX & UI Brief DESIGN.md (${kb} KB)...`,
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
