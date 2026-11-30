import crypto from 'node:crypto';
import { query } from '../../db/client.ts';
import { LanguageCode, ReplyScript } from '../nlp/languages.ts';
import { SalaryType } from './identity.ts';

export type GuidedFlowState =
  | {
      type: 'register_customer';
      step: 'ask_name' | 'ask_mobile' | 'ask_address' | 'ask_balance' | 'ask_notes';
      language: LanguageCode;
      replyScript: ReplyScript;
      draft: {
        fullName?: string;
        phone?: string;
        address?: string;
        openingBalance?: number;
        notes?: string;
      };
    }
  | {
      type: 'register_employee';
      step: 'ask_name' | 'ask_mobile' | 'ask_salary_type' | 'ask_salary_amount' | 'ask_joining_date';
      language: LanguageCode;
      replyScript: ReplyScript;
      draft: {
        fullName?: string;
        phone?: string;
        role?: string;
        salaryType?: SalaryType;
        salaryRate?: number;
        joiningDate?: string;
      };
    }
  | {
      type: 'pending_clarification';
      rawCommand: string;
      entityType: 'customer' | 'employee';
      candidates: Array<{ id: string; full_name: string; permanent_code: string }>;
      language: LanguageCode;
      replyScript: ReplyScript;
    }
  | {
      type: 'pending_confirmation';
      rawCommand: string;
      resolvedEntityId?: string;
      language: LanguageCode;
      replyScript: ReplyScript;
    }
  | {
      type: 'pending_undo';
      rawCommand: string;
      candidates: Array<{
        auditId: string;
        label: string;
        intent: string;
        date: string;
      }>;
      language: LanguageCode;
      replyScript: ReplyScript;
    }
  | {
      type: 'correct_transaction';
      step: 'select_entry' | 'ask_new_value';
      language: LanguageCode;
      replyScript: ReplyScript;
      reason: string;
      target?: {
        recordType: 'customer_transaction' | 'employee_ledger';
        recordId: string;
        personId: string;
        personName: string;
        txType: string;
        unitPrice?: number;
        entrySummary: string;
      };
      candidates?: Array<{
        recordType: 'customer_transaction' | 'employee_ledger';
        recordId: string;
        personId: string;
        personName: string;
        txType: string;
        unitPrice?: number;
        entrySummary: string;
      }>;
    };

export interface SessionContext {
  lastCustomerId?: string;
  lastCustomerName?: string;
  lastEmployeeId?: string;
  lastEmployeeName?: string;
  lastProductName?: string;
  lastTxDate?: string;
  lastIntent?: string;
  lastAuditId?: string;
}

