# CP-02 — Checkpoint Execution Protocol

**Status:** Complete  
**Checkpoint:** CP-02 (`PHASE 00 — PROJECT AUDIT & CONTROL`)  
**Sources:** `docs/README.md`, `docs/06-execution/AGENTS.md`, `docs/checkpoints/CP-02_checkpoint-execution-protocol.md`

---

## 1. One-Checkpoint-at-a-Time Execution Loop

Every checkpoint from `CP-00` through `CP-90` must follow this strict sequence:

1. **Review:** Read `docs/README.md` and the target `docs/checkpoints/CP-XX_*.md` file.
2. **Inspect:** Check existing files, `git status`, and dependencies before editing.
3. **Plan:** State the exact files to create/modify and the implementation approach.
4. **Implement:** Build **only** the approved checkpoint scope (never silently start the next checkpoint or bulk-generate unrelated features).
5. **Test Locally:** Run relevant unit, integration, typecheck, lint, and build checks; fix any regressions.
6. **Browser Preview (when UI is affected):** Start the local dev server, inspect changed flows at desktop and mobile viewports, and verify zero console/runtime errors.
7. **Report:** Provide the 7-item completion report (status, files changed, summary, commands/tests with actual outputs, browser evidence, limitations/risks, next checkpoint).
8. **Stop & Gate:** Wait for explicit user approval before starting the next checkpoint or running `git commit`, `git push`, or deployment commands.

---

## 2. Stop Conditions & Permission Gates

The agent **must stop immediately** and ask the user when any of the following occur:
- A checkpoint's acceptance criteria pass and it is ready for review.
- Requirements conflict between two authoritative docs (e.g., `TECH_STACK.md` vs `docs/README.md`).
- A required test, build, or browser check fails and cannot be resolved within the checkpoint's scope.
- An action requires explicit approval:
  - `git commit` or `git push`
  - Production/staging deployment
  - Replacing an approved framework/database/ORM
  - Sending real institutional/student data to an external AI provider

---

## 3. Required Evidence for Completion

| Checkpoint Type | Mandatory Evidence |
|---|---|
| **Documentation / Audit (`CP-00`–`CP-03`)** | Deliverable file(s) created/verified, `git status -s` showing no unapproved Git/deploy actions |
| **Setup / Backend / Engine** | Actual command outputs for `lint`, `typecheck`, `test`, and `build` |
| **UI / Workflow** | All of the above **plus** local browser preview verification at desktop & mobile widths |

---

## 4. Dry-Run Status Ledger (CP-00 & CP-01 Verification)

| Checkpoint | Name | Status | Deliverable / Evidence | Unapproved Git/Deploy? |
|---|---|---|---|---|
| **CP-00** | Repository and project audit | Complete | Read-only repo/runtime audit (`Node v24.13.0`, `npm 11.6.2`, empty `backend/` & `frontend/`, 6 untracked security docs) | None |
| **CP-01** | Requirements and scope freeze | Complete | `docs/01-product/REQUIREMENTS_AND_SCOPE_FREEZE.md` (7 roles, 4 workflows, FR-001..FR-016, NFR-01..NFR-07, MVP vs Prod) | None |
| **CP-02** | Checkpoint execution protocol | Complete | `docs/06-execution/CHECKPOINT_EXECUTION_PROTOCOL.md` | None |
