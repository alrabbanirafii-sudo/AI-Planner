"use client";

import React, { useEffect, useState } from "react";
import { useAppShell } from "@/components/AppShell";
import { CopyButton } from "@/components/CopyButton";
import { CheckIcon } from "@/components/Icons";
import { PROVIDER_PRESETS, type ProviderPreset } from "@/lib/providers";
import type {
  ExecutionMode,
  ProviderId,
  PublicSettings,
  ThemeMode,
} from "@/types/planner";

const AGENT_OPTIONS = [
  "Antigravity",
  "Cursor",
  "Claude Code",
  "Gemini CLI",
  "Codex",
  "Windsurf",
];

const EXECUTION_MODES: Array<{
  id: ExecutionMode;
  title: string;
  description: string;
}> = [
  {
    id: "auto",
    title: "Otomatis",
    description: "AI Live jika key ada, otomatis Mode Template jika belum.",
  },
  {
    id: "simulation",
    title: "Mode Template",
    description: "Draf template statis tanpa API key (bukan AI asli).",
  },
  {
    id: "live",
    title: "Wajib AI Live",
    description: "Selalu memanggil provider AI asli.",
  },
];

interface AgyCliInfo {
  installed: boolean;
  disabled: boolean;
  version: string;
  binaryPath: string;
}

const AGY_INSTALL_CMD_WIN = "irm https://antigravity.google/cli/install.ps1 | iex";
const PRIMARY_PROVIDER_IDS: ProviderId[] = ["antigravity_cli", "gemini", "ollama"];
const OTHER_PROVIDER_IDS: ProviderId[] = ["openrouter", "groq", "openai", "custom"];

