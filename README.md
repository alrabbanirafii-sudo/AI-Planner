# AI-Planner

Workbench perencanaan produk berbahasa Indonesia untuk membantu alur **vibe coding** dari ide mentah sampai siap dieksekusi di coding agent (khususnya **Antigravity**).

## Fitur Utama

1. **Brainstorming & PRD Berversi (Fase 1)**
   - Mode **Q&A dulu** (3 pertanyaan klarifikasi spesifik domain) atau **Langsung PRD**.
   - PRD terstruktur 7 bagian (`Overview`, `Requirements`, `Core Features`, `User Flow`, `Architecture`, `Database Schema`, `Tech Stack`).
   - Revisi lewat chat dengan riwayat versi (`Versi 1`, `Versi 2`, dst.) plus editor manual.
   - **Task Benchmark & Rekomendasi Model:** pemecahan PRD menjadi fase & task atomik (`low` / `medium` / `high`) lengkap dengan rekomendasi tier model Antigravity (`fast`, `balanced`, `reasoning`, `frontend`), prompt siap paste per task, tampilan Daftar & Kanban, serta tombol **Pertajam Prompt**.

2. **Prototipe Desain UI Interaktif (Fase 2)**
   - Generate prototipe HTML5 + Tailwind CSS + JavaScript interaktif per layar (`Beranda`, `Detail`, dll.) langsung dari PRD atau dari composer Beranda.
   - Iterasi multi-versi per layar, switcher viewport **HP (390px)** & **Desktop (1280px)**, zoom preview, tab inspect kode **HTML**, unduh `.html`, dan salin **Prompt UI-to-Code**.
   - Preview terisolasi (`sandbox="allow-scripts allow-forms"`) dengan guard navigasi & polyfill in-memory `localStorage` / `sessionStorage`.

3. **Blueprints & Template Saya (Fase 3 + Fase 4C)**
   - Katalog 5 stack blueprint & aplikasi bawaan (`Next.js Fullstack Starter`, `Aplikasi Kasir / POS UMKM`, `Event & Booking App`, `SaaS Admin Dashboard`, `Monorepo API + Web`) di `/templates` & `/templates/[slug]`.
   - Clone blueprint langsung menjadi proyek baru di Planner (`Gunakan di Planner`) lengkap dengan pemulihan PRD, Task, `App Flow`, dan `Design Spec` jika tersedia.
   - Simpan proyek milik sendiri ke **Template Saya** (`Simpan Template`), plus **Ekspor & Impor Blueprint (`.blueprint.json`)** untuk berbagi konteks proyek antar perangkat/tim.

4. **Engine LLM Modular & BYOK**
   - Mendukung **Google Gemini API** (default), **Antigravity CLI (`agy`)** (memakai kuota Google AI Pro / Antigravity lokal tanpa API key tambahan untuk pemakaian personal; mendukung mode **`auto`** cepat Gemini Helium/Neon Low, **`auto-claude`** kuota Claude terpisah, & **`gemini-pro-orchestrator-neon`**), **OpenRouter**, **Groq**, **OpenAI**, **Ollama (Lokal)**, dan endpoint kompatibel OpenAI custom, plus **Mode Template** (offline/statis tanpa API key).
   - **Parallel Split PRD**, **Partial Patch Revisi PRD**, output HTML Desain non-JSON (`<<<META>>>` + `<<<HTML>>>`), **Two-Stage Task Benchmark** paralel, kontrol `thinkingConfig`, dan progres live **SSE**.
   - **Export Bundle ZIP** berisi `PRD.md`, `TASKS.md`, `ANTIGRAVITY_START_PROMPT.md`, folder `prompts/`, dan folder `designs/` sesuai versi aktif yang dipilih.

5. **App Flow & Agent-Driven UX Brief (Fase 4A + Fase 4D)**
   - **Tab `App Flow`:** Generate diagram **Mermaid** (`flowchart TD` + `erDiagram`) & tabel **Peta Rute**, ikut tema gelap/terang, serta banner sinkronisasi otomatis saat PRD naik versi.
   - **UX Brief (`DESIGN.md`) & Two-Way Import:** Menyusun UX & UI Brief (inventaris layar, hierarki informasi, state matrix, dan micro-copy Indonesia) tanpa mengunci palet warna/font slop agar visual 100% dirancang oleh coding agent + skill desainnya (`antislop`, `impeccable`, `ui-ux-pro-max`, dll.), lengkap dengan fitur **Impor / Paste `DESIGN.md` Final** dan **Import HTML Eksternal**.
   - **Smart Bundle ZIP:** Otomatis menyertakan `AGENTS.md`, `FLOW.md`, `DESIGN.md`, `PRD.md`, `TASKS.md`, `prompts/`, dan `designs/`.
   - **1-Klik Siapkan Semua Paket:** Setelah PRD siap, bar **Paket Konteks** menjalankan `App Flow` + `UX Brief` secara paralel lalu `Task Benchmark`, kemudian langsung memunculkan tombol **Buat Repo GitHub & Folder Lokal**.

