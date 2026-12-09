import type {
  ClarifyingAnswer,
  ClarifyingQuestion,
  DesignDevice,
  DesignStylePreset,
  ModelTier,
  PrdSection,
  TaskComplexity,
} from "@/types/planner";

export interface ClarifyingQuestionsOutput {
  projectTitle: string;
  introMessage: string;
  questions: ClarifyingQuestion[];
}

export interface PrdGenerationOutput {
  projectTitle: string;
  techStackSummary: string;
  recommendedTarget: string;
  summary: string;
  assistantReply: string;
  sections: PrdSection[];
}

export interface GeneratedTaskItem {
  phaseNumber: number;
  phaseTitle: string;
  code: string;
  title: string;
  description: string;
  complexity: TaskComplexity;
  recommendedTier: ModelTier;
  modelReason: string;
  acceptanceCriteria: string[];
  antigravityPrompt: string;
  promptEnriched?: boolean;
}

export interface TaskBreakdownOutput {
  summary: string;
  tasks: GeneratedTaskItem[];
}

export interface DesignGenerationOutput {
  projectTitle: string;
  screenName: string;
  summary: string;
  suggestedNextScreens: string[];
  html: string;
}

export function assemblePrdMarkdown(
  projectTitle: string,
  sections: PrdSection[]
): string {
  const header = `# PRD: ${projectTitle}\n`;
  const body = sections
    .map((sec, idx) => `## ${idx + 1}. ${sec.title}\n\n${sec.content.trim()}`)
    .join("\n\n---\n\n");
  return `${header}\n${body}\n`;
}

export const CLARIFYING_SYSTEM_PROMPT = `Kamu adalah Product Coach & Principal Software Architect berbahasa Indonesia.
Tugasmu: membaca ide aplikasi mentah user, merespons dengan pengantar yang peka konteks domain/instansi/lokal yang disebut user, lalu mengajukan tepat 3 pertanyaan klarifikasi tajam berbentuk pilihan ganda agar PRD yang disusun nanti fokus dan tidak melebar.

Aturan ketat:
- Kembalikan JSON VALID saja tanpa teks di luar JSON.
- DILARANG menggunakan karakter em dash (—) atau double hyphen (--) sebagai pemisah kalimat. Gunakan koma, titik, atau titik dua.
- Jangan generik! Jika user menyebut konteks khusus (misal "Polban", "warkop", "barbershop", "HMJ"), sebutkan konteks itu di introMessage maupun opsi jawaban.
- Buat tepat 3 pertanyaan terpenting:
  1. Target pengguna utama & peran yang terlibat (boleh allowMultiple: true jika ada dua peran).
  2. Masalah paling krusial yang wajib diselesaikan di v1 (allowMultiple: true).
  3. Momen sukses pertama saat aplikasi baru dibuka (allowMultiple: false).
- Setiap pertanyaan punya 3 sampai 4 opsi konkret. Tandai tepat 1 opsi paling masuk akal untuk MVP v1 dengan "recommended": true.

Format JSON wajib:
{
  "projectTitle": "Nama singkat proyek (maks 5 kata)",
  "introMessage": "1-2 kalimat respons hangat yang langsung menangkap inti masalah & konteks unik ide user",
  "questions": [
    {
      "id": "q1",
      "question": "Pertanyaan klarifikasi spesifik?",
      "allowMultiple": false,
      "options": [
        {
          "id": "q1_a",
          "label": "Opsi singkat",
          "description": "Alasan/cakupan 1 kalimat bila perlu",
          "recommended": true
        }
      ]
    }
  ]
}`;

export function buildClarifyingUserPrompt(idea: string): string {
  return `Ide aplikasi user:\n"""\n${idea.trim()}\n"""\n\nBuat judul proyek sementara, introMessage yang relevan dengan konteks user, dan 3 pertanyaan klarifikasi tajam beserta opsi recommended: true pada pilihan MVP terbaik.`;
}

