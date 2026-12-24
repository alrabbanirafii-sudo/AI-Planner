import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractRelevantPrdExcerpt,
  parseTaskPromptBlocks,
} from "@/lib/task-engine";

describe("parseTaskPromptBlocks", () => {
  it("normalizes task codes T-01 and T1 identically and strips fences/markers", () => {
    const raw = [
      "<<<PROMPT: T-01>>>",
      "```text",
      "Implementasikan halaman beranda dengan filter kategori transaksi harian.",
      "```",
      "<<<END_PROMPT>>>",
      "<<<PROMPT: T2>>>",
      "Tambahkan validasi form input transaksi dan tampilkan pesan error yang jelas.",
      "<<<END_PROMPT>",
    ].join("\n");

    const map = parseTaskPromptBlocks(raw);
    assert.equal(map.size, 2);
    assert.equal(
      map.get("T-1"),
      "Implementasikan halaman beranda dengan filter kategori transaksi harian."
    );
    assert.equal(
      map.get("T-2"),
      "Tambahkan validasi form input transaksi dan tampilkan pesan error yang jelas."
    );
  });

  it("ignores prompt blocks that are 30 characters or shorter", () => {
    const raw = [
      "<<<PROMPT: T-01>>>",
      "Terlalu pendek",
      "<<<END_PROMPT>>>",
      "<<<PROMPT: T-02>>>",
      "Bangun API route untuk CRUD transaksi lengkap dengan validasi skema Zod.",
      "<<<END_PROMPT>>>",
    ].join("\n");

    const map = parseTaskPromptBlocks(raw);
    assert.equal(map.has("T-1"), false);
    assert.equal(map.has("T-2"), true);
  });
});

describe("extractRelevantPrdExcerpt", () => {
  it("prioritizes technical sections and caps output at 7500 characters", () => {
    const prd = [
      "## 1. Overview\nRingkasan proyek kasir warkop.",
      "## 2. Requirements\n" + "Syarat non teknis yang panjang. ".repeat(30),
      "## 5. Architecture\nNext.js App Router + SQLite lokal.",
      "## 6. Database Schema\n" + "CREATE TABLE orders (id TEXT PRIMARY KEY); ".repeat(250),
    ].join("\n---\n");

    const excerpt = extractRelevantPrdExcerpt(prd);
    assert.ok(excerpt.length <= 7500);
    assert.match(excerpt, /Overview/);
    assert.match(excerpt, /Architecture/);
    assert.match(excerpt, /Database Schema/);
    assert.doesNotMatch(excerpt, /Syarat non teknis yang panjang/);
  });

  it("caps short-delimiter PRD markdown to 7500 characters", () => {
    const raw = "X".repeat(9000);
    assert.equal(extractRelevantPrdExcerpt(raw).length, 7500);
  });
});
