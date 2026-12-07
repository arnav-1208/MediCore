# Incident simulation runbook

Use synthetic data only. For each exercise record timestamp, request ID, reproduction steps, impact, root cause, fix, regression test and prevention.

## 1. Unauthorized patient record access
- Attempt access with a patient token to another patient's appointment or clinical record.
- Expected: deny access; record the attempt without logging sensitive clinical content.
- Current scope: patient appointment list is scoped to the authenticated patient; extend the same policy to every patient-linked endpoint.

## 2. Appointment conflict
- Create two overlapping appointments for the same provider, including concurrent requests.
- Expected: one succeeds and the conflicting request returns HTTP 409 `APPOINTMENT_CONFLICT`.
- Evidence: API response, database constraint and regression test.

## 3. Delayed notification
- Notification integration is currently a sandbox stub/not connected.
- Simulate a queued notification failure only after implementing a retry-safe queue; do not claim live email/SMS delivery.

## 4. Database outage
- Stop the database container and call `/api/health`.
- Expected: health endpoint fails; API returns a safe error; restore database and verify recovery.
- Record logs and recovery time.

## 5. Incorrect lab result association
- Try submitting a result against a non-existent or already resulted order.
- Expected: reject update and preserve patient/order linkage.
- Add an integration test verifying the lab order patient and encounter relationship.
