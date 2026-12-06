import type { StarterTemplate } from "@/types/planner";

const BASE_TIMESTAMP = 1764900000000;

export const BUILTIN_TEMPLATES: StarterTemplate[] = [
  {
    id: "tpl-nextjs-fullstack",
    slug: "nextjs-fullstack-starter",
    title: "Next.js Fullstack Starter",
    summary:
      "Boilerplate web fullstack siap jalan dengan App Router, Tailwind CSS, Drizzle ORM, SQLite lokal, dan autentikasi sesi dasar.",
    category: "starter_stack",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Drizzle ORM", "SQLite"],
    recommendedTarget: "Web App Fullstack",
    isCustom: false,
    createdAt: BASE_TIMESTAMP,
    folderTree: `my-app/
├── src/
│   ├── app/
│   │   ├── api/health/route.ts
│   │   ├── login/page.tsx
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── db/
│   │   ├── index.ts
│   │   └── schema.ts
│   └── lib/
│       └── auth.ts
├── drizzle.config.ts
├── next.config.ts
└── package.json`,
    installPrompt: `[Prompt Install Template: Next.js Fullstack Starter]

Role: Bertindaklah sebagai Senior Fullstack Engineer yang menyiapkan proyek baru di folder workspace saat ini.

Tugas Setup Awal:
1. Inisialisasi proyek Next.js (App Router, TypeScript, Tailwind CSS, ESLint, src/) di folder ini.
2. Install drizzle-orm, better-sqlite3, dan dev dependency @types/better-sqlite3 serta drizzle-kit.
3. Siapkan src/db/schema.ts dan src/db/index.ts untuk SQLite lokal (file data/app.db) lengkap dengan auto-create tabel users dan sessions.
4. Buat helper autentikasi cookie sesi sederhana (register, login, logout, currentUser) dengan hashing password Node crypto.scrypt.
5. Buat halaman /login, halaman utama /, dan endpoint GET /api/health untuk cek koneksi DB.
6. Jalankan npm run build dan pastikan aplikasi berjalan mulus di http://localhost:3000.

Aturan:
- Jangan pakai konfigurasi rumit atau Docker; pastikan langsung jalan dengan npm run dev.
- Tangani state loading, error validasi, dan empty state dengan jelas.`,
    prdSections: [
      {
        id: "sec-1",
        slug: "overview",
        title: "Overview",
        content: `### Masalah yang Diselesaikan
Memulai proyek baru sering menghabiskan banyak token dan waktu hanya untuk merangkai folder, koneksi database, dan sistem login dasar.

### Tujuan Utama v1
Menyediakan fondasi aplikasi web fullstack yang langsung jalan di localhost tanpa Docker, terstruktur rapi dengan TypeScript dan Drizzle ORM, sehingga pengembangan fitur inti bisa langsung dimulai.`,
      },
      {
        id: "sec-2",
        slug: "requirements",
        title: "Requirements",
        content: `### Kebutuhan Pengguna
- Pengguna dapat mendaftar dan masuk dengan email dan kata sandi.
- Sesi tetap tersimpan menggunakan HTTP-only cookie.

### Kebutuhan Non-Fungsional
- Zero external DB setup untuk pengembangan lokal (SQLite).
- Validasi payload di setiap API Route Handler.

### Di Luar Cakupan v1
- OAuth pihak ketiga dan manajemen multi-organisasi.`,
      },
      {
        id: "sec-3",
        slug: "core-features",
        title: "Core Features",
        content: `### Fase 1: Fondasi
- **[high] Setup Next.js & SQLite Drizzle:** Struktur folder bersih dan koneksi DB singleton.
- **[high] Autentikasi Sesi:** Register, login, logout, dan middleware proteksi halaman.`,
      },
      {
        id: "sec-4",
        slug: "user-flow",
        title: "User Flow",
        content: `1. Pengunjung membuka aplikasi, diarahkan ke halaman login jika belum punya sesi.
2. Pengguna mendaftar akun baru, sistem membuat cookie sesi dan mengarahkan ke dashboard utama.`,
      },
      {
        id: "sec-5",
        slug: "architecture",
        title: "Architecture",
        content: `Monolith Next.js App Router dengan Route Handlers di \`src/app/api/\` dan lapisan data di \`src/db/\`.`,
      },
      {
        id: "sec-6",
        slug: "database-schema",
        title: "Database Schema",
        content: `### Tabel Pengguna (\`users\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik user |
| \`email\` | TEXT (UNIQUE) | Email login |
| \`password_hash\` | TEXT | Hash password dengan salt |
| \`created_at\` | INTEGER | Waktu daftar |

### Tabel Sesi (\`sessions\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | Token sesi |
| \`user_id\` | TEXT (FK) | Referensi ke \`users.id\` |
| \`expires_at\` | INTEGER | Batas waktu berlaku sesi |`,
      },
      {
        id: "sec-7",
        slug: "tech-stack",
        title: "Tech Stack",
        content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Framework | Next.js + TypeScript | UI dan API dalam satu repositori |
| Styling | Tailwind CSS | Cepat dan konsisten |
| Database | SQLite + Drizzle ORM | Zero-config lokal, mudah migrasi ke PostgreSQL |`,
      },
    ],
    tasks: [
      {
        phaseNumber: 1,
        phaseTitle: "Setup Fondasi & Database",
        code: "T-01",
        title: "Inisialisasi Next.js, Tailwind CSS, dan SQLite Drizzle",
        description:
          "Buat struktur folder proyek, konfigurasi koneksi SQLite singleton di src/db/index.ts, dan tabel users serta sessions.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Menentukan skema tabel sesi dan keamanan penyimpanan password sejak awal.",
        acceptanceCriteria: [
          "Tabel users dan sessions otomatis terbentuk di SQLite lokal",
          "GET /api/health mengembalikan status OK",
        ],
        antigravityPrompt:
          "Siapkan struktur Next.js App Router, Drizzle ORM + better-sqlite3, tabel users & sessions, serta endpoint GET /api/health.",
      },
      {
        phaseNumber: 2,
        phaseTitle: "Autentikasi & Halaman Dasar",
        code: "T-02",
        title: "Implementasi API register, login, logout, dan halaman /login",
        description:
          "Bangun endpoint autentikasi dengan HTTP-only cookie serta form login/register responsif.",
        complexity: "medium",
        recommendedTier: "balanced",
        modelReason:
          "Membutuhkan integrasi cookie sesi di server dengan form validasi di client.",
        acceptanceCriteria: [
          "User bisa register, login, dan sesi bertahan saat refresh",
          "Password tidak pernah dikembalikan dalam response JSON",
        ],
        antigravityPrompt:
          "Implementasikan /api/auth/register, /api/auth/login, /api/auth/logout, dan halaman /login dengan validasi input yang jelas.",
      },
      {
        phaseNumber: 3,
        phaseTitle: "Verifikasi Build",
        code: "T-03",
        title: "Uji alur login dan production build",
        description:
          "Pastikan npm run build bebas error dan alur register sampai dashboard bekerja.",
        complexity: "low",
        recommendedTier: "fast",
        modelReason: "Verifikasi build dan pengecekan rutin.",
        acceptanceCriteria: ["npm run build lulus tanpa error TypeScript/ESLint"],
        antigravityPrompt:
          "Jalankan npm run build dan verifikasi alur register, login, dan logout di browser lokal.",
      },
    ],
  },
  {
    id: "tpl-pos-umkm",
    slug: "aplikasi-kasir-pos-umkm",
    title: "Aplikasi Kasir / POS UMKM",
    summary:
      "Template kasir cepat untuk kedai, warkop, atau toko retail kecil lengkap dengan keranjang order, kembalian, stok, dan rekap omzet.",
    category: "app",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Drizzle ORM", "SQLite"],
    recommendedTarget: "Web App Kasir (Tablet & Desktop)",
    isCustom: false,
    createdAt: BASE_TIMESTAMP,
    folderTree: `pos-umkm/
├── src/
│   ├── app/
│   │   ├── api/products/route.ts
│   │   ├── api/orders/route.ts
│   │   ├── products/page.tsx
│   │   ├── history/page.tsx
│   │   └── page.tsx
│   ├── db/
│   │   ├── index.ts
│   │   └── schema.ts
│   └── lib/
│       └── currency.ts
└── package.json`,
    installPrompt: `[Prompt Install Template: Aplikasi Kasir / POS UMKM]

Role: Senior Fullstack Engineer untuk membangun aplikasi Kasir / POS UMKM siap pakai di folder ini.

Tugas Setup Awal:
1. Inisialisasi Next.js (App Router, TypeScript, Tailwind CSS) dengan Drizzle ORM + better-sqlite3.
2. Buat skema database: products (id, name, category, price_idr, stock, is_active), orders (id, invoice_code, total_idr, paid_idr, change_idr, payment_method, created_at), dan order_items (id, order_id, product_id, qty, unit_price_idr, subtotal_idr).
3. Isi seed awal 6 contoh menu minuman & makanan agar aplikasi langsung bisa dicoba.
4. Bangun API /api/products dan transaksi atomik POST /api/orders (validasi stok & hitung total ulang di server).
5. Bangun layar Kasir utama (/) dengan grid produk cepat, keranjang, tombol nominal bayar cepat (Uang Pas, 20rb, 50rb, 100rb), halaman Kelola Produk (/products), dan Riwayat & Omzet (/history).
6. Jalankan npm run build dan verifikasi tidak ada error.`,
    prdSections: [
      {
        id: "sec-1",
        slug: "overview",
        title: "Overview",
        content: `### Masalah yang Diselesaikan
Pencatatan penjualan manual di kedai atau toko kecil rawan salah hitung kembalian, stok bahan tidak terpantau, dan rekap omzet harian memakan waktu di akhir shift.

### Tujuan Utama v1
Menyediakan layar kasir satu halaman yang bisa memproses order dalam hitungan detik, menghitung kembalian otomatis, memotong stok secara atomik, dan menampilkan total omzet hari ini.`,
      },
      {
        id: "sec-2",
        slug: "requirements",
        title: "Requirements",
        content: `### Kebutuhan Pengguna
- Kasir memilih menu/produk dengan tap cepat, mengubah qty, dan memilih metode bayar (Tunai / QRIS).
- Pemilik bisa menambah menu, mengubah harga, dan mengecek riwayat transaksi harian.

### Kebutuhan Non-Fungsional
- Nominal uang selalu disimpan dalam integer Rupiah penuh (tanpa floating-point).
- Penyimpanan order dan pengurangan stok wajib berjalan dalam transaksi atomik.

### Di Luar Cakupan v1
- Sinkronisasi multi-cabang dan integrasi printer Bluetooth native.`,
      },
      {
        id: "sec-3",
        slug: "core-features",
        title: "Core Features",
        content: `### Fase 1: Layar Kasir Inti
- **[high] Layar Transaksi Cepat:** Grid produk + keranjang + hitung kembalian instan.
- **[high] Transaksi Order Atomik:** Validasi stok dan kalkulasi ulang total di server.
- **[high] Manajemen Produk:** Tambah, edit harga/stok, dan arsip produk.`,
      },
      {
        id: "sec-4",
        slug: "user-flow",
        title: "User Flow",
        content: `1. Kasir membuka layar utama, mengetuk 2 item menu, menekan tombol uang Rp 50.000, lalu klik Bayar.
2. Server menyimpan nota, memotong stok, dan mereset keranjang sambil menampilkan rincian kembalian.`,
      },
      {
        id: "sec-5",
        slug: "architecture",
        title: "Architecture",
        content: `Next.js App Router dengan endpoint \`/api/products\` dan \`/api/orders\` yang mengakses SQLite lewat transaksi Drizzle ORM.`,
      },
      {
        id: "sec-6",
        slug: "database-schema",
        title: "Database Schema",
        content: `### Tabel Produk (\`products\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID produk |
| \`name\` | TEXT | Nama menu/barang |
| \`price_idr\` | INTEGER | Harga satuan dalam Rupiah |
| \`stock\` | INTEGER | Jumlah stok tersedia |
| \`is_active\` | INTEGER | Status tampil di kasir |

### Tabel Transaksi (\`orders\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID order |
| \`invoice_code\` | TEXT (UNIQUE) | Kode nota harian |
| \`total_idr\` | INTEGER | Total tagihan |
| \`paid_idr\` | INTEGER | Nominal dibayar |
| \`change_idr\` | INTEGER | Kembalian |`,
      },
      {
        id: "sec-7",
        slug: "tech-stack",
        title: "Tech Stack",
        content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Framework | Next.js + TypeScript | Cocok untuk UI interaktif dan API lokal |
| Styling | Tailwind CSS | Layout tablet dan mobile responsif |
| Database | SQLite + Drizzle ORM | Transaksi cepat tanpa server terpisah |`,
      },
    ],
    tasks: [
      {
        phaseNumber: 1,
        phaseTitle: "Database & Model Harga",
        code: "T-01",
        title: "Buat skema products, orders, dan order_items",
        description:
          "Definisikan tabel SQLite Drizzle untuk produk, nota order, dan item order beserta seed awal.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Memastikan relasi tabel dan tipe integer Rupiah konsisten untuk perhitungan transaksi.",
        acceptanceCriteria: [
          "Ketiga tabel terbentuk otomatis beserta seed contoh menu",
        ],
        antigravityPrompt:
          "Buat skema Drizzle SQLite untuk products, orders, dan order_items dengan tipe integer Rupiah penuh serta helper seed awal.",
      },
      {
        phaseNumber: 2,
        phaseTitle: "API Transaksi & Produk",
        code: "T-02",
        title: "Implementasi endpoint /api/products dan transaksi /api/orders",
        description:
          "Bangun CRUD produk serta POST /api/orders yang menghitung total dan memotong stok secara atomik.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Transaksi kasir dan pengurangan stok tidak boleh race condition atau selisih hitung.",
        acceptanceCriteria: [
          "Total dihitung ulang di server dan stok berkurang dalam satu transaction()",
          "Menolak order jika uang bayar kurang dari total",
        ],
        antigravityPrompt:
          "Buat Route Handler /api/products dan POST /api/orders dengan transaksi Drizzle atomik yang menghitung total ulang dan memotong stok.",
      },
      {
        phaseNumber: 3,
        phaseTitle: "Layar Kasir & Riwayat",
        code: "T-03",
        title: "Bangun UI Kasir Utama, Kelola Produk, dan Riwayat Omzet",
        description:
          "Buat halaman kasir responsif dengan keranjang, tombol bayar cepat, dan halaman rekap omzet harian.",
        complexity: "medium",
        recommendedTier: "frontend",
        modelReason:
          "Mengatur layout split grid produk + keranjang yang nyaman di tablet maupun HP.",
        acceptanceCriteria: [
          "Kasir bisa proses transaksi lengkap dalam <= 4 klik",
          "Riwayat harian menampilkan total omzet akurat dari database",
        ],
        antigravityPrompt:
          "Bangun halaman kasir (/), kelola produk (/products), dan riwayat omzet (/history) terhubung ke API T-02.",
      },
    ],
  },
  {
    id: "tpl-event-booking",
    slug: "event-dan-booking-app",
    title: "Event & Booking App",
    summary:
      "Template kalender event atau reservasi jadwal dengan filter kategori, validasi bentrok waktu/kuota, dan form pendaftaran cepat.",
    category: "app",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Drizzle ORM", "SQLite"],
    recommendedTarget: "Web App Mobile-First",
    isCustom: false,
    createdAt: BASE_TIMESTAMP,
    folderTree: `event-booking/
├── src/
│   ├── app/
│   │   ├── api/events/route.ts
│   │   ├── api/registrations/route.ts
│   │   ├── submit/page.tsx
│   │   └── page.tsx
│   ├── db/
│   │   ├── index.ts
│   │   └── schema.ts
│   └── lib/
│       └── schedule.ts
└── package.json`,
    installPrompt: `[Prompt Install Template: Event & Booking App]

Role: Senior Fullstack Engineer untuk menyiapkan aplikasi Event & Booking di folder ini.

Tugas Setup Awal:
1. Inisialisasi Next.js (App Router, TypeScript, Tailwind CSS) dengan Drizzle ORM + better-sqlite3.
2. Definisikan tabel events (id, title, category, location, start_at, end_at, quota, status) dan registrations (id, event_id, participant_name, participant_identifier, ticket_code, created_at).
3. Buat fungsi murni pengecekan bentrok jadwal di src/lib/schedule.ts dan transaksi atomik pengecekan kuota saat pendaftaran.
4. Bangun API /api/events (filter kategori & pencarian) dan /api/registrations (validasi unik + kuota).
5. Bangun halaman daftar event mobile-first (/), modal daftar cepat, dan halaman pengajuan event (/submit).
6. Jalankan npm run build dan pastikan aplikasi berjalan di http://localhost:3000.`,
    prdSections: [
      {
        id: "sec-1",
        slug: "overview",
        title: "Overview",
        content: `### Masalah yang Diselesaikan
Jadwal acara atau reservasi sering tersebar di banyak grup chat sehingga peserta sulit memantau slot tersedia dan penyelenggara rawan bentrok jadwal.

### Tujuan Utama v1
Satu halaman terpusat untuk menemukan event terdekat, mendaftar sesuai kuota real-time, dan mencegah bentrok ruangan.`,
      },
      {
        id: "sec-2",
        slug: "requirements",
        title: "Requirements",
        content: `### Kebutuhan Pengguna
- Pengunjung memfilter daftar jadwal per kategori dan mendaftar dalam beberapa klik.
- Penyelenggara dapat mengajukan jadwal baru dengan deteksi bentrok lokasi.

### Kebutuhan Non-Fungsional
- Konsisten menggunakan zona waktu WIB (Asia/Jakarta).
- Pendaftaran ganda oleh identitas yang sama pada event yang sama ditolak.`,
      },
      {
        id: "sec-3",
        slug: "core-features",
        title: "Core Features",
        content: `### Fase 1: Inti
- **[high] Katalog Jadwal & Filter:** Tampilan kronologis terdekat + filter kategori.
- **[high] Pendaftaran & Guard Kuota Atomik:** Cegah overbooking dan pendaftaran ganda.
- **[medium] Deteksi Bentrok Lokasi:** Validasi overlap waktu sebelum jadwal disimpan.`,
      },
      {
        id: "sec-4",
        slug: "user-flow",
        title: "User Flow",
        content: `1. Pengguna membuka beranda, menyaring kategori Seminar, lalu menekan Daftar pada event dengan sisa kuota tersedia.
2. Sistem memvalidasi kuota dan menghasilkan kode tiket unik.`,
      },
      {
        id: "sec-5",
        slug: "architecture",
        title: "Architecture",
        content: `Monolith Next.js App Router dengan fungsi murni \`src/lib/schedule.ts\` untuk uji logika overlap waktu.`,
      },
      {
        id: "sec-6",
        slug: "database-schema",
        title: "Database Schema",
        content: `### Tabel Event (\`events\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik event |
| \`title\` | TEXT | Judul acara/slot |
| \`location\` | TEXT | Ruangan/tempat |
| \`start_at\` | INTEGER | Waktu mulai (ms) |
| \`end_at\` | INTEGER | Waktu selesai (ms) |
| \`quota\` | INTEGER | Kapasitas maksimal |

### Tabel Pendaftaran (\`registrations\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID pendaftaran |
| \`event_id\` | TEXT (FK) | Referensi ke \`events.id\` |
| \`participant_identifier\` | TEXT | Email/NIM/HP unik per event |
| \`ticket_code\` | TEXT (UNIQUE) | Kode bukti daftar |`,
      },
      {
        id: "sec-7",
        slug: "tech-stack",
        title: "Tech Stack",
        content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Framework | Next.js + TypeScript | SSR cepat untuk halaman publik |
| Styling | Tailwind CSS | Mobile-first bersih |
| Database | SQLite + Drizzle ORM | Transaksi atomik kuota aman |`,
      },
    ],
    tasks: [
      {
        phaseNumber: 1,
        phaseTitle: "Skema & Logika Jadwal",
        code: "T-01",
        title: "Definisikan tabel events dan registrations + fungsi cek bentrok",
        description:
          "Buat tabel SQLite Drizzle dengan unique index (event_id, participant_identifier) dan fungsi deteksi overlap waktu.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Logika irisan rentang waktu dan constraint anti-duplikasi adalah inti keandalan sistem.",
        acceptanceCriteria: [
          "Fungsi overlap waktu mendeteksi bentrok dengan akurat",
          "Constraint unik mencegah pendaftaran ganda",
        ],
        antigravityPrompt:
          "Buat tabel events & registrations di Drizzle SQLite dan fungsi murni cek overlap waktu di src/lib/schedule.ts.",
      },
      {
        phaseNumber: 2,
        phaseTitle: "API & Antarmuka",
        code: "T-02",
        title: "Implementasi API /api/events dan /api/registrations",
        description:
          "Endpoint daftar jadwal, submit event anti-bentrok, dan pendaftaran kuota atomik.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Harus memvalidasi sisa kuota di dalam transaksi agar tidak overbooking.",
        acceptanceCriteria: [
          "Kuota penuh otomatis menolak pendaftaran baru dengan HTTP 409",
        ],
        antigravityPrompt:
          "Implementasikan /api/events dan /api/registrations dengan transaksi atomik untuk validasi kuota dan bentrok jadwal.",
      },
      {
        phaseNumber: 3,
        phaseTitle: "UI Mobile-First",
        code: "T-03",
        title: "Bangun beranda daftar event dan form pengajuan",
        description:
          "Halaman utama daftar jadwal terdekat, filter kategori, modal daftar cepat, dan halaman /submit.",
        complexity: "medium",
        recommendedTier: "frontend",
        modelReason: "Menjaga tata letak kartu dan filter nyaman di layar ponsel.",
        acceptanceCriteria: [
          "Bebas horizontal overflow di layar 375px",
          "Menampilkan status sisa kuota secara jelas",
        ],
        antigravityPrompt:
          "Bangun UI beranda daftar event dengan filter kategori, modal daftar cepat, dan halaman /submit.",
      },
    ],
  },
  {
    id: "tpl-saas-dashboard",
    slug: "saas-admin-dashboard",
    title: "SaaS Admin Dashboard",
    summary:
      "Template panel admin & manajemen data dengan tabel pencarian, filter status, role guard, dan ekspor laporan CSV.",
    category: "app",
    stack: ["Next.js", "TypeScript", "Tailwind CSS", "Drizzle ORM", "SQLite"],
    recommendedTarget: "Web Dashboard Internal / SaaS",
    isCustom: false,
    createdAt: BASE_TIMESTAMP,
    folderTree: `saas-dashboard/
├── src/
│   ├── app/
│   │   ├── api/records/route.ts
│   │   ├── api/export/route.ts
│   │   ├── records/page.tsx
│   │   └── page.tsx
│   ├── components/
│   │   └── SidebarLayout.tsx
│   └── db/
│       └── schema.ts
└── package.json`,
    installPrompt: `[Prompt Install Template: SaaS Admin Dashboard]

Role: Senior Fullstack Engineer untuk menyiapkan aplikasi SaaS Admin Dashboard di folder ini.

Tugas Setup Awal:
1. Inisialisasi Next.js (App Router, TypeScript, Tailwind CSS) dengan Drizzle ORM + better-sqlite3.
2. Buat skema database untuk manajemen data operasional (records: id, title, owner_name, status, priority, notes, updated_at) dan activity_logs.
3. Bangun API /api/records (pencarian, filter status/prioritas, pagination, create, update status) dan /api/export (ekspor CSV).
4. Bangun shell dashboard dengan sidebar responsif + mobile drawer, ringkasan metrik nyata dari database, tabel interaktif, dan tombol ekspor CSV.
5. Pastikan npm run build lulus bersih tanpa error.`,
    prdSections: [
      {
        id: "sec-1",
        slug: "overview",
        title: "Overview",
        content: `### Masalah yang Diselesaikan
Tim kecil sering mengelola data operasional di spreadsheet terpisah tanpa riwayat perubahan atau kontrol filter yang cepat.

### Tujuan Utama v1
Menyediakan dashboard internal untuk memantau item yang butuh tindakan, memperbarui status secara real-time, dan mengekspor laporan CSV.`,
      },
      {
        id: "sec-2",
        slug: "requirements",
        title: "Requirements",
        content: `### Kebutuhan Pengguna
- Admin melihat daftar record terbaru, memfilter status, dan mengubah status langsung dari baris.
- Admin dapat mengekspor data terfilter ke CSV.`,
      },
      {
        id: "sec-3",
        slug: "core-features",
        title: "Core Features",
        content: `### Fase 1: Inti
- **[high] Tabel Operasional & Filter:** Pencarian real-time, filter status, dan ubah status cepat.
- **[high] Log Aktivitas:** Mencatat perubahan status ke tabel log.
- **[medium] Ekspor CSV:** Unduh data langsung dari API.`,
      },
      {
        id: "sec-4",
        slug: "user-flow",
        title: "User Flow",
        content: `1. Admin membuka dashboard, melihat item berstatus pending, memperbarui status ke selesai, dan mengunduh laporan CSV mingguan.`,
      },
      {
        id: "sec-5",
        slug: "architecture",
        title: "Architecture",
        content: `Next.js App Router dengan query server-side terfilter dan Route Handler CSV streaming.`,
      },
      {
        id: "sec-6",
        slug: "database-schema",
        title: "Database Schema",
        content: `### Tabel Data (\`records\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID unik item |
| \`title\` | TEXT | Judul atau nama tugas/klien |
| \`status\` | TEXT | \`pending\`, \`active\`, \`done\` |
| \`priority\` | TEXT | \`low\`, \`medium\`, \`high\` |
| \`updated_at\` | INTEGER | Waktu ubah terakhir |`,
      },
      {
        id: "sec-7",
        slug: "tech-stack",
        title: "Tech Stack",
        content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Framework | Next.js + TypeScript | Rendering cepat & API terpadu |
| Styling | Tailwind CSS | Tabel dan drawer mobile rapi |
| Database | SQLite + Drizzle ORM | Mudah dioperasikan dan portabel |`,
      },
    ],
    tasks: [
      {
        phaseNumber: 1,
        phaseTitle: "Skema & API Dashboard",
        code: "T-01",
        title: "Siapkan tabel records, activity_logs, dan API filter + CSV",
        description:
          "Buat skema Drizzle serta Route Handler /api/records dan /api/export CSV.",
        complexity: "medium",
        recommendedTier: "balanced",
        modelReason:
          "Membutuhkan query filter dinamis dan format CSV yang aman terhadap karakter koma.",
        acceptanceCriteria: [
          "Filter status & search mengembalikan data akurat",
          "Ekspor CSV terunduh valid",
        ],
        antigravityPrompt:
          "Buat skema records & activity_logs di Drizzle SQLite serta endpoint /api/records dan /api/export CSV.",
      },
      {
        phaseNumber: 2,
        phaseTitle: "Antarmuka Dashboard",
        code: "T-02",
        title: "Bangun shell sidebar responsif dan tabel manajemen data",
        description:
          "Layout dashboard bersih tanpa metrik palsu, lengkap dengan drawer mobile, filter, dan modal tambah item.",
        complexity: "medium",
        recommendedTier: "frontend",
        modelReason: "Fokus responsivitas tabel di mobile dan aksesibilitas modal.",
        acceptanceCriteria: [
          "Seluruh metrik berasal dari query DB asli",
          "Modal tambah/edit bisa ditutup dengan Escape",
        ],
        antigravityPrompt:
          "Bangun halaman dashboard dengan sidebar responsif, tabel filterable, modal tambah record, dan tombol unduh CSV.",
      },
    ],
  },
  {
    id: "tpl-monorepo-api-web",
    slug: "monorepo-api-dan-web",
    title: "Monorepo API + Web",
    summary:
      "Arsitektur terpisah antara backend REST API (Express/Hono) dan frontend React (Vite) dalam satu monorepo npm workspaces.",
    category: "starter_stack",
    stack: ["npm Workspaces", "Vite + React", "Express", "TypeScript", "SQLite"],
    recommendedTarget: "Monorepo Backend + Frontend Terpisah",
    isCustom: false,
    createdAt: BASE_TIMESTAMP,
    folderTree: `monorepo-app/
├── apps/
│   ├── api/
│   │   ├── src/index.ts
│   │   └── package.json
│   └── web/
│       ├── src/App.tsx
│       └── package.json
├── packages/
│   └── shared/
│       └── src/types.ts
└── package.json`,
    installPrompt: `[Prompt Install Template: Monorepo API + Web]

Role: Senior Software Architect untuk menyiapkan monorepo npm workspaces (Express API + Vite React + Shared Types) di folder ini.

Tugas Setup Awal:
1. Konfigurasi root package.json dengan npm workspaces ("apps/*", "packages/*") serta skrip dev paralel untuk API dan Web.
2. Buat packages/shared berisi tipe TypeScript yang dipakai bersama oleh backend dan frontend.
3. Buat apps/api menggunakan Express + TypeScript + CORS + SQLite (better-sqlite3) di port 4000 dengan endpoint /api/health dan contoh /api/items.
4. Buat apps/web menggunakan Vite + React + TypeScript + Tailwind CSS di port 5173 dengan proxy /api ke port 4000.
5. Verifikasi build untuk kedua workspace berjalan bersih tanpa error TypeScript.`,
    prdSections: [
      {
        id: "sec-1",
        slug: "overview",
        title: "Overview",
        content: `### Masalah yang Diselesaikan
Ketika backend dan frontend perlu di-deploy atau diskalakan terpisah (misal untuk aplikasi mobile + web sekaligus), monorepo dengan shared types menjaga kontrak API tetap sinkron.`,
      },
      {
        id: "sec-2",
        slug: "requirements",
        title: "Requirements",
        content: `### Kebutuhan Teknis
- Satu perintah \`npm run dev\` menjalankan API dan Web secara bersamaan.
- Kontrak tipe request/response berasal dari \`packages/shared\`.`,
      },
      {
        id: "sec-3",
        slug: "core-features",
        title: "Core Features",
        content: `### Fase 1: Fondasi Monorepo
- **[high] Workspace & Shared Types:** Sinkronisasi tipe antar aplikasi.
- **[high] Express API Server:** REST endpoint tervalidasi dengan SQLite.
- **[high] Vite React Frontend:** Proxy API bersih tanpa masalah CORS lokal.`,
      },
      {
        id: "sec-4",
        slug: "user-flow",
        title: "User Flow",
        content: `1. Developer menjalankan satu skrip di root, lalu membuka frontend Vite yang langsung terhubung ke Express API melalui proxy \`/api\`.`,
      },
      {
        id: "sec-5",
        slug: "architecture",
        title: "Architecture",
        content: `Monorepo 3 paket: \`apps/api\` (Express), \`apps/web\` (Vite React), dan \`packages/shared\` (TypeScript types).`,
      },
      {
        id: "sec-6",
        slug: "database-schema",
        title: "Database Schema",
        content: `### Tabel Contoh (\`items\`)
| Field | Tipe | Kegunaan |
| :--- | :--- | :--- |
| \`id\` | TEXT (PK) | ID item |
| \`name\` | TEXT | Nama item |
| \`created_at\` | INTEGER | Timestamp dibuat |`,
      },
      {
        id: "sec-7",
        slug: "tech-stack",
        title: "Tech Stack",
        content: `| Lapisan | Teknologi | Alasan |
| :--- | :--- | :--- |
| Monorepo | npm Workspaces | Bawaan Node/npm tanpa tool tambahan |
| Backend | Express + TypeScript | Ringan dan mudah dipisahkan ke server API mana saja |
| Frontend | Vite + React + Tailwind | Hot reload instan |`,
      },
    ],
    tasks: [
      {
        phaseNumber: 1,
        phaseTitle: "Setup Monorepo & Shared Package",
        code: "T-01",
        title: "Konfigurasi npm workspaces dan packages/shared",
        description:
          "Siapkan root package.json, tsconfig base, dan paket packages/shared.",
        complexity: "high",
        recommendedTier: "reasoning",
        modelReason:
          "Pengaturan path alias dan modul TypeScript antar-workspace harus tepat agar build lancar.",
        acceptanceCriteria: [
          "packages/shared dapat di-import dari apps/api maupun apps/web",
        ],
        antigravityPrompt:
          "Siapkan root npm workspaces dengan packages/shared yang mengekspor tipe TypeScript bersama.",
      },
      {
        phaseNumber: 2,
        phaseTitle: "Backend Express & Frontend Vite",
        code: "T-02",
        title: "Implementasi apps/api (Express) dan apps/web (Vite React)",
        description:
          "Bangun REST API di port 4000 dan frontend Vite di port 5173 dengan proxy /api.",
        complexity: "medium",
        recommendedTier: "balanced",
        modelReason:
          "Konfigurasi proxy Vite, CORS, dan integrasi CRUD standar antar service.",
        acceptanceCriteria: [
          "Frontend berhasil fetch GET/POST /api/items dari Express server",
          "Build apps/api dan apps/web sukses tanpa error",
        ],
        antigravityPrompt:
          "Bangun apps/api (Express + SQLite) dan apps/web (Vite + React + Tailwind) terhubung melalui proxy /api.",
      },
    ],
  },
];
