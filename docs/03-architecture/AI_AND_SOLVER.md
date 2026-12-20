# AI Interpretation and Deterministic Solver Design

## Responsibility boundary
**AI tasks:** document/image understanding, OCR-like extraction, column mapping suggestions, natural-language constraint interpretation and user-facing explanations.

**Deterministic tasks:** validation, capacity checks, duplicate detection, overlap detection, hard-constraint satisfaction, allocation and final publish eligibility.

The solver must not call an LLM to decide whether a hard constraint passed.

## Extraction pipeline
1. Validate and quarantine upload.
2. Detect file type and route to PDF/image/CSV parser.
3. For supported visual documents, send only necessary pages/crops to Gemini.
4. Request structured output using a versioned JSON schema.
5. Validate output again server-side with Zod.
6. Normalize identifiers, dates, times, credits and column names.
7. Attach source references (page, row, bounding region when available).
8. Calculate confidence/quality flags and route uncertain fields to human review.
9. Persist extraction record and model/provider metadata subject to retention policy.

Structured output reduces formatting variability but does not prove extracted facts are correct. User confirmation and domain validation remain necessary.

## Constraint interpretation
Input: transcript or typed sentence + workflow context + institution policy.
Output: proposed typed constraints, e.g.
```json
{
  "type": "TIME_AVAILABILITY",
  "scope": { "facultyId": "uuid" },
  "operator": "EXCLUDE",
  "value": { "days": ["MONDAY"], "start": "08:00", "end": "09:00" },
  "severity": "HARD",
  "sourceText": "No 8 AM class on Monday",
  "requiresConfirmation": true
}
```
The parser must not invent missing entity references. If “Friday free” could refer to a person, cohort or whole institution, ask the user to choose. Validate time zones, units, references and allowed operators. Persist the user's confirmation.

## Solver architecture
Keep solver package pure and deterministic:
`input snapshot + typed constraints + solver version → assignments + validation report`.

Recommended stages:
1. Normalize entities and candidate slots/resources.
2. Validate input completeness.
3. Detect contradictory constraints before optimization.
4. Apply hard constraints.
5. Optimize soft preferences with documented weights.
6. Produce assignments and proof-style validation results.
7. Re-run independent validators against the final output.
8. Return explanations and unmet soft preferences.

Use a constraint-programming/optimization library only after a small benchmark and license review. A custom greedy/backtracking solver may be sufficient for a limited hackathon dataset, but must not be represented as a general mathematical guarantee for all problem sizes.

## Hard vs soft constraints
- Hard: capacity, unique seat, no overlap, availability, required credit bounds, locked assignment.
- Soft: preferred time, balanced skill distribution, preferred room, minimizing gaps.
Hard constraints must never be relaxed silently. If infeasible, return a conflict set or actionable explanation. Soft score is comparative, not a guarantee of fairness.

## Voice input
Browser speech recognition is capability-dependent and may require permission/network access. Always provide typed input. Display transcript and parsed constraint for confirmation before execution. Do not record/store raw audio unless the user explicitly consents and retention is documented.

## Safety and cost controls
- API keys stay server-side.
- Per-user/tenant quotas and token budgets.
- Timeouts, bounded retries and circuit breaker.
- Prompt and schema versioning.
- Redact personal information where possible before provider calls.
- No training on institution data by default unless contract and provider settings explicitly permit it.
- Log provider/model/version, latency, usage and outcome, not unnecessary raw content.
- Provide manual workflow when AI is unavailable.
