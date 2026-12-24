import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { designScreens, designVersions, projects } from "@/db/schema";
import { slugifyFilename } from "@/lib/export-builder";
import type { DesignDevice, DesignStylePreset } from "@/types/planner";

export function normalizeHtmlDocument(rawHtml: string, fallbackTitle: string): string {
  let html = rawHtml
    .replace(/^\uFEFF/, "")
    .replace(/^<<<HTML>>>\s*/i, "")
    .replace(/<<<END_HTML>>>\s*$/i, "")
    .replace(/<<<END>>>\s*$/i, "")
    .trim();

  const fenceMatch = html.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    html = fenceMatch[1].trim();
  } else {
    html = html.replace(/^```(?:html)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  }

  if (!/<html[\s>]/i.test(html)) {
    const safeTitle = fallbackTitle
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
    html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-50 text-slate-900 min-h-screen">
${html}
</body>
</html>`;
  } else if (!/<\/html>/i.test(html)) {
    if (!/<\/body>/i.test(html)) {
      html += "\n</body>";
    }
    html += "\n</html>";
  }

  return html;
}

export function createDesignScreenWithVersion(params: {
  projectId: string;
  screenName: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  prompt: string;
  summary: string;
  html: string;
}) {
  const db = getDb();
  const now = Date.now();
  const existing = db
    .select({ id: designScreens.id })
    .from(designScreens)
    .where(eq(designScreens.projectId, params.projectId))
    .all();

  const screenId = crypto.randomUUID();
  const cleanName = params.screenName.trim() || `Layar ${existing.length + 1}`;
  const slug = slugifyFilename(cleanName);
  const html = normalizeHtmlDocument(params.html, cleanName);

  db.transaction((tx) => {
    tx.insert(designScreens)
      .values({
        id: screenId,
        projectId: params.projectId,
        name: cleanName,
        slug,
        device: params.device,
        stylePreset: params.stylePreset,
        orderIndex: existing.length + 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    tx.insert(designVersions)
      .values({
        id: crypto.randomUUID(),
        screenId,
        versionNumber: 1,
        prompt: params.prompt,
        summary: params.summary || "Versi 1",
        html,
        createdAt: now,
      })
      .run();

    tx.update(projects)
      .set({ updatedAt: now })
      .where(eq(projects.id, params.projectId))
      .run();
  });

  return screenId;
}

export function appendDesignVersion(params: {
  screenId: string;
  projectId: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  prompt: string;
  summary: string;
  html: string;
}) {
  const db = getDb();
  const now = Date.now();
  const latest = db
    .select()
    .from(designVersions)
    .where(eq(designVersions.screenId, params.screenId))
    .orderBy(desc(designVersions.versionNumber))
    .get();

  const nextVersion = latest ? latest.versionNumber + 1 : 1;
  const html = normalizeHtmlDocument(params.html, `Desain v${nextVersion}`);

  db.transaction((tx) => {
    tx.insert(designVersions)
      .values({
        id: crypto.randomUUID(),
        screenId: params.screenId,
        versionNumber: nextVersion,
        prompt: params.prompt,
        summary: params.summary || `Versi ${nextVersion}`,
        html,
        createdAt: now,
      })
      .run();

    tx.update(designScreens)
      .set({
        device: params.device,
        stylePreset: params.stylePreset,
        updatedAt: now,
      })
      .where(eq(designScreens.id, params.screenId))
      .run();

    tx.update(projects)
      .set({ updatedAt: now })
      .where(eq(projects.id, params.projectId))
      .run();
  });

  return nextVersion;
}
