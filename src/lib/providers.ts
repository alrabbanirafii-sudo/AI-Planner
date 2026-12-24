import type { ProviderId } from "@/types/planner";

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  pricingLabel: string;
  description: string;
  defaultModel: string;
  suggestedModels: string[];
  defaultBaseUrl: string;
  requiresApiKey: boolean;
  keyUrl?: string;
  keyPlaceholder: string;
}

export const PROVIDER_PRESETS: Record<ProviderId, ProviderPreset> = {
  gemini: {
    id: "gemini",
    name: "Google Gemini API",
    pricingLabel: "Gratis (Free Tier AI Studio)",
    description:
      "Direkomendasikan sebagai default. Context window besar, gratis lewat Google AI Studio, cocok untuk PRD panjang dan breakdown task.",
    defaultModel: "gemini-3.5-flash-lite",
    suggestedModels: [
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.5-pro",
    ],
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    requiresApiKey: true,
    keyUrl: "https://aistudio.google.com/apikey",
    keyPlaceholder: "AQ... atau AIzaSy...",
  },
  antigravity_cli: {
    id: "antigravity_cli",
    name: "Antigravity CLI (agy)",
    pricingLabel: "Pakai Kuota Google AI Pro / Antigravity",
    description:
      "Menjalankan model frontier lewat Antigravity CLI lokal (agy) memakai login Google AI Pro tanpa API key tambahan. Mode 'auto' otomatis memilih Hydrogen/Neon sesuai berat task & proyek, atau pilih Orchestrator secara manual.",
    defaultModel: "auto",
    suggestedModels: [
      "auto",
      "gemini-pro-orchestrator-neon",
      "gemini-pro-orchestrator",
      "gemini-4-neon-medium",
      "gemini-4-neon-high",
      "gemini-4-hydrogen-medium",
      "gemini-4-carbon-medium",
      "claude-sonnet-5-5-medium",
    ],
    defaultBaseUrl: "",
    requiresApiKey: false,
    keyPlaceholder: "Tidak membutuhkan API key (memakai login agy CLI)",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    pricingLabel: "Gratis (:free) & Berbayar",
    description:
      "Satu API key untuk banyak model (Claude, Gemini, GPT, DeepSeek, Qwen). Tersedia model berakhiran :free tanpa saldo.",
    defaultModel: "google/gemini-2.5-flash",
    suggestedModels: [
      "google/gemini-2.5-flash",
      "google/gemini-2.5-pro",
      "anthropic/claude-sonnet-4",
      "deepseek/deepseek-r1:free",
      "qwen/qwen3-235b-a22b:free",
    ],
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    requiresApiKey: true,
    keyUrl: "https://openrouter.ai/keys",
    keyPlaceholder: "sk-or-v1-...",
  },
  groq: {
    id: "groq",
    name: "Groq",
    pricingLabel: "Gratis (Rate Limit Harian)",
    description:
      "Inferensi sangat cepat untuk brainstorming dan iterasi ringan memakai model open-weights.",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      "llama-3.3-70b-versatile",
      "qwen/qwen3-32b",
      "meta-llama/llama-4-scout-17b-16e-instruct",
    ],
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    requiresApiKey: true,
    keyUrl: "https://console.groq.com/keys",
    keyPlaceholder: "gsk_...",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    pricingLabel: "Berbayar (Pay-as-you-go)",
    description:
      "Akses langsung ke lini GPT dan reasoning model OpenAI dengan dukungan JSON output yang stabil.",
    defaultModel: "gpt-4.1-mini",
    suggestedModels: ["gpt-4.1-mini", "gpt-4.1", "o4-mini"],
    defaultBaseUrl: "https://api.openai.com/v1",
    requiresApiKey: true,
    keyUrl: "https://platform.openai.com/api-keys",
    keyPlaceholder: "sk-...",
  },
  ollama: {
    id: "ollama",
    name: "Ollama (Lokal)",
    pricingLabel: "100% Gratis & Offline",
    description:
      "Menjalankan model langsung di PC/laptop sendiri tanpa mengirim data ke cloud dan tanpa batas kuota.",
    defaultModel: "qwen2.5-coder:14b",
    suggestedModels: [
      "qwen2.5-coder:14b",
      "llama3.1:8b",
      "deepseek-r1:14b",
    ],
    defaultBaseUrl: "http://127.0.0.1:11434/v1",
    requiresApiKey: false,
    keyPlaceholder: "Tidak wajib diisi untuk Ollama lokal",
  },
  custom: {
    id: "custom",
    name: "Custom OpenAI-Compatible",
    pricingLabel: "Sesuai Endpoint",
    description:
      "Endpoint kompatibel OpenAI lainnya seperti LM Studio, Together, Fireworks, atau proxy pribadi.",
    defaultModel: "gpt-4o-mini",
    suggestedModels: [],
    defaultBaseUrl: "http://127.0.0.1:1234/v1",
    requiresApiKey: false,
    keyPlaceholder: "Opsional tergantung server",
  },
};

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••••${trimmed.slice(-4)}`;
}

export function getEnvFallbackKey(provider: ProviderId): string {
  switch (provider) {
    case "gemini":
      return process.env.GEMINI_API_KEY || "";
    case "openrouter":
      return process.env.OPENROUTER_API_KEY || "";
    case "groq":
      return process.env.GROQ_API_KEY || "";
    case "openai":
      return process.env.OPENAI_API_KEY || "";
    default:
      return "";
  }
}
