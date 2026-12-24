import {
  callLlmTextWithMeta,
  extractJsonFromText,
  LlmError,
  type LlmConfig,
} from "@/lib/llm";
import { createThrottledProgress, type ProgressReporter } from "@/lib/sse-server";

export interface FlowGenerationOutput {
  summary: string;
  userFlowMermaid: string;
  erdMermaid: string;
  routeMapMarkdown: string;
  markdown: string;
}

const FLOW_SYSTEM_PROMPT = `Kamu adalah Principal Software Architect berbahasa Indonesia yang menyusun dokumentasi arsitektur visual (App Flow, Route Map, dan Database ERD) dalam format Mermaid.js v11 yang valid dan hemat token agar mudah dibaca manusia maupun coding agent (Antigravity / Claude Code / Cursor).

Aturan ketat format output:
- DILARANG menggunakan karakter em dash (—).
- Keluarkan TEPAT 4 blok penanda berikut (JANGAN membungkus seluruh output dalam markdown code fence luar):
<<<META>>>
{
  "summary": "Ringkasan 1 kalimat tentang alur utama aplikasi dan relasi data"
}
<<<USER_FLOW>>>
flowchart TD
  ...node dan edge valid...
<<<ERD>>>
erDiagram
  ...entitas dan relasi valid...
<<<ROUTES>>>
| Rute / Halaman | Akses | Fungsi Utama | Aksi Berikutnya |
| :--- | :--- | :--- | :--- |
...baris tabel rute aplikasi...

Aturan sintaks Mermaid WAJIB agar tidak error saat dirender:
1. Pada flowchart TD:
   - Gunakan ID node alfanumerik sederhana tanpa spasi (misal: Home, Login, FormTambah, Sukses).
   - Selalu apit label yang mengandung tanda kurung, titik dua, atau karakter khusus dengan tanda kutip ganda, contoh: Home["Beranda (/)"] --> Cek{"Target Tercapai?"}.
   - JANGAN gunakan tag HTML (<br/>, <b>, dll.) di dalam label node; gunakan teks singkat jelas.
   - Sertakan cabang sukses, gagal/validasi, dan redirect utama.
2. Pada erDiagram:
   - Nama entitas huruf kapital/underscore tanpa spasi (misal: USER_SETTINGS, WATER_LOGS). Jika aplikasi client-only localStorage, tetap gambarkan entitas/store penyimpanan datanya sebagai model konseptual.
   - Format atribut: tipe nama_field (opsional PK atau FK). Contoh: string id PK.
   - Format relasi valid: ENTITAS_A ||--o{ ENTITAS_B : "memiliki".`;

function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:mermaid|markdown|md|json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

export function sanitizeMermaidCode(
  raw: string,
  expectedPrefix: "flowchart" | "erDiagram"
): string {
  const cleaned = stripCodeFences(raw);
  if (!cleaned) {
    return expectedPrefix === "flowchart"
      ? `flowchart TD\n  Start["Mulai"] --> Main["Halaman Utama"]`
      : `erDiagram\n  APP_STATE {\n    string id PK\n    int updated_at\n  }`;
  }

  if (expectedPrefix === "flowchart") {
    if (/^(flowchart|graph)\s+(TD|TB|LR|RL|BT)/i.test(cleaned)) {
      return cleaned;
    }
    return `flowchart TD\n${cleaned}`;
  }

  if (/^erDiagram\b/i.test(cleaned)) {
    return cleaned;
  }
  return `erDiagram\n${cleaned}`;
}

export function assembleFlowMarkdown(params: {
  projectTitle: string;
  prdVersionNumber: number;
  summary: string;
  routeMapMarkdown: string;
  userFlowMermaid: string;
  erdMermaid: string;
}): string {
  const {
    projectTitle,
    prdVersionNumber,
    summary,
    routeMapMarkdown,
    userFlowMermaid,
    erdMermaid,
  } = params;

  return [
    `# App Flow & Arsitektur Visual: ${projectTitle}`,
    "",
    prdVersionNumber > 0
      ? `- Acuan PRD: Versi ${prdVersionNumber}`
      : "- Acuan PRD: Draf Awal",
    `- Ringkasan: ${summary}`,
    "",
    "## 1. User Flow & Navigasi Layar",
    "",
    "```mermaid",
    userFlowMermaid,
    "```",
    "",
    "## 2. Database / Data Store ERD",
    "",
    "```mermaid",
    erdMermaid,
    "```",
    "",
    "## 3. Peta Rute & Halaman",
    "",
    routeMapMarkdown.trim() ||
      "| Rute / Halaman | Akses | Fungsi Utama | Aksi Berikutnya |\n| :--- | :--- | :--- | :--- |\n| `/` | Publik | Halaman utama aplikasi | Jalankan aksi inti |",
    "",
  ].join("\n");
}