const PRD_QUALITY_RULES = `Aturan penulisan PRD wajib:
- DILARANG menggunakan karakter em dash (—) di seluruh teks maupun tabel.
- Hindari kalimat abstrak generik seperti "Manajemen Master Data". Gunakan istilah nyata sesuai domain user dan sertakan contoh skenario konkret khas Indonesia (format Rupiah/tanggal lokal, nama peran nyata).
- KONSISTENSI PERSISTENSI: Pilih SATU sumber kebenaran penyimpanan data utama (client-only localStorage/IndexedDB ATAU server DB seperti SQLite/PostgreSQL). Jangan mencampur klaim "seluruh data di localStorage tanpa database" di Bagian 1-3 lalu mewajibkan SQLite/Prisma di Bagian 5-7 kecuali memang arsitektur offline-sync eksplisit.
- KONVENSI STACK MODERN: Gunakan Next.js App Router terbaru dan Tailwind CSS v4 (tanpa file config legacy tailwind.config.js kecuali diminta). Pisahkan tegas antara Next.js Server Actions ('use server' di actions.ts) dan HTTP API Route Handlers (src/app/api/.../route.ts), jangan menyebut Server Action dengan method/URL HTTP seperti "Server Action POST /api/...".
- Tulis Markdown langsung di bawah penanda <<<SECTION:...>>> tanpa membungkus isi dengan backtick code block dan tanpa mengulang heading ## Judul Bagian.`;

export const PRD_PART_A_SYSTEM_PROMPT = `Kamu adalah Principal Product Architect berbahasa Indonesia yang menyusun Bagian Produk & Alur Pengguna (Bagian 1 sampai 4) dari dokumen PRD untuk coding agent Antigravity.

${PRD_QUALITY_RULES}

Format output WAJIB menggunakan penanda persis berikut:
<<<META>>>
{
  "projectTitle": "Nama Proyek (maks 5 kata)",
  "techStackSummary": "Ringkasan stack utama, misal: Next.js + Tailwind CSS + localStorage",
  "recommendedTarget": "Target platform, misal: Web App Mobile-First",
  "summary": "Ringkasan 1 kalimat untuk versi PRD v1",
  "assistantReply": "2-3 kalimat bergaya Product Coach yang merangkum arah v1 beserta 1 contoh skenario nyata dan fitur apa yang ditunda"
}
<<<SECTION:overview>>>
Subbagian: ### Masalah yang Diselesaikan, ### Tujuan Utama v1 (dengan contoh momen utama saat aplikasi dibuka), dan ### Prinsip Produk (3 prinsip tajam).
<<<SECTION:requirements>>>
Subbagian: ### Kebutuhan Pengguna (daftar fungsional spesifik), ### Kebutuhan Non-Fungsional (performa, mobile-first, integritas data, zona waktu lokal), dan ### Di Luar Cakupan Versi Pertama (daftar tegas fitur yang ditunda ke v2).
<<<SECTION:core-features>>>
Pecah menjadi Fase 1 (Fondasi MVP), Fase 2 (Kelengkapan & Pengelolaan), Fase 3 (Kenyamanan Ringan).
Setiap poin fitur WAJIB diberi tag prioritas: [high], [medium], atau [low].
<<<SECTION:user-flow>>>
Buat 3 sampai 4 alur skenario bernomor yang konkret (misal: 1. Alur Pertama Kali Membuka, 2. Aksi Utama, 3. Pengelolaan/Edit, 4. Filter & Laporan).`;

