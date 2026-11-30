-- VaaniOS PostgreSQL Schema Migration 002: Audit Trail, Corrections, Optional Contacts & Bills

CREATE TABLE IF NOT EXISTS person_contacts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('customer', 'employee')),
  entity_id TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT '+91',
  mobile_number TEXT NOT NULL DEFAULT '',
  contact_type TEXT NOT NULL DEFAULT 'primary' CHECK (contact_type IN ('primary', 'billing', 'family', 'alternate', 'emergency')),
  email TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending', 'verified')),
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_person_contacts_lookup
  ON person_contacts (business_id, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL DEFAULT '',
  command_log_id TEXT REFERENCES command_logs(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'voice' CHECK (source IN ('voice', 'manual', 'correction', 'billing')),
  original_command TEXT NOT NULL DEFAULT '',
  detected_language TEXT NOT NULL DEFAULT 'en',
  interpreted_intent TEXT NOT NULL DEFAULT 'UNKNOWN',
  interpreted_action TEXT NOT NULL DEFAULT '',
  structured_action JSONB NOT NULL DEFAULT '{}'::jsonb,
  db_operation TEXT NOT NULL DEFAULT '',
  saved_result TEXT NOT NULL DEFAULT '',
  entity_type TEXT NOT NULL DEFAULT '',
  customer_id TEXT,
  customer_name_snapshot TEXT NOT NULL DEFAULT '',
  employee_id TEXT,
  employee_name_snapshot TEXT NOT NULL DEFAULT '',
  product_id TEXT,
  product_name_snapshot TEXT NOT NULL DEFAULT '',
  linked_record_type TEXT NOT NULL DEFAULT '',
  linked_record_id TEXT NOT NULL DEFAULT '',
  before_values JSONB,
  after_values JSONB,
  status TEXT NOT NULL DEFAULT 'executed',
  is_disputed BOOLEAN NOT NULL DEFAULT FALSE,
  dispute_reason TEXT NOT NULL DEFAULT '',
  disputed_by TEXT NOT NULL DEFAULT '',
  disputed_at TIMESTAMPTZ,
  dispute_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  dispute_resolution_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_biz_created
  ON audit_logs (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entities
  ON audit_logs (business_id, customer_id, employee_id, interpreted_intent);

CREATE TABLE IF NOT EXISTS record_corrections (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  audit_log_id TEXT REFERENCES audit_logs(id) ON DELETE SET NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('customer_transaction', 'employee_ledger', 'employee_attendance')),
  record_id TEXT NOT NULL,
  original_audit_id TEXT,
  corrected_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  corrected_by_name TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  before_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  after_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_record_corrections_lookup
  ON record_corrections (business_id, record_id, created_at DESC);

CREATE TABLE IF NOT EXISTS generated_bills (
  id TEXT PRIMARY KEY,
  bill_number TEXT NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  business_name_snapshot TEXT NOT NULL,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  customer_name_snapshot TEXT NOT NULL,
  customer_code_snapshot TEXT NOT NULL DEFAULT '',
  period_type TEXT NOT NULL CHECK (period_type IN ('monthly', 'custom')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  billing_year INTEGER,
  billing_month INTEGER,
  previous_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  deliveries_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payments_received NUMERIC(12, 2) NOT NULL DEFAULT 0,
  current_outstanding NUMERIC(12, 2) NOT NULL DEFAULT 0,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  generated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_generated_bills_biz_cust
  ON generated_bills (business_id, customer_id, generated_at DESC);
