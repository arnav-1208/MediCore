# Architecture

```mermaid
flowchart LR
  U[Patients and Hospital Staff] --> W[Next.js Web UI]
  W -->|HTTPS / REST + JWT| A[Express Business API]
  A --> P[(PostgreSQL System of Record)]
  A --> R[(Redis Cache / Queue - provisioned)]
  A --> F[FastAPI Analytics]
  A --> N[Notification Sandbox Adapter]
  A --> H[FHIR-shaped Sandbox Adapter]
```

- Next.js owns presentation only.
- Express owns authoritative business workflows, authentication, authorization, and audit writes.
- PostgreSQL is the source of truth.
- FastAPI owns aggregate operational calculations only. It does not write clinical records or recommend care.
- Redis is provisioned for future asynchronous jobs; durable queue workers are not claimed as complete in this MVP.
- Notification and FHIR integrations are sandbox/stub-level; production credentials and external endpoints are intentionally absent.
