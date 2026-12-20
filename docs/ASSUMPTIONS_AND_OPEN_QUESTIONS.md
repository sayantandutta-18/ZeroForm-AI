# Assumptions and Open Questions

## Confirmed from the ideation PDF
- Product name: ZeroForm AI.
- Product category: Multimodal Academic & Campus Operations Workspace.
- Tagline: “Zero Forms. Zero Dropdowns. Scan, Speak, Drag & Done.”
- Four workflows: CBCS Course Planner, Student Arrangement (Projects & Jobs), Exam Seating Arrangement, Teacher Class Schedule.
- Inputs: webcam scan, uploaded PDF/CSV/images and voice commands.
- Interaction: visual cards, drag-and-drop and lock.
- Architecture concept: AI extraction/interpretation plus deterministic TypeScript solver.
- Exports: PDF and ICS.
- Hackathon schedule: 12 hours, with UI, AI/vision, solver, fallback and documentation phases.

## Recommended assumptions (approval required)
- Web application first; mobile-native app is future scope.
- Multi-institution tenancy from the beginning.
- PostgreSQL is the system of record.
- Next.js frontend and NestJS API.
- Gemini is the first AI provider adapter.
- Human review before solver use when extraction confidence is low; human approval before publication.
- Private authenticated workspace; public SEO landing pages.
- Managed hosting and object storage; no Kubernetes initially.

## Questions that materially affect architecture
1. Is this intended as a single-college hackathon demo first, or should multi-institution support be part of the first production release?
2. Which workflow must be fully production-ready first: course planner, student teams, exam seating or faculty timetable?
3. Will institutions upload real student/faculty personal data in the first release, or will the pilot use synthetic/anonymized data?
4. Must the app integrate with existing college ERP systems, or will CSV/PDF/manual imports be the only supported input initially?
5. What is the expected maximum roster size, number of rooms/seats and timetable horizon for the first pilot?
6. Is institution SSO required, or are email/password and invitations acceptable for MVP?
7. Should voice recognition be browser-native only, or should a server-side speech provider be budgeted?
8. What hosting preference and monthly operating budget should the deployment plan target?

## Important correction to pitch claims
The ideation deck mentions 90% time saved, zero scheduling clashes and generation under 60 seconds. Treat these as proposed impact targets, not proven product outcomes. Validate them with representative datasets and pilot measurements. A deterministic solver can guarantee only the constraints it explicitly models and tests; it cannot guarantee every real-world rule by assertion.
