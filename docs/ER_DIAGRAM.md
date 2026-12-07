# Database ER diagram

```mermaid
erDiagram
  USERS ||--o| PATIENTS : has
  USERS ||--o| PROVIDERS : is
  DEPARTMENTS ||--o{ PROVIDERS : contains
  PATIENTS ||--o{ APPOINTMENTS : books
  PROVIDERS ||--o{ APPOINTMENTS : attends
  APPOINTMENTS ||--o| ENCOUNTERS : creates
  PATIENTS ||--o{ ENCOUNTERS : has
  PROVIDERS ||--o{ ENCOUNTERS : records
  ENCOUNTERS ||--o{ DIAGNOSES : records
  ENCOUNTERS ||--o{ PRESCRIPTIONS : generates
  ENCOUNTERS ||--o{ LAB_ORDERS : requests
  PATIENTS ||--o{ LAB_ORDERS : owns
  PATIENTS ||--o{ INVOICES : billed
  PATIENTS ||--o{ CONSENTS : grants
  ROOMS ||--o{ BEDS : contains
  BEDS ||--o{ ADMISSIONS : assigned
  PATIENTS ||--o{ ADMISSIONS : admitted
  PROVIDERS ||--o{ ADMISSIONS : attends
  PATIENTS ||--o{ VITAL_SIGNS : monitored
  USERS ||--o{ VITAL_SIGNS : records
  PATIENTS ||--o{ TREATMENT_NOTES : receives
  USERS ||--o{ TREATMENT_NOTES : authors
  USERS ||--o{ AUDIT_LOGS : performs
```

## Hospital workflow entities
- `rooms` and `beds` model wards, room type (general/private/ICU/emergency), and bed availability.
- `admissions` tracks admission type, assigned bed, attending provider, admission/discharge timestamps and discharge notes.
- `vital_signs` stores synthetic observations entered by doctor/nurse roles.
- `treatment_notes` stores doctor diagnosis/treatment notes and nursing/treatment updates.
