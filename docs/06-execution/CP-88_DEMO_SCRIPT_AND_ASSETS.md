# CP-88 — Demo Script & Presentation Assets

**Date:** 2026-12-20  
**Branch:** `feat/frontend-p02-p07`  
**Target Duration:** 4 minutes 30 seconds (with 30s buffer)  
**Mode:** Local Demo Mode (no external API keys, database, or internet required)

---

## 1. Pre-Demo Setup & Offline Fallback

### Local Start Commands
```powershell
cd frontend
npm ci
npm run build
npm run start -- -p 3005
```
Open `http://localhost:3005` in Chromium at `1280x800` (or fullscreen desktop).

### Offline / AI-Unavailable Fallback
- ZeroForm AI runs completely offline in **Local Demo Mode** using deterministic in-memory persistence and deterministic scheduling solvers.
- If Gemini/AI provider credentials are unset or network egress is unavailable:
  - Constraint rule interpretation uses the safe fallback/clarification path (no secrets required, no unhandled errors).
  - All 4 workflows still generate, validate, edit, undo/redo, preview, print, and export cleanly using synthetic seed datasets.

---

## 2. Timed Demo Script (4–5 Minutes)

### 0:00 – 0:45 | Introduction & Platform Shell (`/`, `/workspace`)
- Open `/` and briefly introduce ZeroForm AI as a unified academic & campus operations workspace covering four workflows:
  1. **CBCS Course Planner** (`/workspace/course-planner`)
  2. **Exam Seating Arrangement** (`/workspace/exam-seating`)
  3. **Student Arrangement** (`/workspace/student-arrangement`)
  4. **Teacher Class Schedule** (`/workspace/teacher-schedule`)
- Click **Open Workspace** to show `/workspace` (Dashboard with lifecycle badges, workflow filters, and sample/saved status) and `/workspace/new` (3 input modes: Sample Dataset, CSV Import, Manual Entry).

### 0:45 – 1:15 | Data Intake (`/workspace/imports`, `/workspace/manual`)
- Open `/workspace/imports`: show downloadable workflow CSV templates, automatic header mapping, duplicate/error preview **before** committing an import.
- Briefly open `/workspace/manual`: show structured manual entity entry with inline validation derived from shared Zod schemas.

### 1:15 – 2:30 | Workflow 1: CBCS Course Planner (`/workspace/course-planner`)
- Load the synthetic sample dataset and click **Generate Timetable**.
- Show the **Unified Result Canvas** (`Weekly Grid` chronological Day × TimeWindow view and `List & Edit` table).
- Make 2 manual edits in `List & Edit` (e.g., lock `CS101`, change `CS201` time slot).
- Scroll to **Undo, Redo & Change History**:
  - Click **Undo** (count drops from `2` to `1`, table reverts) and **Redo** (count returns to `2`).
  - Point out **Session Activity** (newest-first) vs. **Saved Version History** (`v1`..`vN` with snapshot **Restore**).
- Click **Export Preview**:
  - Show workspace version (`vN`), export UTC date, checksum prefix, all 15 workflow-specific CSV columns, parsed table preview, `ICS Calendar` tab, and `Print Sheet HTML` tab.

### 2:30 – 3:10 | Workflow 2: Exam Seating (`/workspace/exam-seating`)
- Switch via the **Switch Workflow** footer to `/workspace/exam-seating`.
- Generate seating plan and toggle a seat between `Open` and `Blocked`, highlighting the room utilization grid, candidate cohort separation, and unseated warnings (if capacity is reduced).

### 3:10 – 3:45 | Workflow 3: Student Arrangement (`/workspace/student-arrangement`)
- Open `/workspace/student-arrangement`, generate team pods, and demonstrate moving a student between teams and locking a team pod with real-time size-bounds feedback.

### 3:45 – 4:20 | Workflow 4: Teacher Class Schedule (`/workspace/teacher-schedule`)
- Open `/workspace/teacher-schedule`, generate the faculty timetable, filter by faculty member, and show conflict/availability badges alongside the shared weekly grid.

### 4:20 – 4:45 | Responsive QA & Honest Closing
- Note that all 9 routes were audited at Mobile (`390x844`), Tablet (`768x1024`), and Desktop (`1280x800`) with zero horizontal overflow (`docs/04-quality/CP-84_RESPONSIVE_QA_REPORT.md`).
- State current limitations clearly (below).

---

## 3. Synthetic Dataset Summary (Built-In Seeds)
All demo data is synthetic and built into the repository (no real student, faculty, or institutional PII):
- **CBCS Course Planner:** Sample courses (`CS101`, `CS201`, `CS205`, `HS104`, `MA102`), lecture rooms (`LH-101`, etc.), and weekly time slots.
- **Exam Seating:** Sample exam rooms with row/column seat grids and synthetic candidate numbers/cohorts.
- **Student Arrangement:** Synthetic students with department codes and verified skill tags grouped into balanced pods.
- **Teacher Class Schedule:** Synthetic faculty members, availability windows, rooms, and teaching requirements.

---

## 4. Honest Feature & Limitation Statements
- **What works today:** End-to-end local UI and deterministic API workflows for all 4 planning modules, CSV import template & column mapping preview, manual data entry, multi-step undo/redo, version snapshot restore, print stylesheet (`@media print`), and CSV/ICS/Print HTML export preview.
- **What we do NOT claim:**
  - We do **not** claim guaranteed global mathematical optimality for large institutional datasets; the solver uses deterministic constraint-aware heuristics.
  - We do **not** claim arbitrary natural-language AI rule parsing accuracy without human confirmation; all interpreted rules require explicit **Confirm / Reject** review.
  - In-memory **Session Activity** clears on a full browser reload (persisted **Saved Version History** remains on the server).
  - Automated browser QA ran in Chromium only; Safari/WebKit and Firefox spot-checks remain for release review (`CP-87`).
  - Export preview reflects the last saved workspace version (`vN`); unsaved canvas edits show an explicit warning banner until saved.

---

## 5. Presentation Visual Assets (Host-Verified Browser Captures)
Existing screenshots captured during local production-server verification (`http://localhost:3005`):
- **CBCS Undo/Redo & Change History (Mobile):** `CP-70` verification capture (`390x844`)
- **CBCS Export & Print Preview Modal (Mobile):** `CP-71` verification capture (`390x844`)
- **Responsive QA Dashboard (Desktop):** `CP-84` verification capture (`1280x800`)
- **QA Matrix Report:** `docs/04-quality/CP-84_RESPONSIVE_QA_REPORT.md`
