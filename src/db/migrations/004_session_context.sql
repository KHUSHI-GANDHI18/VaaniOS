-- VaaniOS PostgreSQL Schema Migration 004:
-- Persist conversational session context (last discussed customer/employee/audit) per business & user.

ALTER TABLE conversation_sessions
  ADD COLUMN IF NOT EXISTS context_json JSONB NOT NULL DEFAULT '{}'::jsonb;
