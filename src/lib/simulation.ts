import type {
  ClarifyingAnswer,
  ClarifyingQuestion,
  DesignDevice,
  DesignStylePreset,
  PrdSection,
} from "@/types/planner";
import {
  assembleFlowMarkdown,
  type FlowGenerationOutput,
} from "@/lib/flow-engine";
import type { DesignSpecGenerationOutput } from "@/lib/design-spec-engine";
import type {
  ClarifyingQuestionsOutput,
  DesignGenerationOutput,
  GeneratedTaskItem,
  PrdGenerationOutput,
  TaskBreakdownOutput,
} from "./prompts";

type TemplateDomain = "campus_event" | "pos" | "booking" | "generic";

function detectDomain(idea: string): TemplateDomain {
  const lower = idea.toLowerCase();
  if (
    lower.includes("event") ||
    lower.includes("kampus") ||
    lower.includes("polban") ||
    lower.includes("seminar") ||
    lower.includes("ukm")
  ) {
    return "campus_event";
  }
  if (lower.includes("kasir") || lower.includes("pos")) {
    return "pos";
  }
  if (lower.includes("booking") || lower.includes("reservasi")) {
    return "booking";
  }
  return "generic";
}

function inferProjectName(idea: string, domain: TemplateDomain): string {
  if (domain === "campus_event") {
    return idea.toLowerCase().includes("polban")
      ? "Polban Event Tracker"
      : "Kampus Event Hub";
  }
  if (domain === "pos") return "KasirKu POS";
  if (domain === "booking") return "BookingFlow";

  const words = idea
    .replace(/[^\w\s]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
  return words ? `Rencana ${words}` : "Proyek Aplikasi Baru";
}

export function simulateClarifyingQuestions(
  idea: string
): ClarifyingQuestionsOutput {
  const domain = detectDomain(idea);
  const projectTitle = inferProjectName(idea, domain);

  if (domain === "campus_event") {
    return {
      projectTitle,
      introMessage:
        "[Mode Template] Info event kampus sering tersebar di banyak grup dan Instagram UKM/HMJ. Jawab 3 pertanyaan singkat ini agar draf template-nya pas (pasang API key gratis di Settings untuk hasil AI penuh).",
      questions: [
        {
          id: "q1",
          question: "Siapa yang paling butuh aplikasi ini di versi pertama?",
          allowMultiple: true,
          options: [
            {
              id: "q1_a",
              label: "Mahasiswa yang mencari dan menyimpan jadwal event",
              recommended: true,
            },
            {
              id: "q1_b",
              label: "Panitia HMJ/UKM yang mempublikasikan event",
              recommended: true,
            },
            {
              id: "q1_c",
              label: "Admin kemahasiswaan untuk kurasi/verifikasi",
            },
          ],
        },
        {
          id: "q2",
          question: "Masalah utama apa yang paling penting dibereskan lebih dulu?",
          allowMultiple: true,
          options: [
            {
              id: "q2_a",
              label: "Event susah dilacak karena tersebar di banyak kanal",
              recommended: true,
            },
            {
              id: "q2_b",
              label: "Pendaftaran & batas kuota peserta masih manual",
            },
            {
              id: "q2_c",
              label: "Pengingat jadwal sebelum hari-H sering terlewat",
            },
          ],
        },
        {
          id: "q3",
          question:
            "Saat aplikasi pertama dibuka, hal apa yang harus langsung berhasil?",
          allowMultiple: false,
          options: [
            {
              id: "q3_a",
              label: "Melihat daftar event minggu ini & filter per jurusan/UKM",
              recommended: true,
            },
            {
              id: "q3_b",
              label: "Mendaftar event dalam 1 klik dan dapat tiket/kode hadir",
            },
            {
              id: "q3_c",
              label: "Panitia langsung bisa memposting event baru",
            },
          ],
        },
      ],
    };
  }

  if (domain === "pos") {
    return {
      projectTitle,
      introMessage:
        "[Mode Template] Aplikasi kasir harian paling berhasil jika layar transaksi utamanya cepat dan bebas menu rumit. Pilih fokus v1 di bawah ini (pasang API key gratis di Settings untuk hasil AI penuh).",
      questions: [
        {
          id: "q1",
          question: "Siapa pengguna utama aplikasi kasir ini di versi pertama?",
          allowMultiple: false,
          options: [
            {
              id: "q1_a",
              label: "Pemilik usaha solo / 1 kasir saja",
              description: "Cepat catat order tanpa manajemen shift bertingkat.",
              recommended: true,
            },
            {
              id: "q1_b",
              label: "Owner dan beberapa kasir dengan akun terpisah",
            },
            {
              id: "q1_c",
              label: "Kedai dengan layar dapur terpisah",
            },
          ],
        },
        {
          id: "q2",
          question: "Fitur wajib v1 agar langsung bisa dipakai jualan?",
          allowMultiple: true,
          options: [
            {
              id: "q2_a",
              label: "Order cepat, hitung kembalian, dan riwayat nota",
              recommended: true,
            },
            {
              id: "q2_b",
              label: "Manajemen menu, harga, dan stok sederhana",
              recommended: true,
            },
            {
              id: "q2_c",
              label: "Rekap omzet harian dan metode bayar QRIS/Tunai",
            },
          ],
        },
        {
          id: "q3",
          question: "Target penyimpanan data dan perangkat utama?",
          allowMultiple: false,
          options: [
            {
              id: "q3_a",
              label: "Web app lokal (SQLite) di laptop/tablet kasir",
              recommended: true,
            },
            {
              id: "q3_b",
              label: "Web app cloud multi-perangkat (Postgres)",
            },
          ],
        },
      ],
    };
  }

  const questions: ClarifyingQuestion[] = [
    {
      id: "q1",
      question: "Siapa target pengguna utama aplikasi ini di rilis v1?",
      allowMultiple: false,
      options: [
        {
          id: "q1_a",
          label: "Dipakai sendiri atau tim kecil terlebih dahulu",
          recommended: true,
        },
        {
          id: "q1_b",
          label: "Dua peran berbeda (pengguna umum dan admin/pengelola)",
        },
        {
          id: "q1_c",
          label: "Publik luas dengan registrasi terbuka",
        },
      ],
    },
    {
      id: "q2",
      question: "Saat aplikasi pertama dibuka, apa aksi utama yang harus langsung berhasil?",
      allowMultiple: false,
      options: [
        {
          id: "q2_a",
          label: "Menyelesaikan alur input inti dalam hitungan detik",
          recommended: true,
        },
        {
          id: "q2_b",
          label: "Melihat daftar status terbaru beserta filter cepat",
        },
        {
          id: "q2_c",
          label: "Mengelola data master dan ekspor ringkasan",
        },
      ],
    },
    {
      id: "q3",
      question: "Preferensi cakupan versi pertama?",
      allowMultiple: false,
      options: [
        {
          id: "q3_a",
          label: "Fokus MVP ringan yang langsung jalan (SQLite lokal)",
          recommended: true,
        },
        {
          id: "q3_b",
          label: "Fullstack dengan autentikasi lengkap siap online",
        },
      ],
    },
  ];

  return {
    projectTitle,
    introMessage:
      "[Mode Template] Jawab 3 pertanyaan singkat ini agar draf PRD terarah (pasang API key gratis Gemini di Settings untuk analisis AI sungguhan).",
    questions,
  };
}

export function simulatePrdGeneration(params: {
  idea: string;
  answers: ClarifyingAnswer[];
  existingTitle?: string;
  revisionFeedback?: string;
}): PrdGenerationOutput {
  const domain = detectDomain(params.idea);
  const projectTitle =
    params.existingTitle || inferProjectName(params.idea, domain);
  const answerSummary =
    params.answers.length > 0
      ? params.answers
          .map((a) => `- **${a.question}**: ${a.selectedLabels.join(", ")}`)
          .join("\n")
      : "- Fokus rilis v1 yang ringkas, jelas batasannya, dan mudah diiterasi.";

  const revisionNote = params.revisionFeedback
    ? `\n\nPembaruan diminta user: "${params.revisionFeedback}"`
    : "";

  const isCampus = domain === "campus_event";
  const schemaTable = isCampus
    ? `### Tabel Penyelenggara (\`organizers\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik HMJ, UKM, atau unit kampus |
| \`name\` | TEXT | Nama resmi organisasi (misal HIMAKOM Polban) |
| \`category\` | TEXT | Jenis organisasi (HMJ, UKM, BEM, Jurusan) |
| \`contact_link\` | TEXT | Link Instagram atau kontak panitia |

### Tabel Event (\`events\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik event |
| \`organizer_id\` | TEXT (FK) | Referensi ke \`organizers.id\` |
| \`title\` | TEXT | Judul acara |
| \`category\` | TEXT | Seminar, Lomba, Oprec, Workshop, atau Pameran |
| \`location\` | TEXT | Lokasi spesifik kampus (misal Pendopo Tonny Soewandito, Gedung H) |
| \`start_at\` | INTEGER | Waktu mulai event (epoch ms WIB) |
| \`end_at\` | INTEGER | Waktu selesai event |
| \`quota\` | INTEGER | Kuota maksimal peserta (nullable jika terbuka) |
| \`registration_status\` | TEXT | \`open\`, \`full\`, atau \`closed\` |

### Tabel Pendaftaran (\`registrations\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID pendaftaran peserta |
| \`event_id\` | TEXT (FK) | Referensi ke \`events.id\` |
| \`student_name\` | TEXT | Nama mahasiswa |
| \`student_nim\` | TEXT | NIM mahasiswa untuk validasi peserta |
| \`ticket_code\` | TEXT (UNIQUE) | Kode konfirmasi kehadiran |
| \`created_at\` | INTEGER | Waktu daftar |

### Aturan Bisnis & Edge Cases
- Kombinasi \`event_id\` dan \`student_nim\` harus unik agar mahasiswa tidak mendaftar dua kali di event yang sama.
- Pendaftaran wajib mengecek sisa kuota secara atomik di server sebelum menyimpan agar kuota tidak jebol saat pendaftar bersamaan.
- Waktu acara selalu ditampilkan dalam zona waktu WIB (Asia/Jakarta).`
    : `### Tabel Utama (\`items\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik item/layanan |
| \`name\` | TEXT | Nama item atau entitas utama |
| \`category\` | TEXT | Pengelompokan untuk filter cepat |
| \`unit_value\` | INTEGER | Nominal harga atau nilai dalam integer Rupiah |
| \`stock_count\` | INTEGER | Sisa jumlah tersedia |
| \`is_active\` | INTEGER | Penanda status aktif (1 atau 0) |

### Tabel Aktivitas (\`records\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik catatan/transaksi |
| \`reference_code\` | TEXT (UNIQUE) | Nomor referensi harian yang mudah dibaca |
| \`total_amount\` | INTEGER | Total dihitung ulang di server dalam Rupiah |
| \`status\` | TEXT | \`completed\` atau \`cancelled\` |
| \`created_at\` | INTEGER | Timestamp transaksi (epoch ms) |

### Aturan Bisnis & Edge Cases
- Nominal selalu disimpan sebagai integer (Rupiah penuh) untuk mencegah bug pembulatan desimal.
- Penghapusan item yang sudah pernah tercatat di riwayat menggunakan soft-archive (\`is_active = 0\`), bukan hapus paksa.`;

  const sections: PrdSection[] = [
    {
      id: "sec-1",
      slug: "overview",
      title: "Overview",
      content: `### Masalah yang Diselesaikan
Ide awal: "${params.idea.trim()}"${revisionNote}

Informasi dan alur kerja harian sering tercecer di banyak tempat sehingga pengguna kesulitan melacak status terkini dengan cepat.

### Tujuan Utama v1
1. Menyajikan satu workspace ringkas yang langsung menjawab kebutuhan utama saat aplikasi pertama kali dibuka.
2. Mempercepat aksi inti harian dengan validasi yang rapi di sisi server.

### Prinsip Produk
- Satu layar utama dengan aksi paling penting di posisi teratas.
- Batasan v1 dijaga ketat agar fondasi inti cepat selesai dan stabil.

### Ringkasan Jawaban Klarifikasi
${answerSummary}`,
    },
    {
      id: "sec-2",
      slug: "requirements",
      title: "Requirements",
      content: `### Kebutuhan Pengguna
- Pengguna dapat melihat daftar item/jadwal utama yang paling relevan secara kronologis serta memfilternya berdasarkan kategori.
- Pengguna dapat melakukan aksi inti (mencatat/mendaftar/memperbarui status) dengan konfirmasi instan.
- Pengelola dapat menambah, mengedit, dan menutup status item tanpa merusak catatan historis.

### Kebutuhan Non-Fungsional
- Tampilan mobile-first yang tetap nyaman di desktop tanpa horizontal scroll.
- Validasi input, kuota/stok, dan hak akses selalu ditegakkan di server.
- Tersedia empty, loading, dan error state yang informatif di setiap tampilan data.

### Di Luar Cakupan Versi Pertama
- Notifikasi push native atau integrasi WhatsApp/email massal otomatis.
- Analitik laporan tingkat lanjut dan multi-cabang skala besar.`,
    },
    {
      id: "sec-3",
      slug: "core-features",
      title: "Core Features",
      content: `### Fase 1: Fondasi MVP
- **[high] Layar Utama & Filter Cepat:** Menampilkan daftar aktif beserta filter kategori dan pencarian kata kunci.
- **[high] Aksi Inti & Validasi Server:** Proses simpan/daftar/transaksi yang memvalidasi batas data secara atomik.
- **[high] Panel Pengelola Dasar:** Form tambah dan ubah data utama dengan status aktif/tutup.

### Fase 2: Pengelolaan & Riwayat
- **[medium] Riwayat & Detail Catatan:** Peninjauan ulang riwayat beserta detail per baris.
- **[medium] Ekspor Ringkasan:** Unduh daftar atau rekap ke format Markdown/CSV.

### Fase 3: Kenyamanan Ringan
- **[low] Penanda Favorit / Bookmark & Undo Toast:** Memudahkan akses cepat dan pembatalan aksi terakhir.`,
    },
    {
      id: "sec-4",
      slug: "user-flow",
      title: "User Flow",
      content: `1. **Alur 1 (Pertama Kali Membuka):** Pengguna membuka halaman utama, langsung melihat daftar aktif terbaru beserta filter cepat di bagian atas.
2. **Alur 2 (Aksi Inti):** Pengguna memilih item dari daftar, mengisi form singkat, lalu menekan tombol aksi utama hingga muncul konfirmasi sukses dan status terbaru langsung terupdate.
3. **Alur 3 (Pengelola Menambah / Mengubah Data):** Pengelola membuka menu kelola, membuat data baru atau memperbarui jadwal/harga/kuota, dan perubahan langsung muncul di halaman utama.
4. **Alur 4 (Filter & Cek Riwayat):** Pengguna menyaring daftar berdasarkan kategori/waktu atau memeriksa ulang detail catatan sebelumnya.`,
    },
    {
      id: "sec-5",
      slug: "architecture",
      title: "Architecture",
      content: `### Pola Arsitektur
Fullstack terpadu berbasis Next.js App Router:
- **Lapisan UI (\`src/app/\`):** Halaman daftar utama, detail, dan panel pengelola responsif.
- **Lapisan API (\`src/app/api/\`):** Route Handler REST JSON yang memvalidasi payload, menjaga konsistensi kuota/stok, dan menangani error status HTTP.
- **Lapisan Data (\`src/db/\`):** Drizzle ORM + SQLite lokal dengan transaksi atomik untuk operasi tulis penting.`,
    },
    {
      id: "sec-6",
      slug: "database-schema",
      title: "Database Schema",
      content: schemaTable,
    },
    {
      id: "sec-7",
      slug: "tech-stack",
      title: "Tech Stack",
      content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Frontend & SSR | Next.js (App Router) + React | Routing modern dan UI interaktif dalam satu repo |
| Styling | Tailwind CSS | Konsisten di mobile dan desktop tanpa CSS berulang |
| Backend API | Next.js Route Handlers | Validasi server yang aman dekat dengan database |
| ORM | Drizzle ORM | Query bertipe aman dan mudah migrasi ke PostgreSQL |
| Database | SQLite lokal | Langsung jalan tanpa setup server eksternal |

### Catatan Implementasi
- Catatan ini dibuat dalam **Mode Template** (bukan hasil analisis AI). Sambungkan API key gratis Google Gemini di menu Settings untuk menghasilkan PRD yang jauh lebih spesifik.`,
    },
  ];

  return {
    projectTitle,
    techStackSummary: "Next.js + Tailwind CSS + Drizzle ORM + SQLite",
    recommendedTarget: "Web App Fullstack",
    summary: params.revisionFeedback
      ? `Pembaruan template: ${params.revisionFeedback.slice(0, 60)}`
      : "Draft awal PRD 7 bagian (Mode Template)",
    assistantReply:
      "[Mode Template] Draf PRD 7 bagian sudah tersusun di panel/tab Dokumen PRD. Untuk hasil analisis AI sungguhan yang benar-benar mendalam sesuai kasus spesifikmu, pasang API key gratis Google Gemini di Settings lalu buat atau revisi ulang rencana.",
    sections,
  };
}

export function simulateTaskBreakdown(params: {
  projectTitle: string;
  techStackSummary: string;
  preferredAgent: string;
}): TaskBreakdownOutput {
  const { projectTitle, techStackSummary, preferredAgent } = params;
  const tasks: GeneratedTaskItem[] = [
    {
      phaseNumber: 1,
      phaseTitle: "Fondasi Proyek & Skema Database",
      code: "T-01",
      title: "Inisialisasi proyek, struktur folder, dan skema database",
      description: `Siapkan proyek ${projectTitle} dengan stack ${techStackSummary}, konfigurasi koneksi SQLite/Drizzle, serta buat tabel beserta constraint sesuai bagian Database Schema di PRD.`,
      complexity: "high",
      recommendedTier: "reasoning",
      modelReason:
        "Menentukan skema tabel, foreign key, dan aturan unik yang menjadi fondasi seluruh modul berikutnya.",
      acceptanceCriteria: [
        "Aplikasi jalan dengan npm run dev tanpa error konfigurasi",
        "Seluruh tabel pada Database Schema di PRD otomatis terbentuk",
        "Constraint unik dan relasi antar tabel berfungsi benar",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-01]

Role: Senior Fullstack Engineer untuk proyek "${projectTitle}".

Konteks:
- Stack: ${techStackSummary}
- Acuan wajib: baca bagian Architecture dan Database Schema di PRD.md.

Tugas:
1. Inisialisasi struktur folder proyek (src/app, src/db, src/lib).
2. Definisikan seluruh tabel dari Database Schema PRD.md menggunakan Drizzle ORM + SQLite.
3. Buat helper koneksi database singleton agar aman saat hot reload.

Kriteria Selesai:
- [ ] Koneksi DB dan skema tabel berjalan tanpa error saat build/runtime.
- [ ] Tidak ada error TypeScript pada file skema.`,
    },
    {
      phaseNumber: 2,
      phaseTitle: "Backend API & Aturan Bisnis",
      code: "T-02",
      title: "Buat REST API daftar utama, filter, dan pengelolaan item",
      description:
        "Implementasikan endpoint GET (dengan parameter filter kategori dan pencarian) serta POST/PATCH untuk pengelola sesuai spesifikasi PRD.",
      complexity: "low",
      recommendedTier: "fast",
      modelReason:
        "Pola CRUD dan query filter standar sehingga model cepat sudah akurat dan hemat kuota.",
      acceptanceCriteria: [
        "GET mendukung filter kategori dan pencarian kata kunci",
        "POST/PATCH memvalidasi field wajib dan mengembalikan HTTP 400 jika invalid",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-02]

Role: Backend Engineer untuk proyek "${projectTitle}".

Tugas:
Implementasikan endpoint REST API utama untuk membaca daftar (dengan filter & pencarian) serta menambah/mengubah data pengelola sesuai PRD.md.

Ketentuan:
- Validasi semua payload di server sebelum query database.
- Kembalikan HTTP status dan pesan error yang jelas jika data tidak ditemukan (404) atau tidak valid (400).`,
    },
    {
      phaseNumber: 2,
      phaseTitle: "Backend API & Aturan Bisnis",
      code: "T-03",
      title: "Implementasikan endpoint aksi inti atomik & pengecekan edge cases",
      description:
        "Bangun endpoint proses utama (pendaftaran/transaksi) menggunakan transaksi database atomik untuk menegakkan aturan bisnis, kuota/stok, dan pencegahan duplikasi.",
      complexity: "high",
      recommendedTier: "reasoning",
      modelReason:
        "Harus menjamin konsistensi kuota/nominal serta mencegah race condition dan data duplikat.",
      acceptanceCriteria: [
        "Operasi tulis berjalan di dalam satu transaksi database atomik",
        "Menolak data duplikat atau melebihi batas kuota/stok dengan pesan jelas",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-03]

Role: Senior Backend Engineer untuk proyek "${projectTitle}".

Tugas:
Bangun API aksi inti sesuai bagian Database Schema (Aturan Bisnis & Edge Cases) di PRD.md menggunakan transaksi SQLite/Drizzle atomik.

Ketentuan Kritis:
- Jalankan pengecekan kuota/stok/duplikasi dan operasi insert dalam satu transaction().
- Tolak input tidak valid dengan pesan error yang mudah dimengerti UI.`,
    },
    {
      phaseNumber: 3,
      phaseTitle: "Antarmuka & Pengalaman Pengguna",
      code: "T-04",
      title: "Bangun halaman utama responsif, filter cepat, dan state lengkap",
      description:
        "Buat tampilan utama yang nyaman di ponsel dan desktop lengkap dengan filter cepat serta empty, loading, dan error state yang informatif.",
      complexity: "medium",
      recommendedTier: "frontend",
      modelReason:
        "Membutuhkan ketelitian layout mobile-first, kontras warna, dan aksesibilitas keyboard.",
      acceptanceCriteria: [
        "Bebas horizontal overflow di layar 375px maupun desktop",
        "Tersedia empty, loading, dan error state yang jelas",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-04]

Role: Frontend Architect untuk proyek "${projectTitle}".

Tugas:
Bangun halaman utama sesuai bagian Overview dan User Flow di PRD.md.

Kriteria Kualitas:
- Filter kategori & pencarian responsif di mobile dan desktop.
- Seluruh tombol memenuhi ukuran sentuh nyaman dan bisa diakses keyboard.`,
    },
    {
      phaseNumber: 3,
      phaseTitle: "Antarmuka & Pengalaman Pengguna",
      code: "T-05",
      title: "Hubungkan form aksi utama dan panel pengelola ke API",
      description:
        "Implementasikan alur aksi inti pengguna dan halaman/panel pengelola agar terhubung penuh ke API backend dari T-02 dan T-03.",
      complexity: "medium",
      recommendedTier: "balanced",
      modelReason:
        "Melibatkan pengelolaan state form, validasi input, dan penanganan feedback server.",
      acceptanceCriteria: [
        "Tombol submit menonaktifkan klik ganda saat proses berlangsung",
        "Umpan balik sukses dan pesan error server tampil jelas di UI",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-05]

Role: Frontend Engineer untuk proyek "${projectTitle}".

Tugas:
Hubungkan alur aksi utama dan form pengelola ke endpoint API dari T-02 dan T-03.

Kriteria Selesai:
- [ ] Cegah double-submit saat loading.
- [ ] Perbarui daftar UI langsung setelah aksi berhasil.`,
    },
    {
      phaseNumber: 4,
      phaseTitle: "Verifikasi & Finishing",
      code: "T-06",
      title: "Uji alur end-to-end dan pastikan production build bersih",
      description:
        "Lakukan pengujian klik di desktop dan mobile untuk seluruh alur PRD, pastikan tidak ada error TypeScript, ESLint, maupun console browser.",
      complexity: "low",
      recommendedTier: "fast",
      modelReason:
        "Verifikasi dan perbaikan minor pada kode yang sudah terbentuk.",
      acceptanceCriteria: [
        "npm run build lulus tanpa error",
        "Seluruh alur utama teruji di browser tanpa console error",
      ],
      antigravityPrompt: `[Agent Target: ${preferredAgent} | Task T-06]

Role: Fullstack QA untuk proyek "${projectTitle}".

Tugas:
Jalankan pemeriksaan TypeScript, ESLint, dan npm run build, lalu uji seluruh alur pada User Flow PRD.md di browser desktop dan mobile.`,
    },
  ];

  return {
    summary:
      "[Mode Template] 6 task benchmark standar siap dipakai. Pasang API key gratis di Settings untuk pemecahan task yang jauh lebih detail mengikuti PRD buatan AI.",
    tasks,
  };
}

function getThemeClasses(stylePreset: DesignStylePreset) {
  if (stylePreset === "dark") {
    return {
      body: "bg-[#111317] text-[#F3F4F6]",
      card: "bg-[#181B21] border-[#2B303B]",
      muted: "text-[#9CA3AF]",
      chip: "bg-[#20242C] text-[#D1D5DB] border-[#2B303B]",
      accentBtn: "bg-[#F97316] text-[#111317] hover:bg-[#EA580C]",
      accentText: "text-[#FB923C]",
      input: "bg-[#111317] border-[#374151] text-[#F3F4F6]",
    };
  }
  if (stylePreset === "editorial") {
    return {
      body: "bg-[#F7F6F2] text-[#18181B]",
      card: "bg-white border-[#DDD8CE]",
      muted: "text-[#57534E]",
      chip: "bg-[#EFECE5] text-[#44403C] border-[#DDD8CE]",
      accentBtn: "bg-[#C2410C] text-white hover:bg-[#9A3412]",
      accentText: "text-[#B83B08]",
      input: "bg-[#F7F6F2] border-[#D6D3CD] text-[#18181B]",
    };
  }
  return {
    body: "bg-slate-50 text-slate-900",
    card: "bg-white border-slate-200",
    muted: "text-slate-600",
    chip: "bg-slate-100 text-slate-700 border-slate-200",
    accentBtn: "bg-orange-600 text-white hover:bg-orange-700",
    accentText: "text-orange-700",
    input: "bg-white border-slate-300 text-slate-900",
  };
}

export function simulateDesignGeneration(params: {
  idea: string;
  screenName: string;
  device: DesignDevice;
  stylePreset: DesignStylePreset;
  existingTitle?: string;
  revisionInstruction?: string;
}): DesignGenerationOutput {
  const domain = detectDomain(params.idea);
  const projectTitle =
    params.existingTitle || inferProjectName(params.idea, domain);
  const t = getThemeClasses(params.stylePreset);
  const isCampus = domain === "campus_event";
  const isPos = domain === "pos";

  const suggestedNextScreens = isCampus
    ? ["Detail Event", "Form Pengajuan Event", "Bookmark Saya"]
    : isPos
    ? ["Riwayat Transaksi", "Kelola Menu & Stok", "Rekap Harian"]
    : ["Detail Item", "Form Tambah Data", "Pengaturan"];

  const items = isCampus
    ? [
        {
          title: "Seminar Nasional AI & Rekayasa Perangkat Lunak",
          meta: "HIMAKOM Polban · Aula Gedung Direktorat · Besok 09:00 WIB",
          tag: "Seminar",
          extra: "15 SKKM",
        },
        {
          title: "Open Recruitment Panitia Polban Expo 2026",
          meta: "BEM KEMA Polban · Pendopo Tonny Soewandito · 12 Des 2026",
          tag: "Oprec",
          extra: "10 SKKM",
        },
        {
          title: "Lomba Desain Struktur Jembatan Mahasiswa",
          meta: "HMS Teknik Sipil · Gedung Kuliah Bersama · 18 Des 2026",
          tag: "Lomba",
          extra: "20 SKKM",
        },
      ]
    : isPos
    ? [
        {
          title: "Kopi Susu Gula Aren",
          meta: "Minuman · Stok aman (42 cup)",
          tag: "Minuman",
          extra: "Rp 18.000",
        },
        {
          title: "Americano Dingin",
          meta: "Minuman · Stok aman (30 cup)",
          tag: "Minuman",
          extra: "Rp 15.000",
        },
        {
          title: "Roti Bakar Cokelat Keju",
          meta: "Makanan · Stok tersisa 9 porsi",
          tag: "Makanan",
          extra: "Rp 16.000",
        },
      ]
    : [
        {
          title: `${params.screenName} Utama`,
          meta: "Terbaru hari ini · Status Aktif",
          tag: "Utama",
          extra: "Aktif",
        },
        {
          title: "Item Prioritas Kedua",
          meta: "Diperbarui 15 menit lalu",
          tag: "Kategori A",
          extra: "Terjadwal",
        },
        {
          title: "Item Prioritas Ketiga",
          meta: "Siap ditindaklanjuti",
          tag: "Kategori B",
          extra: "Selesai",
        },
      ];

  const categories = ["Semua", ...Array.from(new Set(items.map((i) => i.tag)))];
  const containerWidth =
    params.device === "desktop" ? "max-w-5xl mx-auto" : "max-w-md mx-auto";

  const revisionNote = params.revisionInstruction
    ? `<div class="mb-3 px-3 py-2 rounded-lg border text-xs ${t.chip}">Mode Template Revisi: "${params.revisionInstruction.replace(
        /</g,
        "&lt;"
      )}"</div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${projectTitle} - ${params.screenName}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; }</style>
</head>
<body class="${t.body} min-h-screen antialiased">
  <header class="sticky top-0 z-10 border-b ${t.card}">
    <div class="${containerWidth} px-4 h-14 flex items-center justify-between gap-3">
      <div class="font-bold text-sm tracking-tight">${projectTitle}</div>
      <div class="flex items-center gap-2">
        <span class="text-[11px] px-2 py-0.5 rounded border ${t.chip}">${params.screenName}</span>
        <button id="open-modal-btn" type="button" class="px-3 py-1.5 rounded-md text-xs font-semibold ${t.accentBtn}">+ Tambah</button>
      </div>
    </div>
  </header>

  <main class="${containerWidth} px-4 py-5 space-y-4">
    ${revisionNote}
    <div class="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
      <input id="search-input" type="search" placeholder="Cari ${isCampus ? "event atau UKM..." : "item..."}" class="w-full sm:max-w-xs px-3 py-2 rounded-md border text-xs ${t.input}" />
      <div class="flex flex-wrap gap-1.5" id="filter-bar">
        ${categories
          .map(
            (cat, idx) =>
              `<button type="button" data-cat="${cat}" class="cat-btn px-3 py-1.5 rounded-md text-xs font-medium border ${
                idx === 0 ? t.accentBtn : t.chip
              }">${cat}</button>`
          )
          .join("")}
      </div>
    </div>

    <div id="items-grid" class="${
      params.device === "desktop"
        ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
        : "space-y-3"
    }">
      ${items
        .map(
          (item, i) => `
      <article data-tag="${item.tag}" data-title="${item.title.toLowerCase()}" class="item-card rounded-lg border p-4 space-y-2.5 ${t.card}">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold px-2 py-0.5 rounded border ${t.chip}">${item.tag}</span>
          <span class="text-xs font-semibold ${t.accentText}">${item.extra}</span>
        </div>
        <h2 class="text-sm font-bold leading-snug">${item.title}</h2>
        <p class="text-xs ${t.muted}">${item.meta}</p>
        <div class="pt-1 flex items-center justify-between gap-2">
          <button type="button" data-idx="${i}" class="save-btn px-3 py-1.5 rounded text-xs font-medium border ${t.chip}">Simpan</button>
          <button type="button" class="detail-btn px-3 py-1.5 rounded text-xs font-semibold ${t.accentBtn}">Pilih</button>
        </div>
      </article>`
        )
        .join("")}
    </div>
  </main>

  <div id="demo-modal" class="hidden fixed inset-0 z-20 bg-black/60 flex items-center justify-center p-4">
    <div class="w-full max-w-sm rounded-lg border p-5 space-y-3 ${t.card}">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-bold">Form Cepat (${params.screenName})</h3>
        <button id="close-modal-btn" type="button" class="text-xs ${t.muted}">Tutup</button>
      </div>
      <input id="new-title-input" type="text" placeholder="Masukkan judul baru..." class="w-full px-3 py-2 rounded-md border text-xs ${t.input}" />
      <button id="submit-modal-btn" type="button" class="w-full py-2 rounded-md text-xs font-semibold ${t.accentBtn}">Tambahkan ke Daftar</button>
    </div>
  </div>

  <script>
    (function() {
      const searchEl = document.getElementById('search-input');
      const catBtns = document.querySelectorAll('.cat-btn');
      const gridEl = document.getElementById('items-grid');
      let activeCat = 'Semua';

      function filterCards() {
        const q = (searchEl.value || '').toLowerCase().trim();
        document.querySelectorAll('.item-card').forEach((card) => {
          const tag = card.getAttribute('data-tag');
          const title = card.getAttribute('data-title') || '';
          const matchCat = activeCat === 'Semua' || tag === activeCat;
          const matchQ = !q || title.includes(q);
          card.style.display = (matchCat && matchQ) ? '' : 'none';
        });
      }

      searchEl.addEventListener('input', filterCards);
      catBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCat = btn.getAttribute('data-cat');
          catBtns.forEach((b) => {
            b.className = b === btn
              ? 'cat-btn px-3 py-1.5 rounded-md text-xs font-medium border ${t.accentBtn}'
              : 'cat-btn px-3 py-1.5 rounded-md text-xs font-medium border ${t.chip}';
          });
          filterCards();
        });
      });

      document.addEventListener('click', (e) => {
        const saveBtn = e.target.closest('.save-btn');
        if (saveBtn) {
          const saved = saveBtn.getAttribute('data-saved') === '1';
          saveBtn.setAttribute('data-saved', saved ? '0' : '1');
          saveBtn.textContent = saved ? 'Simpan' : 'Tersimpan';
        }
      });

      const modal = document.getElementById('demo-modal');
      document.getElementById('open-modal-btn').addEventListener('click', () => modal.classList.remove('hidden'));
      document.getElementById('close-modal-btn').addEventListener('click', () => modal.classList.add('hidden'));
      document.getElementById('submit-modal-btn').addEventListener('click', () => {
        const val = document.getElementById('new-title-input').value.trim();
        if (!val) return;
        const card = document.createElement('article');
        card.setAttribute('data-tag', 'Utama');
        card.setAttribute('data-title', val.toLowerCase());
        card.className = 'item-card rounded-lg border p-4 space-y-2.5 ${t.card}';
        card.innerHTML = '<div class="flex items-center justify-between gap-2"><span class="text-[11px] font-semibold px-2 py-0.5 rounded border ${t.chip}">Baru</span><span class="text-xs font-semibold ${t.accentText}">Draft</span></div><h2 class="text-sm font-bold">' + val.replace(/</g, '&lt;') + '</h2><p class="text-xs ${t.muted}">Baru ditambahkan di preview</p><div class="pt-1 flex items-center justify-between gap-2"><button type="button" class="save-btn px-3 py-1.5 rounded text-xs font-medium border ${t.chip}">Simpan</button><button type="button" class="detail-btn px-3 py-1.5 rounded text-xs font-semibold ${t.accentBtn}">Pilih</button></div>';
        gridEl.prepend(card);
        document.getElementById('new-title-input').value = '';
        modal.classList.add('hidden');
      });
    })();
  </script>
