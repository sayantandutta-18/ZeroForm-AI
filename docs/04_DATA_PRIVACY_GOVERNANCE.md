# Data Privacy and Governance

## 1. Principles
Collect only information required for a documented academic-planning purpose. Explain how data is used. Restrict access by institution and role. Retain information only for an approved period. Provide controlled access, correction, export, and deletion processes subject to legal and institutional retention duties.

## 2. Classification
| Class | Examples | Baseline handling |
|---|---|---|
| Public | Public product information | Approved public release |
| Internal | Non-sensitive operational configuration | Authenticated staff access |
| Confidential | Student/teacher lists, schedules, room allocations | Institution-scoped access, encryption, audit |
| Restricted | Credentials, secrets, recovery codes, sensitive security events | Very limited access; never ordinary application logs |

The institution and qualified privacy/legal reviewers must confirm the actual classification. Do not assume all student or staff information has identical legal treatment.

## 3. Data inventory
For every data field or dataset, record:
- Purpose and workflow.
- Data subject and source.
- Required or optional status.
- Classification and institution owner.
- Storage, processing, backup, and export locations.
- Roles that can access it.
- Whether it is sent to an AI or third-party provider.
- Retention period and deletion method.
- Responsible institutional owner and approval.

## 4. Data minimization
Avoid collecting personal contact details, government identifiers, addresses, health data, or other sensitive fields unless a validated workflow requires them. Prefer institution-specific identifiers over unnecessary direct identifiers. Use synthetic or pseudonymized data for demos, tests, and evaluation.

## 5. AI and third-party processing
Before sending data to an AI provider:
- List the exact fields sent and the purpose.
- Minimize or pseudonymize content where feasible.
- Review provider retention, training use, processing region, subprocessors, access controls, and deletion terms.
- Confirm institutional approval and contractual permission.
- Document prompt/output storage and retention.
- Provide a restricted-data or non-AI mode if policy requires it.

Never claim data is not retained or used for model training unless the selected provider's applicable terms and configuration establish that fact.

## 6. Retention, deletion, and offboarding
Create a retention schedule for original uploads, parsed datasets, generated outputs, exports, audit records, logs, and backups. Deletion must address active systems and downstream copies according to documented backup expiry. Where retention is required, restrict access and record the reason.

Institution offboarding must define export, access termination, deletion timing, backup expiry, and confirmation. Verify requester authority before fulfilling data access, correction, export, or deletion requests.

## 7. Privacy notices and legal review
Provide notices that accurately describe data categories, purposes, recipients, AI processing, retention, security contact, and available rights. Use institution agreements/data-processing terms where required. Obtain qualified legal review for applicable Indian law and any other jurisdiction in which the product operates. This document is not legal advice and does not certify compliance.

## 8. Acceptance criteria
- Data inventory and retention schedule are approved.
- AI provider data flows and contractual terms are reviewed.
- Privacy notices match actual product behavior.
- Logs, analytics, traces, and error reports are checked for sensitive-data leakage.
- Access, correction, export, deletion, and institution-offboarding processes are tested.
