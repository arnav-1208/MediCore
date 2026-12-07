CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(140) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (role IN ('patient','receptionist','doctor','nurse','lab_technician','billing_officer','admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  patient_number VARCHAR(32) NOT NULL UNIQUE,
  date_of_birth DATE,
  sex VARCHAR(30),
  phone VARCHAR(30),
  address TEXT,
  emergency_contact TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  department_id UUID REFERENCES departments(id),
  specialization VARCHAR(120),
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  provider_id UUID NOT NULL REFERENCES providers(id),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','checked_in','completed','cancelled','no_show')),
  reason TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  EXCLUDE USING gist (provider_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (status IN ('scheduled','checked_in'))
);

CREATE TABLE IF NOT EXISTS encounters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID UNIQUE REFERENCES appointments(id),
  patient_id UUID NOT NULL REFERENCES patients(id),
  provider_id UUID NOT NULL REFERENCES providers(id),
  status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS diagnoses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES encounters(id) ON DELETE CASCADE,
  code VARCHAR(40),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES encounters(id),
  medication_name VARCHAR(160) NOT NULL,
  dosage VARCHAR(100) NOT NULL,
  instructions TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled','completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lab_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id UUID NOT NULL REFERENCES encounters(id),
  patient_id UUID NOT NULL REFERENCES patients(id),
  test_name VARCHAR(160) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','collected','resulted','cancelled')),
  result_value VARCHAR(160),
  unit VARCHAR(40),
  reference_range VARCHAR(100),
  result_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resulted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  encounter_id UUID REFERENCES encounters(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','void')),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  consent_type VARCHAR(80) NOT NULL,
  granted BOOLEAN NOT NULL,
  recorded_by UUID REFERENCES users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id VARCHAR(100),
  request_id VARCHAR(80),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_appointments_patient_start ON appointments(patient_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_provider_start ON appointments(provider_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_lab_orders_patient ON lab_orders(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

INSERT INTO departments(name, description) VALUES
 ('General Medicine','Synthetic demo department'),('Cardiology','Synthetic demo department'),('Laboratory','Synthetic demo department')
ON CONFLICT (name) DO NOTHING;


CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id, created_at DESC);
ALTER TABLE patients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS emergency_contact TEXT;

CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_number VARCHAR(30) NOT NULL UNIQUE,
  ward VARCHAR(80) NOT NULL,
  room_type VARCHAR(30) NOT NULL DEFAULT 'general' CHECK (room_type IN ('general','private','icu','emergency','maternity')),
  floor VARCHAR(20),
  active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS beds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES rooms(id),
  bed_number VARCHAR(30) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available','occupied','maintenance')),
  UNIQUE(room_id, bed_number)
);
CREATE TABLE IF NOT EXISTS admissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  bed_id UUID NOT NULL REFERENCES beds(id),
  admitted_by UUID REFERENCES users(id),
  attending_provider_id UUID REFERENCES providers(id),
  admission_type VARCHAR(20) NOT NULL DEFAULT 'inpatient' CHECK (admission_type IN ('inpatient','icu','emergency','observation')),
  diagnosis TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'admitted' CHECK (status IN ('admitted','discharged','transferred')),
  admitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  discharged_at TIMESTAMPTZ,
  discharge_notes TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_admission_per_bed ON admissions(bed_id) WHERE status='admitted';
CREATE INDEX IF NOT EXISTS idx_admissions_patient ON admissions(patient_id, admitted_at DESC);
CREATE TABLE IF NOT EXISTS vital_signs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  recorded_by UUID REFERENCES users(id),
  temperature_c NUMERIC(4,1),
  systolic_bp INTEGER,
  diastolic_bp INTEGER,
  pulse_bpm INTEGER,
  respiratory_rate INTEGER,
  spo2_percent NUMERIC(4,1),
  notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vitals_patient ON vital_signs(patient_id, recorded_at DESC);
CREATE TABLE IF NOT EXISTS treatment_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id),
  author_id UUID NOT NULL REFERENCES users(id),
  note_type VARCHAR(30) NOT NULL DEFAULT 'doctor_note' CHECK (note_type IN ('doctor_note','nursing_note','treatment_update')),
  diagnosis TEXT,
  treatment TEXT NOT NULL,
  follow_up TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_treatment_patient ON treatment_notes(patient_id, created_at DESC);

INSERT INTO rooms(room_number,ward,room_type,floor) VALUES
 ('101','General Ward','general','1'),('102','General Ward','general','1'),
 ('201','Private Ward','private','2'),('ICU-01','Intensive Care Unit','icu','2'),
 ('ER-01','Emergency','emergency','Ground') ON CONFLICT(room_number) DO NOTHING;
INSERT INTO beds(room_id,bed_number,status)
SELECT r.id, v.bed_number, 'available' FROM rooms r
CROSS JOIN (VALUES ('A'),('B')) AS v(bed_number)
ON CONFLICT(room_id,bed_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS account_setup_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_account_setup_user ON account_setup_tokens(user_id, created_at DESC);
INSERT INTO departments(name,description) VALUES
 ('Neurology','Brain and nervous system'),('Orthopedics','Bone and joint care'),
 ('Pediatrics','Child healthcare'),('Gynecology','Women healthcare'),
 ('Dermatology','Skin healthcare'),('ENT','Ear nose and throat'),
 ('Ophthalmology','Eye care'),('General Surgery','Surgical services'),
 ('Emergency','Emergency care'),('ICU','Intensive care')
ON CONFLICT(name) DO NOTHING;
