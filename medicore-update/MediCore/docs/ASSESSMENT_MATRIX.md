# Project 03 — 15-assessment implementation matrix

| # | Assessment | MVP status / evidence |
|---|---|---|
| 01 | Healthcare role-based frontend | Basic role-aware sign-in and dashboard; API RBAC. Separate polished portals remain to be expanded. |
| 02 | Hospital backend APIs | Patient, provider, appointment, encounter, prescription, lab, invoice, consent, audit and FHIR-shaped routes included. |
| 03 | Clinical relational database | PostgreSQL schema, foreign keys, checks, indexes and appointment exclusion constraint included. |
| 04 | Clinical data security | JWT and role gates plus patient appointment scoping; consent records and audit. Fine-grained clinician-to-patient assignment policy needs extension. |
| 05 | Python clinical data processing | Aggregate synthetic analytics validation; standalone CSV batch processor/benchmark remains future work. |
| 06 | FastAPI clinical analytics | Wait and lab turnaround summary endpoint with tests. |
| 07 | Appointment and care workflow | Schedule conflict prevention and cancellation; waiting list/time-zone lifecycle extensions remain. |
| 08 | Healthcare interoperability | Local FHIR-shaped Patient/Appointment read adapter; external FHIR server and SMS/email sandbox integration remain. |
| 09 | Docker healthcare environment | Compose includes UI, API, analytics, Postgres and Redis; dedicated worker service and non-root DB hardening remain. |
| 10 | Git and clinical change review | CI workflow included; branch protection and peer review must be configured in GitHub. |
| 11 | Healthcare CI/CD | GitHub Actions test/build workflow included; staging deployment/release approvals remain. |
| 12 | Privacy and workflow testing | Unit tests included; add API/E2E/security regression suite before claiming complete. |
| 13 | Healthcare API documentation | Endpoint inventory in README; generated OpenAPI and Postman collection should be expanded. |
| 14 | Secure hospital deployment | Local Compose only; HTTPS, secrets manager, backup/restore and monitoring require host-specific setup. |
| 15 | Healthcare incident simulation | Runbook template included; execute scenarios and attach logs, screenshots and regression evidence. |

**Do not mark all 15 assessments complete yet.** Run the application, verify all flows, add missing test/evidence, and configure deployment controls. The supplied assessment brief requires demonstrable evidence, not just source files.
