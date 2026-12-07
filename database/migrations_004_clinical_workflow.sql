
-- MediCore Migration 004
-- Clinical workflow: prescriptions, medication administration and surgery
-- Safe additive migration. Does not delete existing data.

BEGIN;

-- 1. Extend existing doctor prescriptions
ALTER TABLE prescriptions
  ADD COLUMN IF NOT EXISTS prescribed_by UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS frequency VARCHAR(100),
  ADD COLUMN IF NOT EXISTS route VARCHAR(80),
  ADD COLUMN IF NOT EXISTS duration_days INTEGER,
  ADD COLUMN IF NOT EXISTS quantity VARCHAR(100),
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_prescriptions_encounter
  ON prescriptions(encounter_id, created_at DESC);

-- 2. Medication administration schedule and nursing records
CREATE TABLE IF NOT EXISTS medication_administrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  prescription_id UUID NOT NULL
    REFERENCES prescriptions(id) ON DELETE CASCADE,

  scheduled_for TIMESTAMPTZ NOT NULL,

  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','given','missed','refused','held')),

  administered_by UUID REFERENCES users(id),
  administered_at TIMESTAMPTZ,

  notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (prescription_id, scheduled_for)
);

CREATE INDEX IF NOT EXISTS idx_medication_schedule_time
  ON medication_administrations(scheduled_for, status);

CREATE INDEX IF NOT EXISTS idx_medication_schedule_prescription
  ON medication_administrations(prescription_id, scheduled_for DESC);

-- 3. Surgery / operation management
CREATE TABLE IF NOT EXISTS surgeries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  patient_id UUID NOT NULL REFERENCES patients(id),
  encounter_id UUID REFERENCES encounters(id),
  surgeon_provider_id UUID NOT NULL REFERENCES providers(id),
  scheduled_by UUID REFERENCES users(id),

  procedure_name VARCHAR(200) NOT NULL,
  department_id UUID REFERENCES departments(id),

  scheduled_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,

  status VARCHAR(24) NOT NULL DEFAULT 'requested'
    CHECK (status IN (
      'requested',
      'scheduled',
      'in_progress',
      'completed',
      'cancelled',
      'postponed'
    )),

  anesthesia_type VARCHAR(100),
  operation_notes TEXT,
  outcome TEXT,
  cancellation_reason TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CHECK (
    completed_at IS NULL
    OR started_at IS NULL
    OR completed_at >= started_at
  )
);

CREATE INDEX IF NOT EXISTS idx_surgeries_patient
  ON surgeries(patient_id, scheduled_at DESC);

CREATE INDEX IF NOT EXISTS idx_surgeries_surgeon
  ON surgeries(surgeon_provider_id, scheduled_at);

CREATE INDEX IF NOT EXISTS idx_surgeries_status
  ON surgeries(status, scheduled_at);

COMMIT;
