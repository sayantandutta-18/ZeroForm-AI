# ZeroForm AI — Security, Privacy & Production Readiness

## Purpose
This is an additive documentation module for ZeroForm AI. It defines the authentication, authorization, security, privacy, and genuine production-readiness work that must be integrated into the existing project documentation.

## Source and assumptions
The original idea PDF and universal project-documentation PDF were not available for direct inspection in this generation step. Therefore:
- Treat this package as an implementation-oriented baseline, not a verified description of the existing codebase.
- Confirm the actual framework, database, identity provider, storage provider, AI provider, and deployment platform against the approved architecture before implementation.
- Items marked **DECISION REQUIRED** must be resolved by the project owner.
- Do not mark a control implemented or tested merely because it appears here.

## Project workflow context
The project context currently available identifies these workflows:
1. CBCS Course Planner
2. Student Arrangement
3. Exam Seating Arrangement
4. Teacher Class Schedule

These workflows may process institutional, student, teacher, course, room, timetable, examination, and academic-planning information. Classify such records as confidential by default until the institution approves a more precise classification.

## Included documents
- `01_AUTHENTICATION_SPEC.md`
- `02_AUTHORIZATION_RBAC_TENANT_ISOLATION.md`
- `03_SECURITY_BASELINE_THREAT_MODEL.md`
- `04_DATA_PRIVACY_GOVERNANCE.md`
- `05_PRODUCTION_READINESS_GATES.md`

## Integration rule
Add these files under `docs/security/` in the repository and link them from the existing master documentation index. Do not delete, renumber, or overwrite prior project checkpoints. If the existing roadmap ends at CP-90, add new security checkpoints after it only after checking for overlap.

## Status vocabulary
- `PLANNED`: specified but not implemented.
- `IMPLEMENTED`: code/configuration exists.
- `TESTED`: implementation passed documented tests, with evidence.
- `ACCEPTED RISK`: an authorized owner explicitly accepts a documented residual risk with expiry/review date.

## Release principle
A document is not evidence of production readiness. Production readiness requires implementation, reproducible tests, operational evidence, and authorized sign-off.
