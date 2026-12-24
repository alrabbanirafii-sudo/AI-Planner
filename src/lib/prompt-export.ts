import type {
  DesignScreen,
  DesignVersion,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
  ProjectDesignSpecVersion,
  ProjectFlowVersion,
} from "@/types/planner";

export interface ExportContextExtras {
  latestFlow?: ProjectFlowVersion;
  latestDesignSpec?: ProjectDesignSpecVersion;
  designs?: DesignScreen[];
}

export function buildUiToCodePrompt(params: {
  project: PlannerProject;
  screen: DesignScreen;
  version: DesignVersion;
  preferredAgent?: string;
}): string {
  const { project, screen, version, preferredAgent = "Antigravity" } = params;
  return [
    `[Prompt UI-to-Code untuk ${preferredAgent}: ${project.title} - Layar "${screen.name}"]`,
    "",
    `Rekomendasi Model di ${preferredAgent}: Balanced / UI Specialist Tier (Gemini Neon High / Pro, Claude Sonnet)`,
    "",
    `Role: Bertindaklah sebagai Senior Frontend Engineer untuk proyek "${project.title}".`,
    "",
    `Konteks:`,
    `- Stack proyek: ${project.techStackSummary || "Next.js + Tailwind CSS (atau sesuai PRD.md)"}`,
    `- Layar yang dibangun: ${screen.name} (target utama: ${screen.device === "mobile" ? "Mobile-first 390px" : "Desktop 1280px"}, responsif di semua ukuran layar)`,
    `- Versi prototipe acuan: Desain v${version.versionNumber} (${version.summary})`,
    "",
    `Tugas:`,
    `Implementasikan halaman/komponen "${screen.name}" ke dalam kode aplikasi produksi berdasarkan struktur layout, hierarki visual, dan alur interaksi pada prototipe HTML di bawah ini.`,
    "",
    `Ketentuan Kualitas:`,
    `- Pecah komponen agar rapi dan hubungkan dengan API/state nyata (bukan data statis permanen).`,
    `- Hapus tag Tailwind Play CDN (<script src="https://cdn.tailwindcss.com">) dan ganti semua inline onclick/alert()/confirm() pada prototipe menjadi state/handler React yang bersih.`,
    `- Sertakan empty, loading, dan error state yang jelas.`,
    `- Jaga kontras WCAG AA, navigasi keyboard, dan bebas horizontal overflow di mobile.`,
    "",
    `Referensi Prototipe HTML (v${version.versionNumber}):`,
    "```html",
    version.html,
    "```",
  ].join("\n");
}

