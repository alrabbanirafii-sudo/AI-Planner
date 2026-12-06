# AI-Planner Architecture & Handoff Guide

Dokumen ini menjadi peta konteks utama bagi developer kolaborator maupun sesi AI coding agent baru agar dapat langsung memahami arsitektur, konvensi penting, dan alur data proyek tanpa perlu membaca riwayat prompt dari awal.

---

## 1. Aturan Kritis Lingkungan & Framework

1. **Next.js 16.5 (`cacheComponents: true` & `partialPrefetching: true` di `next.config.ts`)**
   - Baca [`AGENTS.md`](../AGENTS.md) dan `node_modules/next/dist/docs/` sebelum mengubah perilaku routing/caching Next.js.
   - Route Handler `GET` yang membaca SQLite sinkron (`better-sqlite3`) tanpa membaca objek `request` (seperti `/api/projects`, `/api/settings`, `/api/templates`) **WAJIB** memanggil `await connection()` dari `next/server` agar tidak di-prerender statis saat `next build` (ditandai `ƒ (Dynamic)` bukan `○ (Static)`).
2. **Keamanan Data Lokal**
   - Folder `/data/` (`ai-planner.db`, `-wal`, `-shm`) dan `.env*` di-ignore oleh `.gitignore`. Jangan pernah meng-commit database lokal atau API key user ke Git.
3. **Konvensi UI & Copy**
   - Seluruh UI berbahasa Indonesia natural untuk developer.
   - Jangan memakai karakter em dash (`—`) di user-facing copy maupun output prompt LLM.
   - Mendukung mode tema **Terang** dan **Gelap** (`[data-theme="light"]` / `[data-theme="dark"]` di `src/app/globals.css`).

---

## 2. Peta Struktur Folder & File

### Halaman (`src/app/`)
| Route | File | Fungsi |
| :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Beranda composer ide (`Plan`: Q&A dulu / Langsung PRD, `Desain`: HP / Desktop + preset gaya) & daftar proyek tersimpan. |
| `/projects/[id]` | `src/app/projects/[id]/page.tsx` | Workspace utama proyek dengan 3 tab (`Perencanaan & PRD`, `Desain`, `Task Benchmark`), simpan template custom, & auto Stage 2 task enrichment. |
| `/templates` | `src/app/templates/page.tsx` | Starter Templates Hub: filter kategori (`Semua`, `Starter Stack`, `Aplikasi`, `Template Saya`), pencarian, clone ke Planner, & hapus template custom. |
| `/templates/[slug]` | `src/app/templates/[slug]/page.tsx` | Detail template dengan 3 tab (`Ringkasan & Struktur`, `Prompt Install`, `PRD & Task`), salin prompt install, & `Gunakan di Planner`. |
| `/models` | `src/app/models/page.tsx` | Panduan pemilihan tier model Antigravity (`fast`, `balanced`, `reasoning`, `frontend`). |
| `/settings` | `src/app/settings/page.tsx` | Konfigurasi mode eksekusi (`auto`, `simulation`, `live`), BYOK provider, model, base URL, agent default, tes koneksi, & tema. |

### Komponen UI (`src/components/`)
- `AppShell.tsx`: Sidebar navigasi responsif (desktop collapsible + mobile drawer), menu `Templates` / `Model` / `Settings`, pencarian riwayat proyek, hapus proyek, switch tema, & badge status provider aktif.
- `ClarifyingCard.tsx`: Kartu interaktif 3 pertanyaan klarifikasi + catatan opsional + tombol lewati ke PRD.
- `PrdDocumentPane.tsx`: Viewer PRD 7 bagian (Markdown + GFM table overflow-safe), switcher versi PRD, edit manual (timpa versi atau simpan versi baru), copy PRD, & menu unduh (`.md` / `.zip`).
- `DesignCanvasPane.tsx`: UI kanvas prototipe multi-layar & multi-versi, form tambah layar & saran layar lanjutan, revisi desain, toolbar viewport/zoom/preview-code, unduh `.html`, salin UI-to-Code prompt, dan `<iframe sandbox="allow-scripts allow-forms">` dengan navigation guard & in-memory storage polyfill.
- `TaskBenchmarkPane.tsx`: Daftar task per fase & papan Kanban, filter status/kompleksitas, Langkah 0 Onboarding drawer, status Stage 2 enrichment, tombol `Pertajam Prompt` per task, & progress bar.
- `ProgressBanner.tsx`: Indikator progres live dari SSE (`step / total`, label, pulse dot, progress bar).
- `CopyButton.tsx` & `Icons.tsx`: Tombol salin clipboard dengan feedback state dan ikon SVG inline.

