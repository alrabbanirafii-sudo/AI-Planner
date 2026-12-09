import type {
  DesignScreen,
  DesignVersion,
  PlannerPrdVersion,
  PlannerProject,
  PlannerTask,
} from "@/types/planner";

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

export function buildAgentKickoffPrompt(
  project: PlannerProject,
  latestPrd: PlannerPrdVersion | undefined,
  tasks: PlannerTask[],
  preferredAgent = "Antigravity"
): string {
  const firstPending = tasks.find((t) => t.status !== "done") || tasks[0];
  const phases = Array.from(
    new Map(tasks.map((t) => [t.phaseNumber, t.phaseTitle])).entries()
  );

  return [
    `[Langkah 0 - Prompt Onboarding Workspace untuk ${preferredAgent}: ${project.title}]`,
    "",
    `Kamu akan membantu membangun aplikasi "${project.title}" secara bertahap menggunakan file PRD.md dan TASKS.md yang ada di folder proyek ini.`,
    "",
    `Tugas Onboarding (lakukan sekarang sebelum mulai ngoding fitur):`,
    `1. Cek apakah folder workspace saat ini sudah memiliki package.json atau masih folder kosong hasil ekstrak ZIP bundle. Jika masih kosong, catat langkah scaffold proyek awal sebelum mengeksekusi task pertama.`,
    `2. Baca file PRD.md untuk memahami tujuan produk, alur pengguna, arsitektur, skema penyimpanan data, dan batasan v1.`,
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