export function buildAgentsMd(params: {
  project: PlannerProject;
  latestPrd?: PlannerPrdVersion;
  latestFlow?: ProjectFlowVersion;
  latestDesignSpec?: ProjectDesignSpecVersion;
  designs?: DesignScreen[];
}): string {
  const { project, latestPrd, latestFlow, latestDesignSpec, designs = [] } =
    params;

  const contextFiles: string[] = [
    `- \`PRD.md\`: Spesifikasi produk, kebutuhan, alur, skema data, dan batasan v1${
      latestPrd ? ` (Versi ${latestPrd.versionNumber})` : ""
    }.`,
  ];
  if (latestFlow) {
    contextFiles.push(
      `- \`FLOW.md\`: Diagram Mermaid User Flow, Database ERD, dan Peta Rute halaman (v${latestFlow.versionNumber}).`
    );
  }
  if (latestDesignSpec) {
    contextFiles.push(
      `- \`DESIGN.md\`: UX & UI Brief (karakter produk, inventaris layar, state matrix, dan delegasi visual) atau Design System final buatan agent (v${latestDesignSpec.versionNumber}).`
    );
  }
  if (designs.length > 0) {
    contextFiles.push(
      `- \`designs/*.html\`: Referensi prototipe HTML interaktif per layar (${designs
        .map((d) => d.name)
        .join(", ")}).`
    );
  }
  contextFiles.push(
    "- `TASKS.md` & `prompts/*.md`: Daftar task bertahap beserta kriteria selesai."
  );

  return [
    `# AGENTS.md - Aturan Coding Agent untuk ${project.title}`,
    "",
    "## Konteks Proyek",
    `- **Nama Proyek:** ${project.title}`,
    `- **Ide Utama:** ${project.idea}`,
    `- **Stack Utama:** ${project.techStackSummary || "Lihat PRD.md bagian Tech Stack"}`,
    `- **Target Platform:** ${project.recommendedTarget || "Sesuai PRD.md"}`,
    `- **Git Workflow:** ${
      project.gitWorkflowMode === "feature_branch"
        ? "Eksperimen Aman (main + dev + branch feat/per-task)"
        : project.gitWorkflowMode === "none"
        ? "Bebas / Tidak diwajibkan"
        : "Solo (main + dev)"
    }`,
    ...(project.githubRepo
      ? [`- **Repo GitHub:** https://github.com/${project.githubRepo}`]
      : []),
    "",
    "## Sumber Kebenaran (Context Files)",
    ...contextFiles,
    "",
    "## Aturan Eksekusi Wajib",
    "1. **Ikuti Satu Sumber Kebenaran Persistensi:** Patuhi arsitektur penyimpanan yang tertulis di `PRD.md` & `FLOW.md` (jangan mencampur localStorage dan DB server secara bertentangan).",
    "2. **Rancang Visual via Skill Agent & Patuhi UX Brief (`DESIGN.md`):** Baca `DESIGN.md` untuk inventaris layar, hierarki informasi, micro-copy, dan state matrix. Jika `DESIGN.md` masih berupa UX Brief (belum mengunci token visual), rancang Design System orisinalmu sendiri (palet warna, tipografi, spacing, radius) menggunakan skill desain yang terpasang di workspace (misal `antislop`, `impeccable`, `ui-ux-pro-max`) sebelum menulis komponen UI; jika user sudah mengimpor/menyimpan Design System final di `DESIGN.md`, patuhi token tersebut. Untuk referensi `designs/*.html`, hapus Tailwind Play CDN & `window.alert()` saat konversi ke kode produksi.",
    "3. **Kerjakan Task Secara Atomik:** Fokus pada 1 kode task di `TASKS.md` per sesi, penuhi semua Acceptance Criteria, dan tangani empty/loading/error state.",
    "4. **Verifikasi Sebelum Selesai:** Setelah mengubah kode, selalu jalankan build/typecheck/lint (`npm run lint`, `npx tsc --noEmit`, `npm run build` atau sesuai stack) dan pastikan tidak ada error.",
    ...buildGitWorkflowRules(project),
    "",
  ].join("\n");
}

export function suggestTaskBranchName(task: { code: string; title: string }): string {
  const codeSlug = task.code
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const titleSlug = task.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
  return `feat/${[codeSlug, titleSlug].filter(Boolean).join("-") || "task"}`;
}

export function buildGitWorkflowRules(project: PlannerProject): string[] {
  const mode = project.gitWorkflowMode || "solo_dev";
  if (mode === "none") return [];

  const hasRemote = Boolean(project.githubRepo?.trim());

  if (mode === "feature_branch") {
    return [
      hasRemote
        ? "5. **Disiplin Git & Branching (Eksperimen Aman):** Dilarang ngoding langsung di `main`. Buat branch baru `feat/<kode-task>-<nama>` dari `dev` untuk setiap task atau fitur uji coba, commit setelah lulus lint/typecheck/build lalu langsung push ke remote (`git push -u origin <branch>`), merge ke `dev` & push `origin/dev` untuk testing, lalu merge/push ke `main` hanya jika sudah stabil dan disetujui user."
        : "5. **Disiplin Git & Branching (Eksperimen Aman):** Dilarang ngoding langsung di `main`. Buat branch baru `feat/<kode-task>-<nama>` dari `dev` untuk setiap task atau fitur uji coba, commit setelah lulus lint/typecheck/build, merge ke `dev` untuk testing, lalu merge ke `main` hanya jika sudah stabil dan disetujui user.",
    ];
  }

  return [
    hasRemote
      ? "5. **Disiplin Git & Branching (Solo `main + dev`):** Dilarang ngoding langsung di `main`. Kerjakan perubahan di branch `dev`, commit berkala dengan pesan jelas setelah lulus lint/typecheck/build lalu langsung push ke GitHub (`git push origin dev`) agar progres tercatat online, dan merge/push ke `main` hanya setelah dites dan disetujui user."
      : "5. **Disiplin Git & Branching (Solo `main + dev`):** Dilarang ngoding langsung di `main`. Kerjakan perubahan di branch `dev`, commit berkala dengan pesan jelas setelah lulus lint/typecheck/build, lalu merge ke `main` hanya setelah dites dan disetujui user.",
  ];
}