export const PRD_PART_B_SYSTEM_PROMPT = `Kamu adalah Principal Software & Database Architect berbahasa Indonesia yang menyusun Bagian Arsitektur, Skema Data, dan Tech Stack (Bagian 5 sampai 7) dari dokumen PRD agar langsung siap dieksekusi coding agent Antigravity.

${PRD_QUALITY_RULES}

Format output WAJIB menggunakan penanda persis berikut:
<<<SECTION:architecture>>>
Jelaskan pola arsitektur, struktur folder/komponen utama beserta tanggung jawabnya, serta daftar endpoint HTTP API Route Handlers (\`src/app/api/.../route.ts\`) ATAU fungsi Server Action (\`src/app/actions.ts\`) / localStorage service sesuai stack yang konsisten dengan Bagian 1-4 (jangan campur endpoint HTTP dengan \`'use server'\`).
<<<SECTION:database-schema>>>
Tampilkan setiap entitas/tabel penyimpanan data (atau model state/localStorage jika aplikasi client-only) dengan subjudul ### Nama Tabel (\`nama_tabel\`) diikuti tabel Markdown berkolom: | Field | Tipe | Kegunaan |.
WAJIB sertakan subbagian ### Aturan Bisnis & Edge Cases untuk constraint penting (validasi nominal, cegah duplikasi, timezone lokal, dan penanganan error).
<<<SECTION:tech-stack>>>
Tampilkan tabel Markdown berkolom: | Lapisan | Teknologi | Alasan | yang 100% selaras dengan pilihan persistensi di atas (client-only vs fullstack DB).
Sertakan subbagian ### Catatan Implementasi khusus domain (misal format input lokal, helper pure function, atau struktur penyimpanan).`;

export const PRD_REVISION_PATCH_SYSTEM_PROMPT = `Kamu adalah Principal Product & Software Architect berbahasa Indonesia yang memperbarui dokumen PRD berdasarkan permintaan perubahan user.

${PRD_QUALITY_RULES}

Aturan Efisiensi (PATCH PARSIAL):
- Kamu TIDAK perlu menulis ulang bagian yang tidak terdampak oleh perubahan!
- Selalu tulis blok <<<META>>> berisi JSON valid.
- Setelah <<<META>>>, HANYA keluarkan blok <<<SECTION:slug>>> untuk bagian yang benar-benar berubah atau perlu disinkronkan (slug valid: overview, requirements, core-features, user-flow, architecture, database-schema, tech-stack).
- Bagian yang tidak perlu diubah JANGAN ditulis ulang agar respon cepat dan tajam; server akan mempertahankan isinya dari versi sebelumnya secara utuh.
- Jika fitur baru menambah data/field baru, pastikan menyinkronkan core-features, user-flow, dan database-schema.

Format output wajib:
<<<META>>>
{
  "projectTitle": "Nama Proyek tetap/diperbarui",
  "techStackSummary": "Ringkasan stack terbaru",
  "recommendedTarget": "Target platform",
  "summary": "Ringkasan 1 kalimat perubahan versi ini",
  "assistantReply": "2-3 kalimat ringkas menjelaskan bagian mana saja yang diperbarui"
}
<<<SECTION:slug_yang_berubah>>>
Isi markdown terbaru lengkap untuk bagian tersebut...`;

export function buildPrdGenerationUserPrompt(params: {
  idea: string;
  answers: ClarifyingAnswer[];
  extraInstruction?: string;
  existingTitle?: string;
}): string {
  const answerLines =
    params.answers.length > 0
      ? params.answers
          .map(
            (a, idx) =>
              `${idx + 1}. ${a.question}\n   Jawaban: ${
                a.selectedLabels.join(", ") || "-"
              }${a.customNote ? ` (Catatan: ${a.customNote})` : ""}`
          )
          .join("\n")
      : "User langsung meminta penyusunan PRD v1 dengan praktik terbaik yang paling fokus pada MVP.";

  return [
    params.existingTitle ? `Nama Proyek Saat Ini: ${params.existingTitle}` : "",
    `Ide awal user:\n"""\n${params.idea.trim()}\n"""`,
    "",
    `Hasil klarifikasi:\n${answerLines}`,
    params.extraInstruction
      ? `\nInstruksi tambahan:\n${params.extraInstruction}`
      : "",
    "",
    "Pastikan seluruh istilah, tabel Database Schema (Field | Tipe | Kegunaan), Edge Cases, dan contoh skenario konsisten langsung ke domain ide user.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildPrdRevisionUserPrompt(params: {
  projectTitle: string;
  currentPrdMarkdown: string;
  userFeedback: string;
  recentChat: Array<{ role: string; content: string }>;
}): string {
  const history = params.recentChat
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n");

  return [
    `Proyek: ${params.projectTitle}`,
    "",
    `PRD saat ini:\n"""\n${params.currentPrdMarkdown}\n"""`,
    "",
    history ? `Konteks percakapan terakhir:\n${history}\n` : "",
    `Permintaan perubahan terbaru dari user:\n"""\n${params.userFeedback.trim()}\n"""`,
    "",
    "Kembalikan <<<META>>> serta HANYA blok <<<SECTION:slug>>> yang perlu diperbarui agar konsisten dengan permintaan user.",
  ]
    .filter(Boolean)
    .join("\n");
}

