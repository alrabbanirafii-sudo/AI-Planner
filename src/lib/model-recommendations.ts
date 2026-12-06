import type {
  ModelRecommendationDetail,
  ModelTier,
  TaskComplexity,
} from "@/types/planner";

interface TierBlueprint {
  tierLabel: string;
  antigravityLabel: string;
  recommendedModels: string[];
  defaultReason: string;
}

const TIER_BLUEPRINTS: Record<ModelTier, TierBlueprint> = {
  fast: {
    tierLabel: "Cepat & Hemat Kuota",
    antigravityLabel: "Fast / Flash Tier",
    recommendedModels: [
      "Gemini Flash / Flash Lite",
      "Claude Haiku",
      "GPT-4.1 mini",
    ],
    defaultReason:
      "Task terstruktur dengan pola standar sehingga model cepat sudah akurat dan hemat limit pemakaian.",
  },
  balanced: {
    tierLabel: "Seimbang (Konteks Harian)",
    antigravityLabel: "Medium / Balanced Tier",
    recommendedModels: [
      "Gemini Neon Medium / Pro",
      "Claude Sonnet",
      "GPT-4.1",
    ],
    defaultReason:
      "Membutuhkan pemahaman konteks lintas file dan integrasi API/state tanpa perlu waktu reasoning berlebihan.",
  },
  reasoning: {
    tierLabel: "Reasoning Tinggi (Kritis)",
    antigravityLabel: "High / XHigh Reasoning Tier",
    recommendedModels: [
      "Gemini Hydrogen XHigh / Pro High",
      "Claude Opus / Sonnet Thinking",
      "o3 / o4-mini",
    ],
    defaultReason:
      "Menyentuh fondasi arsitektur, skema data, keamanan, atau logika bisnis kritis yang mahal jika salah di awal.",
  },
  frontend: {
    tierLabel: "UI & Interaksi Presisi",
    antigravityLabel: "Balanced / UI Specialist Tier",
    recommendedModels: [
      "Gemini Neon High / Pro",
      "Claude Sonnet",
    ],
    defaultReason:
      "Membutuhkan ketelitian layout responsif, status komponen, dan aksesibilitas antarmuka.",
  },
};

export function resolveModelRecommendation(
  complexity: TaskComplexity,
  tier?: ModelTier,
  customReason?: string,
  promptEnriched?: boolean
): ModelRecommendationDetail {
  const normalizedTier: ModelTier =
    tier && tier in TIER_BLUEPRINTS
      ? tier
      : complexity === "high"
      ? "reasoning"
      : complexity === "low"
      ? "fast"
      : "balanced";

  const blueprint = TIER_BLUEPRINTS[normalizedTier];

  return {
    tier: normalizedTier,
    tierLabel: blueprint.tierLabel,
    antigravityLabel: blueprint.antigravityLabel,
    recommendedModels: blueprint.recommendedModels,
    reason: customReason?.trim() || blueprint.defaultReason,
    ...(typeof promptEnriched === "boolean" ? { promptEnriched } : {}),
  };
}

export function formatTaskPromptForAgent(params: {
  agentName: string;
  projectTitle: string;
  techStackSummary: string;
  code: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  rawPrompt?: string;
}): string {
  const {
    agentName,
    projectTitle,
    techStackSummary,
    code,
    title,
    description,
    acceptanceCriteria,
    rawPrompt,
  } = params;

  if (rawPrompt && rawPrompt.trim().length > 40) {
    return rawPrompt.trim();
  }

  const criteriaLines =
    acceptanceCriteria.length > 0
      ? acceptanceCriteria.map((item) => `- [ ] ${item}`).join("\n")
      : "- [ ] Fitur berjalan sesuai spesifikasi tanpa error runtime atau TypeScript.";

  return [
    `[Agent Target: ${agentName} | Task ${code}]`,
    "",
    `Role: Bertindaklah sebagai Senior Fullstack Engineer yang mengerjakan proyek "${projectTitle}".`,
    "",
    `Konteks Proyek:`,
    `- Stack utama: ${techStackSummary || "Sesuai PRD proyek"}`,
    `- Pastikan membaca PRD.md dan struktur kode yang sudah ada sebelum mengedit file.`,
    "",
    `Tugas (${code}: ${title}):`,
    description,
    "",
    `Kriteria Selesai (Acceptance Criteria):`,
    criteriaLines,
    "",
    `Batasan Eksekusi:`,
    `- Kerjakan hanya cakupan task ${code} agar diff tetap bersih dan mudah diverifikasi.`,
    `- Tangani state loading, empty, dan error dengan pesan yang jelas.`,
    `- Jalankan verifikasi build/lint/test yang relevan sebelum menyatakan task selesai.`,
  ].join("\n");
}
