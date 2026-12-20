# Genuine Production Readiness — Release Gates

## 1. Evidence-based readiness
A checklist or architecture document alone does not establish production readiness. Every applicable control must have implementation evidence, test evidence, an owner, and approval. Use `PASS`, `FAIL`, or `NOT APPLICABLE` with a written reason.

## 2. Product and academic correctness
- [ ] Institutional users approve requirements for each workflow.
- [ ] CBCS rules, academic structures, room constraints, teacher workload rules, and exception handling are confirmed.
- [ ] Infeasible inputs produce a clear explanation rather than fabricated outputs.
- [ ] Generated plans preserve input versions, constraints, validation results, and approval history.
- [ ] Human review and publication responsibilities are defined.
- [ ] User acceptance tests pass for all workflows.

## 3. Authentication
- [ ] Identity/session architecture selected and documented.
- [ ] Privileged MFA enforced.
- [ ] Session expiry, rotation, logout, and revocation tested.
- [ ] Invitations, recovery, suspension, and account lifecycle tested.

## 4. Authorization and tenant isolation
- [ ] Permission catalogue and role matrix approved.
- [ ] Every API/action enforces server-side authorization.
- [ ] Tenant isolation is verified at API and database layers.
- [ ] Cross-tenant tests cover CRUD, search, files, exports, and background jobs.
- [ ] Platform support access is approved, time-limited, and audited.

## 5. Database and integrity
- [ ] Schema, foreign keys, constraints, indexes, and migrations reviewed.
- [ ] Runtime credentials are least-privileged.
- [ ] RLS or equivalent tenant boundary is verified where supported.
- [ ] Transactions, concurrency, and duplicate submission behavior tested.
- [ ] Audit records are protected and useful.

## 6. Privacy and governance
- [ ] Data inventory, classification, and retention schedule approved.
- [ ] Privacy notices and institutional agreements reviewed.
- [ ] AI provider and third-party data flows approved.
- [ ] Access, correction, export, deletion, and offboarding tested.
- [ ] Qualified legal review completed where required.

## 7. Application, API, file, and AI security
- [ ] Input validation, output encoding, CSRF, CORS, headers, rate limits, and safe errors reviewed.
- [ ] Dependency and secret scans pass.
- [ ] Private storage, upload limits, signature checks, quarantine, and isolated parsing implemented.
- [ ] CSV formula injection protections tested.
- [ ] Prompt injection and cross-tenant leakage tests pass.
- [ ] AI outputs are schema-validated and deterministically checked.
- [ ] No unresolved Critical or High vulnerabilities remain.

## 8. Reliability and performance
- [ ] Load and concurrency tests cover expected pilot scale.
- [ ] Queue retries, idempotency, cancellation, and timeouts tested.
- [ ] Database, storage, and AI-provider failure modes are handled.
- [ ] Capacity, cost, and abuse limits are documented.
- [ ] Monitoring covers availability, latency, errors, queue backlog, and provider costs.

## 9. Operations and recovery
- [ ] Development, staging, and production environments are separate.
- [ ] Production secrets are managed and access reviewed.
- [ ] CI/CD security gates and deployment approval work.
- [ ] Monitoring alerts and operational runbooks are tested.
- [ ] Backup restore test meets approved RPO and RTO.
- [ ] Incident response plan, owners, and escalation route are approved.
- [ ] Rollback or forward-recovery process is documented and exercised.

## 10. Launch stages
### Stage 0 — Hackathon demo
Synthetic data only; restricted demo accounts; isolated environment; no production-readiness claim.

### Stage 1 — Controlled institutional pilot
Limited institutions and named users; written institutional approval; privacy and AI reviews complete; privileged MFA and tenant isolation tested; monitoring, incident response, backup, and restore operational; defined rollback plan.

### Stage 2 — General production
All applicable gates pass; independent security review appropriate to risk; operational ownership and service objectives approved; contracts, privacy notices, support, monitoring, and recovery are operational.

## 11. No-go conditions
Do not use real institutional data if:
- Cross-tenant access is possible or untested.
- Privileged accounts lack required MFA.
- Sensitive files are publicly accessible.
- Secrets are exposed.
- Critical or High vulnerabilities remain unresolved.
- AI provider data handling is unknown or unapproved.
- Backups cannot be restored.
- No incident owner or escalation route exists.
- Core scheduling correctness has not been validated by institutional users.

## 12. Sign-off record
Record product owner, institutional representative, engineering owner, security reviewer, privacy/legal reviewer where applicable, operations owner, date, build version, gate result, exceptions, and accepted risks.

## 13. Suggested implementation sequence
1. Audit existing code and checkpoints.
2. Resolve identity, tenant model, database, storage, and provider decisions.
3. Implement authentication and account lifecycle.
4. Implement centralized authorization and tenant isolation.
5. Verify database policies and audit events.
6. Harden APIs, uploads, exports, and AI boundaries.
7. Complete privacy inventory, retention, deletion, and provider review.
8. Complete security tests, monitoring, backups, and restore drills.
9. Obtain institutional acceptance and complete launch sign-off.
