"use client";

import React, { useState } from "react";
import type { ModelTier } from "@/types/planner";

interface ModelGuideEntry {
  tier: ModelTier;
  title: string;
  antigravitySwitch: string;
  exampleModels: string[];
  costProfile: string;
  bestFor: string[];
  avoidFor: string;
}

const MODEL_GUIDE: ModelGuideEntry[] = [
  {
    tier: "fast",
    title: "Tier Cepat & Hemat Kuota",
    antigravitySwitch: "Fast / Flash Tier",
    exampleModels: ["Gemini Flash / Flash Lite", "Claude Haiku", "GPT-4.1 mini"],
    costProfile: "Limit paling longgar & respon sangat cepat",
    bestFor: [
      "Setup file konfigurasi awal dan package dasar",
      "Endpoint CRUD sederhana dengan skema yang sudah fix",
      "Komponen UI statis, halaman informasi, atau perbaikan teks",
      "Penambahan unit test untuk fungsi utilitas murni",
    ],
    avoidFor:
      "Jangan dipakai untuk merancang skema database kompleks atau logika transaksi kasir/pembayaran kritis.",
  },
  {
    tier: "balanced",
    title: "Tier Seimbang (Harian)",
    antigravitySwitch: "Medium / Balanced Tier",
    exampleModels: ["Gemini Neon Medium / Pro", "Claude Sonnet", "GPT-4.1"],
    costProfile: "Keseimbangan kecepatan & pemahaman lintas file",
    bestFor: [
      "Integrasi frontend form dengan REST API dan validasi",
      "State management interaktif, filter, pencarian, dan pagination",
      "Menulis endpoint bisnis menengah dengan relasi 2-3 tabel",
      "Memperbaiki bug yang sudah jelas lokasi file-nya",
    ],
    avoidFor:
      "Untuk refactor arsitektur besar atau debugging bug lintas 10+ file, naikkan ke tier Reasoning Tinggi.",
  },
  {
    tier: "reasoning",
    title: "Tier Reasoning Tinggi (Kritis)",
    antigravitySwitch: "High / XHigh Reasoning Tier",
    exampleModels: [
      "Gemini Hydrogen XHigh / Pro High",
      "Claude Opus / Sonnet Thinking",
      "o3 / o4-mini",
    ],
    costProfile: "Pemakaian kuota lebih besar, akurasi arsitektur tinggi",
    bestFor: [
      "Perancangan skema database, migrasi relasi, dan transaksi atomik",
      "Autentikasi, otorisasi, keamanan API, dan handling webhook/payment",
      "Logika perhitungan keuangan/stok kasir yang tidak boleh selisih",
      "Debugging race condition atau error kompleks lintas server-client",
    ],
    avoidFor:
      "Boros kuota jika dipakai sekadar mengganti warna tombol, copywriting, atau CRUD standar.",
  },
  {
    tier: "frontend",
    title: "Tier UI & Interaksi Presisi",
    antigravitySwitch: "Balanced / UI Specialist Tier",
    exampleModels: ["Gemini Neon High / Pro", "Claude Sonnet"],
    costProfile: "Optimal untuk ketelitian CSS, layout, dan aksesibilitas",
    bestFor: [
      "Membangun app shell responsif (desktop sidebar + mobile drawer)",
      "Halaman workspace split-pane, canvas interaktif, dan tabel padat",
      "Menjaga kontras tema terang/gelap dan navigasi keyboard (a11y)",
    ],
    avoidFor:
      "Pastikan spesifikasi data & API sudah jelas sebelum menyuruh model menata UI.",
  },
];

export default function ModelsGuidePage() {
  const [filterTier, setFilterTier] = useState<"all" | ModelTier>("all");

  const visibleEntries =
    filterTier === "all"
      ? MODEL_GUIDE
      : MODEL_GUIDE.filter((item) => item.tier === filterTier);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="space-y-1.5 border-b border-[var(--border-subtle)] pb-4">
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">
          Panduan Model Antigravity
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Acuan memilih tier model yang tepat agar hemat kuota dan tetap akurat.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter tier model">
        {(
          [
            { id: "all", label: "Semua Tier" },
            { id: "fast", label: "Fast / Hemat" },
            { id: "balanced", label: "Seimbang" },
            { id: "reasoning", label: "Reasoning Tinggi" },
            { id: "frontend", label: "UI & Styling" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilterTier(item.id)}
            aria-pressed={filterTier === item.id}
            className={`min-h-[40px] px-3.5 rounded-md text-xs font-semibold border transition-colors ${
              filterTier === item.id
                ? "border-[var(--accent-text)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleEntries.map((entry) => (
          <article
            key={entry.tier}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-mono font-semibold text-[var(--accent-text)]">
                  {entry.antigravitySwitch}
                </div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  {entry.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {entry.costProfile}
                </p>
              </div>

              <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
                <div className="text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Pilihan model di Antigravity:
                </div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {entry.exampleModels.join(" / ")}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Cocok dipakai untuk:
                </div>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)] list-disc pl-4">
                  {entry.bestFor.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--warning)]">
                Catatan:
              </span>{" "}
              {entry.avoidFor}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
