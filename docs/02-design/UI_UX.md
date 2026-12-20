# UI/UX Specification

## Experience principles
1. Canvas-first, not form-first: the primary workspace is a visual board of cards, lanes, grids and resource slots.
2. Progressive disclosure: advanced constraints live in a collapsible rule panel; avoid overwhelming first-time users.
3. AI is inspectable: show extracted values, confidence, source page/row and editable corrections.
4. Deterministic trust: show validation status, violated rules and the exact plan version.
5. Accessible alternatives: every drag action has keyboard and menu-based alternatives. “Zero forms” is a product interaction goal, not a prohibition on accessible text inputs or configuration controls.

## Main information architecture
- Public: Home, Product, Workflows, Security/Privacy, Documentation, Contact, Sign in.
- Workspace: Institution switcher, Overview, Course Planner, Student Teams, Exam Seating, Faculty Schedule, Imports, Approvals, Audit Log, Settings.
- Workflow workspace: source/import panel, command/constraint panel, spatial canvas, validation/inspector panel, version/export toolbar.

## Key screens
| Screen | Main content | Primary actions |
|---|---|---|
| Public landing | Product value, workflow previews, trust/security, CTA | Explore demo, contact, sign in |
| Workspace overview | Institution summary, recent plans, pending approvals | Open workflow |
| Import review | File preview, column/field mapping, extraction confidence | Correct, confirm, retry |
| Canvas | Drag cards, weekly grid/seat map/team pods, locked slots | Move, lock, undo, validate |
| Constraint inspector | Natural language instruction, parsed rule, severity and scope | Confirm, edit, remove |
| Validation report | Hard rule pass/fail, soft preference trade-offs | Fix issue, rerun |
| Approval screen | Version diff, audit trail, validation evidence | Approve, reject, request changes |
| Settings | Members, roles, term settings, retention, integrations | Invite, configure |

## Interaction requirements
- Drag preview must show destination and collision feedback before drop.
- Dropping a card triggers optimistic UI only for draft state; server persistence follows with rollback on failure.
- Locked cards cannot move until unlocked.
- Undo/redo operates on versioned commands, not arbitrary DOM state.
- Autosave shows `Saving`, `Saved at`, or `Save failed — retry`.
- Long-running extraction/solver jobs show progress and can be safely retried.
- No fake success toast; show success only after server confirmation.
- Voice input always has text-entry fallback and visible transcript for confirmation.

## Visual system
Use a calm, high-contrast institutional workspace: deep ink/navy surfaces for navigation, light neutral canvas, one strong accent for primary actions and distinct semantic colors for success/warning/error. Avoid relying on color alone. Use consistent spacing tokens, typography scale, elevation and focus rings. The original deck's navy/cyan visual direction can inform branding but must be tested for contrast.

## Responsive behavior
- Desktop: full three-panel canvas workspace.
- Tablet: collapsible side panels and simplified grid controls.
- Mobile: prioritize review, approvals and read-only schedules; provide list-based movement alternatives. Dense seat maps may require landscape mode or a desktop recommendation.
- Do not claim full mobile parity until tested.

## Accessibility
- Keyboard navigation for all cards, slots and actions.
- Screen-reader labels for canvas objects and status changes.
- Drag alternative: select card → choose destination from accessible list.
- Focus management after modal/dialog actions.
- Reduced-motion support.
- WCAG 2.2 AA target; verify with automated and manual tests.
