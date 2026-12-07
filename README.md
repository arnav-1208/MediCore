# MediCore — Hospital, Appointment & Patient Care Management

Educational healthcare operations platform using **synthetic data only**. This repository provides a runnable MVP foundation aligned to the supplied Project 03 brief.

## Stack
- Web: Next.js App Router, React, TypeScript
- Business API: Node.js, Express, TypeScript, PostgreSQL, JWT, RBAC
- Analytics: Python, FastAPI, Pydantic
- Infrastructure: Docker Compose, PostgreSQL, Redis, GitHub Actions

## Included modules
Patient registration, staff/providers, departments, appointments with overlap prevention, encounters, diagnoses, prescriptions, lab orders/results, billing, consent records, audit logs, role-based API access, synthetic analytics, and FHIR-shaped export/import endpoints.

> **Safety and scope:** this is an educational MVP, not a certified clinical system. It must not be used for real patient data, diagnosis, treatment decisions, real payments, or production healthcare operations. FHIR routes are a local educational adapter, not a certified interoperability implementation. Email/SMS are represented by a sandbox-ready notification stub.

## Requirements
- Docker Desktop + Docker Compose v2
- Node.js 20+ and npm (only needed for running services outside Docker)
- Python 3.11+ (only needed for running analytics outside Docker)

## Quick start
1. Copy `.env.example` to `.env` and change the development secrets.
2. Start the stack:
   ```bash
   docker compose up --build
   ```
3. Open:
   - Web: http://localhost:3000
   - API: http://localhost:5000/api/health
   - API docs: http://localhost:5000/api-docs
   - Analytics: http://localhost:8001/docs

The API initializes the schema on startup and inserts synthetic demo data. Demo login:
- Email: `admin@medicore.local`
- Password: `ChangeMe123!`

Change the demo password and JWT secret before sharing the application. The seeded patient records are fictional.

## Local development
### API
```bash
cd backend
npm install
npm run dev
```
### Web
```bash
cd frontend
npm install
npm run dev
```
### Analytics
```bash
cd analytics
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8001
```

## API overview
All routes are under `/api`. Signup: `POST /api/auth/signup`; login: `POST /api/auth/login`; forgot password: `POST /api/auth/password-reset/request`; confirm reset: `POST /api/auth/password-reset/confirm`. Pass the returned bearer token as `Authorization: Bearer <token>`.

| Area | Endpoints |
|---|---|
| Patients | `GET/POST /api/patients` |
| Providers | `GET/POST /api/providers` |
| Appointments | `GET/POST /api/appointments`, `PATCH /api/appointments/:id/cancel` |
| Encounters | `GET/POST /api/encounters` |
| Prescriptions | `GET/POST /api/prescriptions` |
| Lab | `GET/POST /api/lab-orders`, `PATCH /api/lab-orders/:id/result` |
| Billing | `GET/POST /api/invoices` |
| Consent | `GET/POST /api/consents` |
| Audit | `GET /api/audit` (administrator only) |
| FHIR adapter | `GET/POST /api/fhir/Patient`, `GET/POST /api/fhir/Appointment` |

## Tests
```bash
cd backend && npm test
cd ../analytics && pip install -r requirements.txt && pytest
```

## Architecture and submission evidence
See `docs/ARCHITECTURE.md`, `docs/ER_DIAGRAM.md`, `docs/DATA_FLOW.md`, `docs/ASSESSMENT_MATRIX.md`, `docs/INCIDENT_RUNBOOK.md`, and `docs/DEMO_SCRIPT.md`.
The GitHub Actions workflow runs API tests and Python tests. Add screenshots, CI run links, deployment URL, backup/restore evidence, and a recorded demo after executing them in your environment.

## Important implementation notes
- API-side authorization is mandatory; frontend visibility is not a security boundary.
- Appointment overlap is prevented by a PostgreSQL exclusion constraint.
- Audit entries are written for important API operations.
- The analytics service uses aggregate synthetic metrics and does not make clinical recommendations.
- The project intentionally labels sandbox/stub integrations and does not claim production compliance.


