import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  normalizeGithubRepo,
  sanitizeGithubDescription,
  validateWorkspacePath,
} from "@/lib/git-github";

describe("normalizeGithubRepo", () => {
  it("accepts owner/repo, HTTPS URL, and SSH URL", () => {
    assert.equal(normalizeGithubRepo(""), "");
    assert.equal(normalizeGithubRepo("alrabbanirafii-sudo/AI-Planner"), "alrabbanirafii-sudo/AI-Planner");
    assert.equal(
      normalizeGithubRepo("https://github.com/alrabbanirafii-sudo/AI-Planner.git"),
      "alrabbanirafii-sudo/AI-Planner"
    );
    assert.equal(
      normalizeGithubRepo("git@github.com:alrabbanirafii-sudo/AI-Planner.git"),
      "alrabbanirafii-sudo/AI-Planner"
    );
  });

  it("rejects non-github hosts and traversal patterns", () => {
    for (const bad of [
      "https://gitlab.com/owner/repo",
      "owner/repo/extra",
      "../owner/repo",
      "owner/../repo",
      "not-a-repo",
    ]) {
      assert.throws(() => normalizeGithubRepo(bad));
    }
  });
});

describe("validateWorkspacePath", () => {
  it("rejects relative paths, drive root, home dir, repo root, data dir, and .git", () => {
    const repoRoot = path.resolve(process.cwd());
    const dataDir = path.join(repoRoot, "data");
    const homeDir = path.resolve(os.homedir());
    const driveRoot = path.parse(repoRoot).root;

    assert.equal(validateWorkspacePath(""), "");
    assert.throws(() => validateWorkspacePath("relative/project"));
    assert.throws(() => validateWorkspacePath(driveRoot));
    assert.throws(() => validateWorkspacePath(homeDir));
    assert.throws(() => validateWorkspacePath(repoRoot));
    assert.throws(() => validateWorkspacePath(dataDir));
    assert.throws(() => validateWorkspacePath(path.join(repoRoot, "src")));
    assert.throws(() => validateWorkspacePath(path.join(path.dirname(repoRoot), "demo", ".git")));

    if (process.platform === "win32") {
      assert.throws(() => validateWorkspacePath(dataDir.toLowerCase()));
      assert.throws(() => validateWorkspacePath(repoRoot.toUpperCase()));
      assert.throws(() => validateWorkspacePath("C:\\Windows\\System32"));
    }
  });

  it("accepts a safe absolute sibling directory", () => {
    const safeDir = path.resolve(process.cwd(), "..", "ai-planner-safe-test-project");
    assert.equal(validateWorkspacePath(safeDir), safeDir);
  });
});

describe("sanitizeGithubDescription", () => {
  it("strips newlines, tabs, and control characters into single spaces", () => {
    const raw =
      "Prompt Vault\r\n\r\nFitur Utama:\n\t- Simpan prompt\u0000\u0007\n- Cari cepat";
    assert.equal(
      sanitizeGithubDescription(raw),
      "Prompt Vault Fitur Utama: - Simpan prompt - Cari cepat"
    );
  });

  it("caps long descriptions at 350 characters", () => {
    const longText = "kata ".repeat(120);
    const cleaned = sanitizeGithubDescription(longText);
    assert.ok(cleaned && cleaned.length <= 350);
  });

  it("returns undefined for empty or control-only strings", () => {
    assert.equal(sanitizeGithubDescription(""), undefined);
    assert.equal(sanitizeGithubDescription("  \r\n\t\u0000  "), undefined);
  });
});
