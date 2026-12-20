# CP-03 — Architecture Decision Record (ADR)

**Status:** Complete  
**Checkpoint:** CP-03 (`PHASE 00 — PROJECT AUDIT & CONTROL`)  
**Sources:** `docs/README.md`, `docs/03-architecture/TECH_STACK.md`, `docs/03-architecture/ARCHITECTURE.md`, `docs/checkpoints/CP-03_architecture-decision-record.md`

---

## 1. Selected Architecture Diagram

```mermaid
flowchart TD
  U[User: Admin / Coordinator / Exam Cell / Faculty] --> UI[Next.js App Router UI + Tailwind CSS]
  UI -->|Typed REST / JSON| API[Next.js Route Handlers]
  API -->|Zod Validation| SVC[Server-Side Service Modules]
  SVC --> SOLVER[Deterministic TypeScript Solver & Rule Engine]
  SVC --> REPO[Persistence Repository Interface]
  REPO -->|Default / Hackathon| LOCAL[Local / Demo Persistence Adapter]
  REPO -->|When Configured| SUPA[(Supabase PostgreSQL)]
  SVC --> AI[Server-Side AI Provider Adapter]
  AI -->|Optional / Configured| GEM[Gemini API]
  AI -->|Unconfigured / Outage| FALLBACK[Deterministic Rule Parser + Manual Review]
```

---

## 2. Architecture Decision Log

| ID | Decision | Rationale | Rejected / Deferred Alternatives |
|---|---|---|---|
| **ADR-01** | **Next.js App Router + React + TypeScript + Tailwind CSS** | Unified full-stack TypeScript codebase; supports public SEO routes and private workspace routes in one deployable unit. | Separate SPA + separate backend repo |
| **ADR-02** | **Next.js Route Handlers + Server Service Modules** | Matches `docs/README.md` baseline; keeps API boundaries clean without operational overhead. | NestJS, microservices (explicitly excluded per `CP-03` & `docs/README.md`) |
| **ADR-03** | **Zod + Shared TypeScript Domain Types** | Single source of truth for request/response validation, AI output validation, and UI form validation. | Unvalidated `any` payloads or separate OpenAPI codegen |
| **ADR-04** | **Deterministic TypeScript Solver & Validator** | Guarantees reproducible hard-constraint checks, conflict explanations, and property-testability. AI never marks a plan valid. | LLM-only scheduling |
| **ADR-05** | **Repository Adapter Pattern (Local/Demo first, Supabase PostgreSQL later)** | Enables offline/zero-credential local execution and fast testing while keeping a clean migration path to PostgreSQL. | Prisma ORM, Redis, BullMQ (excluded unless scale evidence requires them) |
| **ADR-06** | **Server-Side AI Adapter (Gemini when configured) + Graceful Fallback** | Keeps API keys server-side, validates all AI proposals with Zod, and requires user confirmation for high-impact constraints. | Client-side AI SDK calls or hard dependency on external AI |

> **Stack Alignment Note:** This ADR supersedes the earlier `NestJS / Prisma / Redis / BullMQ` recommendation in `TECH_STACK.md` and `ARCHITECTURE.md` for the current build, aligning strictly with `docs/README.md` and `CP-03`.

---

## 3. Dependency Boundaries

| Layer | Allowed Dependencies | Forbidden Dependencies |
|---|---|---|
| **UI (`frontend/` or `src/app/`)** | React, Tailwind, Zod schemas, shared types, client state | Direct DB access, server secrets, AI API keys |
| **API Route Handlers** | Zod, server services, repository interface | Direct raw SQL in route files, unvalidated `req.json()` |
| **Solver & Rule Engine** | Pure TypeScript, shared domain types | Network calls, DB calls, AI calls, non-deterministic randomness |
| **Persistence Adapter** | Repository interface, local JSON/memory store or Supabase client | UI components, AI SDKs |
| **AI Adapter** | Server-only env vars, Zod schemas, prompt-minimization helpers | Bypassing validation, persisting raw unconfirmed outputs as final plans |

---

## 4. Fallback Choices

- **Database unconfigured:** Use the local/demo persistence adapter with synthetic seed datasets (`CP-24`, `CP-29`).
- **Gemini API key missing or provider outage:** Fall back to deterministic rule/CSV parsing and manual review (`CP-48`).
- **Browser Web Speech API unsupported:** Fall back to typed constraint input (`CP-47`).
- **No NestJS, Redis, BullMQ, or ORM:** Synchronous/bounded server execution in Next.js Route Handlers keeps the critical path simple and verifiable.
