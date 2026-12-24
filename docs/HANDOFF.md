# AI-Planner Architecture & Handoff Guide

Dokumen ini menjadi peta konteks utama bagi developer kolaborator maupun sesi AI coding agent baru agar dapat langsung memahami arsitektur, konvensi penting, dan alur data proyek tanpa perlu membaca riwayat prompt dari awal.

---

## 1. Aturan Kritis Lingkungan & Framework

1. **Next.js 16.5 (`cacheComponents: true` & `partialPrefetching: true` di `next.config.ts`)**
   - Baca [`AGENTS.md`](../AGENTS.md) dan `node_modules/next/dist/docs/` sebelum mengubah perilaku routing/caching Next.js.
   - Route Handler `GET` yang membaca SQLite sinkron (`better-sqlite3`) tanpa membaca objek `request` (seperti `/api/projects`, `/api/settings`, `/api/templates`) **WAJIB** memanggil `await connection()` dari `next/server` agar tidak di-prerender statis saat `next build` (ditandai `ƒ (Dynamic)` bukan `○ (Static)`).
   - Middleware di Next.js 16.5 memakai konvensi [`src/proxy.ts`](../src/proxy.ts) yang mengekspor `proxy(request: NextRequest)` (bukan `middleware.ts`), dengan matcher `/api/:path*` untuk guard CSRF/Same-Origin, token opsional `AI_PLANNER_ACCESS_TOKEN`, dan sliding-window rate limit.
   - Setiap kali menambah API Route Handler dinamis baru dengan `RouteContext<"/api/...">`, jalankan `npx next typegen` sebelum `npx tsc --noEmit`.
2. **Keamanan Data Lokal & Secret**
   - Folder `/data/` (`ai-planner.db`, `-wal`, `-shm`, `.master.key`) dan `.env*` di-ignore oleh `.gitignore`. Jangan pernah meng-commit database lokal, master key, atau API key user ke Git.
   - API key provider yang disimpan di SQLite (`settings.api_key`) dienkripsi otomatis memakai AES-256-GCM (`src/lib/crypto.ts`) dengan kunci dari `APP_ENCRYPTION_KEY` atau `data/.master.key`.
3. **Konvensi UI & Copy**
   - Seluruh UI berbahasa Indonesia natural untuk developer.
   - Jangan memakai karakter em dash (`—`) di user-facing copy, dokumentasi, maupun output prompt LLM.
   - Mendukung mode tema **Terang** dan **Gelap** (`[data-theme="light"]` / `[data-theme="dark"]` di `src/app/globals.css`).

---

## 2. Peta Struktur Folder & File

### Halaman (`src/app/`)
| Route | File | Fungsi |
| :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Beranda composer ide (`Plan`: Q&A dulu / Langsung PRD, `Desain`: HP / Desktop + preset gaya) & daftar proyek tersimpan. |
| `/projects/[id]` | `src/app/projects/[id]/page.tsx` | Workspace utama proyek dengan 4 tab (`Perencanaan & PRD`, `App Flow`, `Desain`, `Task Benchmark`), indikator warning/banner sinkronisasi saat PRD naik versi, simpan blueprint kustom (`Simpan Template` menangkap PRD + Task + Flow + Design Spec), & auto Stage 2 task enrichment. |
| `/templates` | `src/app/templates/page.tsx` | **Blueprints & Template Saya**: filter kategori (`Semua`, `Stack Blueprint`, `Aplikasi`, `Template Saya`), pencarian, impor blueprint JSON (`.blueprint.json`), clone ke Planner, & hapus template custom. |
| `/templates/[slug]` | `src/app/templates/[slug]/page.tsx` | Detail blueprint dengan unduh `.blueprint.json`, 3 tab standar (`Ringkasan & Struktur`, `Prompt Install`, `PRD & Task`), plus tab ke-4 `Flow & Design Spec` (render SVG Mermaid, Peta Rute, & `DESIGN.md`) bila snapshot tersedia. |
| `/models` | `src/app/models/page.tsx` | Panduan pemilihan tier model Antigravity (`fast`, `balanced`, `reasoning`, `frontend`). |
| `/settings` | `src/app/settings/page.tsx` | Konfigurasi mode eksekusi (`auto`, `simulation`, `live`), BYOK provider, model, base URL, agent default, tes koneksi, tema, serta kartu **Integrasi MCP (`ai-planner-mcp`)** untuk menyalin konfigurasi `mcp_config.json`. |

