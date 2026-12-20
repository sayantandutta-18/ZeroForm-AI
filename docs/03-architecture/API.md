# REST API Contract Outline

Base path: `/api/v1`. All endpoints require an authenticated session unless explicitly marked public. All tenant-owned routes verify membership and permission.

## Common response
```json
{
  "data": {},
  "meta": { "requestId": "uuid" }
}
```
Error:
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "One or more fields are invalid.",
    "details": [{ "field": "credits", "reason": "Out of allowed range" }],
    "requestId": "uuid"
  }
}
```

## Endpoint catalogue
| Method | Endpoint | Purpose / permission |
|---|---|---|
| POST | `/auth/login` | Sign in |
| POST | `/auth/logout` | Revoke session |
| GET | `/me` | Current user and memberships |
| GET/POST | `/institutions` | List/create institution (authorized) |
| GET/POST | `/institutions/{id}/members` | List/invite members |
| GET/POST | `/institutions/{id}/projects` | List/create workflow projects |
| POST | `/projects/{id}/imports` | Create upload record and signed upload URL |
| POST | `/imports/{id}/complete` | Confirm upload and enqueue processing |
| GET | `/imports/{id}` | Processing/review status |
| PATCH | `/imports/{id}/records/{recordId}` | Correct extracted record |
| POST | `/projects/{id}/constraints/interpret` | Parse text/transcript into proposed constraints |
| POST | `/projects/{id}/solve` | Enqueue deterministic solver job |
| GET | `/jobs/{jobId}` | Job progress |
| GET | `/plans/{id}` | Plan and current version |
| POST | `/plans/{id}/moves` | Move card with expected version |
| POST | `/plans/{id}/validate` | Validate current draft |
| POST | `/plans/{id}/approve` | Approve validated version |
| POST | `/plans/{id}/publish` | Publish approved version |
| POST | `/plans/{id}/exports` | Create PDF/ICS export job |
| GET | `/exports/{id}` | Export status and authorized download |
| GET | `/institutions/{id}/audit-events` | Audit access |

## Example solver request
```json
{
  "planId": "uuid",
  "expectedVersion": 4,
  "constraintSetVersion": 2,
  "mode": "generate"
}
```

## Example solver result
```json
{
  "data": {
    "jobId": "uuid",
    "status": "queued"
  }
}
```
The job result later contains `planVersion`, `hardConstraintsPassed`, `violations`, `softScore`, `explanations` and `solverVersion`.

## Example move request
```json
{
  "expectedVersion": 5,
  "entityId": "uuid",
  "destination": { "resourceId": "uuid", "slotId": "uuid" }
}
```
A stale version returns `409 VERSION_CONFLICT`. A move that violates a hard rule returns `422 CONSTRAINT_VIOLATION` with rule IDs and explanation.

## Status and error codes
- `400 BAD_REQUEST`: malformed request.
- `401 UNAUTHENTICATED`: missing/expired session.
- `403 FORBIDDEN`: authenticated but not permitted.
- `404 NOT_FOUND`: resource not visible or absent.
- `409 VERSION_CONFLICT`: stale plan version or duplicate operation.
- `413 FILE_TOO_LARGE`: upload exceeds configured limit.
- `415 UNSUPPORTED_MEDIA_TYPE`: file type not allowed.
- `422 VALIDATION_FAILED` / `CONSTRAINT_VIOLATION`: domain validation failed.
- `429 RATE_LIMITED`: quota exceeded.
- `502 AI_PROVIDER_ERROR`: upstream AI provider failed.
- `503 SERVICE_UNAVAILABLE`: dependency unavailable.
- `500 INTERNAL_ERROR`: unexpected error with request ID only.

## API governance
Publish OpenAPI from NestJS; validate DTOs at runtime; generate TypeScript client types; keep API changes backward-compatible within `/v1`; add contract tests. Never trust client-submitted role, tenant ID, validation result, credit total or publication status.