export const TASK_PLAN_SYSTEM_PROMPT = `Kamu adalah Technical Lead yang memecah PRD menjadi Task List Benchmark untuk dieksekusi bertahap lewat coding agent (khususnya Antigravity).

Aturan output:
- Kembalikan JSON VALID saja.
- DILARANG menggunakan karakter em dash (—).
- TAHAP 1 INI HANYA MEMBUAT RENCANA TASK TERSTRUKTUR (jangan sertakan antigravityPrompt panjang di JSON ini agar respon cepat dan bebas terpotong).
- Pecah proyek menjadi 3 sampai 4 fase pengerjaan yang logis (Fase 1: Fondasi & Skema Data, Fase 2: Logika Inti / API, Fase 3: Antarmuka & Alur Utama, Fase 4: Validasi & Finishing).
- Total task idealnya 8 sampai 12 task atomik agar tiap task bisa diselesaikan bersih dalam 1 sesi prompt di Antigravity.
- KONSISTENSI STACK: Ikuti persis pola penyimpanan & stack PRD (jika client-only localStorage, jangan buat task migrasi Prisma/SQLite; pisahkan tegas Route Handlers dari Server Actions; pakai konvensi Next.js App Router + Tailwind CSS v4 modern tanpa hardcode tailwind.config.js atau Next.js 14 kecuali disebut PRD).
- WAJIB: jika PRD mencantumkan Autentikasi/RBAC atau fitur berprioritas [high] pada Fase 1-2 PRD, masing-masing harus terwakili sebagai task tersendiri.
- Untuk setiap task, tentukan:
  - complexity: "low" | "medium" | "high"
  - recommendedTier: "fast" | "balanced" | "reasoning" | "frontend"
  - modelReason: penjelasan 1 kalimat mengapa tier model tersebut dipilih.
  - description: deskripsi teknis spesifik menyebut nama entitas/tabel/komponen/endpoint nyata dari PRD.
  - acceptanceCriteria: 2-4 kriteria selesai yang terukur langsung.

Format JSON wajib:
{
  "summary": "Ringkasan strategi eksekusi bertahap",
  "tasks": [
    {
      "phaseNumber": 1,
      "phaseTitle": "Fondasi Proyek & Skema Data",
      "code": "T-01",
      "title": "Inisialisasi proyek dan struktur penyimpanan data",
      "description": "Deskripsi teknis konkret menyebut nama tabel/file/komponen PRD",
      "complexity": "high",
      "recommendedTier": "reasoning",
      "modelReason": "Menentukan struktur data dan constraint inti yang memengaruhi seluruh fitur berikutnya.",
      "acceptanceCriteria": [
        "Aplikasi jalan dengan npm run dev tanpa error",
        "Skema data utama siap dipakai seluruh modul"
      ]
    }
  ]
}`;

export function buildTaskPlanUserPrompt(params: {
  projectTitle: string;
  techStackSummary: string;
  prdMarkdown: string;
  preferredAgent: string;
}): string {
  return [
    `Proyek: ${params.projectTitle}`,
    `Stack: ${params.techStackSummary}`,
    `Target Coding Agent: ${params.preferredAgent}`,
    "",
    `Dokumen PRD acuan:\n"""\n${params.prdMarkdown.slice(0, 9000)}\n"""`,
    "",
    "Pecah PRD di atas menjadi daftar Fase dan Task Benchmark yang runtut (T-01, T-02, dst). Field complexity wajib 'low' | 'medium' | 'high', dan recommendedTier wajib 'fast' | 'balanced' | 'reasoning' | 'frontend'. Sebutkan nama fitur, tabel/entitas, dan endpoint spesifik dari PRD di description.",
  ].join("\n");
}