### Komponen UI (`src/components/`)
- `AppShell.tsx`: Sidebar navigasi responsif (desktop collapsible + mobile drawer), menu `Blueprints` / `Model` / `Settings`, pencarian riwayat proyek, hapus proyek, switch tema, & badge status provider aktif.
- `ClarifyingCard.tsx`: Kartu interaktif 3 pertanyaan klarifikasi + catatan opsional + tombol lewati ke PRD.
- `PrdDocumentPane.tsx`: Viewer PRD 7 bagian (Markdown + GFM table overflow-safe), switcher versi PRD, edit manual (timpa versi atau simpan versi baru), copy PRD, & menu unduh (`.md` / Smart `.zip`).
- `MermaidDiagram.tsx`: Renderer Mermaid client-only (`mermaid` dengan `securityLevel: "strict"`, `theme: "base"` + `themeVariables` eksplisit untuk mode Gelap & Terang, zoom `75%/100%/125%`, toggle kode sumber, & copy diagram).
- `FlowDiagramPane.tsx`: Tab **App Flow** (User Flow `flowchart TD`, Database ERD `erDiagram`, tabel Peta Rute & Halaman, banner sinkronisasi PRD, unduh/salin `FLOW.md`, & regenerasi dengan instruksi tambahan).
- `DesignCanvasPane.tsx`: Tab **Desain** dengan 2 sub-mode: **UX Brief & `DESIGN.md`** (menyusun UX & UI Brief dengan delegasi visual penuh ke skill desain coding agent + **Impor / Paste `DESIGN.md` Final**) dan **Quick Wireframe & Preview HTML** (multi-layar & multi-versi, form tambah/revisi layar, **Impor HTML Eksternal**, toolbar HP/Desktop/Zoom/HTML code view, auto-fit mobile scale via `ResizeObserver`, unduh `.html`, salin UI-to-Code prompt, dan `<iframe sandbox="allow-scripts allow-forms">` dengan CSP `<meta>`, navigation guard, & in-memory storage polyfill).
- `TaskBenchmarkPane.tsx`: Daftar task per fase & papan Kanban, filter status/kompleksitas, Langkah 0 Onboarding drawer, status Stage 2 enrichment, tombol `Pertajam Prompt` per task, & progress bar.
- `ProgressBanner.tsx`: Indikator progres live dari SSE (`step / total`, label, pulse dot, progress bar).
- `ContextBundleBar.tsx`: Bar progres & 1-klik **Siapkan Semua Paket (Flow + UX Brief + Tasks)** (menjalankan `App Flow` + `UX Brief` secara paralel lalu `Task Benchmark` dengan merge state terpisah), dan saat lengkap langsung memunculkan tombol **Buat Repo GitHub & Folder Lokal** + **Unduh ZIP**.
- `ProjectGitPanel.tsx`: Panel inline **GitHub Kickoff (1 Klik)** di halaman proyek untuk memilih pola branching agent, nama repo & folder lokal, menjalankan 1-klik bootstrap (repo GitHub + folder lokal + dokumen konteks + `.gitignore` + push `main` & `dev`), lalu menampilkan **Kartu Siap Ngoding** (link repo, salin path folder lokal, & salin Prompt Onboarding).
- `CopyButton.tsx` & `Icons.tsx`: Tombol salin clipboard dengan feedback state dan ikon SVG inline.

