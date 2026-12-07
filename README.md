
# MediCore — Hospital, Appointment & Patient Care Management

MediCore is an educational Hospital Management System designed to manage hospital operations using synthetic/demo data.

> **Important Notice:** MediCore is an educational MVP, not a certified clinical system. It must not be used for real patient records, diagnosis, treatment decisions, real payments, or live hospital operations.

## Technology Stack

- Frontend: Next.js, React, TypeScript
- Backend: Node.js, Express.js, TypeScript
- Database: PostgreSQL
- Analytics: Python, FastAPI, Pydantic
- Cache: Redis
- Authentication: JWT and Role-Based Access Control
- DevOps: Docker, Docker Compose, GitHub Actions

## Main Features

### Patient Management
- Patient registration and login
- Patient profile management
- Patient health overview
- Appointment booking
- Appointment history

### Hospital Administration
- Staff account management
- Department management
- Doctor and provider management
- Room and bed management
- Patient admission and discharge

### Doctor Module
- Patient management
- Clinical encounters
- Diagnosis and treatment notes
- Prescription management
- Surgery scheduling and status tracking

### Nurse Module
- Medication administration schedule
- Medication status management
- Given, Missed, Refused and Held status tracking

### Laboratory Module
- Laboratory order creation
- Test result management

### Billing Module
- Invoice management
- Patient billing records

### Security and Auditing
- JWT authentication
- Role-based access control
- Password hashing using bcrypt
- Password reset workflow
- Audit logs
- Consent records

### Analytics and Integration
- FastAPI analytics service
- PostgreSQL database
- Redis integration
- Educational FHIR-shaped API adapter

## Project Architecture

```text
MediCore/
│
├── frontend/
│   ├── app/
│   ├── Dockerfile
│   └── package.json
│
├── backend/
│   ├── src/
│   ├── Dockerfile
│   └── package.json
│
├── analytics/
│   ├── app/
│   ├── tests/
│   └── Dockerfile
│
├── database/
│   ├── init.sql
│   └── migrations/
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── ER_DIAGRAM.md
│   ├── DATA_FLOW.md
│   ├── ASSESSMENT_MATRIX.md
│   └── INCIDENT_RUNBOOK.md
│
├── postman/
├── .github/
├── docker-compose.yml
└── README.md
```

## Installation Requirements

- Docker Desktop
- Docker Compose V2
- Node.js 20+
- Python 3.11+
- Git

## Installation and Setup

### 1. Clone Repository

```bash
git clone https://github.com/arnav-1208/MediCore.git
cd MediCore
```

### 2. Configure Environment

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux/macOS:

```bash
cp .env.example .env
```

Update the `.env` file with your own local development values.

Never commit `.env` or production secrets to GitHub.

### 3. Start Application

```bash
docker compose up --build -d
```

### 4. Check Containers

```bash
docker compose ps
```

### 5. View Logs

```bash
docker compose logs --tail=100 backend frontend analytics
```

## Local Application URLs

| Service | URL |
|---|---|
| Frontend | http://localhost:3001 |
| Backend API | http://localhost:5001 |
| Backend Health | http://localhost:5001/api/health |
| Analytics | http://localhost:8002 |

PostgreSQL and Redis are internal Docker services and should not be exposed publicly.

## Authentication and Security

- Passwords are hashed using bcrypt.
- JWT-based authentication is implemented.
- Role-based access control is used.
- Patient self-registration is available.
- Staff accounts are provisioned through authorized administration.
- Password reset uses secure reset tokens.

**Security requirements before public deployment:**

1. Remove or disable shared demo accounts.
2. Never publish demo passwords or temporary setup links.
3. Change all default credentials.
4. Use a unique and strong JWT secret.
5. Keep database passwords and SMTP credentials in environment variables.
6. Never log passwords, JWTs or password-reset tokens.
7. Use synthetic patient data only.

## Environment Variables

Configure these values in your local `.env` or hosting provider's secret settings:

- DATABASE_URL or database connection variables
- JWT_SECRET
- CORS_ORIGIN
- APP_URL
- SMTP_HOST
- SMTP_PORT
- SMTP_USER
- SMTP_PASS
- SMTP_FROM

SMTP must be configured and tested before password-reset emails can be considered operational.

## API Overview

Authentication:
- POST `/api/auth/signup`
- POST `/api/auth/login`
- POST `/api/auth/activate`
- POST `/api/auth/password-reset/request`
- POST `/api/auth/password-reset/confirm`
- GET `/api/me`
- GET `/api/health`

Other API modules include:

- Patients
- Departments
- Providers
- Appointments
- Encounters
- Prescriptions
- Medication Administrations
- Surgeries
- Laboratory Orders
- Invoices
- Consents
- Audit Logs
- Rooms and Admissions
- FHIR-shaped adapter

Refer to `backend/src/server.ts` for the current implemented route definitions.

## Testing and Verification

The repository contains automated test files and a GitHub Actions workflow.

### Backend Tests

```bash
cd backend
npm install
npm test
npm run build
```

### Analytics Tests

```bash
cd analytics
pip install -r requirements.txt
pytest
```

### Verification Policy

A feature is marked **Verified** only after the relevant test has actually been executed successfully and its result reviewed.

The existence of source code, test files or a configured CI workflow does not prove that the tests pass.

See `docs/ASSESSMENT_MATRIX.md` for the implementation and verification status of all 15 assessments.

## Project Documentation

- Architecture: `docs/ARCHITECTURE.md`
- ER Diagram: `docs/ER_DIAGRAM.md`
- Data Flow Diagram: `docs/DATA_FLOW.md`
- Assessment Matrix: `docs/ASSESSMENT_MATRIX.md`
- Incident Runbook: `docs/INCIDENT_RUNBOOK.md`
- Demo Script: `docs/DEMO_SCRIPT.md`
- Postman Collection: `postman/MediCore.postman_collection.json`

## Planned Deployment

The planned hosting architecture is:

| Component | Platform |
|---|---|
| Frontend | Vercel |
| Backend API | Render |
| PostgreSQL | Render |
| Redis | Render Key Value |
| Analytics | Render |

Deployment will be considered verified only after the live frontend, backend, database connectivity, authentication, CORS and required workflows have been tested.

## Known Limitations

- This is an educational MVP.
- External FHIR interoperability requires further testing.
- Email/SMS sandbox delivery requires configuration and verification.
- End-to-end testing is still required.
- Production security, privacy, monitoring and backup controls require further work.
- Some assessment requirements remain partial or pending verification.

## Author

**MediCore — Hospital Management System**

Educational Project — Project 03
