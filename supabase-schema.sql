-- ====================================================================
-- YUKTI '27 — MASTER PROCESS MAP POSTGRESQL / SUPABASE SCHEMA
-- ====================================================================
-- Run this SQL in your Supabase SQL Editor to provision all tables
-- for Participant Portal, Spot Registration, Volunteer/Supervisor
-- Entry Verification, Finance, Admin, and Offline Sync.

-- 1. User Profiles & Role-Based Access Control
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'participant' CHECK (
    role IN (
      'participant',
      'volunteer',
      'supervisor',
      'treasurer',
      'joint_treasurer',
      'president',
      'vice_president',
      'super_admin'
    )
  ),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Permanent Participants (1 Permanent ID + 1 Immutable QR per Participant)
CREATE TABLE IF NOT EXISTS participants (
  id BIGSERIAL PRIMARY KEY,
  participant_id VARCHAR(32) UNIQUE NOT NULL, -- e.g. Y27-P-0001
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  college VARCHAR(255) NOT NULL,
  academic_year VARCHAR(100),
  qr_token TEXT UNIQUE NOT NULL, -- AES-256-GCM encrypted token
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Events Configuration (Capacity, Deadlines, Type)
CREATE TABLE IF NOT EXISTS events (
  id VARCHAR(100) PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('INDIVIDUAL', 'TEAM')),
  category VARCHAR(50) NOT NULL, -- 'man' | 'cul'
  fee_amount INTEGER NOT NULL DEFAULT 500,
  capacity INTEGER NOT NULL DEFAULT 100,
  registered_count INTEGER NOT NULL DEFAULT 0,
  registration_deadline TIMESTAMPTZ,
  is_active BOOLEAN DEFAULT TRUE
);

-- 4. Per-Event Registrations (Online & Spot share this table)
CREATE TABLE IF NOT EXISTS registrations (
  id BIGSERIAL PRIMARY KEY,
  reg_id VARCHAR(50) UNIQUE NOT NULL, -- e.g. Y27-ON-0001 or Y27-SP-0001
  participant_id VARCHAR(32) NOT NULL REFERENCES participants(participant_id),
  event_id VARCHAR(100) NOT NULL,
  event_title VARCHAR(255) NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'ONLINE' CHECK (channel IN ('ONLINE', 'SPOT')),
  delegation_type VARCHAR(50),
  team_id VARCHAR(50),
  team_members JSONB DEFAULT '[]'::jsonb,
  special_requirements TEXT,
  fee_amount VARCHAR(50) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Payments & Reconciliation (Supports multiple attempts per registration)
CREATE TABLE IF NOT EXISTS payments (
  id BIGSERIAL PRIMARY KEY,
  registration_id BIGINT REFERENCES registrations(id) ON DELETE CASCADE,
  participant_id VARCHAR(32) REFERENCES participants(participant_id),
  amount_paise INTEGER NOT NULL,
  currency VARCHAR(10) DEFAULT 'INR',
  payment_method VARCHAR(100) DEFAULT 'RAZORPAY',
  razorpay_order_id VARCHAR(100),
  razorpay_payment_id VARCHAR(100),
  razorpay_signature TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  verified_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Entry Check-ins (Online, Offline Server, & Supervisor Manual Exceptions)
CREATE TABLE IF NOT EXISTS checkins (
  id BIGSERIAL PRIMARY KEY,
  transaction_id VARCHAR(100) UNIQUE NOT NULL,
  participant_id VARCHAR(32) NOT NULL REFERENCES participants(participant_id),
  event_id VARCHAR(100) NOT NULL,
  team_id VARCHAR(50),
  mode VARCHAR(30) NOT NULL DEFAULT 'ONLINE' CHECK (mode IN ('ONLINE', 'OFFLINE', 'MANUAL_EXCEPTION')),
  scanned_by UUID REFERENCES auth.users(id),
  supervisor_id UUID REFERENCES auth.users(id),
  notes TEXT,
  synced BOOLEAN DEFAULT TRUE,
  checked_in_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Volunteer Assignments
CREATE TABLE IF NOT EXISTS volunteer_assignments (
  id BIGSERIAL PRIMARY KEY,
  volunteer_id UUID NOT NULL REFERENCES auth.users(id),
  event_id VARCHAR(100),
  venue VARCHAR(255),
  assigned_by UUID NOT NULL REFERENCES auth.users(id),
  is_active BOOLEAN DEFAULT TRUE,
  assigned_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. System Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES auth.users(id),
  actor_role VARCHAR(50),
  action VARCHAR(255) NOT NULL,
  target_id VARCHAR(100),
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Public can read active events
CREATE POLICY "Public read active events" ON events FOR SELECT USING (is_active = TRUE);

-- Authenticated staff/users can read their own profile
CREATE POLICY "Users read own profile" ON profiles FOR SELECT USING (auth.uid() = id);