### Engine LLM, Export, Keamanan & Blueprint (`src/lib/`)
- `llm.ts` & `antigravity-cli.ts`: Client REST **Gemini** (`generateContent` & `:streamGenerateContent?alt=sse`, header `x-goog-api-key`, `AbortSignal`, `thinkingConfig` otomatis dengan fallback 400 bila model tidak mendukung, retry transient `503`/`429`, fast-fail `429` kuota harian dengan pesan Indonesia), adapter lokal **Antigravity CLI (`agy`)** (khusus personal use, protokol `agy 1.6.x` `--disable-slash-commands --input-format stream-json --output-format stream-json` dalam sandbox folder kosong `os.tmpdir()/ai-planner-agy-sandbox`, mode `auto` cepat Gemini Helium/Neon Low + mode `auto-claude` kuota Claude terpisah + slug native `gemini-pro-orchestrator-neon`, validasi slug model, serta guard `ALLOW_LOCAL_ANTIGRAVITY_CLI=false`), & **OpenAI-compatible** (`openrouter`, `groq`, `openai`, `ollama`, `custom`), lengkap dengan validasi anti-SSRF serta `extractJsonFromText`.
- `providers.ts`: Preset provider (`PROVIDER_PRESETS`), masking key, & env fallback (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`).
- `prompts.ts`: Seluruh system/user prompts berbahasa Indonesia (Klarifikasi, PRD Part A & Part B, Partial Patch Revisi PRD, App Flow & ERD, Design Spec `DESIGN.md`, Task Plan Stage 1, Task Enrich Stage 2, dan Desain `<<<META>>>` + `<<<HTML>>>`).
- `prd-engine.ts` & `prd-normalizer.ts`: **Parallel Split PRD** (`generateParallelPrd`), **Partial Patch Revisi** (`revisePrdWithPatch` + `mergePrdSectionPatch`), normalisasi 7 section kanonik PRD, `saveNewPrdVersion`, dan `replaceProjectTasks`.
- `flow-engine.ts` & `design-spec-engine.ts`: Generator konteks arsitektur & visual (`FLOW.md` dengan `userFlowMermaid`, `erdMermaid`, `routeMapMarkdown` serta `DESIGN.md` + `externalPrompt`).
- `design-engine.ts` & `design-store.ts`: Parser `<<<META>>>` + `<<<HTML>>>` (`parseDesignOutput` dengan `normalizeGeneratedHtml` & fallback legacy), retry jika terpotong, `normalizeHtmlDocument`, `createDesignScreenWithVersion`, & `appendDesignVersion`.
- `task-engine.ts`: **Two-Stage Task Benchmark**: Stage 1 menghasilkan struktur task & baseline prompt instan (`promptEnriched: false`), Stage 2 (`enrichProjectTasksStage2`) memperkaya prompt Antigravity dalam maksimal **2 batch paralel**, plus `enrichSingleTaskPrompt`.
- `sse-server.ts` & `sse-client.ts`: Protocol helper `createSseOrJsonResponse` (mendukung REST JSON biasa sekaligus `text/event-stream`) dan `postWithProgress`.
- `export-builder.ts` & `prompt-export.ts`: Generator `AGENTS.md`, `FLOW.md`, `DESIGN.md`, `PRD.md`, `TASKS.md`, `ANTIGRAVITY_START_PROMPT.md`, prompt UI-to-Code, Langkah 0 Onboarding, dan Smart Archive ZIP (termasuk sanitasi nama file entry ZIP).
- `templates-catalog.ts` & `template-service.ts`: 5 blueprint bawaan + CRUD `custom_templates` + snapshot/restore `flow` & `designSpec` + ekspor `.blueprint.json` (`buildBlueprintExportPayload`) + impor validasi ketat (`importCustomBlueprint`) + `resolveUniqueCustomSlug`.
- `crypto.ts` & `security.ts`: Enkripsi AES-256-GCM API key, `verifySameOrigin`, `checkRateLimit`, `validateProviderBaseUrl` (anti-SSRF), `isValidProjectStatus`, & `assertMaxLength`.
- `git-github.ts`: Helper Git lokal (`execFileSync` aman tanpa shell interpolation untuk `syncProjectDocsToWorkspace` dan `bootstrapProjectGitRepo`) + client REST GitHub API (`testGithubToken`, `createGithubRepo`) untuk 1-klik kickoff (buat repo, tulis dokumen konteks + `.gitignore` termasuk `next-env.d.ts` & `*.tsbuildinfo`, `git init`, commit, dan push `main` & `dev`).
- `simulation.ts`, `model-recommendations.ts`, `project-loader.ts`, `serializers.ts`: Simulasi offline Mode Template (termasuk fallback Flow & Design Spec), pemetaan tier model, loader bundle lengkap proyek (`loadProjectBundle`), dan serializer tipe.

### Local MCP Server (`mcp/`)
- `mcp/server.mjs` (dijalankan via `npm run mcp` atau didaftarkan di `mcp_config.json` Antigravity):
  - Berkomunikasi via stdio (`@modelcontextprotocol/sdk` + `zod`) langsung ke SQLite `./data/ai-planner.db` dalam mode WAL + `busy_timeout = 5000` (sinkron real-time dengan web app Next.js tanpa pernah membaca `settings.api_key`).
  - Menyediakan 7 MCP tools: `list_projects`, `get_project_context`, `get_next_task`, `update_task_status`, `get_design_screen`, `export_workspace_files`, dan `save_design_spec` (two-way sync `DESIGN.md` final buatan coding agent ke tabel `design_specs`).
  - Dilengkapi guard path untuk menolak penulisan keluar target workspace maupun ke folder `.git` dan `data/` milik AI-Planner.

### Database SQLite & Drizzle (`src/db/`)
Tabel didefinisikan di `src/db/schema.ts` dan dibuat/dimigrasi otomatis oleh `ensureSchema()` di `src/db/index.ts` (`WAL` mode + `foreign_keys = ON` + `busy_timeout = 5000`):
1. `settings` (konfigurasi provider, model, API key terenkripsi, tema, `preferred_agent`, `execution_mode`)
2. `projects` (id, `user_id`, title, idea, status, `tech_stack_summary`, `recommended_target`)
3. `messages` (riwayat brainstorming, `clarifying_questions`, `clarifying_answers`, `prd_update`)
4. `prd_versions` (versi PRD berurut, markdown, `sections_json`)
5. `tasks` (fase, kode, kompleksitas, `recommended_tier`, `recommended_models_json` termasuk flag `promptEnriched`, `antigravity_prompt`, `acceptance_criteria_json`, status, notes)
6. `design_screens` & `design_versions` (layar desain & riwayat versi HTML per layar)
7. `custom_templates` (id, `user_id`, slug, title, summary, `stack_json`, `recommended_target`, `folder_tree`, `install_prompt`, `prd_sections_json`, `tasks_json`, `flow_json`, `design_spec_json`, `source_project_id`)
8. `project_flows` (snapshot versi `App Flow` + Mermaid `user_flow_mermaid`, `erd_mermaid`, `route_map_markdown`, & `markdown` yang tertaut ke `prd_version_number`)
9. `design_specs` (snapshot versi `DESIGN.md` + `style_preset` + `external_prompt` yang tertaut ke `prd_version_number`)

### API Endpoints (`src/app/api/`)
- **Projects:** `GET/POST /api/projects`, `GET/PATCH/DELETE /api/projects/[id]`
- **Planning & Chat:** `POST /api/projects/[id]/clarify` (SSE/JSON), `POST /api/projects/[id]/chat` (SSE/JSON), `PATCH /api/projects/[id]/prd`
- **App Flow & Design Spec:** `POST /api/projects/[id]/flows/generate` (SSE/JSON), `POST /api/projects/[id]/design-specs/generate` (SSE/JSON), `POST /api/projects/[id]/design-specs/import`
- **Tasks:** `POST /api/projects/[id]/tasks/generate` (Stage 1, SSE/JSON), `POST /api/projects/[id]/tasks/enrich` (Stage 2 paralel, SSE/JSON), `PATCH/DELETE /api/tasks/[taskId]`, `POST /api/tasks/[taskId]/prompt` (single task `Pertajam Prompt`)
- **Designs:** `POST /api/projects/[id]/designs/generate` (SSE/JSON), `POST /api/projects/[id]/designs/import`, `POST /api/designs/[screenId]/revise` (SSE/JSON), `DELETE /api/designs/[screenId]`
- **Export:** `GET /api/projects/[id]/export?format=zip|prd|tasks|agent-prompt|design-html|flow|design-spec|agents-md`
- **Blueprints / Templates:** `GET /api/templates`, `POST /api/templates/import`, `GET/DELETE /api/templates/[slug]`, `GET /api/templates/[slug]/export`, `POST /api/templates/[slug]/use`, `POST /api/projects/[id]/save-template`
- **Settings:** `GET/PUT /api/settings` (mengembalikan `agyCliInfo` & `mcpInfo: { serverPath, dbPath }`), `POST /api/settings/test`, `POST /api/settings/github-test`
- **GitHub Kickoff (Fase 5):** `POST /api/projects/[id]/github/bootstrap`

---

## 3. Catatan Status Rilis (`v2.2`)

- Branch **`main`** sudah memuat seluruh implementasi lengkap **Fase 1-3 + Engine Upgrade + Security Hardening + Fase 4A (Context Layer: App Flow & `DESIGN.md`) + Fase 4B (`ai-planner-mcp`) + Fase 4C (Blueprints & `.blueprint.json` Export/Import) + Fase 4D (Agent-Driven UX Brief & Two-Way `DESIGN.md`) + Fase 5 (GitHub Kickoff 1 Klik & Kartu Siap Ngoding) + Fase 6 (Antigravity CLI `agy` dengan `auto` Gemini Helium/Neon Low, `auto-claude`, & Orchestrator) + Fase 7 (1-Klik Siapkan Semua Paket Konteks ke GitHub Kickoff, fix glitch Mermaid, & aturan auto-push `dev`/`feat/*`)**.
- Tidak ada script migrasi terpisah yang wajib dijalankan manual: `getDb()` memanggil `ensureSchema()` otomatis pada akses pertama dan membuat/memigrasi `./data/ai-planner.db`.
- Untuk menguji fitur UI tanpa menghabiskan kuota API key, aktifkan **Mode Template** di halaman `/settings`.

## 4. Backlog Opsional Berikutnya

- [ ] Dogfooding nyata alur **AI-Planner -> `ai-planner-mcp` -> Antigravity** pada proyek aplikasi baru dari nol untuk menjaring polish UX tambahan.
- [ ] Kesiapan **Multi-User SaaS / Deployment Publik** (jika kelak di-host online): halaman Auth/Login, migrasi SQLite ke Postgres/Turso, serta scoping query per `user_id` (kolom `user_id` sudah tersedia di `projects` dan `custom_templates`).
- [ ] Penambahan suite automated unit & E2E test di pipeline CI (parser engine `design-engine.ts`, `prd-engine.ts`, `flow-engine.ts`, `task-engine.ts`, & `template-service.ts`).
