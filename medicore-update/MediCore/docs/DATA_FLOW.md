# Data flow

1. Patient, Doctor, Nurse and Reception users choose their own portal and sign in through Next.js; Express verifies credentials and issues a JWT containing the authenticated role and (for patients) their patient record ID.
2. Each protected request passes authentication and role middleware. Patients can view only their own record; staff patient lookup is permission-gated.
3. Reception searches by patient name, phone or patient number, registers patients, books appointments and allocates available beds.
4. Admission is transactional: the API locks the selected bed, rejects occupied beds and duplicate active admissions, and marks the bed occupied. ICU admission requires an ICU bed.
5. Doctor and Nurse workflows record synthetic vital signs and clinical/nursing treatment notes. Nurse role cannot submit doctor diagnosis notes.
6. Patient overview aggregates demographics, appointments, active/past admissions, ward/room/bed, vitals, treatment notes, lab results and invoices.
7. Important reads and changes create audit records with request IDs. Appointment overlap is rejected by a PostgreSQL exclusion constraint, including concurrent requests.
8. Aggregate, synthetic operational data may be submitted to FastAPI for wait-time and laboratory turnaround summaries.
9. UI displays returned data and safe errors; API middleware, not UI navigation, enforces authorization.
