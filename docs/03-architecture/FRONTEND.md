# Frontend Engineering Specification

## Application architecture
Next.js App Router, React, TypeScript. Use Server Components for public content and static data-heavy views where appropriate. Use Client Components only for interactive canvas, microphone, drag-and-drop, local state and browser APIs.

## Route map
```text
/
 /product
 /workflows
 /workflows/course-planner
 /workflows/student-arrangement
 /workflows/exam-seating
 /workflows/faculty-schedule
 /security
 /privacy
 /contact
 /sign-in
 /app
 /app/[institutionSlug]
 /app/[institutionSlug]/course-planner/[planId]
 /app/[institutionSlug]/teams/[planId]
 /app/[institutionSlug]/exams/[examId]
 /app/[institutionSlug]/faculty-schedule/[planId]
 /app/[institutionSlug]/imports/[importId]
 /app/[institutionSlug]/approvals
 /app/[institutionSlug]/settings
```

## Component boundaries
- `AppShell`: navigation, institution switcher, session state.
- `WorkflowShell`: workflow header, version status and command toolbar.
- `CanvasViewport`: pan/zoom and accessible canvas region.
- `Card`: keyboard-focusable draggable entity.
- `DropZone`: slot/team pod/seat target with capacity state.
- `ConstraintComposer`: transcript/text entry and parsed proposal preview.
- `ImportReviewTable`: source-linked extracted records and corrections.
- `ValidationPanel`: hard constraints, soft preferences, explanation.
- `VersionHistory`: draft versions, diffs and restore.
- `ApprovalPanel`: review evidence and permission-gated actions.

## State ownership
| State | Owner |
|---|---|
| Authenticated session and institution context | Secure session + server |
| Plans, imports, validation reports | API; TanStack Query cache |
| Current drag position, selection, zoom, undo stack | Zustand/local component state |
| Form drafts and client validation | React Hook Form + Zod |
| Authoritative assignments and plan version | PostgreSQL via API |

Never store secrets or authoritative role permissions in local storage. Avoid duplicating server state into a second global store.

## Data fetching and mutation
- Use typed API client generated from OpenAPI.
- Use query keys that include institution and resource IDs.
- Invalidate affected queries after successful mutation.
- Use optimistic updates only for reversible draft edits; rollback on server error.
- Use idempotency keys for import creation, solver requests and exports where retries can duplicate work.
- Handle 401, 403, 404, 409, 422, 429 and 5xx distinctly.

## Canvas requirements
- Persist stable entity IDs, not array indexes.
- Use collision detection and capacity-aware drop rules.
- Lock state is server-authoritative.
- Each move command includes `planVersion`; reject stale updates with `409 VERSION_CONFLICT`.
- Keyboard alternative: focus card, activate move mode, select destination, confirm.
- Debounce visual validation requests but always perform authoritative server validation before approval/publication.

## SEO and performance
- Public routes use server-rendered content, unique metadata, canonical URLs, Open Graph and sitemap.
- App routes require authentication and use `noindex`; private responses must not be shared-cacheable.
- Split canvas and PDF preview bundles with dynamic imports.
- Virtualize long rosters and candidate lists.
- Use responsive images, font optimization and route-level loading boundaries.
- Track Core Web Vitals on public pages and real-user performance for workspace separately.

## UI states
Every page and component must define loading, empty, error, permission-denied, offline/degraded, success and disabled states. No placeholder buttons in release builds.
