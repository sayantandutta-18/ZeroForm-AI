# Backend Engineering Specification

## Framework
NestJS with TypeScript as a modular monolith. Use the Node adapter where the supported Nest version and middleware requirements fit; otherwise use Fastify adapter after compatibility review. Keep controllers thin and business rules in services/domain packages.

## Request pipeline
1. Request ID and structured logging.
2. Security headers, CORS allowlist and body-size limits.
3. Authentication/session validation.
4. Tenant membership and permission guard.
5. DTO validation and normalization.
6. Controller delegates to application service.
7. Service enforces business rules and calls repositories/domain solver.
8. Transaction persists state and audit event.
9. Response uses common envelope and safe error mapping.

## Module layering
`controller → application service → domain service/solver → repository → PostgreSQL`

External providers are behind interfaces: `DocumentExtractionProvider`, `SpeechTranscriptionProvider`, `ObjectStorageProvider`, `EmailProvider`. This allows mock providers in tests and provider changes without rewriting domain logic.

## API conventions
- Prefix `/api/v1`.
- JSON request/response.
- ISO-8601 timestamps in UTC; institution timezone stored separately.
- UUID identifiers.
- Cursor pagination for large collections.
- Consistent error shape: `{ "error": { "code": "...", "message": "...", "details": [], "requestId": "..." } }`.
- Never return stack traces or internal provider payloads to clients.

## Background jobs
Use a queue for PDF/image extraction, large CSV imports, solver runs that exceed request budget, bulk exports and notifications. Jobs must be idempotent, retry bounded transient failures with exponential backoff, and move exhausted jobs to a dead-letter state. Store job status in the database so browser refresh does not lose progress.

## File processing
- Allowlist file types and inspect actual file signatures; do not trust extension or MIME header alone.
- Enforce configurable byte/page/row limits.
- Generate random object keys; store original filename as metadata only.
- Malware scan where available; quarantine until scan/validation completes.
- Parse in isolated worker with time/memory limits.
- Never execute macros, embedded scripts or arbitrary file content.
- Use short-lived signed download URLs and authorization checks.

## Rate limiting
Apply per-IP limits to login and public endpoints; per-user and per-tenant limits to imports, AI calls, solver jobs and exports. Return `429` with retry guidance. Set provider quotas and budget alerts.

## Transactions and concurrency
- Persist plan mutation and audit record in one transaction.
- Use optimistic concurrency via `version` column.
- Enforce uniqueness in database for seat assignment, membership and plan-specific allocations.
- Use transaction isolation appropriate to allocation writes; retry serialization conflicts safely.
- Do not hold a database transaction open while calling Gemini or another network provider.

## Observability
Structured JSON logs with request ID, tenant ID, actor ID (pseudonymous where possible), module, duration and outcome. Redact tokens, raw documents, transcripts and sensitive attributes. Track queue depth, AI latency/cost, solver duration, error rate, DB pool saturation and export failures.