export function buildAgentKickoffPrompt(
  project: PlannerProject,
  latestPrd: PlannerPrdVersion | undefined,
  tasks: PlannerTask[],
  preferredAgent = "Antigravity",
  contextExtras?: ExportContextExtras
): string {
  const firstPending = tasks.find((t) => t.status !== "done") || tasks[0];
  const phases = Array.from(
    new Map(tasks.map((t) => [t.phaseNumber, t.phaseTitle])).entries()
  );

  const extraReadSteps: string[] = [];
  if (contextExtras?.latestFlow) {
    extraReadSteps.push(
      "   - Baca `FLOW.md` untuk memahami peta rute halaman, diagram alur, dan relasi entitas (ERD)."
    );
  }
  if (contextExtras?.latestDesignSpec) {
    extraReadSteps.push(
      "   - Baca `DESIGN.md` untuk memahami UX Brief (inventaris layar, hierarki informasi, state matrix) dan cek apakah visual tokens didelegasikan ke skill desainmu atau sudah dikunci oleh user."
    );
  }
  if (contextExtras?.designs && contextExtras.designs.length > 0) {
    extraReadSteps.push(
      `   - Cek folder \`designs/\` (${contextExtras.designs
        .map((d) => d.slug || d.name)
        .join(", ")}) sebagai acuan visual layar.`
    );
  }
  const gitMode = project.gitWorkflowMode || "solo_dev";
  if (gitMode !== "none") {
    extraReadSteps.push(
      `   - Pastikan Git siap: cek apakah repo sudah \`git init\` dan punya \`.gitignore\`, pastikan berada di branch \`dev\` (buat dari \`main\` jika belum ada)${
        project.githubRepo
          ? `, dan tautkan remote \`origin\` ke \`https://github.com/${project.githubRepo}.git\``
          : ""
      }${
        gitMode === "feature_branch"
          ? " (saat mulai task, buat branch `feat/<kode-task>-<nama>` dari `dev`)"
          : ""
      }.`
    );
  }

  return [
    `[Langkah 0 - Prompt Onboarding Workspace untuk ${preferredAgent}: ${project.title}]`,
    "",
    `Kamu akan membantu membangun aplikasi "${project.title}" secara bertahap menggunakan dokumen konteks di folder proyek ini (AGENTS.md, PRD.md, TASKS.md${
      contextExtras?.latestFlow ? ", FLOW.md" : ""
    }${contextExtras?.latestDesignSpec ? ", DESIGN.md" : ""}).`,
    "",
    `Tugas Onboarding (lakukan sekarang sebelum mulai ngoding fitur):`,
    `1. Cek apakah folder workspace saat ini sudah memiliki package.json atau masih folder awal yang baru berisi dokumen konteks dari AI-Planner. Jika masih kosong, catat langkah scaffold proyek awal sebelum mengeksekusi task pertama.`,
    `2. Baca AGENTS.md (jika ada) dan PRD.md untuk memahami aturan proyek, tujuan produk, alur pengguna, arsitektur, skema penyimpanan data, dan batasan v1.`,
    ...extraReadSteps,
    `3. Baca TASKS.md untuk melihat pembagian fase, urutan task, dan kriteria selesai (acceptance criteria).`,
    `4. Ringkas pemahamanmu dalam 4-5 poin singkat dan periksa apakah folder proyek siap untuk mengeksekusi task berikutnya${
      firstPending ? ` (${firstPending.code}: ${firstPending.title})` : ""
    }.`,
    `5. JANGAN menulis kode fitur dulu sebelum saya menempelkan prompt task spesifik dari TASKS.md.`,
    "",
    `Ringkasan Proyek:`,
    `- Ide Awal: ${project.idea}`,
    `- Stack: ${project.techStackSummary || "Lihat PRD.md"}`,
    `- PRD Aktif: ${latestPrd ? `Versi ${latestPrd.versionNumber}` : "Belum dibuat"}`,
    "",
    phases.length > 0
      ? `Daftar Fase di TASKS.md:\n${phases
          .map(([num, title]) => `- Fase ${num}: ${title}`)
          .join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