</body>
</html>`;

  return {
    projectTitle,
    screenName: params.screenName || "Beranda",
    summary: params.revisionInstruction
      ? `[Mode Template] Revisi ${params.screenName}: ${params.revisionInstruction.slice(0, 60)}`
      : `[Mode Template] Prototipe interaktif layar ${params.screenName} (${params.device})`,
    suggestedNextScreens,
    html,
  };
}

export function simulateProjectFlow(params: {
  projectTitle: string;
  idea: string;
  prdVersionNumber: number;
  customInstruction?: string;
}): FlowGenerationOutput {
  const domain = detectDomain(params.idea);
  const title = params.projectTitle || "Proyek Aplikasi";

  const userFlowMermaid =
    domain === "pos"
      ? `flowchart TD
  Start["Buka Kasir (/)"] --> PilihMenu["Pilih Produk & Qty"]
  PilihMenu --> Keranjang["Ringkasan Keranjang"]
  Keranjang --> CekBayar{"Uang Cukup?"}
  CekBayar -->|Tidak| ErrorBayar["Tampilkan Error Nominal"]
  ErrorBayar --> Keranjang
  CekBayar -->|Ya| SimpanTransaksi["Simpan Transaksi & Update Stok"]
  SimpanTransaksi --> Struk["Tampilkan Struk & Riwayat (/history)"]`
      : domain === "booking"
      ? `flowchart TD
  Start["Beranda Jadwal (/)"] --> PilihLayanan["Pilih Layanan & Jam"]
  PilihLayanan --> IsiData["Isi Nama & No WA"]
  IsiData --> CekSlot{"Slot Tersedia?"}
  CekSlot -->|Penuh| PilihUlang["Pesan Bentrok & Pilih Jam Lain"]
  PilihUlang --> PilihLayanan
  CekSlot -->|Tersedia| SimpanBooking["Simpan Booking"]
  SimpanBooking --> Tiket["Tampilkan Kode Booking"]`
      : `flowchart TD
  Start["Buka Aplikasi (/)"] --> CekData{"Data Tersedia?"}
  CekData -->|Kosong| EmptyState["Tampilkan Panduan Aksi Pertama"]
  CekData -->|Ada| Dashboard["Tampilkan Ringkasan & Daftar"]
  EmptyState --> FormUtama["Buka Form Tambah Data"]
  Dashboard --> FormUtama
  FormUtama --> Validasi{"Input Valid?"}
  Validasi -->|Tidak| TampilError["Tampilkan Pesan Validasi"]
  TampilError --> FormUtama
  Validasi -->|Ya| Simpan["Simpan Data & Update UI"]`;

  const erdMermaid =
    domain === "pos"
      ? `erDiagram
  PRODUCTS ||--o{ ORDER_ITEMS : "termasuk_dalam"
  ORDERS ||--|{ ORDER_ITEMS : "memiliki"
  PRODUCTS {
    string id PK
    string name
    int price
    int stock
  }
  ORDERS {
    string id PK
    int total_amount
    int paid_amount
    int created_at
  }
  ORDER_ITEMS {
    string id PK
    string order_id FK
    string product_id FK
    int qty
  }`
      : `erDiagram
  USERS ||--o{ ITEMS : "mengelola"
  USERS {
    string id PK
    string name
    string role
  }
  ITEMS {
    string id PK
    string user_id FK
    string title
    string status
    int created_at
  }`;

  const routeMapMarkdown = [
    "| Rute / Halaman | Akses | Fungsi Utama | Aksi Berikutnya |",
    "| :--- | :--- | :--- | :--- |",
    `| \`/\` | Publik | Halaman utama ${title} & ringkasan status | Aksi tambah / filter data |`,
    "| `/detail/[id]` | Publik / Pengelola | Detail entitas & riwayat perubahan | Edit status atau hapus |",
    "| `/settings` | Pengelola | Pengaturan target/konfigurasi aplikasi | Simpan preferensi |",
  ].join("\n");

  const summary = params.customInstruction?.trim()
    ? `[Mode Template] Alur aplikasi & ERD (${params.customInstruction.trim().slice(0, 60)})`
    : `[Mode Template] Peta alur pengguna, rute halaman, dan ERD untuk ${title}`;

  return {
    summary,
    userFlowMermaid,
    erdMermaid,
    routeMapMarkdown,
    markdown: assembleFlowMarkdown({
      projectTitle: title,
      prdVersionNumber: params.prdVersionNumber,
      summary,
      routeMapMarkdown,
      userFlowMermaid,
      erdMermaid,
    }),
  };
}

export function simulateDesignSpec(params: {
  projectTitle: string;
  idea: string;
  stylePreset: DesignStylePreset;
  prdVersionNumber: number;
  customInstruction?: string;
}): DesignSpecGenerationOutput {
  const title = params.projectTitle || "Proyek Aplikasi";
  const moodMap: Record<DesignStylePreset, string> = {
    auto: "Menyesuaikan karakter domain aplikasi secara natural dan praktis",
    clean: "Bersih, lega, tenang, dan menonjolkan kejelasan informasi",
    dark: "Gelap berlapis, fokus tinggi, dan nyaman untuk sesi kerja lama",
    editorial: "Hangat, mengutamakan hierarki baca dan ritme konten yang rapi",
  };

  const markdown = [
    `# UX & UI Brief: ${title}`,
    "",
    params.prdVersionNumber > 0
      ? `> [Mode Template] Disusun mengacu PRD Versi ${params.prdVersionNumber}. Untuk UX Brief mendalam berbasis AI sungguhan, gunakan API key di Settings.`
      : "> [Mode Template] UX & UI Brief awal.",
    "",
    "## 1. Karakter Produk, Audiens & Nuansa Visual (Non-Preskriptif)",
    `- Konteks produk: ${params.idea.slice(0, 160)}`,
    `- Arahan nuansa (${params.stylePreset}): ${moodMap[params.stylePreset]}.`,
    "- Hindari tampilan dashboard generik yang padat kartu tanpa hierarki, gradasi pelangi generik, serta teks dummy Lorem Ipsum.",
    params.customInstruction?.trim()
      ? `- Preferensi eksplisit user: ${params.customInstruction.trim()}`
      : "- Tidak ada warna/font yang dikunci oleh user. Seluruh keputusan visual diserahkan penuh ke coding agent.",
    "",
    "## 2. Inventaris Layar & Hierarki Informasi",
    "| Layar | Tujuan & Data Utama | Aksi Primer | Komponen Wajib |",
    "| :--- | :--- | :--- | :--- |",
    "| Beranda (`/`) | Ringkasan kondisi terkini & pintasan utama di atas | Tambah data / aksi inti | Ringkasan angka kunci, daftar prioritas, filter cepat |",
    "| Daftar & Detail | Kelola item/riwayat lengkap dan statusnya | Ubah status / edit detail | Tabel atau daftar responsif, pencarian, modal/form detail |",
    "| Pengaturan | Preferensi akun, notifikasi, dan konfigurasi inti | Simpan perubahan | Form validasi per field, status tersimpan jelas |",
    "",
    "## 3. State Matrix & Micro-copy Bahasa Indonesia",
    "| Layar | Empty State | Loading State | Error State |",
    "| :--- | :--- | :--- | :--- |",
    "| Beranda (`/`) | Panduan singkat langkah pertama + tombol mulai | Skeleton sesuai struktur konten | Banner error inline dengan tombol Coba Lagi |",
    "| Daftar & Detail | Teks ringkas saat kosong + tombol reset filter | Baris skeleton tanpa layout shift | Pesan validasi spesifik Bahasa Indonesia per field |",
    "| Pengaturan | Tampilkan nilai default aktif yang jelas | Indikator simpan pada tombol | Pesan gagal yang menjelaskan solusi singkat |",
    "",
    "## 4. Aturan Usability & Aksesibilitas",
    "- Pendekatan mobile-first: semua tombol dan kontrol interaktif minimal tinggi 40-44px.",
    "- Kontras teks dan latar wajib lulus WCAG AA, indikator fokus keyboard jelas, dan bebas horizontal overflow di layar 375px.",
    "",
    "## 5. Delegasi Sistem Visual ke Coding Agent",
    "> Palet warna, tipografi, spacing, border-radius, elevasi/shadow, dan gaya komponen sengaja TIDAK ditentukan di dokumen ini.",
    "> Sebelum menulis kode UI, rancang Design System orisinalmu sendiri menggunakan skill desain terbaik yang terpasang di workspace (misal `antislop`, `impeccable`, `ui-ux-pro-max`, atau sejenisnya) sesuai karakter produk di atas.",
    "> Setelah Design System final selesai dibuat, kamu dapat menyimpannya kembali ke AI-Planner (via tombol Impor / Paste DESIGN.md atau MCP tool `save_design_spec`).",
  ].join("\n");

  const externalPrompt = [
    `Kamu akan merancang dan membangun UI untuk aplikasi "${title}" (${params.idea.slice(0, 180)}).`,
    "",
    "Langkah 1 (Wajib): Rancang Design System visualmu sendiri (palet warna, tipografi, spacing, radius, dan gaya komponen) menggunakan skill desain terbaik yang kamu miliki (misal antislop, impeccable, ui-ux-pro-max) agar sesuai karakter produk dan bebas AI slop.",
    `Nuansa referensi (${params.stylePreset}): ${moodMap[params.stylePreset]}.`,
    params.customInstruction?.trim()
      ? `Preferensi tambahan dari user: ${params.customInstruction.trim()}`
      : "",
    "",
    "Langkah 2: Bangun layar dengan berpegang pada UX Brief di DESIGN.md (inventaris layar, hierarki informasi, state matrix empty/loading/error/success, dan micro-copy Bahasa Indonesia yang natural).",
    "Pastikan responsif di mobile 375px dan desktop 1280px, touch target minimal 40-44px, serta kontras WCAG AA.",
    "",
    "Catatan: Jika menghasilkan HTML preview single-file untuk ditempel kembali ke sandbox AI-Planner, buat dalam 1 file HTML5 + Tailwind Play CDN + JavaScript interaktif tanpa window.alert() atau navigasi halaman eksternal.",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    summary: `[Mode Template] UX & UI Brief (${params.stylePreset}) - visual didelegasikan ke agent`,
    markdown,
    externalPrompt,
  };
}

