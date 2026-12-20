# ZeroForm AI — Backend Boundary Note

Per [`docs/03-architecture/ARCHITECTURE_DECISION_RECORD.md`](../docs/03-architecture/ARCHITECTURE_DECISION_RECORD.md) (CP-03), the current modular-monolith MVP runs server services, API Route Handlers, deterministic solvers, and persistence/AI adapters inside `frontend/src/app/api/` and `frontend/src/server/`.

This `backend/` directory is intentionally preserved for standalone backend services or background workers only if future scale or separate deployment requires extracting them from the Next.js server layer.