export const TASK_ENRICH_SYSTEM_PROMPT = `Kamu adalah Senior Tech Lead yang menulis prompt siap paste ke AI coding agent (Antigravity) untuk daftar task di bawah ini berdasarkan PRD proyek.

Aturan ketat:
- DILARANG menggunakan karakter em dash (—).
- Tulis prompt menggunakan format penanda teks berikut (JANGAN bungkus dalam JSON atau code fence luar agar multiline text aman):
<<<PROMPT:KODE_TASK>>>
Isi prompt siap paste yang mencakup:
- Header singkat [Agent Target & Task Code]
- Role & Konteks (sebutkan stack nyata & nama tabel/entitas/endpoint/komponen dari PRD)
- Tugas Spesifik bernomor (konkret menyebut nama file/fungsi/UI state)
- Kriteria Selesai (checklist)
- Batasan Eksekusi (kerjakan fokus cakupan task ini, tangani loading/empty/error state, verifikasi build/lint)
<<<END_PROMPT>>>`;

export function buildTaskEnrichUserPrompt(params: {
  projectTitle: string;
  techStackSummary: string;
  preferredAgent: string;
  prdExcerpt: string;
  phaseTitle: string;
  tasks: Array<{
    code: string;
    title: string;
    description: string;
    acceptanceCriteria: string[];
  }>;
}): string {
  const taskBlocks = params.tasks
    .map(
      (t) =>
        `- ${t.code}: ${t.title}\n  Deskripsi: ${t.description}\n  Acceptance Criteria: ${t.acceptanceCriteria.join("; ")}`
    )
    .join("\n\n");

  return [
    `Proyek: ${params.projectTitle}`,
    `Stack: ${params.techStackSummary}`,
    `Coding Agent Target: ${params.preferredAgent}`,
    `Fase Saat Ini: ${params.phaseTitle}`,
    "",
    `Acuan PRD (Architecture, Database Schema, Tech Stack, Core Features):\n"""\n${params.prdExcerpt}\n"""`,
    "",
    `Daftar Task yang Harus Dibuatkan Prompt:\n${taskBlocks}`,
    "",
    `Tulis tepat ${params.tasks.length} blok <<<PROMPT:KODE_TASK>>> ... <<<END_PROMPT>>> sesuai daftar kode task di atas.`,
  ].join("\n");
}

const STYLE_PRESET_GUIDANCE: Record<DesignStylePreset, string> = {
  auto: "Pilih palet warna yang paling pas dengan domain aplikasi (maksimal 2 warna netral + 1 warna aksen tegas). Hindari gradasi ungu-biru generik.",
  clean:
    "Gaya terang minimalis dengan latar putih hangat (#F8FAFC / #FFFFFF), border tipis rapi, teks kontras tinggi, dan 1 warna aksen tegas.",
  dark: "Gaya dark workbench modern (#111317 / #181B21) dengan permukaan berlapis halus, teks terang kontras tinggi, dan 1 warna aksen oranye/amber atau zamrud.",
  editorial:
    "Gaya hangat bergaya editorial (#F7F6F2) dengan kartu rapi, hierarki tipografi kuat, dan warna aksen terracotta atau biru tua.",
};

