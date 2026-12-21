<div align="center">

# 🎓 ZeroForm AI

### Academic & Campus Operations Workspace

**Generate, validate, edit, version, preview, print and export operational plans, powered by deterministic solvers and human-confirmed AI.**

[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-Vercel-black?style=for-the-badge)](https://frontend-lemon-kappa-36.vercel.app)
![Next.js](https://img.shields.io/badge/Next.js-15.3-000000?style=for-the-badge&logo=nextdotjs)
![React](https://img.shields.io/badge/React-19.1-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8_strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4.1-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Node](https://img.shields.io/badge/Node-%E2%89%A524-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)

[✨ Features](#-features) • [🚀 Quick Start](#-quick-start) • [🧭 Explore the App](#-explore-the-app) • [🔌 API](#-api-reference) • [🏗️ Architecture](#️-architecture) • [🗺️ Roadmap](#️-roadmap--status)

</div>

---

## 👋 What is ZeroForm AI?

Running a campus means juggling rooms, faculty, students and exams, and one overlap can ruin a whole week. **ZeroForm AI** takes that pain away.

You bring your data (sample, CSV, or manual entry). ZeroForm's **deterministic, constraint-aware solvers** build a valid plan. You can then tweak it by hand, lock what matters, undo mistakes, and export it. 🧠 AI is **optional**, and it **never** changes your rules without your explicit confirmation.

> 💡 **Same input → same output.** Solvers are pure, repeatable and bounded, so no surprises.

---

## ✨ Features

### 🧩 Four Core Workflows

| | Workflow | What it does | Route |
| --- | --- | --- | --- |
| 📚 | **CBCS Course Planner** | Schedules courses into rooms and weekly slots with **no room, faculty or student overlaps**. Supports locked placements and manual slot/room edits. | `/workspace/course-planner` |
| 🪑 | **Exam Seating Arrangement** | Assigns candidates across room grids with **cohort separation** and **seat-gap rules**. Block/unblock seats, lock allocations, surface unseated candidates. | `/workspace/exam-seating` |
| 👥 | **Student Arrangement** | Forms **balanced, skill-diverse team pods**. Move students between pods, lock teams, check size bounds. | `/workspace/student-arrangement` |
| 🧑‍🏫 | **Teacher Class Schedule** | Builds faculty timetables respecting **availability windows** and **workload limits**. Filter by faculty, see conflict/availability badges, edit manually. | `/workspace/teacher-schedule` |

### 🛠️ Shared Workbench Superpowers

- 🗓️ **Unified Result Canvas**: a `Weekly Grid` (Day × Time matrix) plus a `List & Edit` table.
- ↩️ **Undo / Redo**: a bounded multi-step stack (depth 50).
- 🕘 **Change History**: newest-first *Session Activity* plus persisted *Saved Version History* (`v1…vN`) with one-click **Restore**.
- 🔒 **Locking**: protect manual edits so the solver never overwrites them.
- ✅ **Live validation**: hard and soft rule violations surface immediately.
- 📤 **Export & Print Preview**: `CSV`, `ICS Calendar` and printable `HTML` sheets with a SHA-256 checksum, version tag, row count and an unsaved-edits warning.
- 🖨️ **Print-ready**: a dedicated `@media print` stylesheet.

### 🤖 Safe, Human-in-the-Loop AI

- 🟢 **Default (`AI_PROVIDER=none`)**: deterministic fallbacks, **zero API keys needed**.
- 🔵 **Optional (`AI_PROVIDER=gemini`)**: plain-English rules become *pending* proposals, validated by strict Zod schemas with prompt-safety sanitization. **Nothing activates until you confirm it** ✋.
- 🔑 API keys stay **server-side only**.

### 🔐 Built-in Safety

🚦 Rate limiting • 🛡️ Security headers • 🧱 Strict Zod validation on every endpoint • 🚫 Fail-closed behavior when demo mode is off • 🔏 RLS-ready SQL policies

---

## 🚀 Quick Start

### 📋 Prerequisites

- **Node.js** `>= 24.0.0` (pinned to `24.13.0` in `.nvmrc`) 🟩
- **npm** `11.6.2`

### ⚡ Run it locally

```bash
# 1️⃣ Clone the repo
git clone <your-repo-url>
cd Zeroform-AI/frontend

# 2️⃣ Use the pinned Node version (optional, with nvm)
nvm use

# 3️⃣ Install dependencies from the lockfile
npm ci

# 4️⃣ Start the dev server
npm run dev
```

🎉 Open **http://localhost:3000** and you're in!

### 🧪 Handy Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | 🔥 Start the dev server on port 3000 |
| `npm run check` | ✅ Run `format:check` + `lint` + `typecheck` + `test` + `build` |
| `npm run build` | 📦 Create a production build |
| `npm run start -- -p 3005` | 🌐 Preview the production build on port 3005 |

### ⚙️ Environment Variables

Create a `frontend/.env.local` file:

```env
# 🎮 Local demo mode: synthetic data only, no database needed
NEXT_PUBLIC_DEMO_MODE=true

# 🤖 AI provider: "none" (default) or "gemini"
AI_PROVIDER=none

# 🔑 Only needed if AI_PROVIDER=gemini (server-side only, never exposed)
# GEMINI_API_KEY=your_key_here
```

> ⚠️ With `NEXT_PUBLIC_DEMO_MODE=false`, API routes **fail closed** until production auth and persistence are configured.

---

## 🧭 Explore the App

| Route | What you'll find |
| --- | --- |
| 🏠 `/` | Landing page that introduces the platform |
| 📊 `/workspace` | Dashboard with saved and sample workspaces, lifecycle badges, workflow filters |
| ➕ `/workspace/new` | 3-mode creation wizard: **Sample Dataset**, **CSV Import**, **Manual Entry** |
| 📥 `/workspace/imports` | CSV templates, header auto-mapping, duplicate/error preview |
| ✍️ `/workspace/manual` | Structured manual entry with inline validation |
| 📚 `/workspace/course-planner` | CBCS Course Planner workbench |
| 🪑 `/workspace/exam-seating` | Exam Seating workbench |
| 👥 `/workspace/student-arrangement` | Student Arrangement workbench |
| 🧑‍🏫 `/workspace/teacher-schedule` | Teacher Schedule workbench |

### 🎬 A 60-second tour

1. 🏁 Go to **`/workspace/new`** and pick **Sample Dataset**.
2. 🎯 Choose a workflow, for example **Course Planner**.
3. ⚙️ Hit **Generate** and watch the solver build a conflict-free plan.
4. ✋ Drag, edit or **lock** a placement, then see validation update live.
5. ↩️ Made a mess? **Undo**, or **Restore** a previous version.
6. 📤 Open **Export Preview** and download your `CSV`, `ICS` or print sheet.

---

## 🔌 API Reference

All endpoints live under `/api/v1/*` and return a standard envelope:

```json
{ "data": {}, "error": null, "meta": {} }
```

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/health` | 💚 Health check (persistence, AI mode, privacy metadata; no secrets) |
| `GET` `POST` | `/api/v1/workspaces` | 📂 List or create workspaces |
| `GET` `PATCH` `DELETE` | `/api/v1/workspaces/[workspaceId]` | 📝 Get, save draft (optimistic concurrency via `expectedVersion`), or delete |
| `POST` | `/api/v1/workspaces/[workspaceId]/imports` | 📥 Upload and validate CSV/JSON datasets |
| `GET` `POST` | `/api/v1/workspaces/[workspaceId]/extractions` | 🔍 List or run bounded document extraction (PDF/PNG) |
| `GET` `PATCH` | `/api/v1/workspaces/[workspaceId]/extractions/[recordId]` | 🧾 Inspect or review extraction records |
| `GET` `POST` | `/api/v1/workspaces/[workspaceId]/provenance` | 🧬 Review import provenance and correction history |
| `POST` | `/api/v1/workspaces/[workspaceId]/constraints/interpret` | 💬 Turn plain-English rules into **pending** proposals |
| `POST` | `/api/v1/workspaces/[workspaceId]/constraints/confirm` | ✅ Confirm or reject proposed rules |
| `POST` | `/api/v1/workspaces/[workspaceId]/validate` | 🔎 Deterministic cross-workflow validation |
| `POST` | `/api/v1/workspaces/[workspaceId]/generate` | ⚙️ Bounded schedule / seating / pod generation |
| `GET` `POST` | `/api/v1/workspaces/[workspaceId]/exports` | 📤 Generate `csv`, `ics` or `print` artifacts |

---

## 🏗️ Architecture

ZeroForm AI is a **Next.js modular monolith**: the UI and the backend API and solvers live together inside `frontend/`. There are no microservices, Redis, BullMQ or ORM, so it stays simple 🧘.

```
Zeroform-AI/
├── 🖥️  frontend/     # The entire runnable app (UI, API routes, solvers, adapters, schemas, tests)
│   └── src/
│       ├── app/api/v1/        # 🔌 Route handlers
│       └── server/
│           ├── solver/        # 🧠 Pure deterministic solvers
│           └── adapters/      # 🔁 AI + persistence adapters
├── 🗄️  database/     # SQL migrations (0001 schema • 0002 indexes • 0003 RLS policies)
├── ⚙️  backend/      # Placeholder, reserved for future standalone workers
├── 📚 docs/          # 91-checkpoint roadmap, ADRs, runbooks, QA reports
└── 🤖 .github/       # CI workflow
```

### 🔧 Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15.3.2 (App Router + Route Handlers) |
| UI | React 19.1 • Tailwind CSS 4.1 |
| Language | TypeScript 5.8 (strict) |
| Validation | Zod 4.6 + shared domain types |
| Testing | Native Node test runner • ESLint • Prettier • `tsc --noEmit` |
| Hosting | Vercel |

### 🧠 Adapters

- **Persistence**
  - `persistence.local.ts` ✅ working local demo adapter (in-memory or JSON snapshot, synthetic data only)
  - `persistence.supabase.ts` 🚧 boundary/stub that validates config; live SQL bindings are pending
- **AI**
  - `ai.*.ts` 🤖 pluggable provider (`none` or `gemini`) with prompt-safety and mandatory human confirmation

---

## 🗺️ Roadmap & Status

The project follows a **91-checkpoint roadmap** (`CP-00` → `CP-90`).

### ✅ Done

- 🏗️ **Foundation & UI Shell** (`CP-00`–`CP-20`)
- 🧬 **Types, Schemas, Migrations & Local Persistence** (`CP-21`–`CP-30`)
- 🔌 **APIs, Imports, AI Safety & Fallbacks** (`CP-31`–`CP-50`)
- 🧠 **Deterministic Engine for all 4 workflows** (`CP-51`–`CP-64`)
- 🎨 **Workbenches, Undo/Redo, History, Export & Print** (`CP-65`–`CP-71`)
- 🛡️ **Security, QA, CI, Docs & Release Gate** (`CP-72`–`CP-90`)

### 🚧 Still To Do (for real multi-user production)

- [ ] 🗄️ Wire the **live Supabase/PostgreSQL adapter** to migrations `0001`–`0003`
- [ ] 🔑 Add **managed auth**: sign-in/sign-up UI and a live session provider
- [ ] ⚙️ Set **Vercel environment variables** for production
- [ ] 🌐 Manual Safari/Firefox spot-checks (automated QA ran on Chromium)
- [ ] 💾 Persist *Session Activity* across reloads (*Saved Version History* already persists)

### 🐛 Known Notes

- 🪟 `tests/backend-integration.test.ts` can hit an intermittent Windows `EPERM` temp-file rename flake (passes on Linux CI).

---

## 📖 Documentation

| Doc | What's inside |
| --- | --- |
| 📘 `docs/06-execution/CP-89_USER_DOCUMENTATION_AND_HANDOVER.md` | User docs and handover guide |
| 🚢 `docs/05-operations/DEPLOYMENT_RUNBOOK.md` | Deployment runbook |
| 🎬 `docs/06-execution/CP-88_DEMO_SCRIPT_AND_ASSETS.md` | Demo script and assets |
| ✔️ `docs/04-quality/CP-87_RELEASE_CANDIDATE_CHECKLIST.md` | Release checklist |
| 📱 `docs/04-quality/CP-84_RESPONSIVE_QA_REPORT.md` | Responsive QA report |

---

## 🤝 Contributing

1. 🍴 Fork the repo and create a branch: `git checkout -b feat/my-feature`
2. 💻 Make your changes
3. ✅ Run `npm run check` from `frontend/` and make sure everything passes
4. 📬 Open a Pull Request

---

## 🔒 Privacy Note

Local Demo Mode uses **synthetic data only**. Do not load real student or staff data until production auth and persistence are in place. 🙏

---

<div align="center">

**Built with ❤️ for smoother campuses.**

⭐ If you find ZeroForm AI useful, give it a star!

</div>