### Engine LLM, Export & Template (`src/lib/`)
- `llm.ts`: Client REST **Gemini** (`generateContent` & `:streamGenerateContent?alt=sse`, `thinkingConfig` otomatis dengan fallback 400 bila model tidak mendukung, retry transient `503`/`429`, fast-fail `429` kuota harian dengan pesan Indonesia) & **OpenAI-compatible** (`openrouter`, `groq`, `openai`, `ollama`, `custom`), serta `extractJsonFromText`.
- `providers.ts`: Preset provider (`PROVIDER_PRESETS`), masking key, & env fallback (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`).
- `prompts.ts`: Seluruh system/user prompts berbahasa Indonesia (Klarifikasi, PRD Part A & Part B, Partial Patch Revisi PRD, Task Plan Stage 1, Task Enrich Stage 2, dan Desain `<<<META>>>` + `<<<HTML>>>`).
- `prd-engine.ts`: **Parallel Split PRD** (`generateParallelPrd` memecah Bagian 1-4 dan 5-7 secara konkuren lewat `Promise.all` dengan delimiter `<<<SECTION:slug>>>`) dan **Partial Patch Revisi** (`revisePrdWithPatch` + `mergePrdSectionPatch`).
- `prd-normalizer.ts`: Normalisasi 7 section kanonik PRD, penyimpanan versi baru (`saveNewPrdVersion`), dan penyimpanan task ke DB (`replaceProjectTasks`).
- `design-engine.ts`: Parser output `<<<META>>>` + `<<<HTML>>>` (`parseDesignOutput` lengkap dengan fallback raw HTML & legacy JSON) + retry otomatis jika terpotong.
- `design-store.ts`: `normalizeHtmlDocument`, `createDesignScreenWithVersion`, `appendDesignVersion`.
- `task-engine.ts`: **Two-Stage Task Benchmark**: Stage 1 menghasilkan struktur task & baseline prompt instan (`promptEnriched: false`), Stage 2 (`enrichProjectTasksStage2`) memperkaya prompt Antigravity dalam maksimal **2 batch paralel** (hemat kuota Free Tier), plus `enrichSingleTaskPrompt`.
- `sse-server.ts` & `sse-client.ts`: Protocol helper `createSseOrJsonResponse` (mendukung REST JSON biasa sekaligus `text/event-stream`) dan `postWithProgress`.
- `export-builder.ts` & `prompt-export.ts`: Generator Markdown PRD/Tasks, prompt UI-to-Code, Langkah 0 Onboarding, dan arsip ZIP (`PRD.md`, `TASKS.md`, `ANTIGRAVITY_START_PROMPT.md`, `prompts/*.md`, `designs/*.html` sesuai versi PRD & versi desain terpilih).
- `templates-catalog.ts` & `template-service.ts`: 5 starter template bawaan + CRUD `custom_templates` + clone ke proyek baru.
- `simulation.ts`, `model-recommendations.ts`, `project-loader.ts`, `serializers.ts`: Simulasi offline Mode Template, pemetaan tier model, loader bundle proyek, dan serializer tipe.

### Database SQLite & Drizzle (`src/db/`)
Tabel didefinisikan di `src/db/schema.ts` dan dibuat otomatis oleh `ensureSchema()` di `src/db/index.ts` (WAL mode + `foreign_keys = ON`):
1. `settings` (konfigurasi provider, model, API key, tema, preferredAgent, executionMode)
2. `projects` (id, title, idea, status, techStackSummary, recommendedTarget)
3. `messages` (riwayat brainstorming, clarifying_questions, clarifying_answers, prd_update)
4. `prd_versions` (versi PRD berurut, markdown, sectionsJson)
5. `tasks` (fase, kode, kompleksitas, recommendedTier, recommendedModelsJson termasuk flag `promptEnriched`, antigravityPrompt, acceptanceCriteriaJson, status, notes)
6. `design_screens` & `design_versions` (layar desain & riwayat versi HTML per layar)
7. `custom_templates` (template pribadi hasil simpan dari proyek user)

### API Endpoints (`src/app/api/`)
- **Projects:** `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/[id]`
- **Planning & Chat:** `POST /api/projects/[id]/clarify` (SSE/JSON), `POST /api/projects/[id]/chat` (SSE/JSON), `PATCH /api/projects/[id]/prd`
- **Tasks:** `POST /api/projects/[id]/tasks/generate` (Stage 1, SSE/JSON), `POST /api/projects/[id]/tasks/enrich` (Stage 2 paralel, SSE/JSON), `PATCH/DELETE /api/tasks/[taskId]`, `POST /api/tasks/[taskId]/prompt` (single task `Pertajam Prompt`)
- **Designs:** `POST /api/projects/[id]/designs/generate` (SSE/JSON), `POST /api/designs/[screenId]/revise` (SSE/JSON), `DELETE /api/designs/[screenId]`
- **Export:** `GET /api/projects/[id]/export?format=zip|prd|tasks|agent-prompt|design-html`
- **Templates:** `GET /api/templates`, `GET/DELETE /api/templates/[slug]`, `POST /api/templates/[slug]/use`, `POST /api/projects/[id]/save-template`
- **Settings:** `GET/PUT /api/settings`, `POST /api/settings/test`

---

## 3. Catatan Konteks Saat Pindah ke GitHub (`v1.0.0`)

- Commit baseline pertama di `main` dibangun langsung dari hasil akhir aplikasi setelah **Fase 1, Fase 2, Fase 3, dan Engine Upgrade** selesai diverifikasi.
- Tidak ada script migrasi terpisah yang wajib dijalankan manual: `getDb()` memanggil `ensureSchema()` otomatis pada akses pertama dan membuat `./data/ai-planner.db`.
- Untuk menguji fitur UI tanpa menghabiskan kuota API key, aktifkan **Mode Template** di halaman `/settings`.

## 4. Backlog / Rencana Berikutnya (Siap Dilanjutkan)

- [ ] Kumpulkan temuan hasil uji dogfooding end-to-end (AI-Planner -> Export ZIP / Prompt -> vibe coding di Antigravity).
- [ ] Daftar revisi desain UI / polish UX (kerjakan pada branch baru dari `dev`, misalnya `feat/design-polish`).
- [ ] Penambahan unit test otomatis untuk parser engine (`design-engine.ts`, `prd-engine.ts`, `task-engine.ts`).
