import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AgyCliError,
  parseAgyStreamOutput,
  resolveAgyAutoClaudeModel,
  resolveAgyAutoModel,
  validateAgyModelName,
} from "@/lib/antigravity-cli";

describe("validateAgyModelName", () => {
  it("accepts safe model slugs", () => {
    assert.equal(validateAgyModelName("gemini-4-neon-low"), "gemini-4-neon-low");
    assert.equal(
      validateAgyModelName("  claude-sonnet-5-5-medium  "),
      "claude-sonnet-5-5-medium"
    );
    assert.equal(
      validateAgyModelName("gemini-pro-orchestrator-neon"),
      "gemini-pro-orchestrator-neon"
    );
    assert.equal(validateAgyModelName("provider/model:latest"), "provider/model:latest");
  });

  it("rejects empty strings, spaces, parens, and shell metacharacters", () => {
    for (const bad of [
      "",
      "   ",
      "gemini 4 neon",
      "model(high)",
      "model&whoami",
      "model|cat",
      "model;rm -rf /",
      "-leading-dash",
      "model`id`",
    ]) {
      assert.throws(() => validateAgyModelName(bad), AgyCliError);
    }
  });
});

describe("parseAgyStreamOutput", () => {
  it("concatenates step_update deltas and prefers final result.response", () => {
    const stdout = [
      JSON.stringify({ event: "init", session_id: "abc" }),
      JSON.stringify({ event: "step_update", step_update: { text_delta: "Halo " } }),
      JSON.stringify({ event: "step_update", step_update: { text_delta: "dunia!" } }),
      JSON.stringify({ event: "result", result: { response: "Halo dunia final." } }),
    ].join("\n");

    const parsed = parseAgyStreamOutput(stdout);
    assert.equal(parsed.text, "Halo dunia final.");
    assert.equal(parsed.errorMessage, undefined);
  });

  it("uses step_update deltas when result.response is absent", () => {
    const stdout = [
      JSON.stringify({ event: "step_update", step_update: { text_delta: "Bagian 1 " } }),
      JSON.stringify({ event: "step_update", step_update: { text_delta: "Bagian 2" } }),
    ].join("\n");

    const parsed = parseAgyStreamOutput(stdout);
    assert.equal(parsed.text, "Bagian 1 Bagian 2");
    assert.equal(parsed.errorMessage, undefined);
  });

  it("handles structured_output and ERROR status", () => {
    const structuredStdout = JSON.stringify({
      event: "result",
      result: { structured_output: { ok: true, count: 3 } },
    });
    const parsedStructured = parseAgyStreamOutput(structuredStdout);
    assert.equal(parsedStructured.text, '{"ok":true,"count":3}');

    const errorStdout = JSON.stringify({
      event: "result",
      result: { status: "ERROR", error: "Quota exceeded" },
    });
    const parsedErr = parseAgyStreamOutput(errorStdout);
    assert.equal(parsedErr.errorMessage, "Quota exceeded");
  });

  it("falls back to plain text lines when output is not NDJSON", () => {
    const parsed = parseAgyStreamOutput("Baris pertama\nBaris kedua\n");
    assert.equal(parsed.text, "Baris pertama\nBaris kedua");
    assert.equal(parsed.errorMessage, undefined);
  });
});

describe("resolveAgyAutoModel and resolveAgyAutoClaudeModel", () => {
  it("routes ping and light prompts to fast low-tier models", () => {
    const pingParams = {
      thinkingLevel: "low",
      systemPrompt: "Ping",
      userPrompt: "Balas OK",
    };
    assert.equal(resolveAgyAutoModel(pingParams), "gemini-helium-low");
    assert.equal(resolveAgyAutoClaudeModel(pingParams), "claude-sonnet-5-5-low");

    const lightParams = {
      systemPrompt: "Bantu pengguna dengan pertanyaan singkat.",
      userPrompt: "Apa beda SQL dan NoSQL? ".repeat(40),
    };
    assert.equal(resolveAgyAutoModel(lightParams), "gemini-helium-low");
    assert.equal(resolveAgyAutoClaudeModel(lightParams), "claude-sonnet-5-5-low");
  });

  it("routes medium planning prompts to medium-tier models", () => {
    const mediumParams = {
      thinkingLevel: "medium",
      systemPrompt: "Susun DESIGN.md UX & UI Brief.",
      userPrompt: "Aplikasi pencatat pengeluaran harian.",
    };
    assert.equal(resolveAgyAutoModel(mediumParams), "gemini-helium-medium");
    assert.equal(resolveAgyAutoClaudeModel(mediumParams), "claude-sonnet-5-5-low");
  });

  it("routes heavy PRD/architecture prompts to stronger models", () => {
    const heavyParams = {
      systemPrompt: "Susun PRD lengkap dan database schema.",
      userPrompt: "Bangun aplikasi multi-tenant SaaS POS kasir dengan RBAC & integrasi payment.",
    };
    assert.equal(resolveAgyAutoModel(heavyParams), "gemini-4-neon-low");
    assert.equal(resolveAgyAutoClaudeModel(heavyParams), "claude-sonnet-5-5-medium");
  });
});
