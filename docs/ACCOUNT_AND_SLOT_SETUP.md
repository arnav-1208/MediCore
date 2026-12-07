# MediCore account provisioning and appointment setup

## Login portals
The login page provides Admin, Reception, Doctor, Nurse and Patient portal selection. The backend verifies the selected role against the account's stored role.

## Common signup security
The shared signup screen supports patient self-registration. Admin, doctor, nurse, reception, billing and laboratory accounts cannot self-assign privileged roles. An authenticated Admin provisions staff accounts; Reception can provision patient accounts only.

## Email activation workflow
1. Admin or Reception opens **Create Accounts**.
2. Enter the person's name, email/login ID and role. For a doctor, select a department and specialization. For a patient, enter demographic details.
3. MediCore creates the account with a random unusable temporary password and creates a hashed, one-time setup token valid for 24 hours.
4. When SMTP is configured, the setup link is emailed. Otherwise, the local demo displays a setup link to copy and send manually.
5. The recipient opens the link, creates a password of at least 10 characters and signs in using their email/login ID and chosen portal.

## Brevo SMTP configuration
Set these values in the root `.env` file. Use your own Brevo SMTP login, SMTP key and verified sender; never paste them into chat or commit `.env`.

```dotenv
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=YOUR_BREVO_SMTP_LOGIN
SMTP_PASS=YOUR_BREVO_SMTP_KEY
SMTP_FROM=Your Verified Sender <verified@example.com>
APP_URL=http://localhost:3001
```

Recreate the backend after changing `.env`:

```powershell
docker compose up -d --build backend
```

## Department-based appointment slots
Patient selects a department, then a doctor from that department, a date and an available 30-minute slot. Slots are generated between 09:00 and 17:00 Monday to Saturday. Booked slots are filtered out; PostgreSQL's appointment overlap constraint is the final concurrency safeguard. Only departments with an active doctor will show a bookable doctor.

## Existing database migration
Run once from the project root when updating an existing MediCore volume:

```powershell
Get-Content -Raw .\database\migrations_003_account_invites.sql | docker exec -i medicore-db-1 psql -U medicore -d medicore
```

Then rebuild and restart:

```powershell
docker compose up --build -d
```

## Local seeded accounts

| Portal | Login ID | Password |
|---|---|---|
| Admin | admin@medicore.local | Suraj@1234 |
| Reception | reception@medicore.local | Suraj@1234 |
| Doctor | doctor@medicore.local | Suraj@1234 |
| Nurse | nurse@medicore.local | Suraj@1234 |
| Patient | patient@medicore.local | Suraj@1234 |

These credentials are only for local synthetic-data testing. Change them and the JWT secret before public deployment. This is an educational demonstration, not a certified clinical system.