export interface ChatMessageRecord {
  id: string;
  session_id: string;
  business_id: string;
  user_id: string;
  sender: 'user' | 'vaani';
  text: string;
  language: LanguageCode;
  reply_script: ReplyScript;
  intent: string;
  status: string;
  audit_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

function parseJsonVal<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export async function getOrCreateChatSession(businessId: string, userId: string): Promise<{
  id: string;
  activeFlow: GuidedFlowState | null;
  context: SessionContext;
}> {
  const existing = await query<{ id: string; active_flow: unknown; context_json: unknown }>(
    `SELECT id, active_flow, context_json FROM conversation_sessions WHERE business_id = $1 AND user_id = $2`,
    [businessId, userId]
  );
  if (existing.rows.length > 0) {
    return {
      id: existing.rows[0].id,
      activeFlow: parseJsonVal<GuidedFlowState | null>(existing.rows[0].active_flow, null),
      context: parseJsonVal<SessionContext>(existing.rows[0].context_json, {}),
    };
  }

  const id = `csess-${crypto.randomUUID().slice(0, 10)}`;
  await query(
    `INSERT INTO conversation_sessions (id, business_id, user_id, active_flow, context_json)
     VALUES ($1, $2, $3, NULL, '{}'::jsonb)
     ON CONFLICT (business_id, user_id) DO NOTHING`,
    [id, businessId, userId]
  );

  const reread = await query<{ id: string; active_flow: unknown; context_json: unknown }>(
    `SELECT id, active_flow, context_json FROM conversation_sessions WHERE business_id = $1 AND user_id = $2`,
    [businessId, userId]
  );
  return {
    id: reread.rows[0].id,
    activeFlow: parseJsonVal<GuidedFlowState | null>(reread.rows[0].active_flow, null),
    context: parseJsonVal<SessionContext>(reread.rows[0].context_json, {}),
  };
}

export async function setActiveFlow(
  businessId: string,
  userId: string,
  flow: GuidedFlowState | null
): Promise<void> {
  const sess = await getOrCreateChatSession(businessId, userId);
  await query(
    `UPDATE conversation_sessions
     SET active_flow = $1::jsonb, updated_at = NOW()
     WHERE id = $2 AND business_id = $3`,
    [flow ? JSON.stringify(flow) : null, sess.id, businessId]
  );
}

export async function updateSessionContext(
  businessId: string,
  userId: string,
  patch: Partial<SessionContext>
): Promise<SessionContext> {
  const sess = await getOrCreateChatSession(businessId, userId);
  const next: SessionContext = { ...sess.context, ...patch };
  await query(
    `UPDATE conversation_sessions
     SET context_json = $1::jsonb, updated_at = NOW()
     WHERE id = $2 AND business_id = $3`,
    [JSON.stringify(next), sess.id, businessId]
  );
  return next;
}

export async function appendChatMessage(params: {
  businessId: string;
  userId: string;
  sender: 'user' | 'vaani';
  text: string;
  language?: LanguageCode;
  replyScript?: ReplyScript;
  intent?: string;
  status?: string;
  auditId?: string | null;
  payload?: Record<string, unknown>;
}): Promise<ChatMessageRecord> {
  const sess = await getOrCreateChatSession(params.businessId, params.userId);
  const id = `cmsg-${crypto.randomUUID().slice(0, 10)}`;
  await query(
    `INSERT INTO conversation_messages
       (id, session_id, business_id, user_id, sender, text, language, reply_script, intent, status, audit_id, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
    [
      id,
      sess.id,
      params.businessId,
      params.userId,
      params.sender,
      params.text,
      params.language ?? 'en',
      params.replyScript ?? 'latin',
      params.intent ?? '',
      params.status ?? 'executed',
      params.auditId ?? null,
      JSON.stringify(params.payload ?? {}),
    ]
  );

  const rowRes = await query<Record<string, unknown>>('SELECT * FROM conversation_messages WHERE id = $1', [id]);
  const r = rowRes.rows[0];
  return {
    id: String(r.id),
    session_id: String(r.session_id),
    business_id: String(r.business_id),
    user_id: String(r.user_id),
    sender: String(r.sender) as 'user' | 'vaani',
    text: String(r.text),
    language: String(r.language) as LanguageCode,
    reply_script: String(r.reply_script) as ReplyScript,
    intent: String(r.intent ?? ''),
    status: String(r.status ?? 'executed'),
    audit_id: r.audit_id ? String(r.audit_id) : null,
    payload: parseJsonVal<Record<string, unknown>>(r.payload, {}),
    created_at: String(r.created_at),
  };
}

export async function getChatMessages(
  businessId: string,
  userId: string,
  limit = 100
): Promise<{ messages: ChatMessageRecord[]; activeFlow: GuidedFlowState | null }> {
  const sess = await getOrCreateChatSession(businessId, userId);
  const res = await query<Record<string, unknown>>(
    `SELECT * FROM (
       SELECT * FROM conversation_messages
       WHERE business_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT $3
     ) sub
     ORDER BY created_at ASC`,
    [businessId, userId, limit]
  );
  return {
    activeFlow: sess.activeFlow,
    messages: res.rows.map((r) => ({
      id: String(r.id),
      session_id: String(r.session_id),
      business_id: String(r.business_id),
      user_id: String(r.user_id),
      sender: String(r.sender) as 'user' | 'vaani',
      text: String(r.text),
      language: String(r.language) as LanguageCode,
      reply_script: String(r.reply_script) as ReplyScript,
      intent: String(r.intent ?? ''),
      status: String(r.status ?? 'executed'),
      audit_id: r.audit_id ? String(r.audit_id) : null,
      payload: parseJsonVal<Record<string, unknown>>(r.payload, {}),
      created_at: String(r.created_at),
    })),
  };
}

export async function clearChatSession(businessId: string, userId: string): Promise<void> {
  await setActiveFlow(businessId, userId, null);
}
