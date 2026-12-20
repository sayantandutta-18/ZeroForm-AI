# Architecture Decision Record — Authentication & Demo Mode (CP-72)

**Status:** Accepted  
**Phase:** PHASE 08 — SECURITY, PRIVACY & RELIABILITY  
**Related Specs:** [`docs/01_AUTHENTICATION_SPEC.md`](../01_AUTHENTICATION_SPEC.md), [`docs/02_AUTHORIZATION_RBAC_TENANT_ISOLATION.md`](../02_AUTHORIZATION_RBAC_TENANT_ISOLATION.md)

## Context
ZeroForm AI supports both:
1. A **hackathon / synthetic demo** mode for rapid local evaluation without external identity infrastructure.
2. A **public multi-user institutional** deployment backed by PostgreSQL + Row-Level Security (RLS).

We must ensure the access model is explicit, never pretends demo mode is secure multi-tenant production, and fails closed when non-demo mode is active without verified authentication.

## Decision

### 1. Explicit Dual-Mode Boundary
- **Demo Mode (`NEXT_PUBLIC_DEMO_MODE=true`, default for local evaluation):**
  - Clearly labelled in UI and health/env summaries (`isDemo: true`).
  - Uses synthetic demo datasets only (`createSample*` / `demo-datasets.ts`).
  - `resolveRequestPrincipal` yields `{ isAuthenticated: false, isDemoMode: true }`.
  - `assertWorkspaceAccess` permits access **only** to workspaces marked `isDemo: true`; any attempt to read/write/delete a private (`isDemo: false`) workspace fails closed with `401 UNAUTHENTICATED`.
  - **Explicit Limitation:** Local demo mode is **not** multi-user isolated and must never be used with real institutional or personal data.

- **Public Multi-User Mode (`NEXT_PUBLIC_DEMO_MODE=false`):**
  - **Selected Identity Approach:** Managed identity provider (**Supabase Auth** with server-verified JWT sessions via `HttpOnly`, `Secure`, `SameSite=Lax` cookies) paired with PostgreSQL RLS (`database/migrations/0003_rls_and_access_policies.sql`).
  - **No Custom Cryptography:** Password hashing, token signing, MFA, and recovery flows are delegated exclusively to the managed identity provider.
  - **Fail-Closed Default:** `resolveRequestPrincipal` yields `{ isAuthenticated: false, isDemoMode: false }` unless a verified server-side session is established. Client-supplied identity/role headers (`x-user-id`, `x-role`, etc.) are never trusted.
  - **Environment Guard:** `getServerEnv()` requires `SESSION_SECRET` (minimum 16 characters) and Supabase server credentials in non-demo production builds.
  - **MFA & Role Controls:** `owner` and `admin` roles require MFA before institutional pilots; `demo_user` accounts are restricted to `isDemo: true` workspaces (`403 FORBIDDEN` on private workspaces).

### 2. Protected Route Invariants
- All `/api/v1/workspaces/**` endpoints invoke `resolveRequestPrincipal(request)` and enforce `assertWorkspaceAccess(principal, workspace, action)`.
- `/api/v1/health` exposes only safe operational readiness flags (`status`, `persistenceDriver`, `demoMode`, `aiEnabled`) and never exposes secrets, tokens, or user data.

## Consequences
- Protected private data is never exposed through public or demo endpoints.
- Demo mode remains usable with zero external secrets for local evaluation, while non-demo deployments fail closed until managed authentication is configured.