function parseFlowOutput(
  rawText: string,
  projectTitle: string,
  prdVersionNumber: number
): FlowGenerationOutput {
  const trimmed = rawText.trim();
  const findMarker = (key: "meta" | "userFlow" | "erd" | "routes", regex: RegExp) => {
    const match = regex.exec(trimmed);
    if (!match || match.index === undefined) return null;
    return { key, start: match.index, end: match.index + match[0].length };
  };

  const markers = [
    findMarker("meta", /<<<META>>>/i),
    findMarker("userFlow", /<<<USER_FLOW>>>/i),
    findMarker("erd", /<<<ERD>>>/i),
    findMarker("routes", /<<<ROUTES>>>/i),
  ]
    .filter((m): m is { key: "meta" | "userFlow" | "erd" | "routes"; start: number; end: number } => m !== null)
    .sort((a, b) => a.start - b.start);

  const userFlowMarker = markers.find((m) => m.key === "userFlow");
  const erdMarker = markers.find((m) => m.key === "erd");

  if (!userFlowMarker || !erdMarker) {
    throw new LlmError(
      "Model AI tidak mengembalikan blok <<<USER_FLOW>>> dan <<<ERD>>> yang lengkap.",
      502
    );
  }

  const getBlock = (key: "meta" | "userFlow" | "erd" | "routes"): string => {
    const idx = markers.findIndex((m) => m.key === key);
    if (idx === -1) return "";
    const start = markers[idx].end;
    const end = idx + 1 < markers.length ? markers[idx + 1].start : trimmed.length;
    return trimmed.slice(start, end).trim();
  };

  const earliestStart = markers[0]?.start ?? 0;
  const metaRaw =
    getBlock("meta") ||
    trimmed.slice(0, earliestStart).trim();
  let summary = `Alur pengguna dan struktur entitas untuk ${projectTitle}`;
  try {
    const parsedMeta = extractJsonFromText<{ summary?: string }>(metaRaw);
    if (parsedMeta.summary?.trim()) {
      summary = parsedMeta.summary.trim();
    }
  } catch {
    // Fallback to default summary
  }

  const userFlowRaw = getBlock("userFlow");
  const erdRaw = getBlock("erd");
  const routesRaw = stripCodeFences(getBlock("routes"));

  const userFlowMermaid = sanitizeMermaidCode(userFlowRaw, "flowchart");
  const erdMermaid = sanitizeMermaidCode(erdRaw, "erDiagram");

  const markdown = assembleFlowMarkdown({
    projectTitle,
    prdVersionNumber,
    summary,
    routeMapMarkdown: routesRaw,
    userFlowMermaid,
    erdMermaid,
  });

  return {
    summary,
    userFlowMermaid,
    erdMermaid,
    routeMapMarkdown: routesRaw,
    markdown,
  };
}

export async function generateProjectFlow(params: {
  config: LlmConfig;
  projectTitle: string;
  techStackSummary: string;
  prdVersionNumber: number;
  prdMarkdown: string;
  customInstruction?: string;
  reportProgress?: ProgressReporter;
  signal?: AbortSignal;
}): Promise<FlowGenerationOutput> {
  const report = params.reportProgress ?? (() => {});
  const throttled = createThrottledProgress(report, 380);

  report({
    step: 1,
    total: 2,
    label: "Memetakan User Flow, Route Map, dan Database ERD...",
  });

  const userPrompt = [
    `Proyek: ${params.projectTitle}`,
    `Stack: ${params.techStackSummary || "Sesuai PRD"}`,
    `PRD Versi: ${params.prdVersionNumber}`,
    "",
    `Dokumen PRD Acuan:\n"""\n${params.prdMarkdown.slice(0, 9000)}\n"""`,
    params.customInstruction?.trim()
      ? `\nFokus Tambahan dari User:\n${params.customInstruction.trim()}`
      : "",
    "",
    "Susun <<<META>>>, <<<USER_FLOW>>> (Mermaid flowchart TD), <<<ERD>>> (Mermaid erDiagram), dan <<<ROUTES>>> (tabel rute Markdown).",
  ]
    .filter(Boolean)
    .join("\n");

  const res = await callLlmTextWithMeta({
    config: params.config,
    systemPrompt: FLOW_SYSTEM_PROMPT,
    userPrompt,
    jsonMode: false,
    temperature: 0.25,
    maxTokens: 8192,
    thinkingLevel: "low",
    signal: params.signal,
    onChunk: (_acc, chars) => {
      const kb = (chars / 1024).toFixed(1);
      throttled({
        step: 1,
        total: 2,
        label: `Menyusun diagram Mermaid & peta rute (${kb} KB)...`,
      });
    },
  });

  report({
    step: 2,
    total: 2,
    label: "Memvalidasi diagram & menyusun FLOW.md...",
  });

  return parseFlowOutput(
    res.text,
    params.projectTitle,
    params.prdVersionNumber
  );
}