6. **Local MCP Server `ai-planner-mcp` (Fase 4B + Fase 4D)**
   - Jalankan `npm run mcp` (atau daftarkan di `mcp_config.json` dari halaman `/settings`) agar coding agent bisa memanggil `list_projects`, `get_project_context`, `get_next_task`, `update_task_status`, `get_design_screen`, `export_workspace_files`, dan **`save_design_spec`** (menyimpan balik `DESIGN.md` final buatan agent) langsung tanpa copy-paste manual.

7. **GitHub Kickoff 1 Klik (Fase 5)**
   - Simpan **GitHub Personal Access Token (PAT)** terenkripsi AES-256-GCM di `/settings` + tes koneksi akun GitHub.
   - Panel **GitHub Kickoff** per proyek: pilih pola branching (`Solo main + dev`, `Eksperimen Aman main + dev + feat/*`, atau bebas), lalu 1 klik membuat repo GitHub, folder proyek lokal, dokumen konteks (`PRD.md`, `FLOW.md`, `DESIGN.md`, `TASKS.md`, `AGENTS.md`, `.gitignore`), dan push awal `main` & `dev`.
   - Setelah siap, tampilkan **Kartu Siap Ngoding** berisi link repo, salin path folder lokal, dan salin `Prompt Onboarding` untuk langsung dijalankan di Antigravity.

## Tech Stack

- **Framework:** Next.js `16.5.0` (App Router, `cacheComponents: true`) + React `19.3.1` + TypeScript
- **Styling:** Tailwind CSS `4.3.3` + tema Terang / Gelap
- **Database:** SQLite lokal (`better-sqlite3`) + Drizzle ORM (`0.45.4`) di `./data/ai-planner.db`
- **Utilities & Protocol:** `mermaid`, `jszip`, `react-markdown`, `remark-gfm`, `@modelcontextprotocol/sdk`

## Setup & Menjalankan Secara Lokal

### Prasyarat
- Node.js 20+ dan npm

### Langkah Instalasi

```bash
npm install
```

Opsional: salin `.env.example` menjadi `.env.local` jika ingin menyediakan API key fallback lewat environment variable (tanpa ini pun API key tetap bisa langsung diisi di halaman `/settings` melalui browser dan tersimpan di SQLite lokal).

```bash
cp .env.example .env.local
```

Jalankan server development:

```bash
npm run dev
```

Buka `http://localhost:3000`. Database SQLite (`data/ai-planner.db`) beserta seluruh tabel akan dibuat otomatis saat aplikasi pertama kali diakses.

> **Catatan API Key:** Untuk mulai cepat dan gratis, pilih **Google Gemini API** di menu `Settings`, pasang API key dari Google AI Studio, lalu gunakan `gemini-3.5-flash` (kualitas seimbang) atau `gemini-3.5-flash-lite` (cepat & hemat kuota). Jika tidak mengisi API key, aktifkan **Mode Template** atau **Otomatis**.

## Perintah Verifikasi

```bash
npx next typegen
npx tsc --noEmit
npm run lint
npm run build
```

## Panduan Kolaborasi Git (Untuk Tim & AI Baru)

- Branch **`main`**: kode stabil (siap pakai / build bersih). Hindari push perubahan mentah langsung ke `main`.
- Branch **`dev`**: branch integrasi harian sebelum digabung ke `main`.
- Setiap menambah fitur atau memperbaiki bug:
  1. Tarik update terbaru dari `dev` (atau `main`).
  2. Buat branch baru yang deskriptif, misalnya `feat/revisi-desain-sidebar` atau `fix/export-zip-bug`.
  3. Uji dengan `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, dan `npm run build` sebelum membuat Pull Request ke `dev` / `main`.
- **File onboarding konteks:** Baca [`AGENTS.md`](./AGENTS.md) (aturan Next.js 16.5) dan [`docs/HANDOFF.md`](./docs/HANDOFF.md) untuk peta arsitektur lengkap agar kolaborator maupun sesi AI baru langsung paham struktur proyek.
