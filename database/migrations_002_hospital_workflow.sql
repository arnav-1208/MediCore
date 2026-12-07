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
