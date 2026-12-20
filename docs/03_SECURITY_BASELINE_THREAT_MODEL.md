# Security Baseline and Threat Model

## 1. Security objectives
Protect confidentiality, integrity, availability, institutional separation, and traceability of ZeroForm AI data and workflows.

## 2. Assets and trust boundaries
Assets include:
- Student, teacher, course, room, examination, and timetable records.
- Institution configuration, memberships, permissions, and invitations.
- Imported spreadsheets and other source files.
- Generated plans, seating arrangements, approvals, and exports.
- Identity credentials, API keys, encryption keys, and service credentials.
- Audit events, logs, backups, and operational metadata.

Trust boundaries exist between browser and backend, backend and database, backend and object storage, backend and AI provider, and interactive requests and background workers.

## 3. Threats and baseline mitigations

| Threat | Example | Required mitigation |
|---|---|---|
| Account takeover | Stolen credentials or session | MFA, secure sessions, rate limits, alerts, revocation |
| IDOR / tenant escape | Alter record ID to access another institution | Backend ownership checks, RLS, negative tests |
| Privilege escalation | Staff changes own role | Central policy, protected membership APIs, audit |
| Injection | Malicious form or spreadsheet value | Schema validation, parameterized queries, safe rendering |
| XSS / CSRF | Script execution or forged action | Output encoding, CSP, CSRF defenses, secure cookies |
| Malicious upload | Parser exploit or oversized workbook | Private quarantine, limits, signature checks, isolated parsing |
| Prompt injection | Uploaded text instructs AI to reveal data | Treat content as untrusted, isolate context, restrict tools |
| AI fabrication | Invalid seating plan appears valid | Deterministic validation and human approval |
| Data leakage | Sensitive fields in logs or AI prompts | Minimization, redaction, provider review |
| DoS / resource exhaustion | Repeated expensive generation jobs | Rate limits, quotas, timeouts, queues, cancellation |
| Supply-chain compromise | Vulnerable package or leaked secret | Lockfiles, dependency scanning, secret scanning, patching |
| Backup exposure | Public or unencrypted backup | Private storage, encryption, least privilege, restore tests |

## 4. Secure development baseline
- Validate inputs at every trust boundary.
- Use parameterized database queries and safe ORM patterns.
- Encode output for its rendering context.
- Keep secrets out of source control and browser bundles.
- Require TLS for network traffic.
- Apply least privilege to database, storage, and service credentials.
- Configure restrictive CORS and appropriate security headers/CSP.
- Rate-limit authentication, invitations, uploads, exports, and generation.
- Keep dependencies patched and remove unused packages.
- Separate development, staging, and production environments.
- Use synthetic data in hackathon demos and automated tests.
- Require review for authentication, authorization, file handling, and export changes.

## 5. API and application controls
Every protected endpoint must authenticate, authorize, validate tenant ownership, validate workflow state, and return safe errors. Apply bounded pagination, request-size limits, timeouts, idempotency where appropriate, and abuse controls. Never expose stack traces, SQL details, secrets, or internal configuration in production responses.

## 6. File and spreadsheet security
- Treat every upload as untrusted.
- Validate extension, file signature, size, row count, sheet count, and processing time.
- Store files in private quarantine with server-generated object names.
- Scan for malware where supported and parse in an isolated worker with resource limits.
- Never execute macros, embedded scripts, or external links.
- Validate parsed rows and show a preview/error report before committing.
- Neutralize CSV formula injection in exported data.
- Apply tenant checks to upload, preview, download, replacement, and deletion.

## 7. AI security boundary
AI output is untrusted until validated. AI must never be the authority for user identity, permissions, tenant selection, database access, or final academic correctness.

- Keep provider keys server-side.
- Send only minimum necessary data.
- Treat uploaded and retrieved content as untrusted data, not privileged instructions.
- Do not provide unrestricted database, filesystem, or network tools to a model.
- Use allowlisted typed tool functions with independent authorization checks.
- Validate outputs against strict schemas and allowed identifiers.
- Apply deterministic checks for room capacity, conflicts, eligibility, and scheduling constraints.
- Require human review before publication where institutional policy requires it.
- Limit tokens, cost, latency, concurrency, and retries.
- Avoid storing raw personal data in prompts or logs unless necessary and approved.

## 8. Security maintenance
Review the threat model before a new workflow, integration, AI provider, or file type; after an incident; and at least annually while in production. Record risk, likelihood, impact, mitigation, owner, residual risk, and review date.

## 9. Acceptance criteria
- No unresolved Critical or High security defects at production launch.
- Cross-tenant negative tests pass.
- Upload and AI adversarial tests pass.
- Secrets are absent from source control and client bundles.
- Security headers, CORS, rate limits, and production error handling are verified.
