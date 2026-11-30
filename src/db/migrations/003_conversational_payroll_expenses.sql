-- VaaniOS PostgreSQL Schema Migration 003:
-- Conversational chat sessions & history, guided onboarding fields,
-- configurable payroll rules, expanded attendance statuses, and business expenses.

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

ALTER TABLE employees
  ADD COLUMN IF NOT EXISTS salary_type TEXT NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS salary_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS weekly_off_day TEXT NOT NULL DEFAULT 'sunday',
  ADD COLUMN IF NOT EXISTS paid_leave_allowance INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS half_day_factor NUMERIC(4, 2) NOT NULL DEFAULT 0.50,
  ADD COLUMN IF NOT EXISTS working_days_per_month INTEGER NOT NULL DEFAULT 30;

UPDATE employees
SET salary_rate = monthly_salary
WHERE salary_rate = 0 AND monthly_salary > 0;

ALTER TABLE employee_attendance
  DROP CONSTRAINT IF EXISTS employee_attendance_status_check;

ALTER TABLE employee_attendance
  ADD CONSTRAINT employee_attendance_status_check
  CHECK (status IN ('full_day', 'half_day', 'paid_leave', 'unpaid_leave', 'leave', 'holiday', 'weekly_off'));

CREATE TABLE IF NOT EXISTS business_expenses (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general',
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_business_expenses_biz_date
  ON business_expenses (business_id, expense_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS conversation_sessions (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_flow JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, user_id)
);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES conversation_sessions(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('user', 'vaani')),
  text TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  reply_script TEXT NOT NULL DEFAULT 'latin',
  intent TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'executed',
  audit_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conv_messages_biz_user_created
  ON conversation_messages (business_id, user_id, created_at ASC);