function SettingsForm({
  initialSettings,
  theme,
  setTheme,
  refreshSettings,
  agyCliInfo,
  checkingAgy,
  onRefreshAgyStatus,
}: {
  initialSettings: PublicSettings | null;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => Promise<void>;
  refreshSettings: () => Promise<void>;
  agyCliInfo: AgyCliInfo | null;
  checkingAgy: boolean;
  onRefreshAgyStatus: () => Promise<void>;
}) {
  const defaultProvider = initialSettings?.provider || "gemini";
  const [provider, setProvider] = useState<ProviderId>(defaultProvider);
  const [showOtherProviders, setShowOtherProviders] = useState(
    !PRIMARY_PROVIDER_IDS.includes(defaultProvider)
  );
  const [model, setModel] = useState(
    initialSettings?.model || PROVIDER_PRESETS[defaultProvider].defaultModel
  );
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [baseUrl, setBaseUrl] = useState(
    initialSettings?.baseUrl || PROVIDER_PRESETS[defaultProvider].defaultBaseUrl
  );
  const [preferredAgent, setPreferredAgent] = useState(
    initialSettings?.preferredAgent || "Antigravity"
  );
  const [executionMode, setExecutionMode] = useState<ExecutionMode>(
    initialSettings?.executionMode || "auto"
  );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const activePreset: ProviderPreset = PROVIDER_PRESETS[provider];

  const handleSelectProvider = (nextId: ProviderId) => {
    const preset = PROVIDER_PRESETS[nextId];
    setProvider(nextId);
    setModel(preset.defaultModel);
    setBaseUrl(preset.defaultBaseUrl);
    setTestResult(null);
    setSaveMessage(null);
    setSaveError(null);
  };

  const handleSave = async (e: React.FormEvent, clearKey = false) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);

    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim() || activePreset.defaultModel,
          apiKey: apiKeyInput.trim() || undefined,
          clearApiKey: clearKey,
          baseUrl:
            provider === "antigravity_cli"
              ? ""
              : baseUrl.trim() || activePreset.defaultBaseUrl,
          preferredAgent,
          executionMode,
          theme,
        }),
      });
      const data = (await res.json()) as {
        settings?: PublicSettings;
        error?: string;
      };
      if (!res.ok) {
        setSaveError(data.error || "Gagal menyimpan pengaturan.");
        return;
      }
      setApiKeyInput("");
      await refreshSettings();
      setSaveMessage(
        clearKey
          ? "API key tersimpan berhasil dihapus."
          : "Pengaturan provider AI berhasil disimpan."
      );
    } catch {
      setSaveError("Terjadi kesalahan saat menyimpan ke database lokal.");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          model: model.trim() || activePreset.defaultModel,
          apiKey: apiKeyInput.trim() || undefined,
          baseUrl:
            provider === "antigravity_cli"
              ? ""
              : baseUrl.trim() || activePreset.defaultBaseUrl,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        reply?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setTestResult({
          ok: false,
          message: data.error || "Tes koneksi gagal.",
        });
        return;
      }
      setTestResult({
        ok: true,
        latencyMs: data.latencyMs,
        message: `Terhubung (${data.latencyMs} ms). Respon: "${data.reply}"`,
      });
    } catch {
      setTestResult({
        ok: false,
        message: "Gagal menghubungi endpoint tes koneksi.",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e, false)} className="space-y-6">
      {/* Execution Mode Selector */}
      <section aria-labelledby="exec-mode-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="exec-mode-title"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            1. Mode Eksekusi AI
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Saat ini aktif:{" "}
            <strong className="text-[var(--text-primary)]">
              {initialSettings?.effectiveMode === "live"
                ? "AI Live"
                : "Mode Template"}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {EXECUTION_MODES.map((m) => {
            const selected = executionMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setExecutionMode(m.id)}
                aria-pressed={selected}
                className={`text-left p-4 rounded-lg border transition-colors space-y-1 ${
                  selected
                    ? "border-[var(--accent-text)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {m.title}
                  </span>
                  {selected && (
                    <CheckIcon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {m.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Provider Selector Cards */}
      <section aria-labelledby="provider-section-title" className="space-y-3">
        <h2
          id="provider-section-title"
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          2. Pilih Provider AI (untuk Mode AI Live)
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {PRIMARY_PROVIDER_IDS.map((id) => {
            const preset = PROVIDER_PRESETS[id];
            const selected = provider === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectProvider(preset.id)}
                aria-pressed={selected}
                className={`text-left p-3.5 rounded-lg border transition-colors space-y-1 ${
                  selected
                    ? "border-[var(--accent-text)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                  {selected && (
                    <CheckIcon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  )}
                </div>
                <div className="text-xs font-medium text-[var(--accent-text)]">
                  {preset.pricingLabel}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setShowOtherProviders((v) => !v)}
            aria-expanded={showOtherProviders}
            className="min-h-[36px] px-3 rounded-md text-xs font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            {showOtherProviders
              ? "Sembunyikan provider lain"
              : "Provider lain (OpenRouter, Groq, OpenAI, Custom)"}
          </button>

          {showOtherProviders && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {OTHER_PROVIDER_IDS.map((id) => {
                const preset = PROVIDER_PRESETS[id];
                const selected = provider === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectProvider(preset.id)}
                    aria-pressed={selected}
                    className={`text-left p-3.5 rounded-lg border transition-colors space-y-1 ${
                      selected
                        ? "border-[var(--accent-text)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {preset.name}
                      </span>
                      {selected && (
                        <CheckIcon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      )}
                    </div>
                    <div className="text-xs font-medium text-[var(--accent-text)]">
                      {preset.pricingLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Credential & Model Form */}
      <section
        aria-labelledby="credentials-section-title"
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="credentials-section-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              3. Konfigurasi {activePreset.name}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {activePreset.description}
            </p>
          </div>
          {activePreset.keyUrl && (
            <a
              href={activePreset.keyUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline shrink-0"
            >
              Buat API Key
            </a>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="settings-model"
            className="block text-xs font-semibold text-[var(--text-secondary)]"
          >
            Nama Model
          </label>
          <input
            id="settings-model"
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={activePreset.defaultModel}
            className="w-full min-h-[42px] px-3 rounded-md text-sm font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)]"
          />
          {activePreset.suggestedModels.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {activePreset.suggestedModels.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModel(m)}
                  className={`px-2.5 min-h-[32px] rounded text-xs font-mono border ${
                    model === m
                      ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
          {provider === "antigravity_cli" &&
            model.trim().toLowerCase() === "auto" && (
              <p className="text-[11px] text-[var(--text-secondary)] pt-1">
                Mode Auto (Gemini Cepat) aktif: Q&A/tes ringan -&gt; Gemini Helium Low, UX Brief/Task -&gt; Gemini Helium Medium, PRD/Flow kompleks -&gt; Gemini Neon Low.
              </p>
            )}
          {provider === "antigravity_cli" &&
            model.trim().toLowerCase() === "auto-claude" && (
              <p className="text-[11px] text-[var(--text-secondary)] pt-1">
                Mode Auto Claude aktif: memakai pool kuota Claude & GPT terpisah (0% mengurangi kuota Gemini). Ringan/Task -&gt; Claude Sonnet 5.5 Low, PRD/Flow kompleks -&gt; Claude Sonnet 5.5 Medium.
              </p>
            )}
          {provider === "antigravity_cli" &&
            model.trim().toLowerCase().startsWith("gemini-pro-orchestrator") && (
              <p className="text-[11px] text-[var(--text-secondary)] pt-1">
                Mode Orchestrator bawaan Antigravity aktif (planner frontier + executor cepat langsung dari agy).
              </p>
            )}
        </div>

        {activePreset.requiresApiKey && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="settings-api-key"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                API Key
              </label>
              {initialSettings?.maskedApiKey && (
                <span className="text-xs text-[var(--text-muted)] font-mono">
                  Tersimpan: {initialSettings.maskedApiKey}
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="settings-api-key"
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  initialSettings?.hasApiKey
                    ? "Biarkan kosong jika tidak ingin mengganti key tersimpan"
                    : activePreset.keyPlaceholder
                }
                className="flex-1 min-h-[42px] px-3 rounded-md text-sm font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)]"
              />
              {initialSettings?.hasApiKey && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => void handleSave(e, true)}
                  className="min-h-[42px] px-3.5 rounded-md text-xs font-medium border border-[var(--danger)]/50 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                >
                  Hapus Key
                </button>
              )}
            </div>
          </div>
        )}

        {provider === "antigravity_cli" && (
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Status Antigravity CLI (agy)
              </div>
              <button
                type="button"
                disabled={checkingAgy}
                onClick={() => void onRefreshAgyStatus()}
                className="min-h-[30px] px-2.5 rounded text-[11px] font-medium border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60 whitespace-nowrap"
              >
                {checkingAgy ? "Memeriksa..." : "Cek Ulang Status agy"}
              </button>
            </div>

            {agyCliInfo?.installed ? (
              <div className="space-y-1 text-xs">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30 font-semibold">
                  agy terdeteksi ({agyCliInfo.version || "aktif"})
                </div>
                {agyCliInfo.binaryPath && (
                  <p className="text-[11px] font-mono text-[var(--text-muted)] break-all">
                    Path: {agyCliInfo.binaryPath}
                  </p>
                )}
                <p className="text-xs text-[var(--text-secondary)]">
                  Memakai kuota Google AI Pro / Antigravity kamu. Jalankan <code>agy models</code> di terminal untuk melihat slug model yang aktif di akunmu.
                </p>
              </div>
            ) : agyCliInfo?.disabled ? (
              <p className="text-xs text-[var(--text-muted)]">
                Provider Antigravity CLI dinonaktifkan melalui environment <code>ALLOW_LOCAL_ANTIGRAVITY_CLI=false</code>.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                <p className="text-[var(--warning)] font-medium">
                  agy CLI belum terdeteksi di PATH komputer ini.
                </p>
                <div className="space-y-1">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    1. Install agy CLI lewat PowerShell:
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <code className="flex-1 px-2.5 py-2 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-primary)] break-all">
                      {AGY_INSTALL_CMD_WIN}
                    </code>
                    <CopyButton
                      text={AGY_INSTALL_CMD_WIN}
                      label="Salin Perintah Install"
                      className="shrink-0 whitespace-nowrap"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  2. Buka terminal baru, jalankan <code>agy</code>, lalu login dengan <strong>Continue with Google</strong> (akun Google AI Pro kamu). Setelah itu klik <strong>Cek Ulang Status agy</strong> di atas.
                </p>
              </div>
            )}
          </div>
        )}

        <div
          className={`grid grid-cols-1 ${
            provider === "antigravity_cli" ? "" : "sm:grid-cols-2"
          } gap-4`}
        >
          {provider !== "antigravity_cli" && (
            <div className="space-y-1.5">
              <label
                htmlFor="settings-base-url"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Base URL Endpoint
              </label>
              <input
                id="settings-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={activePreset.defaultBaseUrl}
                className="w-full min-h-[42px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="settings-agent"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Target Coding Agent Default
            </label>
            <select
              id="settings-agent"
              value={preferredAgent}
              onChange={(e) => setPreferredAgent(e.target.value)}
              className="w-full py-2.5 px-3 rounded-md text-sm bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              {AGENT_OPTIONS.map((agent) => (
                <option key={agent} value={agent}>
                  {agent}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-md text-sm font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>

          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="min-h-[44px] px-4 rounded-md text-sm font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60"
          >
            {testing ? "Menguji Koneksi..." : "Tes Koneksi Model"}
          </button>
        </div>

        {saveMessage && (
          <p
            role="status"
            className="text-xs font-medium text-[var(--success)] bg-[var(--success-soft)] px-3 py-2 rounded-md border border-[var(--success)]/30"
          >
            {saveMessage}
          </p>
        )}
        {saveError && (
          <p
            role="alert"
            className="text-xs font-medium text-[var(--danger)] bg-[var(--danger-soft)] px-3 py-2 rounded-md border border-[var(--danger)]/30"
          >
            {saveError}
          </p>
        )}
        {testResult && (
          <p
            role={testResult.ok ? "status" : "alert"}
            className={`text-xs font-medium px-3 py-2 rounded-md border ${
              testResult.ok
                ? "text-[var(--success)] bg-[var(--success-soft)] border-[var(--success)]/30"
                : "text-[var(--danger)] bg-[var(--danger-soft)] border-[var(--danger)]/30"
            }`}
          >
            {testResult.message}
          </p>
        )}
      </section>

      {/* Theme Preference */}
      <section
        aria-labelledby="theme-section-title"
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h2
            id="theme-section-title"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Tema Antarmuka
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Pilih mode gelap atau terang sesuai kondisi pencahayaan kerjamu.
          </p>
        </div>

        <div className="inline-flex rounded-md p-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          {(["light", "dark"] as ThemeMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => void setTheme(mode)}
              aria-pressed={theme === mode}
              className={`min-h-[40px] px-4 rounded text-xs font-semibold ${
                theme === mode
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {mode === "light" ? "Terang" : "Gelap"}
            </button>
          ))}
        </div>
      </section>
    </form>
  );
}

function McpIntegrationCard({
  mcpInfo,
}: {
  mcpInfo: { serverPath: string; dbPath: string } | null;
}) {
  const serverPath = mcpInfo?.serverPath || "mcp/server.mjs";
  const dbPath = mcpInfo?.dbPath || "data/ai-planner.db";

  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        "ai-planner": {
          command: "node",
          args: [serverPath],
          env: {
            AI_PLANNER_DB_PATH: dbPath,
          },
        },
      },
    },
    null,
    2
  );

  const samplePrompt =
    'Gunakan AI-Planner MCP: baca konteks proyek "<Nama Proyek>", ambil task berikutnya (get_next_task), kerjakan di workspace ini sesuai FLOW.md & DESIGN.md, verifikasi build, lalu tandai selesai (update_task_status).';

  return (
    <section
      aria-labelledby="mcp-section-title"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <h2
            id="mcp-section-title"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Integrasi Antigravity MCP (Lokal, Tanpa Copy-Paste)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Hubungkan Antigravity / Claude Code / Cursor langsung ke database SQLite AI-Planner agar coding agent bisa membaca PRD, FLOW.md, DESIGN.md, desain HTML, dan menandai task selesai otomatis.
          </p>
        </div>
        <CopyButton
          text={mcpConfigJson}
          label="Salin mcp_config.json"
          variant="primary"
          className="shrink-0 whitespace-nowrap self-start"
        />
      </div>

      <div className="space-y-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          Tambahkan blok ini ke konfigurasi MCP client kamu (
          <code className="font-mono text-[var(--text-secondary)]">
            mcp_config.json
          </code>
          ):
        </span>
        <pre className="p-3 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-secondary)] overflow-x-auto">
          {mcpConfigJson}
        </pre>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
        {[
          ["list_projects", "Lihat semua proyek & progres task"],
          ["get_project_context", "Baca PRD, FLOW.md, DESIGN.md & daftar layar"],
          ["get_next_task", "Ambil task berikutnya + prompt, branch & acuan file"],
          ["update_task_status", "Tandai todo / in_progress / done / failed"],
          ["get_design_screen", "Ambil HTML prototipe layar tertentu"],
          ["export_workspace_files", "Tulis AGENTS/PRD/FLOW/DESIGN/TASKS langsung ke folder"],
          ["save_design_spec", "Simpan balik DESIGN.md final buatan agent"],
        ].map(([toolName, desc]) => (
          <div
            key={toolName}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
          >
            <code className="font-mono text-[var(--accent-text)] font-semibold">
              {toolName}
            </code>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{desc}</p>
          </div>
        ))}
      </div>

      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[var(--text-secondary)] font-mono min-w-0">
          {samplePrompt}
        </p>
        <CopyButton
          text={samplePrompt}
          label="Salin Contoh Prompt"
          className="shrink-0 whitespace-nowrap"
        />
      </div>
    </section>
  );
}

function GithubIntegrationCard({
  settings,
  refreshSettings,
}: {
  settings: PublicSettings | null;
  refreshSettings: () => Promise<void>;
}) {
  const [tokenInput, setTokenInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const handleSaveToken = async (e: React.FormEvent, clear = false) => {
    e.preventDefault();
    if (!clear && !tokenInput.trim()) {
      setStatusMsg({
        ok: false,
        text: "Tempel GitHub Personal Access Token terlebih dahulu.",
      });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          clear
            ? { clearGithubToken: true }
            : { githubToken: tokenInput.trim() }
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStatusMsg({
          ok: false,
          text: data.error || "Gagal menyimpan token GitHub.",
        });
        return;
      }
      setTokenInput("");
      await refreshSettings();
      setStatusMsg({
        ok: true,
        text: clear
          ? "Token GitHub berhasil dihapus."
          : "Token GitHub berhasil disimpan (terenkripsi AES-256-GCM).",
      });
    } catch {
      setStatusMsg({
        ok: false,
        text: "Koneksi gagal saat menyimpan token GitHub.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestGithub = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings/github-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          tokenInput.trim() ? { githubToken: tokenInput.trim() } : {}
        ),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        login?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg({
          ok: false,
          text: data.error || "Tes koneksi GitHub gagal.",
        });
        return;
      }
      setStatusMsg({
        ok: true,
        text: `Terhubung ke GitHub sebagai @${data.login}.`,
      });
    } catch {
      setStatusMsg({
        ok: false,
        text: "Koneksi gagal saat menguji token GitHub.",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section
      aria-labelledby="github-section-title"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0 flex-1">
          <h2
            id="github-section-title"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Integrasi GitHub (Kickoff 1 Klik)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Simpan Personal Access Token secara terenkripsi di SQLite lokal agar kamu bisa membuat repo GitHub, folder proyek lokal, dan push awal (main & dev) dalam 1 klik langsung dari halaman proyek.
          </p>
        </div>
        {settings?.hasGithubToken && (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success)]/30 shrink-0 whitespace-nowrap">
            Token aktif ({settings.maskedGithubToken})
          </span>
        )}
      </div>

      <form onSubmit={(e) => void handleSaveToken(e, false)} className="space-y-3">
        <div className="space-y-1.5">
          <label
            htmlFor="settings-github-token"
            className="block text-xs font-semibold text-[var(--text-secondary)]"
          >
            GitHub Personal Access Token (opsional)
          </label>
          <input
            id="settings-github-token"
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="github_pat_... atau ghp_..."
            autoComplete="off"
            className="w-full min-h-[42px] px-3 rounded-md text-xs font-mono bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-[var(--text-primary)]"
          />
          <p className="text-[11px] text-[var(--text-muted)]">
            Gunakan Classic PAT dengan scope <code>repo</code> (paling mudah), atau Fine-Grained PAT dengan akses <strong>Contents</strong> & <strong>Administration</strong> (Read & write). Token tidak pernah dikirim ke client, MCP, atau ZIP export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] px-4 rounded-md text-xs font-semibold bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? "Menyimpan..." : "Simpan Token"}
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestGithub()}
            className="min-h-[40px] px-4 rounded-md text-xs font-semibold border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-2)] disabled:opacity-60 whitespace-nowrap"
          >
            {testing ? "Menguji..." : "Tes Koneksi GitHub"}
          </button>
          {settings?.hasGithubToken && (
            <button
              type="button"
              disabled={saving}
              onClick={(e) => void handleSaveToken(e, true)}
              className="min-h-[40px] px-3.5 rounded-md text-xs font-medium border border-[var(--danger)]/50 text-[var(--danger)] hover:bg-[var(--danger-soft)] whitespace-nowrap"
            >
              Hapus Token
            </button>
          )}
        </div>
      </form>

      {statusMsg && (
        <p
          role={statusMsg.ok ? "status" : "alert"}
          className={`text-xs font-medium px-3 py-2 rounded-md border ${
            statusMsg.ok
              ? "text-[var(--success)] bg-[var(--success-soft)] border-[var(--success)]/30"
              : "text-[var(--danger)] bg-[var(--danger-soft)] border-[var(--danger)]/30"
          }`}
        >
          {statusMsg.text}
        </p>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const { settings, theme, setTheme, refreshSettings } = useAppShell();
  const [activeTab, setActiveTab] = useState<"ai" | "integrations">("ai");
  const [agyCliInfo, setAgyCliInfo] = useState<AgyCliInfo | null>(null);
  const [mcpInfo, setMcpInfo] = useState<{
    serverPath: string;
    dbPath: string;
  } | null>(null);
  const [checkingAgy, setCheckingAgy] = useState(false);

  const fetchAgyStatus = async () => {
    setCheckingAgy(true);
    try {
      const res = await fetch("/api/settings?refreshAgy=1", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        agyCliInfo?: AgyCliInfo;
        mcpInfo?: { serverPath: string; dbPath: string };
      };
      if (data.agyCliInfo) setAgyCliInfo(data.agyCliInfo);
      if (data.mcpInfo) setMcpInfo(data.mcpInfo);
    } catch {
      // Ignore status refresh failure
    } finally {
      setCheckingAgy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            agyCliInfo?: AgyCliInfo;
            mcpInfo?: { serverPath: string; dbPath: string };
          } | null
        ) => {
          if (!cancelled && data) {
            if (data.agyCliInfo) setAgyCliInfo(data.agyCliInfo);
            if (data.mcpInfo) setMcpInfo(data.mcpInfo);
          }
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="space-y-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Settings AI
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Atur provider AI, model, tema, dan integrasi opsional.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Kategori pengaturan"
          className="inline-flex p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] max-w-full"
        >
          <button
            id="tab-settings-ai"
            type="button"
            role="tab"
            aria-selected={activeTab === "ai"}
            aria-controls="panel-settings-ai"
            onClick={() => setActiveTab("ai")}
            className={`min-h-[40px] sm:min-h-[36px] px-4 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === "ai"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            AI & Tampilan
          </button>
          <button
            id="tab-settings-integrations"
            type="button"
            role="tab"
            aria-selected={activeTab === "integrations"}
            aria-controls="panel-settings-integrations"
            onClick={() => setActiveTab("integrations")}
            className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-4 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === "integrations"
                ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>Integrasi (Opsional)</span>
            {settings?.hasGithubToken && (
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  activeTab === "integrations"
                    ? "bg-white/90"
                    : "bg-[var(--success)]"
                }`}
              />
            )}
          </button>
        </div>
      </div>

      <div
        role="tabpanel"
        id="panel-settings-ai"
        aria-labelledby="tab-settings-ai"
        hidden={activeTab !== "ai"}
      >
        <SettingsForm
          key={settings ? "loaded" : "loading"}
          initialSettings={settings}
          theme={theme}
          setTheme={setTheme}
          refreshSettings={refreshSettings}
          agyCliInfo={agyCliInfo}
          checkingAgy={checkingAgy}
          onRefreshAgyStatus={fetchAgyStatus}
        />
      </div>

      <div
        role="tabpanel"
        id="panel-settings-integrations"
        aria-labelledby="tab-settings-integrations"
        hidden={activeTab !== "integrations"}
        className="space-y-6"
      >
        <GithubIntegrationCard
          settings={settings}
          refreshSettings={refreshSettings}
        />

        <McpIntegrationCard mcpInfo={mcpInfo} />
      </div>
    </div>
  );
}
