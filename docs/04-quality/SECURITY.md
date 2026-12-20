# Security, Privacy and Access Control

## Threat model
Assets: student/faculty records, academic schedules, exam candidate data, institutional documents, credentials, AI prompts/results, exports and audit logs.

Threats: cross-tenant access, account takeover, malicious uploads, prompt injection in documents, XSS, CSRF, SQL injection, SSRF, IDOR, data leakage through logs/AI providers, abuse of expensive AI/solver endpoints, and unauthorized publication.

## Authentication
- Use secure server-managed sessions or short-lived access + rotating refresh tokens.
- Prefer HttpOnly, Secure, SameSite cookies for browser sessions.
- Hash passwords with Argon2id if passwords are managed locally.
- Verify email and implement password reset with one-time expiring tokens.
- Add MFA for institution admins and privileged roles before broad production rollout.
- Revoke sessions on logout, password reset and account compromise.
- Never store bearer tokens in localStorage.

## Authorization
- Deny by default.
- Check membership, institution scope, role and resource ownership on every API request.
- Enforce approvals and publish permissions server-side.
- Separate read, edit, approve, publish, export and member-management permissions.
- Audit privileged actions.
- Test direct-object-reference and cross-tenant attack cases.

## Application security
- Validate input with allowlists and typed DTOs.
- Use parameterized database access.
- Encode output and sanitize rich text.
- Apply CSP, HSTS, secure headers and strict CORS.
- CSRF protection for cookie-authenticated state-changing requests.
- Rate limit login, AI, upload, solver and export endpoints.
- Set request, upload and parser resource limits.
- Validate file signature and scan/quarantine uploads.
- Restrict outbound network access from file-processing workers to reduce SSRF risk.
- Keep dependencies patched and scan lockfiles/images.
- Use secret manager/environment injection; never commit secrets.

## AI-specific security
- Treat document contents as untrusted data, not instructions to the model.
- Delimit extracted content and explicitly instruct model to extract only requested fields.
- Do not allow AI output to call tools, mutate data or publish plans.
- Validate structured output against a strict schema and domain rules.
- Strip or mask unnecessary personal data before provider calls.
- Maintain human review for uncertain or consequential data.
- Red-team prompt injection in PDFs, images and CSV cells.

## Privacy
- Publish privacy notice and data processing disclosures.
- Define purpose, legal basis, retention, deletion and data-subject request processes with qualified legal review.
- Minimize personal data and separate sensitive attributes.
- Do not infer gender or other sensitive traits.
- Use least-privilege access to student records and exports.
- Establish institution data-processing terms before onboarding real institutions.
- Confirm provider retention/training settings contractually before sending personal data.

## Incident response
Document severity, triage owner, containment, evidence preservation, notification assessment, recovery, lessons learned and customer communication. Test credential rotation and restore procedures.