## Signup and password reset
- Patient self-signup is available from the web login screen. Staff accounts are intentionally administrator-provisioned.
- Passwords are hashed with bcrypt (12 rounds); minimum password length is 10 characters.
- Forgot-password responses do not reveal whether an email exists. Reset tokens are random, stored only as SHA-256 hashes, expire after 30 minutes, and are single-use.
- Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `APP_URL` in `.env` to deliver reset links. Without SMTP, the API safely returns the generic response but cannot deliver an email.
- After changing the schema or environment, rebuild/restart: `docker compose up --build -d`. Existing Docker volumes keep their data; if this is a brand-new development database, the init SQL runs automatically. For an existing database, execute the new `password_reset_tokens` table SQL manually or apply it as a migration.

## Hospital portals and front-desk workflow (local demo)

The updated local demo provides role-specific login tiles for Admin, Patient, Doctor, Reception and Nurse. The login API still validates the account role; selecting a different portal does not grant permissions.

**Demo login accounts (local assessment only):**

| Portal | Login ID | Password |
|---|---|---|
| Reception | `reception@medicore.local` | `Suraj@1234` |
| Doctor | `doctor@medicore.local` | `Suraj@1234` |
| Nurse | `nurse@medicore.local` | `Suraj@1234` |
| Patient | `patient@medicore.local` | `Suraj@1234` |
| Admin | `admin@medicore.local` | `Suraj@1234` |

These shared credentials are intentionally for an isolated synthetic-data demo. Replace them and configure a strong JWT secret before any internet-facing deployment. Do not enter real patient data.

### Reception workflow
1. Sign in to Reception.
2. Open **Patient Desk** and search by patient name, phone or patient number.
3. Select a result to see demographics, appointments, admission status, ward, room, bed, ICU type, vitals, diagnosis/treatment notes, lab results and invoices.
4. Use **Register Patient** to create a patient account.
5. In a patient's record, book a doctor appointment or allocate an available bed. ICU admission requires an ICU bed.
6. Discharge an active admission to release the bed.

### Doctor and Nurse workflow
- Doctor: search/open a patient, view appointments and clinical history, add diagnosis/treatment notes and record vitals.
- Nurse: search/open a patient, record vitals and nursing/treatment updates. The API blocks nurses from submitting doctor diagnosis notes.
- Patient: sign in to **My Health** to view only their own record and book an appointment.

### Updating an existing local database
If the MediCore database volume was created before the hospital workflow update, apply the migration once from the project root in PowerShell:

```powershell
Get-Content -Raw .\database\migrations_002_hospital_workflow.sql | docker exec -i medicore-db-1 psql -U medicore -d medicore
```

Then rebuild and restart the services:

```powershell
docker compose up --build -d
```

Check status with `docker compose ps` and logs with `docker compose logs --tail=100 backend frontend`.

The room/bed and admission features are an educational workflow, not a certified hospital information system. Clinical values and notes are synthetic demo records; production use requires clinical, privacy, security and regulatory review.

### Local ports (kept clear of the user's other development stacks)
- Frontend: `http://localhost:3001`
- Backend: `http://localhost:5001`
- Analytics: `http://localhost:8002`
- PostgreSQL and Redis are internal to the Compose network.

## Common login, account provisioning and appointment slots

The login screen has separate Admin, Reception, Doctor, Nurse and Patient portals. A common signup form is available; public self-registration is limited to patient accounts. Admin, Reception, Doctor, Nurse, Lab and Billing accounts must be created by an authenticated Admin to prevent users from granting themselves privileged roles.

Admin can use **Create Accounts** to create staff/patient IDs. If SMTP is configured, MediCore sends a one-time password setup link (24-hour expiry) to the new user's email. The user creates their own password through that link and then signs in with their email. Without SMTP, the local demo returns a setup link in the Admin screen response; configure SMTP before using email workflows.

Doctors are assigned to departments. Patient appointment booking filters doctors by department and requests live available 30-minute slots from 09:00–17:00, Monday–Saturday. Existing booked appointments are excluded and the database exclusion constraint prevents overlapping bookings.

### New migration

After updating the project, run this once against the existing MediCore database:

```powershell
Get-Content -Raw .\database\migrations_003_account_invites.sql | docker exec -i medicore-db-1 psql -U medicore -d medicore
```

### Local demo accounts

All demo roles use the local-only password `Suraj@1234`:

- Admin: `admin@medicore.local`
- Reception: `reception@medicore.local`
- Doctor: `doctor@medicore.local`
- Nurse: `nurse@medicore.local`
- Patient: `patient@medicore.local`

Change these credentials and the JWT secret before any public deployment. Use synthetic patient data only.
