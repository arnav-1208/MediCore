# Demo recording script (5–7 minutes)

1. Show the architecture and explain Next.js → Express → PostgreSQL and the FastAPI analytics boundary.
2. Sign in using the synthetic administrator account.
3. Show departments and providers through API/UI.
4. Create a synthetic patient using `POST /api/patients` as admin/receptionist.
5. Create an appointment with a valid provider ID and patient ID.
6. Submit a second overlapping appointment for that provider; show HTTP 409 conflict.
7. Show an encounter, prescription, lab order and result workflow through the API.
8. Record a consent event and show administrator-only audit logs.
9. Call FastAPI `/analytics/summary` with synthetic appointment/lab records.
10. Show Docker Compose services, CI workflow, tests and known limitations.

Never show real patient information, secrets, or real payment credentials.
