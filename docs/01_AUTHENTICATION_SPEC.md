# Authentication Specification

## 1. Objective and scope
Authentication establishes the identity of a person or service interacting with ZeroForm AI. It does not determine what that identity is allowed to do; authorization is specified in `02_AUTHORIZATION_RBAC_TENANT_ISOLATION.md`.

The system may contain institutional administrators, academic staff, reviewers, viewers, platform operators, and background services. Individual people must use individual accounts. Shared staff accounts are prohibited.

## 2. Architecture decision
**DECISION REQUIRED:** Select and document one supported identity approach:
- Managed identity provider; or
- Mature framework-integrated authentication service.

Do not implement password hashing, token signing, MFA cryptography, or recovery flows from scratch unless there is a compelling reviewed reason. Record the provider, issuer, audience, callback URLs, token/session model, key rotation process, and environment configuration in an Architecture Decision Record (ADR).

The backend must validate credentials using the provider's trusted server-side verification mechanism. A frontend user object or client-supplied role is not proof of identity.

## 3. Account types
### Human accounts
- Institution Owner
- Institution Admin
- Scheduler / Academic Staff
- Reviewer / Approver
- Viewer
- Auditor
- Platform Operator

### Non-human identities
- Import worker
- Schedule-generation worker
- Notification worker
- Integration/service account

Service identities must be separate from human accounts, narrowly scoped, non-interactive where possible, and rotated/revoked through an owned process.

## 4. Institution onboarding and invitations
- Do not permit unrestricted public registration as an institution administrator.
- Institution creation must use an approved onboarding process.
- An inviter may grant only roles they are authorized to assign.
- Invitation tokens must be cryptographically random, single-use, short-lived, and stored as hashes rather than plaintext.
- Bind invitations to an intended institution and, where appropriate, an intended email address.
- Revoke accepted, expired, cancelled, or superseded invitations.
- Notify institution administrators about privileged membership changes.
- Test attempts to reuse an invitation, change its institution, or accept it as a different account.

## 5. Password and login controls
If passwords are managed by the selected identity service:
- Use its supported modern password hashing and breached-password protections.
- Require adequate password length and block known-compromised passwords where supported.
- Avoid arbitrary periodic password changes; require reset after compromise or risk events.
- Use generic login and password-reset responses to reduce account enumeration.
- Never store or log plaintext passwords.
- Apply rate limits and progressive abuse controls to login and recovery endpoints.

Prefer passkeys or phishing-resistant MFA where supported.

## 6. Multi-factor authentication
Before a real institutional-data pilot:
- Enforce MFA for platform operators, institution owners, and institution administrators.
- Strongly encourage MFA for all staff accounts.
- Provide recovery codes or a verified recovery process.
- Ensure recovery does not become a weaker path to privileged access.
- Notify users and relevant administrators about MFA reset or removal.

## 7. Sessions and tokens
Choose a session design appropriate to the frontend/backend deployment. For browser sessions, secure `HttpOnly`, `Secure`, and appropriately configured `SameSite` cookies are generally preferable where supported.

Requirements:
- Do not store long-lived access or refresh tokens in `localStorage`.
- Use short-lived access credentials and provider-supported refresh rotation/reuse detection.
- Rotate session identifiers after authentication and privilege changes.
- Revoke sessions after logout, password reset, account suspension, role removal, or suspected compromise.
- Define idle and absolute session timeouts.
- Protect cookie-authenticated state-changing requests against CSRF.
- Never place tokens in URLs, analytics, client error reports, or application logs.

## 8. Account lifecycle
Support invitation, activation, suspension, restoration, role change, institution transfer, and deprovisioning. Deprovisioning must remove effective access and revoke active sessions within a documented and tested window. Preserve audit evidence according to the retention policy.

## 9. Recovery and notifications
Use time-limited, single-use recovery links or provider-supported recovery mechanisms. Avoid revealing whether an account exists. Notify users about password changes, recovery events, MFA changes, and suspicious sign-in activity.

## 10. Acceptance criteria
- Protected APIs reject unauthenticated requests.
- Expired, revoked, malformed, wrong-issuer, and wrong-audience credentials are rejected.
- Session rotation, expiry, logout, and revocation are tested.
- Privileged MFA enforcement is tested.
- Invitation expiry, single-use behavior, and institution binding are tested.
- Passwords, session tokens, recovery tokens, and API keys never appear in logs or analytics.
