# Technology Stack and Decision Records

## Recommended stack
| Layer | Recommendation | Why |
|---|---|---|
| Web app | Next.js App Router + React + TypeScript | Public SEO pages and authenticated workspace in one web application; server rendering and metadata support |
| Styling | Tailwind CSS + accessible component primitives | Consistent responsive design and fast iteration |
| Drag/canvas | dnd-kit (or maintained equivalent after compatibility review) | Keyboard-accessible drag interactions and sortable primitives |
| Client state | Zustand for transient canvas state; TanStack Query for server state | Separate local interactions from API cache |
| Forms/validation | React Hook Form + Zod | Accessible settings/forms and shared validation schemas |
| API | NestJS modular monolith with Node adapter (or Fastify adapter if ecosystem compatibility requires it) | Clear module boundaries, DI, guards, validation and maintainable API |
| API contract | REST + OpenAPI | Straightforward web integration and generated client types |
| Database | PostgreSQL | Relational constraints, transactions, joins and consistency suit academic scheduling/allocation |
| ORM | Prisma ORM (pin a stable major; Prisma 7 guide verified during preparation) | Typed data access and migration workflow |
| Cache/queue | Redis + BullMQ only when asynchronous job volume requires it | Extraction, exports and solver jobs can run outside request lifecycle |
| AI | Gemini API for multimodal extraction and structured constraint proposals | Matches original idea's document/image understanding; schema-constrained output |
| File storage | S3-compatible object storage | Private durable upload storage; signed URLs |
| Speech | Browser Web Speech API where supported; typed input fallback; optional server speech provider later | Avoids making microphone support a blocker |
| PDF | Server-side PDF generation library selected and tested for layout needs | Consistent exports |
| Calendar | RFC 5545-compatible ICS generator | Calendar interoperability |
| Testing | Vitest/Jest, React Testing Library, Playwright, Supertest | Unit, component, API and end-to-end coverage |
| Observability | OpenTelemetry-compatible traces, structured logs, error tracker | Production diagnostics |
| CI/CD | GitHub Actions | Repeatable checks and gated releases |
| Hosting | Managed Next.js hosting + managed container/API hosting + managed PostgreSQL | Low operational overhead for early production |

## Architecture decisions
### ADR-001 — PostgreSQL over MongoDB
The core data is relational: institutions, terms, users, courses, rooms, faculty, candidates, seats, time slots, constraints, plan versions and assignments. Transactions and uniqueness constraints are important to prevent double-booking and duplicate allocations. PostgreSQL is the default. JSONB may store versioned flexible extraction payloads, but core relationships remain normalized.

### ADR-002 — Modular monolith over microservices
Start with a separately deployable web app and one modular API. Keep domain modules isolated in code. Split services only when measured load, team ownership or deployment requirements justify it.

### ADR-003 — AI proposes; solver decides
AI outputs are never directly persisted as final allocations. Validate against schemas, domain rules and solver output. Preserve raw model output only where necessary and with retention controls.

### ADR-004 — Public SEO site separated logically from private workspace
Public marketing/product pages are indexable. Institution data and authenticated app routes are private and must be `noindex`; never expose private workspace data through public metadata or server-rendered caches.

### ADR-005 — Queue only for work that needs it
For a tiny hackathon prototype, synchronous small CSV parsing may be adequate. Production PDF/image extraction, large imports, exports and long-running solver jobs should use durable background jobs with retries and idempotency.

## Version policy
Use supported stable releases at implementation time. Pin exact versions in lockfiles, run compatibility tests, and record upgrade dates. Do not use unbounded `latest` dependencies in production.
