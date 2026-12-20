# Deployment, Infrastructure and Operations

## Environments
- Local: Docker Compose for PostgreSQL and optional Redis; local mock AI provider.
- Preview: isolated preview web/API and test database; synthetic data only.
- Staging: production-like configuration and sandbox AI credentials.
- Production: managed hosting, private database, private object storage, secrets manager and monitoring.

## Initial production topology
- Next.js web deployment behind CDN/HTTPS.
- NestJS API deployed as a managed container/service.
- PostgreSQL managed database with automated backups and point-in-time recovery.
- Private object storage with signed URLs.
- Redis/BullMQ worker only when background processing is enabled.
- Gemini API accessed only by server-side worker/API.
- Central logs, error tracking, metrics and alerting.

Do not introduce Kubernetes or microservices for the first production release without evidence that simpler managed services are insufficient.

## CI/CD pipeline
1. Pull request: format/lint, type-check, unit tests, dependency/security scan.
2. Build web/API and run integration tests against ephemeral PostgreSQL.
3. Preview deployment and Playwright smoke tests.
4. Required reviewer approval.
5. Production deploy from protected main/release branch.
6. Apply reviewed backward-compatible migrations.
7. Smoke test auth, health, upload, solver and export.
8. Monitor error rate/latency and retain rollback artifact.

## Environment variable names
```text
NODE_ENV
WEB_URL
API_URL
DATABASE_URL
SESSION_SECRET
COOKIE_DOMAIN
CORS_ORIGINS
OBJECT_STORAGE_ENDPOINT
OBJECT_STORAGE_BUCKET
OBJECT_STORAGE_ACCESS_KEY
OBJECT_STORAGE_SECRET_KEY
GEMINI_API_KEY
REDIS_URL                 # only if queue/cache enabled
EMAIL_PROVIDER_API_KEY    # only if email enabled
SENTRY_DSN                # or selected error-tracking DSN
```
Only names are documented here. Never place real values in source control or documentation.

## Database operations
- Use migration review and staging rehearsal.
- Back up before risky schema changes.
- Prefer expand-migrate-contract for breaking changes.
- Do not drop/rename columns in the same release that stops using them.
- Verify backups by restoring to a separate environment.

## Monitoring
Track:
- API request rate, p50/p95/p99 latency and 4xx/5xx rates.
- Login failures and permission denials.
- Queue depth, retries and dead-letter jobs.
- Import failure rate and processing time by file type.
- AI provider latency, error rate, token usage and spend.
- Solver runtime, infeasible rate and validation failures.
- Database CPU, connections, slow queries and storage.
- Export errors and signed URL failures.
- Core Web Vitals for public pages.

## Recovery and rollback
Keep previous app image/build deployable. Roll back application code independently where schema compatibility permits. Define RPO/RTO with pilot institutions; do not invent values before business agreement. Test restore and incident runbooks. Disable AI/queue features with feature flags if providers fail; keep safe manual workflow available.

## Cost controls
Start with managed services and conservative quotas. Estimate cost per import, page, AI request, solver job and export. Add per-tenant quotas, maximum document pages/rows, budget alerts and usage dashboards before broad rollout.