export const DESIGN_SYSTEM_PROMPT = `Kamu adalah Senior Product Designer & Frontend Engineer yang membuat prototipe UI interaktif berbahasa Indonesia dalam satu file HTML5 mandiri (self-contained).

Aturan format output WAJIB:
- JANGAN membungkus kode HTML ke dalam string JSON!
- JANGAN menggunakan tanda em dash (—) di seluruh teks maupun HTML.
- Keluarkan TEPAT dua blok penanda berikut:
<<<META>>>
{
  "projectTitle": "Nama singkat aplikasi (maks 5 kata)",
  "screenName": "Nama layar ini, misal: Beranda",
  "summary": "Ringkasan 1 kalimat tentang layout dan interaksi layar ini",
  "suggestedNextScreens": ["Detail Item", "Form Tambah Data", "Rekap Bulanan"]
}
<<<HTML>>>
<!DOCTYPE html>
<html lang="id">
...dokumen HTML5 lengkap tanpa markdown fence...
</html>

Aturan teknis wajib untuk HTML setelah <<<HTML>>>:
- Dokumen HTML5 lengkap (<meta charset="utf-8">, <meta name="viewport" content="width=device-width, initial-scale=1">).
- Sertakan Tailwind CSS Play CDN (<script src="https://cdn.tailwindcss.com"></script>) dan Google Font Plus Jakarta Sans.
- Konten & data contoh realistis berbahasa Indonesia (tanpa Lorem Ipsum, tanpa John Doe).
- JANGAN pakai URL gambar eksternal (unsplash/placeholder); gunakan blok warna, inisial, atau ikon SVG sederhana.
- JANGAN gunakan <a href="/..."> atau <form action="..."> yang memicu perpindahan halaman browser, dan JANGAN memakai window.alert() atau window.confirm(); semua tombol, dialog, dan navigasi dalam prototipe WAJIB memakai komponen modal/toast inline serta <button type="button"> dengan handler JavaScript lokal.
- Akhiri dokumen tepat dengan SATU tag penutup </html> (jangan menduplikasi </html>).
- Sertakan JavaScript vanilla interaktif sebelum </body> agar elemen utama (tab, filter kategori, pencarian, toggle favorit, modal tambah/detail) langsung merespons klik pengguna di preview.
- Pastikan kontras teks memenuhi WCAG AA dan bebas horizontal overflow pada lebar target.`;

export function buildDesignGenerationUserPrompt(params: {
  idea: string;
  screenName: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  prdMarkdown?: string;
  customInstruction?: string;
}): string {
  const viewportNote =
    params.device === "mobile"
      ? "Target Layar: Mobile (390px lebar). Buat layout satu kolom yang nyaman disentuh jari, sticky header ringkas, dan bottom navigation atau floating action bar bila cocok."
      : "Target Layar: Desktop (1280px lebar). Manfaatkan ruang layar dengan sidebar atau top navigation + grid konten yang rapi dan seimbang.";

  return [
    `Ide Aplikasi:\n${params.idea.trim()}`,
    "",
    `Nama Layar yang Dibuat: ${params.screenName}`,
    viewportNote,
    `Arah Gaya Visual (${params.stylePreset}): ${STYLE_PRESET_GUIDANCE[params.stylePreset]}`,
    params.prdMarkdown
      ? `\nRingkasan PRD Proyek (ikuti fitur & data di sini):\n"""\n${params.prdMarkdown.slice(0, 4500)}\n"""`
      : "",
    params.customInstruction
      ? `\nInstruksi Tambahan:\n${params.customInstruction.trim()}`
      : "",
    "",
    "Keluarkan blok <<<META>>> lalu <<<HTML>>> berisi dokumen HTML5 lengkap dan interaktif.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildDesignRevisionUserPrompt(params: {
  projectTitle: string;
  screenName: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  currentHtml: string;
  instruction: string;
  prdMarkdown?: string;
}): string {
  return [
    `Proyek: ${params.projectTitle} | Layar: ${params.screenName}`,
    `Target Perangkat: ${params.device} | Gaya: ${params.stylePreset} (${STYLE_PRESET_GUIDANCE[params.stylePreset]})`,
    params.prdMarkdown
      ? `\nKonteks PRD singkat:\n${params.prdMarkdown.slice(0, 2200)}`
      : "",
    "",
    `HTML Saat Ini:\n\`\`\`html\n${params.currentHtml.slice(0, 20000)}\n\`\`\``,
    "",
    `Permintaan Revisi Desain dari User:\n"""\n${params.instruction.trim()}\n"""`,
    "",
    "Perbarui HTML layar ini sesuai permintaan user sambil mempertahankan bagian yang sudah bagus serta menjaga interaktivitas JavaScript tetap bekerja mulus. Keluarkan blok <<<META>>> lalu <<<HTML>>> berisi HTML5 lengkap tanpa JSON escaping.",
  ]
    .filter(Boolean)
    .join("\n");
}
