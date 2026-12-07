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
 ('Cardiology','Heart and vascular care'),('Neurology','Brain and nervous system'),
 ('Orthopedics','Bone and joint care'),('Pediatrics','Child healthcare'),
 ('Gynecology','Women healthcare'),('Dermatology','Skin healthcare'),
 ('ENT','Ear nose and throat'),('Ophthalmology','Eye care'),
 ('General Surgery','Surgical services'),('Emergency','Emergency care'),
 ('ICU','Intensive care'),('Laboratory','Diagnostics and pathology')
ON CONFLICT(name) DO NOTHING;
