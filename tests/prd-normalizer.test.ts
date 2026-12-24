import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergePrdSectionPatch } from "@/lib/prd-engine";
import { normalizePrdSections } from "@/lib/prd-normalizer";

describe("normalizePrdSections", () => {
  it("normalizes all 7 canonical sections in order", () => {
    const result = normalizePrdSections([
      { slug: "tech-stack", title: "Tech Stack", content: "Next.js + SQLite" },
      { slug: "overview", title: "Overview", content: "Aplikasi kasir cepat" },
    ]);

    assert.equal(result.length, 7);
    assert.deepEqual(
      result.map((s) => s.slug),
      [
        "overview",
        "requirements",
        "core-features",
        "user-flow",
        "architecture",
        "database-schema",
        "tech-stack",
      ]
    );
    assert.equal(result[0].content, "Aplikasi kasir cepat");
    assert.equal(result[6].content, "Next.js + SQLite");
  });

  it("does not duplicate architecture content into a missing user-flow section", () => {
    const result = normalizePrdSections([
      { slug: "overview", title: "Overview", content: "Ringkasan produk" },
      { slug: "requirements", title: "Requirements", content: "Kebutuhan fungsional" },
      { slug: "core-features", title: "Core Features", content: "Daftar fitur inti" },
      { slug: "architecture", title: "Architecture", content: "Arsitektur monolit modular" },
      { slug: "database-schema", title: "Database Schema", content: "Tabel users & orders" },
      { slug: "tech-stack", title: "Tech Stack", content: "TypeScript + Tailwind" },
    ]);

    const userFlow = result.find((s) => s.slug === "user-flow");
    const arch = result.find((s) => s.slug === "architecture");
    assert.ok(userFlow);
    assert.ok(arch);
    assert.equal(arch.content, "Arsitektur monolit modular");
    assert.notEqual(userFlow.content, arch.content);
    assert.match(userFlow.content, /belum terisi detail/i);
  });

  it("allows positional fallback only for non-canonical extra sections", () => {
    const result = normalizePrdSections([
      { slug: "custom-intro", title: "Ringkasan Eksekutif", content: "Isi pengantar kustom" },
    ]);
    assert.equal(result[0].slug, "overview");
    assert.equal(result[0].content, "Isi pengantar kustom");
  });
});

describe("mergePrdSectionPatch", () => {
  it("updates only patched sections while keeping others intact", () => {
    const existing = normalizePrdSections([
      { slug: "overview", title: "Overview", content: "Overview lama yang panjang dan jelas." },
      { slug: "core-features", title: "Core Features", content: "Fitur A dan Fitur B." },
      { slug: "tech-stack", title: "Tech Stack", content: "Next.js 16 + SQLite" },
    ]);

    const merged = mergePrdSectionPatch(existing, [
      {
        slug: "core-features",
        title: "Core Features",
        content: "Fitur A, Fitur B, dan ekspor laporan CSV.",
      },
      {
        slug: "overview",
        content: "terlalu",
      },
    ]);

    assert.equal(
      merged.find((s) => s.slug === "overview")?.content,
      "Overview lama yang panjang dan jelas."
    );
    assert.equal(
      merged.find((s) => s.slug === "core-features")?.content,
      "Fitur A, Fitur B, dan ekspor laporan CSV."
    );
    assert.equal(
      merged.find((s) => s.slug === "tech-stack")?.content,
      "Next.js 16 + SQLite"
    );
  });
});
