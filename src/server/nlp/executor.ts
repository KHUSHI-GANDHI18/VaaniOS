import crypto from 'node:crypto';
import { query } from '../../db/client.ts';
import {
  correctCustomerTransaction,
  correctEmployeeLedgerEntry,
  findReversibleAuditEntries,
  getSinglePersonHistory,
  recordAuditEvent,
  reverseAuditAction,
} from '../services/audit.ts';
import {
  appendChatMessage,
  getChatMessages,
  getOrCreateChatSession,
  GuidedFlowState,
  SessionContext,
  setActiveFlow,
  updateSessionContext,
} from '../services/chat.ts';
import {
  addEntityContact,
  listEntityContacts,
  maskRawPhoneString,
  parsePhoneParts,
} from '../services/contacts.ts';
import {
  addPersonAlias,
  createCustomerRecord,
  createEmployeeRecord,
  listPeopleWithAliases,
  PersonRecord,
  resolvePerson,
  SalaryType,
} from '../services/identity.ts';
import {
  calculateEmployeePayrollBreakdown,
  generateBillOrStatement,
  generateBusinessReport,
  generateMonthlyBill,
  getCustomerBalance,
  getCustomerLedger,
  getEmployeeDetails,
  listProducts,
  markEmployeeAttendance,
  recordBusinessExpense,
  recordCustomerDelivery,
  recordCustomerPayment,
  recordEmployeeLedgerEntry,
  resolveProduct,
  searchBusinessRecords,
  searchEmployeeAttendance,
  upsertProduct,
} from '../services/operations.ts';
import {
  detectLanguage,
  detectReplyScript,
  getLanguagePack,
  LanguageCode,
  normalizeDigits,
} from './languages.ts';
import {
  AiParseContext,
  AiStatus,
  cleanPersonName,
  getAiStatus,
  parseCommand,
  ParsedCommand,
  parseNaturalDate,
  parseSpokenNumber,
} from './parser.ts';

export interface CommandExecutionResult {
  status: 'executed' | 'needs_clarification' | 'needs_confirmation' | 'error';
  language: LanguageCode;
  intent: string;
  parserSource: string;
  reply: string;
  auditId?: string;
  aiStatus?: AiStatus;
  guidedStep?: {
    type: string;
    step: string;
    skippable?: boolean;
    options?: string[];
  };
  candidates?: Array<{
    id: string;
    permanent_code: string;
    full_name: string;
    preferred_name: string;
    phone: string;
    masked_phone: string;
    entityType: 'customer' | 'employee';
  }>;
  pendingAction?: {
    rawCommand: string;
    parsed: ParsedCommand;
    resolvedEntityId?: string;
    confirmReason?: string;
  };
  data?: Record<string, unknown>;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SKIP_RE = /^(?:skip|pass|none|nahi|nai|na|chhod\s*do|chhodo|chodo|aage|next|rehne\s*do|no\s*thanks|nothing|skip\s*karo|skip\s*kari\s*do)$/i;
const CANCEL_RE = /^(?:cancel(?:\s+this)?|abort|stop|ruko|bandh\s*karo|band\s*karo|chhodo\s*sab|exit|quit|rehne\s*do|rehn\s*do|nahi[\s,]+cancel(?:\s*karo)?|aa\s+command\s+cancel(?:\s*karo)?|mat\s*karo|nathi\s+karvu)$/i;
const DONE_RE = /^(?:done|save|finish|bas|ho\s*gaya|save\s*karo|complete)$/i;
const YES_RE = /^(?:yes|yep|yeah|ok|okay|confirm|haan|ha|ji|kar\s*do|theek\s*hai|sahi|haa)$/i;

function isStepSkipCommand(raw: string, step: string): boolean {
  if (SKIP_RE.test(raw)) return true;
  const cleaned = normalizeDigits(raw).trim().toLowerCase();
  const hasSkipWord = /\b(skip|chhod\s*do|chhodo|chodo|rehne\s*do|rehn\s*do|aage\s*badho|nathi|no\s+mobile|no\s+phone|no\s+number|nahi\s+(?:hai|chahiye))\b/i.test(cleaned);
  if (!hasSkipWord) return false;
  if (step === 'ask_mobile') {
    return /\b(mobile|phone|number|no|contact|skip)\b/i.test(cleaned);
  }
  if (step === 'ask_address' || step === 'ask_balance' || step === 'ask_notes' || step === 'ask_joining_date') {
    return true;
  }
  return false;
}

interface AuditMeta {
  interpretedAction: string;
  structuredAction?: Record<string, unknown>;
  dbOperation?: string;
  savedResult?: string;
  entityType?: string;
  customerId?: string;
  customerNameSnapshot?: string;
  employeeId?: string;
  employeeNameSnapshot?: string;
  productId?: string;
  productNameSnapshot?: string;
  linkedRecordType?: string;
  linkedRecordId?: string;
  beforeValues?: Record<string, unknown> | null;
  afterValues?: Record<string, unknown> | null;
}

async function logCommandAndAudit(params: {
  businessId: string;
  userId: string;
  rawText: string;
  language: LanguageCode;
  intent: string;
  parserSource: string;
  status: 'executed' | 'needs_clarification' | 'needs_confirmation' | 'error';
  replyText: string;
  payload?: Record<string, unknown>;
  audit: AuditMeta;
}): Promise<string> {
  const commandLogId = `cmd-${crypto.randomUUID().slice(0, 10)}`;
  await query(
    `INSERT INTO command_logs (id, business_id, user_id, raw_text, detected_language, intent, parser_source, status, reply_text, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      commandLogId,
      params.businessId,
      params.userId,
      params.rawText,
      params.language,
      params.intent,
      params.parserSource,
      params.status,
      params.replyText,
      JSON.stringify(params.payload ?? {}),
    ]
  );

  const aud = await recordAuditEvent({
    businessId: params.businessId,
    userId: params.userId,
    commandLogId,
    source: 'voice',
    originalCommand: params.rawText,
    detectedLanguage: params.language,
    interpretedIntent: params.intent,
    interpretedAction: params.audit.interpretedAction,
    structuredAction: params.audit.structuredAction ?? {},
    dbOperation: params.audit.dbOperation ?? '',
    savedResult: params.audit.savedResult ?? params.replyText,
    entityType: params.audit.entityType ?? '',
    customerId: params.audit.customerId,
    customerNameSnapshot: params.audit.customerNameSnapshot,
    employeeId: params.audit.employeeId,
    employeeNameSnapshot: params.audit.employeeNameSnapshot,
    productId: params.audit.productId,
    productNameSnapshot: params.audit.productNameSnapshot,
    linkedRecordType: params.audit.linkedRecordType,
    linkedRecordId: params.audit.linkedRecordId,
    beforeValues: params.audit.beforeValues ?? null,
    afterValues: params.audit.afterValues ?? null,
    status: params.status,
  });

  return aud.id;
}

function parsePhoneInput(raw: string): string | null {
  const normalized = normalizeDigits(raw).trim();
  const digits = normalized.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  if (normalized.startsWith('+')) return normalized.replace(/\s+/g, ' ');
  if (digits.length === 10) return `+91 ${digits}`;
  return `+${digits}`;
}

function parseNumberInput(raw: string): number | null {
  const normalized = normalizeDigits(raw).replace(/,/g, '');
  const m = normalized.match(/-?\d+(?:\.\d+)?/);
  if (m) {
    const n = Number(m[0]);
    return Number.isFinite(n) ? n : null;
  }
  return parseSpokenNumber(normalized);
}

function parseSalaryTypeInput(raw: string): SalaryType | null {
  const s = raw.toLowerCase();
  if (/\b(month|monthly|mahine|masik)\b/.test(s)) return 'monthly';
  if (/\b(day|daily|roz|roj|dihadi)\b/.test(s)) return 'daily';
  if (/\b(hour|hourly|ghante|ghanta)\b/.test(s)) return 'hourly';
  return null;
}

function parseDateInput(raw: string): string | null {
  const trimmed = normalizeDigits(raw).trim().toLowerCase();
  if (/^(today|aaj|aaje|skip|default|now)$/.test(trimmed)) {
    return new Date().toISOString().slice(0, 10);
  }
  const nat = parseNaturalDate(raw);
  if (nat) return nat;
  const iso = trimmed.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const dmy = trimmed.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
}

function toIsoDateOnly(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

interface EditableCandidate {
  recordType: 'customer_transaction' | 'employee_ledger';
  recordId: string;
  personId: string;
  personName: string;
  txType: string;
  unitPrice?: number;
  amount: number;
  quantity: number;
  date: string;
  entrySummary: string;
}

function resolveDateFilterIso(dateFilter?: string): string | undefined {
  if (!dateFilter) return undefined;
  const norm = dateFilter.trim().toLowerCase();
  const today = new Date();
  if (norm === 'today' || norm === 'aaj' || norm === 'aaje') {
    return today.toISOString().slice(0, 10);
  }
  if (norm === 'yesterday' || norm === 'kal' || norm === 'gaikal') {
    const d = new Date(today);
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  if (norm === 'parso' || norm === 'parson') {
    const d = new Date(today);
    d.setDate(d.getDate() - 2);
    return d.toISOString().slice(0, 10);
  }
  return parseNaturalDate(norm) || (/^\d{4}-\d{2}-\d{2}$/.test(norm) ? norm : undefined);
}

async function listRecentEditableEntries(
  businessId: string,
  personFilter?: string,
  txTypeFilter?: string,
  dateFilter?: string
): Promise<EditableCandidate[]> {
  const out: EditableCandidate[] = [];
  const targetDateIso = resolveDateFilterIso(dateFilter);

  if (!txTypeFilter || txTypeFilter === 'delivery' || txTypeFilter === 'payment') {
    const txRes = await query<Record<string, unknown>>(
      `SELECT t.id, t.customer_id, t.tx_type, t.product_name_snapshot, t.unit_snapshot, t.quantity, t.unit_price_snapshot, t.amount, t.tx_date, c.full_name AS customer_name
       FROM customer_transactions t
       JOIN customers c ON c.id = t.customer_id
       WHERE t.business_id = $1 AND t.tx_type IN ('delivery', 'payment')
       ORDER BY t.created_at DESC
       LIMIT 25`,
      [businessId]
    );
    for (const r of txRes.rows) {
      const txType = String(r.tx_type);
      if (txTypeFilter && txType !== txTypeFilter) continue;
      const personName = String(r.customer_name);
      if (personFilter && !personName.toLowerCase().includes(personFilter.toLowerCase())) continue;
      const amt = Number(r.amount);
      const qty = Number(r.quantity);
      const unitPrice = Number(r.unit_price_snapshot);
      const date = toIsoDateOnly(r.tx_date);
      if (targetDateIso && date !== targetDateIso) continue;
      const entrySummary =
        txType === 'delivery'
          ? `${personName}: ${qty} ${String(r.unit_snapshot || '')} ${String(r.product_name_snapshot || '')} (₹${amt}, ${date})`.replace(/\s+/g, ' ')
          : `${personName}: Payment ₹${amt} (${date})`;
      out.push({
        recordType: 'customer_transaction',
        recordId: String(r.id),
        personId: String(r.customer_id),
        personName,
        txType,
        unitPrice: unitPrice > 0 ? unitPrice : undefined,
        amount: amt,
        quantity: qty,
        date,
        entrySummary,
      });
    }
  }

  if (!txTypeFilter || txTypeFilter === 'advance') {
    const ledRes = await query<Record<string, unknown>>(
      `SELECT l.id, l.employee_id, l.entry_type, l.amount, l.entry_date, l.notes, e.full_name AS employee_name
       FROM employee_ledger l
       JOIN employees e ON e.id = l.employee_id
       WHERE l.business_id = $1
       ORDER BY l.created_at DESC
       LIMIT 15`,
      [businessId]
    );
    for (const r of ledRes.rows) {
      if (String(r.notes ?? '').startsWith('[REVERSED]')) continue;
      const personName = String(r.employee_name);
      if (personFilter && !personName.toLowerCase().includes(personFilter.toLowerCase())) continue;
      const amt = Number(r.amount);
      const entryType = String(r.entry_type);
      const date = toIsoDateOnly(r.entry_date);
      if (targetDateIso && date !== targetDateIso) continue;
      out.push({
        recordType: 'employee_ledger',
        recordId: String(r.id),
        personId: String(r.employee_id),
        personName,
        txType: entryType,
        amount: amt,
        quantity: 0,
        date,
        entrySummary: `${personName}: ${entryType.replace('_', ' ')} ₹${amt} (${date})`,
      });
    }
  }

  return out;
}

async function buildAiContext(
  businessId: string,
  userId: string,
  sessionContext: SessionContext
): Promise<AiParseContext> {
  try {
    const [bizRes, customers, employees, products, chat] = await Promise.all([
      query<{ name: string; business_type: string }>('SELECT name, business_type FROM businesses WHERE id = $1', [businessId]),
      listPeopleWithAliases(businessId, 'customer', false),
      listPeopleWithAliases(businessId, 'employee', false),
      listProducts(businessId, false),
      getChatMessages(businessId, userId, 10),
    ]);
    return {
      businessName: bizRes.rows[0]?.name || 'VaaniOS',
      businessType: bizRes.rows[0]?.business_type || 'dairy',
      customers: customers.map((c) => ({
        id: c.id,
        code: c.permanent_code,
        fullName: c.full_name,
        preferredName: c.preferred_name,
        aliases: c.aliases.map((a) => a.alias),
      })),
      employees: employees.map((e) => ({
        id: e.id,
        code: e.permanent_code,
        fullName: e.full_name,
        preferredName: e.preferred_name,
        role: e.role,
        aliases: e.aliases.map((a) => a.alias),
      })),
      products: products.map((p) => ({ id: p.id, name: p.name, unit: p.unit, price: p.price })),
      recentMessages: chat.messages.map((m) => ({
        sender: m.sender,
        text: m.text,
        intent: m.intent,
      })),
      sessionContext: {
        lastCustomerId: sessionContext.lastCustomerId,
        lastCustomerName: sessionContext.lastCustomerName,
        lastEmployeeId: sessionContext.lastEmployeeId,
        lastEmployeeName: sessionContext.lastEmployeeName,
        lastProductName: sessionContext.lastProductName,
        lastTxDate: sessionContext.lastTxDate,
        lastIntent: sessionContext.lastIntent,
      },
    };
  } catch {
    return {};
  }
}

export async function executeVoiceCommand(params: {
  businessId: string;
  userId: string;
  rawText: string;
  autoMode?: boolean;
  confirmed?: boolean;
  resolvedPersonId?: string;
  skipUserBubble?: boolean;
}): Promise<CommandExecutionResult> {
  const autoMode = params.autoMode !== false;
  const rawTrimmed = params.rawText.trim();
  const session = await getOrCreateChatSession(params.businessId, params.userId);
  const inputLang = detectLanguage(rawTrimmed);
  const inputScript = detectReplyScript(rawTrimmed);

  if (!params.skipUserBubble && !params.confirmed && !params.resolvedPersonId) {
    await appendChatMessage({
      businessId: params.businessId,
      userId: params.userId,
      sender: 'user',
      text: rawTrimmed,
      language: inputLang,
      replyScript: inputScript,
    });
  }

  if (
    (params.confirmed || params.resolvedPersonId) &&
    (session.activeFlow?.type === 'pending_clarification' || session.activeFlow?.type === 'pending_confirmation')
  ) {
    await setActiveFlow(params.businessId, params.userId, null);
  }

  const finish = async (
    res: CommandExecutionResult,
    audit: AuditMeta,
    nextFlow: GuidedFlowState | null | undefined = undefined,
    precomputedAuditId?: string
  ): Promise<CommandExecutionResult> => {
    if (nextFlow !== undefined) {
      await setActiveFlow(params.businessId, params.userId, nextFlow);
    }

    const auditId =
      precomputedAuditId ??
      (await logCommandAndAudit({
        businessId: params.businessId,
        userId: params.userId,
        rawText: rawTrimmed,
        language: res.language,
        intent: res.intent,
        parserSource: res.parserSource,
        status: res.status,
        replyText: res.reply,
        payload: res.data,
        audit,
      }));

    if (
      res.status === 'executed' &&
      res.intent !== 'DEACTIVATE_CUSTOMER' &&
      res.intent !== 'DEACTIVATE_EMPLOYEE' &&
      res.intent !== 'UNDO_LAST_ACTION' &&
      res.intent !== 'CHAT_RESPONSE'
    ) {
      const isEditableRecordAudit = Boolean(
        audit.linkedRecordId &&
          (audit.linkedRecordType === 'customer_transaction' || audit.linkedRecordType === 'employee_ledger')
      );
      const contextPatch: Partial<SessionContext> = {
        lastIntent: res.intent,
        ...(audit.productNameSnapshot ? { lastProductName: audit.productNameSnapshot } : {}),
        ...(typeof audit.afterValues?.tx_date === 'string' ? { lastTxDate: audit.afterValues.tx_date } : {}),
        ...(isEditableRecordAudit ? { lastAuditId: auditId } : {}),
      };
      if (audit.customerId) {
        await updateSessionContext(params.businessId, params.userId, {
          ...contextPatch,
          lastCustomerId: audit.customerId,
          lastCustomerName: audit.customerNameSnapshot || '',
        });
      } else if (audit.employeeId) {
        await updateSessionContext(params.businessId, params.userId, {
          ...contextPatch,
          lastEmployeeId: audit.employeeId,
          lastEmployeeName: audit.employeeNameSnapshot || '',
        });
      }
    }

    await appendChatMessage({
      businessId: params.businessId,
      userId: params.userId,
      sender: 'vaani',
      text: res.reply,
      language: res.language,
      replyScript: inputScript,
      intent: res.intent,
      status: res.status,
      auditId,
      payload: {
        ...(res.data ?? {}),
        candidates: res.candidates,
        pendingAction: res.pendingAction,
        guidedStep: res.guidedStep,
      },
    });

    const aiStatus = await getAiStatus();
    return { ...res, auditId, aiStatus };
  };

  // =========================================================================
  // 1. ACTIVE CONVERSATIONAL FLOW HANDLER (Multi-Turn Guided Setup / Clarify)
  // =========================================================================
  if (session.activeFlow && !params.confirmed && !params.resolvedPersonId) {
    const flow = session.activeFlow;
    const flowLang = flow.language || inputLang;
    const flowPack = getLanguagePack(flowLang, flow.replyScript || inputScript);

    const currentStep = 'step' in flow ? flow.step : '';
    const isSkipHere = Boolean(currentStep && isStepSkipCommand(rawTrimmed, currentStep));

    // Check if user uttered a brand-new high-signal command while inside guided registration
    const isShortSlotAnswer =
      isSkipHere ||
      /^(?:\+?\d[\d\s,.-]*|monthly|daily|hourly|today|yesterday|aaj|kal|skip|pass|none|done|save|finish|\d{1,2}\s+[a-z]+(?:\s+\d{4})?)$/i.test(
        rawTrimmed
      );
    const maybeNewCmd = isShortSlotAnswer ? null : await parseCommand(rawTrimmed);
    if (CANCEL_RE.test(rawTrimmed) || maybeNewCmd?.intent === 'CANCEL_ACTION') {
      const cancelPack = getLanguagePack(inputLang || flowLang, inputScript || flow.replyScript);
      return finish(
        {
          status: 'executed',
          language: inputLang || flowLang,
          intent: 'CANCEL_ACTION',
          parserSource: 'deterministic',
          reply: cancelPack.replies.cancelledAction(),
        },
        {
          interpretedAction: `Cancelled active ${flow.type} conversational flow`,
          structuredAction: { flowType: flow.type },
          dbOperation: 'NONE',
          savedResult: 'Conversational flow cancelled cleanly with zero partial records',
        },
        null
      );
    }

    // 1a. Pending Confirmation reply via text ("yes" / "no")
    if (flow.type === 'pending_confirmation') {
      await setActiveFlow(params.businessId, params.userId, null);
      if (YES_RE.test(rawTrimmed)) {
        return executeVoiceCommand({
          businessId: params.businessId,
          userId: params.userId,
          rawText: flow.rawCommand,
          autoMode,
          confirmed: true,
          resolvedPersonId: flow.resolvedEntityId,
          skipUserBubble: true,
        });
      }
      if (/^(?:no|nahi|na|cancel)$/i.test(rawTrimmed)) {
        return finish(
          {
            status: 'executed',
            language: flowLang,
            intent: 'CANCEL_ACTION',
            parserSource: 'deterministic',
            reply: flowPack.replies.cancelledAction(),
          },
          {
            interpretedAction: 'Owner declined pending confirmation via chat reply',
            structuredAction: { rawCommand: flow.rawCommand },
            dbOperation: 'NONE',
            savedResult: 'Action cancelled',
          },
          null
        );
      }
      // Otherwise fall through to normal parsing of the new command
    }

    // 1b. Pending Clarification reply via text ("1", "2", or name)
    if (flow.type === 'pending_clarification') {
      const idxMatch = rawTrimmed.match(/^(\d)$/);
      let chosen = idxMatch ? flow.candidates[Number(idxMatch[1]) - 1] : undefined;
      if (!chosen) {
        const lower = rawTrimmed.toLowerCase();
        chosen = flow.candidates.find(
          (c) =>
            c.full_name.toLowerCase() === lower ||
            c.permanent_code.toLowerCase() === lower ||
            c.full_name.toLowerCase().includes(lower)
        );
      }
      if (chosen) {
        await setActiveFlow(params.businessId, params.userId, null);
        return executeVoiceCommand({
          businessId: params.businessId,
          userId: params.userId,
          rawText: flow.rawCommand,
          autoMode,
          resolvedPersonId: chosen.id,
          skipUserBubble: true,
        });
      }
      // If user uttered a completely different command, clear old clarification and parse new command
      await setActiveFlow(params.businessId, params.userId, null);
    }

    const highSignalBreakout = new Set([
      'GUIDED_CREATE_CUSTOMER',
      'GUIDED_CREATE_EMPLOYEE',
      'RECORD_DELIVERY',
      'RECORD_PAYMENT',
      'GET_CUSTOMER_BALANCE',
      'GET_CUSTOMER_BILL',
      'GET_CUSTOMER_HISTORY',
      'GENERATE_STATEMENT',
      'MARK_ATTENDANCE',
      'SEARCH_ATTENDANCE',
      'CONFIGURE_SALARY',
      'VIEW_SALARY_HISTORY',
      'UPDATE_EMPLOYEE_JOINING_DATE',
      'RECORD_EXPENSE',
      'SEARCH_RECORDS',
      'GENERATE_REPORT',
      'UNDO_LAST_ACTION',
      'CORRECT_TRANSACTION',
      'DEACTIVATE_CUSTOMER',
      'DEACTIVATE_EMPLOYEE',
    ]);

    // 1c. Pending Filtered Undo selection
    if (flow.type === 'pending_undo') {
      const idxMatch = rawTrimmed.match(/^(\d)$/);
      let chosen = idxMatch ? flow.candidates[Number(idxMatch[1]) - 1] : undefined;
      if (!chosen) {
        const lower = rawTrimmed.toLowerCase();
        chosen = flow.candidates.find(
          (c) =>
            c.auditId.toLowerCase() === lower ||
            c.label.toLowerCase().includes(lower) ||
            lower.includes(c.label.toLowerCase())
        );
      }
      if (chosen) {
        await setActiveFlow(params.businessId, params.userId, null);
        const commandLogId = `cmd-${crypto.randomUUID().slice(0, 10)}`;
        await query(
          `INSERT INTO command_logs (id, business_id, user_id, raw_text, detected_language, intent, parser_source, status, reply_text, payload)
           VALUES ($1, $2, $3, $4, $5, 'UNDO_LAST_ACTION', 'deterministic', 'executed', '', '{}'::jsonb)`,
          [commandLogId, params.businessId, params.userId, rawTrimmed, flowLang]
        );
        const undone = await reverseAuditAction({
          businessId: params.businessId,
          userId: params.userId,
          targetAuditId: chosen.auditId,
          rawCommand: `${flow.rawCommand} -> ${rawTrimmed}`,
          language: flowLang,
          commandLogId,
        });
        const replyText = flowPack.replies.undoExecuted(undone.summary);
        await query(`UPDATE command_logs SET reply_text = $1 WHERE id = $2`, [replyText, commandLogId]);
        return finish(
          {
            status: 'executed',
            language: flowLang,
            intent: 'UNDO_LAST_ACTION',
            parserSource: 'deterministic',
            reply: replyText,
            data: {
              reversedAuditId: chosen.auditId,
              compensatingRecordId: undone.compensatingRecordId,
              summary: undone.summary,
            },
          },
          {
            interpretedAction: `Reverse selected entry: ${undone.summary}`,
            dbOperation: 'Compensating reversal (original audit preserved)',
            savedResult: `Reversed ${undone.summary}`,
          },
          null,
          undone.auditLogId
        );
      }
      if (maybeNewCmd && highSignalBreakout.has(maybeNewCmd.intent)) {
        await setActiveFlow(params.businessId, params.userId, null);
      } else {
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'UNDO_LAST_ACTION',
            parserSource: 'deterministic',
            reply: flowPack.replies.undoClarifyMultiple(),
            data: {
              actionChoices: flow.candidates.map((c, idx) => ({
                id: c.auditId,
                label: `${idx + 1}. ${c.label}`,
                value: String(idx + 1),
              })),
            },
          },
          { interpretedAction: 'Awaiting filtered undo selection', dbOperation: 'NONE' },
          flow
        );
      }
    }

    // 1d. Guided Transaction Correction flow
    if (flow.type === 'correct_transaction') {
      if (flow.step === 'select_entry') {
        const list = flow.candidates ?? [];
        const idxMatch = rawTrimmed.match(/^(\d+)/);
        let chosen = idxMatch ? list[Number(idxMatch[1]) - 1] : undefined;
        if (!chosen) {
          const lower = rawTrimmed.toLowerCase();
          chosen = list.find(
            (c) =>
              c.recordId.toLowerCase() === lower ||
              c.personName.toLowerCase().includes(lower) ||
              c.entrySummary.toLowerCase().includes(lower)
          );
        }
        if (chosen) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'CORRECT_TRANSACTION',
              parserSource: 'deterministic',
              reply: flowPack.replies.askCorrectionValue(chosen.entrySummary),
              guidedStep: { type: 'correct_transaction', step: 'ask_new_value', skippable: false, options: ['Cancel'] },
            },
            {
              interpretedAction: `Selected entry "${chosen.entrySummary}" for correction; awaiting corrected value`,
              dbOperation: 'NONE',
            },
            {
              ...flow,
              step: 'ask_new_value',
              target: chosen,
            }
          );
        }
        if (maybeNewCmd && highSignalBreakout.has(maybeNewCmd.intent)) {
          await setActiveFlow(params.businessId, params.userId, null);
        } else {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'CORRECT_TRANSACTION',
              parserSource: 'deterministic',
              reply: flowPack.replies.askCorrectionTarget(),
              data: {
                actionChoices: list.map((c, idx) => ({
                  id: c.recordId,
                  label: `${idx + 1}. ${c.entrySummary}`,
                  value: String(idx + 1),
                })),
              },
            },
            { interpretedAction: 'Awaiting entry selection for correction', dbOperation: 'NONE' },
            flow
          );
        }
      }

      if (flow.step === 'ask_new_value' && flow.target) {
        if (maybeNewCmd && highSignalBreakout.has(maybeNewCmd.intent) && maybeNewCmd.intent !== 'CORRECT_TRANSACTION') {
          await setActiveFlow(params.businessId, params.userId, null);
        } else {
          const target = flow.target;
          const userRow = await query<{ name: string }>('SELECT name FROM users WHERE id = $1', [params.userId]);
          const userName = userRow.rows[0]?.name || 'Owner';
          const reason = flow.reason || `Voice correction: ${rawTrimmed}`;

          const parsedDateVal = maybeNewCmd?.txDate || parseDateInput(rawTrimmed);
          const newVal = parseNumberInput(rawTrimmed);

          if (parsedDateVal && newVal === null && target.recordType === 'customer_transaction') {
            const corr = await correctCustomerTransaction({
              businessId: params.businessId,
              customerId: target.personId,
              txId: target.recordId,
              userId: params.userId,
              userName,
              reason,
              txDate: parsedDateVal,
            });
            const summaryText = `${target.personName} entry date updated from ${String(corr.beforeValues.tx_date)} to ${String(corr.afterValues.tx_date)}`;
            return finish(
              {
                status: 'executed',
                language: flowLang,
                intent: 'CORRECT_TRANSACTION',
                parserSource: maybeNewCmd?.parserSource || 'deterministic',
                reply: flowPack.replies.correctionApplied(summaryText),
                data: { correction: corr, customerId: target.personId },
              },
              {
                interpretedAction: `Corrected customer transaction ${target.recordId} date: ${summaryText}`,
                dbOperation: 'UPDATE customer_transactions + INSERT record_corrections',
                savedResult: summaryText,
                customerId: target.personId,
                customerNameSnapshot: target.personName,
              },
              null,
              corr.auditLogId
            );
          }

          if (newVal === null || newVal <= 0) {
            return finish(
              {
                status: 'needs_clarification',
                language: flowLang,
                intent: 'CORRECT_TRANSACTION',
                parserSource: 'deterministic',
                reply: flowPack.replies.invalidNumberPrompt(),
                guidedStep: { type: 'correct_transaction', step: 'ask_new_value', skippable: false, options: ['Cancel'] },
              },
              { interpretedAction: 'Invalid correction number — re-prompting', dbOperation: 'NONE' },
              flow
            );
          }

          if (target.recordType === 'customer_transaction') {
            const explicitQty = /\b(litre|liter|ltr|l|kg|pack|packs|packet|bottle|bottles|piece|pcs|qty|quantity)\b/i.test(rawTrimmed);
            const explicitAmt = /\b(rs|inr|₹|rupaye|rupiya|rupees|amount|bill)\b/i.test(rawTrimmed);
            const useQty =
              target.txType === 'delivery' &&
              (explicitQty || (!explicitAmt && Boolean(target.unitPrice && target.unitPrice > 20 && newVal <= 20)));

            const corr = await correctCustomerTransaction({
              businessId: params.businessId,
              customerId: target.personId,
              txId: target.recordId,
              userId: params.userId,
              userName,
              reason,
              quantity: useQty ? newVal : undefined,
              amount: useQty ? undefined : newVal,
              txDate: parsedDateVal || undefined,
            });
            const summaryText = useQty
              ? `${target.personName} quantity updated to ${newVal} (₹${Number(corr.afterValues.amount)})`
              : `${target.personName} amount updated from ₹${Number(corr.beforeValues.amount)} to ₹${Number(corr.afterValues.amount)}`;
            return finish(
              {
                status: 'executed',
                language: flowLang,
                intent: 'CORRECT_TRANSACTION',
                parserSource: 'deterministic',
                reply: flowPack.replies.correctionApplied(summaryText),
                data: { correction: corr, customerId: target.personId },
              },
              {
                interpretedAction: `Corrected customer transaction ${target.recordId}: ${summaryText}`,
                dbOperation: 'UPDATE customer_transactions + INSERT record_corrections',
                savedResult: summaryText,
                customerId: target.personId,
                customerNameSnapshot: target.personName,
              },
              null,
              corr.auditLogId
            );
          } else {
            const corr = await correctEmployeeLedgerEntry({
              businessId: params.businessId,
              employeeId: target.personId,
              entryId: target.recordId,
              userId: params.userId,
              userName,
              reason,
              amount: newVal,
            });
            const summaryText = `${target.personName} ${target.txType.replace('_', ' ')} updated to ₹${newVal}`;
            return finish(
              {
                status: 'executed',
                language: flowLang,
                intent: 'CORRECT_TRANSACTION',
                parserSource: 'deterministic',
                reply: flowPack.replies.correctionApplied(summaryText),
                data: { correction: corr, employeeId: target.personId },
              },
              {
                interpretedAction: `Corrected employee ledger ${target.recordId}: ${summaryText}`,
                dbOperation: 'UPDATE employee_ledger + INSERT record_corrections',
                savedResult: summaryText,
                employeeId: target.personId,
                employeeNameSnapshot: target.personName,
              },
              null,
              corr.auditLogId
            );
          }
        }
      }
    }

    if (maybeNewCmd && highSignalBreakout.has(maybeNewCmd.intent) && !/^\+?\d[\d\s-]{5,}$/.test(rawTrimmed)) {
      await setActiveFlow(params.businessId, params.userId, null);
      // Continue below into switch(parsed.intent)
    } else if (flow.type === 'register_customer') {
      const draft = { ...flow.draft };

      const saveCustomerNow = async () => {
        if (!draft.fullName) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_CUSTOMER',
              parserSource: 'deterministic',
              reply: flowPack.replies.askCustomerName(),
              guidedStep: { type: 'register_customer', step: 'ask_name', skippable: false },
            },
            {
              interpretedAction: 'Guided customer registration requires full name',
              dbOperation: 'NONE',
              savedResult: 'Awaiting customer full name',
            },
            { ...flow, step: 'ask_name', draft }
          );
        }
        const created = await createCustomerRecord({
          businessId: params.businessId,
          fullName: draft.fullName,
          phone: draft.phone ?? '',
          address: draft.address ?? '',
          openingBalance: draft.openingBalance ?? 0,
          notes: draft.notes ?? '',
        });
        return finish(
          {
            status: 'executed',
            language: flowLang,
            intent: 'CREATE_CUSTOMER',
            parserSource: 'deterministic',
            reply: flowPack.replies.customerCreated(created.full_name, created.permanent_code),
            data: { customer: created },
          },
          {
            interpretedAction: `Complete guided registration for customer ${created.full_name}`,
            structuredAction: {
              intent: 'GUIDED_CREATE_CUSTOMER',
              fullName: created.full_name,
              code: created.permanent_code,
              hasPhone: Boolean(draft.phone),
              openingBalance: draft.openingBalance ?? 0,
            },
            dbOperation: 'INSERT customers + person_aliases' + (draft.phone ? ' + person_contacts' : ''),
            savedResult: `Customer ${created.full_name} (${created.permanent_code}) saved`,
            entityType: 'customer',
            customerId: created.id,
            customerNameSnapshot: created.full_name,
            linkedRecordType: 'customer',
            linkedRecordId: created.id,
            beforeValues: null,
            afterValues: {
              permanent_code: created.permanent_code,
              full_name: created.full_name,
              address: created.address ?? '',
              notes: created.notes ?? '',
              opening_balance: draft.openingBalance ?? 0,
            },
          },
          null
        );
      };

      if (flow.step === 'ask_name') {
        const cleanName = cleanPersonName(rawTrimmed);
        if (cleanName.length < 2) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_CUSTOMER',
              parserSource: 'deterministic',
              reply: flowPack.replies.askCustomerName(),
              guidedStep: { type: 'register_customer', step: 'ask_name', skippable: false },
            },
            { interpretedAction: 'Awaiting valid customer full name', dbOperation: 'NONE' },
            flow
          );
        }
        const dup = await resolvePerson(params.businessId, 'customer', cleanName, true);
        if (dup.status === 'resolved' && dup.person && dup.person.full_name.toLowerCase() === cleanName.toLowerCase()) {
          return finish(
            {
              status: 'error',
              language: flowLang,
              intent: 'GUIDED_CREATE_CUSTOMER',
              parserSource: 'deterministic',
              reply: flowPack.replies.customerAlreadyExists(dup.person.full_name, dup.person.permanent_code),
              data: { customer: dup.person },
            },
            {
              interpretedAction: `Customer "${cleanName}" already exists (${dup.person.permanent_code})`,
              dbOperation: 'NONE',
              savedResult: 'Duplicate prevented',
              entityType: 'customer',
              customerId: dup.person.id,
              customerNameSnapshot: dup.person.full_name,
            },
            null
          );
        }
        draft.fullName = cleanName;
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_CUSTOMER',
            parserSource: 'deterministic',
            reply: flowPack.replies.askCustomerMobile(draft.fullName),
            guidedStep: { type: 'register_customer', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
          },
          { interpretedAction: `Captured customer name "${draft.fullName}"; asking mobile number`, dbOperation: 'NONE' },
          { ...flow, step: 'ask_mobile', draft }
        );
      }

      if (DONE_RE.test(rawTrimmed)) {
        return saveCustomerNow();
      }

      if (flow.step === 'ask_mobile') {
        if (!isStepSkipCommand(rawTrimmed, 'ask_mobile')) {
          const parsedPhone = parsePhoneInput(rawTrimmed);
          if (!parsedPhone) {
            return finish(
              {
                status: 'needs_clarification',
                language: flowLang,
                intent: 'GUIDED_CREATE_CUSTOMER',
                parserSource: 'deterministic',
                reply: flowPack.replies.askCustomerMobile(draft.fullName || 'customer'),
                guidedStep: { type: 'register_customer', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
              },
              { interpretedAction: 'Invalid mobile format — re-prompting', dbOperation: 'NONE' },
              flow
            );
          }
          draft.phone = parsedPhone;
        }
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_CUSTOMER',
            parserSource: 'deterministic',
            reply: flowPack.replies.askCustomerAddress(draft.fullName || 'customer'),
            guidedStep: { type: 'register_customer', step: 'ask_address', skippable: true, options: ['Skip', 'Done'] },
          },
          { interpretedAction: 'Customer mobile step completed; asking address', dbOperation: 'NONE' },
          { ...flow, step: 'ask_address', draft }
        );
      }

      if (flow.step === 'ask_address') {
        if (!isStepSkipCommand(rawTrimmed, 'ask_address')) {
          draft.address = rawTrimmed;
        }
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_CUSTOMER',
            parserSource: 'deterministic',
            reply: flowPack.replies.askCustomerBalance(draft.fullName || 'customer'),
            guidedStep: { type: 'register_customer', step: 'ask_balance', skippable: true, options: ['0', 'Skip', 'Done'] },
          },
          { interpretedAction: 'Customer address step completed; asking starting balance', dbOperation: 'NONE' },
          { ...flow, step: 'ask_balance', draft }
        );
      }

      if (flow.step === 'ask_balance') {
        if (!isStepSkipCommand(rawTrimmed, 'ask_balance')) {
          const bal = parseNumberInput(rawTrimmed);
          if (bal === null) {
            return finish(
              {
                status: 'needs_clarification',
                language: flowLang,
                intent: 'GUIDED_CREATE_CUSTOMER',
                parserSource: 'deterministic',
                reply: flowPack.replies.invalidNumberPrompt(),
                guidedStep: { type: 'register_customer', step: 'ask_balance', skippable: true, options: ['0', 'Skip'] },
              },
              { interpretedAction: 'Invalid opening balance number — re-prompting', dbOperation: 'NONE' },
              flow
            );
          }
          draft.openingBalance = bal;
        } else {
          draft.openingBalance = 0;
        }
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_CUSTOMER',
            parserSource: 'deterministic',
            reply: flowPack.replies.askCustomerNotes(draft.fullName || 'customer'),
            guidedStep: { type: 'register_customer', step: 'ask_notes', skippable: true, options: ['Skip'] },
          },
          { interpretedAction: 'Customer balance step completed; asking notes', dbOperation: 'NONE' },
          { ...flow, step: 'ask_notes', draft }
        );
      }

      if (flow.step === 'ask_notes') {
        if (!isStepSkipCommand(rawTrimmed, 'ask_notes')) {
          draft.notes = rawTrimmed;
        }
        return saveCustomerNow();
      }
    } else if (flow.type === 'register_employee') {
      const draft = { ...flow.draft };

      const saveEmployeeNow = async () => {
        if (!draft.fullName) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_EMPLOYEE',
              parserSource: 'deterministic',
              reply: flowPack.replies.askEmployeeName(),
              guidedStep: { type: 'register_employee', step: 'ask_name', skippable: false },
            },
            { interpretedAction: 'Guided staff registration requires full name', dbOperation: 'NONE' },
            { ...flow, step: 'ask_name', draft }
          );
        }
        const sType: SalaryType = draft.salaryType ?? 'monthly';
        const sRate = Number(draft.salaryRate ?? 0);
        const created = await createEmployeeRecord({
          businessId: params.businessId,
          fullName: draft.fullName,
          role: draft.role || 'Staff',
          phone: draft.phone ?? '',
          salaryType: sType,
          salaryRate: sRate,
          monthlySalary: sType === 'monthly' ? sRate : 0,
          joiningDate: draft.joiningDate || new Date().toISOString().slice(0, 10),
        });
        return finish(
          {
            status: 'executed',
            language: flowLang,
            intent: 'ADD_EMPLOYEE',
            parserSource: 'deterministic',
            reply: flowPack.replies.employeeAdded(created.full_name, created.permanent_code),
            data: { employee: created },
          },
          {
            interpretedAction: `Complete guided staff registration for ${created.full_name} (${sType} ₹${sRate})`,
            structuredAction: {
              intent: 'GUIDED_CREATE_EMPLOYEE',
              fullName: created.full_name,
              code: created.permanent_code,
              salaryType: sType,
              salaryRate: sRate,
              joiningDate: created.joining_date,
            },
            dbOperation: 'INSERT employees + person_aliases' + (draft.phone ? ' + person_contacts' : ''),
            savedResult: `Staff ${created.full_name} (${created.permanent_code}) saved (${sType} ₹${sRate})`,
            entityType: 'employee',
            employeeId: created.id,
            employeeNameSnapshot: created.full_name,
            linkedRecordType: 'employee',
            linkedRecordId: created.id,
            beforeValues: null,
            afterValues: {
              permanent_code: created.permanent_code,
              full_name: created.full_name,
              salary_type: sType,
              salary_rate: sRate,
              joining_date: created.joining_date,
            },
          },
          null
        );
      };

      if (flow.step === 'ask_name') {
        const cleanName = cleanPersonName(rawTrimmed);
        if (cleanName.length < 2) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_EMPLOYEE',
              parserSource: 'deterministic',
              reply: flowPack.replies.askEmployeeName(),
              guidedStep: { type: 'register_employee', step: 'ask_name', skippable: false },
            },
            { interpretedAction: 'Awaiting valid staff full name', dbOperation: 'NONE' },
            flow
          );
        }
        const dup = await resolvePerson(params.businessId, 'employee', cleanName, true);
        if (dup.status === 'resolved' && dup.person && dup.person.full_name.toLowerCase() === cleanName.toLowerCase()) {
          return finish(
            {
              status: 'error',
              language: flowLang,
              intent: 'GUIDED_CREATE_EMPLOYEE',
              parserSource: 'deterministic',
              reply: flowPack.replies.employeeAlreadyExists(dup.person.full_name, dup.person.permanent_code),
              data: { employee: dup.person },
            },
            {
              interpretedAction: `Employee "${cleanName}" already exists (${dup.person.permanent_code})`,
              dbOperation: 'NONE',
              savedResult: 'Duplicate prevented',
              entityType: 'employee',
              employeeId: dup.person.id,
              employeeNameSnapshot: dup.person.full_name,
            },
            null
          );
        }
        draft.fullName = cleanName;
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_EMPLOYEE',
            parserSource: 'deterministic',
            reply: flowPack.replies.askEmployeeMobile(draft.fullName),
            guidedStep: { type: 'register_employee', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
          },
          { interpretedAction: `Captured staff name "${draft.fullName}"; asking mobile number`, dbOperation: 'NONE' },
          { ...flow, step: 'ask_mobile', draft }
        );
      }

      if (flow.step === 'ask_mobile') {
        if (!isStepSkipCommand(rawTrimmed, 'ask_mobile')) {
          const parsedPhone = parsePhoneInput(rawTrimmed);
          if (!parsedPhone) {
            return finish(
              {
                status: 'needs_clarification',
                language: flowLang,
                intent: 'GUIDED_CREATE_EMPLOYEE',
                parserSource: 'deterministic',
                reply: flowPack.replies.askEmployeeMobile(draft.fullName || 'staff'),
                guidedStep: { type: 'register_employee', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
              },
              { interpretedAction: 'Invalid mobile format — re-prompting', dbOperation: 'NONE' },
              flow
            );
          }
          draft.phone = parsedPhone;
        }
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_EMPLOYEE',
            parserSource: 'deterministic',
            reply: flowPack.replies.askEmployeeSalaryType(draft.fullName || 'staff'),
            guidedStep: { type: 'register_employee', step: 'ask_salary_type', skippable: false, options: ['Monthly', 'Daily', 'Hourly'] },
          },
          { interpretedAction: 'Staff mobile step completed; asking salary type', dbOperation: 'NONE' },
          { ...flow, step: 'ask_salary_type', draft }
        );
      }

      if (flow.step === 'ask_salary_type') {
        const sType = parseSalaryTypeInput(rawTrimmed);
        if (!sType) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_EMPLOYEE',
              parserSource: 'deterministic',
              reply: flowPack.replies.askEmployeeSalaryType(draft.fullName || 'staff'),
              guidedStep: { type: 'register_employee', step: 'ask_salary_type', skippable: false, options: ['Monthly', 'Daily', 'Hourly'] },
            },
            { interpretedAction: 'Re-prompting salary type (monthly/daily/hourly)', dbOperation: 'NONE' },
            flow
          );
        }
        draft.salaryType = sType;
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_EMPLOYEE',
            parserSource: 'deterministic',
            reply: flowPack.replies.askEmployeeSalaryAmount(draft.fullName || 'staff', sType),
            guidedStep: { type: 'register_employee', step: 'ask_salary_amount', skippable: false },
          },
          { interpretedAction: `Captured salary type ${sType}; asking salary amount`, dbOperation: 'NONE' },
          { ...flow, step: 'ask_salary_amount', draft }
        );
      }

      if (flow.step === 'ask_salary_amount') {
        const amt = parseNumberInput(rawTrimmed);
        if (amt === null || amt <= 0) {
          return finish(
            {
              status: 'needs_clarification',
              language: flowLang,
              intent: 'GUIDED_CREATE_EMPLOYEE',
              parserSource: 'deterministic',
              reply: flowPack.replies.invalidNumberPrompt(),
              guidedStep: { type: 'register_employee', step: 'ask_salary_amount', skippable: false },
            },
            { interpretedAction: 'Invalid salary amount — re-prompting', dbOperation: 'NONE' },
            flow
          );
        }
        draft.salaryRate = amt;
        if (draft.joiningDate) {
          return saveEmployeeNow();
        }
        return finish(
          {
            status: 'needs_clarification',
            language: flowLang,
            intent: 'GUIDED_CREATE_EMPLOYEE',
            parserSource: 'deterministic',
            reply: flowPack.replies.askEmployeeJoiningDate(draft.fullName || 'staff'),
            guidedStep: { type: 'register_employee', step: 'ask_joining_date', skippable: true, options: ['Today', 'Skip'] },
          },
          { interpretedAction: `Captured salary ₹${amt}; asking joining date`, dbOperation: 'NONE' },
          { ...flow, step: 'ask_joining_date', draft }
        );
      }

      if (flow.step === 'ask_joining_date') {
        const jd = isStepSkipCommand(rawTrimmed, 'ask_joining_date')
          ? new Date().toISOString().slice(0, 10)
          : parseDateInput(rawTrimmed);
        draft.joiningDate = jd || new Date().toISOString().slice(0, 10);
        return saveEmployeeNow();
      }
    }
  }

  // =========================================================================
  // 2. SINGLE-TURN INTENT PARSING & EXECUTION
  // =========================================================================
  const aiContext = await buildAiContext(params.businessId, params.userId, session.context);
  const parsed = await parseCommand(rawTrimmed, aiContext);
  const pack = getLanguagePack(parsed.language, parsed.replyScript ?? 'latin');

  if (parsed.intent === 'UNKNOWN') {
    return finish(
      {
        status: 'error',
        language: parsed.language,
        intent: 'UNKNOWN',
        parserSource: parsed.parserSource,
        reply: pack.replies.unknownCommand(),
      },
      {
        interpretedAction: 'Could not interpret command into a valid business operation',
        structuredAction: { intent: 'UNKNOWN', parserSource: parsed.parserSource },
        dbOperation: 'NONE',
        savedResult: 'No data modified',
      }
    );
  }

  const fetchPersonById = async (entityType: 'customer' | 'employee', id: string): Promise<PersonRecord | null> => {
    const table = entityType === 'customer' ? 'customers' : 'employees';
    const rows = await query<Record<string, unknown>>(
      `SELECT id, business_id, permanent_code, full_name, preferred_name, phone, is_active FROM ${table} WHERE id = $1 AND business_id = $2`,
      [id, params.businessId]
    );
    if (rows.rows.length === 0) return null;
    const r = rows.rows[0];
    const rawPhone = String(r.phone ?? '');
    return {
      id: String(r.id),
      business_id: String(r.business_id),
      permanent_code: String(r.permanent_code),
      full_name: String(r.full_name),
      preferred_name: String(r.preferred_name),
      phone: rawPhone,
      masked_phone: maskRawPhoneString(rawPhone),
      is_active: Boolean(r.is_active),
      aliases: [],
    };
  };

  const resolveTarget = async (
    entityType: 'customer' | 'employee',
    nameQuery?: string,
    aiPreferredId?: string
  ): Promise<{ person?: PersonRecord; earlyReturn?: CommandExecutionResult }> => {
    if (params.resolvedPersonId) {
      const exactPerson = await fetchPersonById(entityType, params.resolvedPersonId);
      if (exactPerson) return { person: exactPerson };
    }

    const cleanQuery = nameQuery?.trim() || '';
    if (!cleanQuery && parsed.isContextualTarget) {
      const ctxId =
        aiPreferredId ||
        (entityType === 'customer' ? session.context.lastCustomerId : session.context.lastEmployeeId);
      if (ctxId) {
        const ctxPerson = await fetchPersonById(entityType, ctxId);
        if (ctxPerson) return { person: ctxPerson };
      }
    }

    const res = await resolvePerson(params.businessId, entityType, cleanQuery);
    if (res.status === 'resolved' && res.person) {
      return { person: res.person };
    }
    if (res.status === 'ambiguous') {
      const candidateSummaries = res.candidates.map((c) => ({
        id: c.id,
        full_name: c.full_name,
        permanent_code: c.permanent_code,
      }));
      const early = await finish(
        {
          status: 'needs_clarification',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.ambiguousPerson(cleanQuery),
          candidates: res.candidates.map((c) => ({
            id: c.id,
            permanent_code: c.permanent_code,
            full_name: c.full_name,
            preferred_name: c.preferred_name,
            phone: maskRawPhoneString(c.phone),
            masked_phone: maskRawPhoneString(c.phone),
            entityType,
          })),
          pendingAction: {
            rawCommand: rawTrimmed,
            parsed,
          },
        },
        {
          interpretedAction: `Multiple ${entityType}s matched "${cleanQuery}" — awaiting owner clarification`,
          structuredAction: { intent: parsed.intent, query: cleanQuery, candidateIds: res.candidates.map((c) => c.id) },
          dbOperation: 'NONE (clarification required)',
          savedResult: `Paused: ${res.candidates.length} candidates matched`,
          entityType,
        },
        {
          type: 'pending_clarification',
          rawCommand: rawTrimmed,
          entityType,
          candidates: candidateSummaries,
          language: parsed.language,
          replyScript: parsed.replyScript ?? 'latin',
        }
      );
      return { earlyReturn: early };
    }

    if (aiPreferredId) {
      const fallbackById = await fetchPersonById(entityType, aiPreferredId);
      if (fallbackById) return { person: fallbackById };
    }

    const early = await finish(
      {
        status: 'error',
        language: parsed.language,
        intent: parsed.intent,
        parserSource: parsed.parserSource,
        reply: pack.replies.personNotFound(entityType, cleanQuery),
      },
      {
        interpretedAction: `Attempted ${parsed.intent} for "${cleanQuery}" (${entityType} not found in active business)`,
        structuredAction: { intent: parsed.intent, query: cleanQuery },
        dbOperation: 'NONE',
        savedResult: `${entityType} not found`,
        entityType,
      }
    );
    return { earlyReturn: early };
  };

  switch (parsed.intent) {
    case 'GUIDED_CREATE_CUSTOMER': {
      const name = parsed.personName?.trim();
      if (!name) {
        return finish(
          {
            status: 'needs_clarification',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.askCustomerName(),
            guidedStep: { type: 'register_customer', step: 'ask_name', skippable: false, options: ['Cancel'] },
          },
          {
            interpretedAction: 'Started guided customer registration (asking full name)',
            structuredAction: { intent: 'GUIDED_CREATE_CUSTOMER' },
            dbOperation: 'NONE (guided session started)',
            savedResult: 'Awaiting customer full name',
            entityType: 'customer',
          },
          {
            type: 'register_customer',
            step: 'ask_name',
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
            draft: {},
          }
        );
      }

      const dup = await resolvePerson(params.businessId, 'customer', name, true);
      if (dup.status === 'resolved' && dup.person && dup.person.full_name.toLowerCase() === name.toLowerCase()) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.customerAlreadyExists(dup.person.full_name, dup.person.permanent_code),
            data: { customer: dup.person },
          },
          {
            interpretedAction: `Customer "${name}" already exists (${dup.person.permanent_code})`,
            dbOperation: 'NONE',
            savedResult: 'Duplicate prevented',
            entityType: 'customer',
            customerId: dup.person.id,
            customerNameSnapshot: dup.person.full_name,
          }
        );
      }

      return finish(
        {
          status: 'needs_clarification',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.askCustomerMobile(name),
          guidedStep: { type: 'register_customer', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
        },
        {
          interpretedAction: `Started guided customer registration for ${name} (asking mobile number)`,
          structuredAction: { intent: 'GUIDED_CREATE_CUSTOMER', fullName: name },
          dbOperation: 'NONE (guided session started)',
          savedResult: `Awaiting mobile number for ${name}`,
          entityType: 'customer',
        },
        {
          type: 'register_customer',
          step: 'ask_mobile',
          language: parsed.language,
          replyScript: parsed.replyScript ?? 'latin',
          draft: { fullName: name },
        }
      );
    }

    case 'GUIDED_CREATE_EMPLOYEE': {
      const name = parsed.personName?.trim();
      if (!name) {
        return finish(
          {
            status: 'needs_clarification',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.askEmployeeName(),
            guidedStep: { type: 'register_employee', step: 'ask_name', skippable: false, options: ['Cancel'] },
          },
          {
            interpretedAction: 'Started guided staff registration (asking full name)',
            structuredAction: { intent: 'GUIDED_CREATE_EMPLOYEE' },
            dbOperation: 'NONE (guided session started)',
            savedResult: 'Awaiting staff full name',
            entityType: 'employee',
          },
          {
            type: 'register_employee',
            step: 'ask_name',
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
            draft: {},
          }
        );
      }

      const dup = await resolvePerson(params.businessId, 'employee', name, true);
      if (dup.status === 'resolved' && dup.person && dup.person.full_name.toLowerCase() === name.toLowerCase()) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.employeeAlreadyExists(dup.person.full_name, dup.person.permanent_code),
            data: { employee: dup.person },
          },
          {
            interpretedAction: `Staff "${name}" already exists (${dup.person.permanent_code})`,
            dbOperation: 'NONE',
            savedResult: 'Duplicate prevented',
            entityType: 'employee',
            employeeId: dup.person.id,
            employeeNameSnapshot: dup.person.full_name,
          }
        );
      }

      return finish(
        {
          status: 'needs_clarification',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.askEmployeeMobile(name),
          guidedStep: { type: 'register_employee', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
        },
        {
          interpretedAction: `Started guided staff registration for ${name} (asking mobile number)`,
          structuredAction: { intent: 'GUIDED_CREATE_EMPLOYEE', fullName: name },
          dbOperation: 'NONE (guided session started)',
          savedResult: `Awaiting mobile number for ${name}`,
          entityType: 'employee',
        },
        {
          type: 'register_employee',
          step: 'ask_mobile',
          language: parsed.language,
          replyScript: parsed.replyScript ?? 'latin',
          draft: {
            fullName: name,
            role: parsed.role || 'Staff',
            joiningDate: parsed.joiningDate,
          },
        }
      );
    }

    case 'CREATE_CUSTOMER': {
      const name = parsed.personName?.trim();
      if (!name) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          {
            interpretedAction: 'Create customer failed — missing customer name',
            structuredAction: { intent: parsed.intent },
            dbOperation: 'NONE',
            savedResult: 'No customer created',
            entityType: 'customer',
          }
        );
      }
      const created = await createCustomerRecord({
        businessId: params.businessId,
        fullName: name,
        phone: parsed.phone ?? '',
        address: parsed.address ?? '',
        notes: parsed.notes ?? '',
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.customerCreated(created.full_name, created.permanent_code),
          data: { customer: created },
        },
        {
          interpretedAction: `Create customer account for ${created.full_name}`,
          structuredAction: { intent: 'CREATE_CUSTOMER', fullName: created.full_name, code: created.permanent_code },
          dbOperation: 'INSERT customers + person_aliases',
          savedResult: `Customer ${created.full_name} (${created.permanent_code}) created with empty ledger`,
          entityType: 'customer',
          customerId: created.id,
          customerNameSnapshot: created.full_name,
          linkedRecordType: 'customer',
          linkedRecordId: created.id,
          beforeValues: null,
          afterValues: {
            permanent_code: created.permanent_code,
            full_name: created.full_name,
            preferred_name: created.preferred_name,
          },
        }
      );
    }

    case 'EDIT_CUSTOMER': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const updates: string[] = [];
      const vals: unknown[] = [];
      let idx = 1;
      const after: Record<string, unknown> = {};
      if (parsed.phone) {
        const formatted = parsePhoneInput(parsed.phone) || parsed.phone;
        updates.push(`phone = $${idx++}`);
        vals.push(formatted);
        after.phone = maskRawPhoneString(formatted);
        const parts = parsePhoneParts(formatted);
        await addEntityContact({
          businessId: params.businessId,
          entityType: 'customer',
          entityId: person.id,
          contactName: person.full_name,
          countryCode: parts.countryCode,
          mobileNumber: parts.mobileNumber,
          contactType: 'primary',
          isPrimary: true,
        });
      }
      if (parsed.address) {
        updates.push(`address = $${idx++}`);
        vals.push(parsed.address);
        after.address = parsed.address;
      }
      if (parsed.notes) {
        updates.push(`notes = $${idx++}`);
        vals.push(parsed.notes);
        after.notes = parsed.notes;
      }
      if (updates.length > 0) {
        updates.push('updated_at = NOW()');
        vals.push(person.id, params.businessId);
        await query(`UPDATE customers SET ${updates.join(', ')} WHERE id = $${idx++} AND business_id = $${idx}`, vals);
      }
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.customerUpdated(person.full_name),
          data: { customerId: person.id, ...after },
        },
        {
          interpretedAction: `Update customer profile for ${person.full_name}`,
          structuredAction: { intent: 'EDIT_CUSTOMER', customerId: person.id, ...after },
          dbOperation: 'UPDATE customers',
          savedResult: `Updated ${person.full_name}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'customer',
          linkedRecordId: person.id,
          beforeValues: { address: person.address ?? '', notes: person.notes ?? '' },
          afterValues: after,
        }
      );
    }

    case 'SEARCH_CUSTOMER': {
      const q = parsed.searchQuery || parsed.personName || '';
      const res = await searchBusinessRecords(params.businessId, q);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.searchSummary(q, res.customers.length, 0, res.transactions.length),
          data: { query: q, customers: res.customers, transactions: res.transactions },
        },
        {
          interpretedAction: `Search customer records for "${q}"`,
          structuredAction: { intent: 'SEARCH_CUSTOMER', query: q },
          dbOperation: 'SELECT customers',
          savedResult: `Found ${res.customers.length} matching customers`,
          entityType: 'customer',
        }
      );
    }

    case 'ADD_CONTACT': {
      const phone = parsePhoneInput(parsed.phone || '') || (parsed.phone || '').trim();
      if (!phone) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          { interpretedAction: 'Missing phone number for ADD_CONTACT', dbOperation: 'NONE' }
        );
      }

      // Check customer first, then employee if not found (or if explicitly resolved)
      let targetEntityType: 'customer' | 'employee' = 'customer';
      let person: PersonRecord | undefined;

      if (params.resolvedPersonId) {
        const custCheck = await query('SELECT id FROM customers WHERE id = $1 AND business_id = $2', [
          params.resolvedPersonId,
          params.businessId,
        ]);
        targetEntityType = custCheck.rows.length > 0 ? 'customer' : 'employee';
        const res = await resolveTarget(targetEntityType, parsed.personName);
        if (res.earlyReturn) return res.earlyReturn;
        person = res.person;
      } else {
        const custTry = await resolvePerson(params.businessId, 'customer', parsed.personName || '');
        const empTry = await resolvePerson(params.businessId, 'employee', parsed.personName || '');
        if (custTry.status === 'resolved' && empTry.status === 'not_found') {
          targetEntityType = 'customer';
          person = custTry.person;
        } else if (empTry.status === 'resolved' && custTry.status === 'not_found') {
          targetEntityType = 'employee';
          person = empTry.person;
        } else if (custTry.status !== 'not_found') {
          const res = await resolveTarget('customer', parsed.personName);
          if (res.earlyReturn) return res.earlyReturn;
          person = res.person;
        } else {
          targetEntityType = 'employee';
          const res = await resolveTarget('employee', parsed.personName);
          if (res.earlyReturn) return res.earlyReturn;
          person = res.person;
        }
      }

      if (!person) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.personNotFound(targetEntityType, parsed.personName || ''),
          },
          { interpretedAction: 'Person not found for ADD_CONTACT', dbOperation: 'NONE' }
        );
      }

      const parts = parsePhoneParts(phone);
      const savedContact = await addEntityContact({
        businessId: params.businessId,
        entityType: targetEntityType,
        entityId: person.id,
        contactName: person.full_name,
        countryCode: parts.countryCode,
        mobileNumber: parts.mobileNumber,
        contactType: 'primary',
        isPrimary: true,
      });

      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.contactSaved(person.full_name, savedContact.masked_mobile),
          data: { contact: savedContact, entityType: targetEntityType, entityId: person.id },
        },
        {
          interpretedAction: `Save mobile number ${savedContact.masked_mobile} for ${person.full_name}`,
          structuredAction: { intent: 'ADD_CONTACT', entityType: targetEntityType, entityId: person.id },
          dbOperation: `INSERT person_contacts + UPDATE ${targetEntityType}s.phone`,
          savedResult: `Saved primary contact (${savedContact.masked_mobile}) for ${person.full_name}`,
          entityType: targetEntityType,
          customerId: targetEntityType === 'customer' ? person.id : undefined,
          customerNameSnapshot: targetEntityType === 'customer' ? person.full_name : undefined,
          employeeId: targetEntityType === 'employee' ? person.id : undefined,
          employeeNameSnapshot: targetEntityType === 'employee' ? person.full_name : undefined,
          linkedRecordType: 'person_contact',
          linkedRecordId: savedContact.id,
          beforeValues: { phone: person.masked_phone || 'none' },
          afterValues: { masked_mobile: savedContact.masked_mobile },
        }
      );
    }

    case 'ADD_ALIAS': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const saved = await addPersonAlias(params.businessId, 'customer', person.id, parsed.alias || '');
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.aliasAdded(saved.alias, person.full_name),
          data: { customerId: person.id, alias: saved },
        },
        {
          interpretedAction: `Link approved alias "${saved.alias}" to ${person.full_name}`,
          structuredAction: { intent: 'ADD_ALIAS', customerId: person.id, alias: saved.alias },
          dbOperation: 'INSERT person_aliases',
          savedResult: `Approved alias "${saved.alias}" saved for ${person.full_name}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'person_alias',
          linkedRecordId: saved.id,
          beforeValues: { aliases: person.aliases.map((a) => a.alias) },
          afterValues: { added_alias: saved.alias },
        }
      );
    }

    case 'RECORD_DELIVERY': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName, parsed.targetCustomerId);
      if (earlyReturn || !person) return earlyReturn!;
      const resolvedProdQuery =
        parsed.productName?.trim() ||
        (parsed.isContextualTarget ? session.context.lastProductName || '' : '');
      const product =
        (await resolveProduct(params.businessId, resolvedProdQuery)) ||
        (parsed.targetProductId ? await resolveProduct(params.businessId, parsed.targetProductId) : null);
      if (!product) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.productNotFound(resolvedProdQuery),
          },
          {
            interpretedAction: `Add delivery for ${person.full_name} — product "${resolvedProdQuery}" not found`,
            structuredAction: { intent: 'RECORD_DELIVERY', customerId: person.id, productQuery: resolvedProdQuery },
            dbOperation: 'NONE',
            savedResult: 'Product not found',
            entityType: 'customer',
            customerId: person.id,
            customerNameSnapshot: person.full_name,
          }
        );
      }
      const qty = parsed.quantity && parsed.quantity > 0 ? parsed.quantity : 1;
      const priorBal = await getCustomerBalance(params.businessId, person.id);
      const tx = await recordCustomerDelivery({
        businessId: params.businessId,
        customerId: person.id,
        productId: product.id,
        quantity: qty,
        txDate: parsed.txDate,
        notes: `Voice: ${rawTrimmed}`,
      });
      const todayIso = new Date().toISOString().slice(0, 10);
      const baseReply = pack.replies.deliveryRecorded(
        person.preferred_name || person.full_name,
        tx.quantity,
        tx.unit,
        tx.productName,
        tx.amount
      );
      const finalReply = tx.txDate !== todayIso ? `${baseReply} (${tx.txDate})` : baseReply;
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: finalReply,
          data: { transaction: tx, customerId: person.id },
        },
        {
          interpretedAction: `Add ${tx.quantity} ${tx.unit} of ${tx.productName} to ${person.full_name}'s account (${tx.txDate})`,
          structuredAction: {
            intent: 'RECORD_DELIVERY',
            customerId: person.id,
            productId: product.id,
            quantity: tx.quantity,
            unit: tx.unit,
            unitPrice: tx.unitPriceSnapshot,
            amount: tx.amount,
            txDate: tx.txDate,
          },
          dbOperation: 'INSERT customer_transactions (delivery)',
          savedResult: `${tx.quantity} ${tx.unit} ${tx.productName} recorded at ₹${tx.unitPriceSnapshot}/${tx.unit} (Total ₹${tx.amount}, ${tx.txDate})`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          productId: product.id,
          productNameSnapshot: tx.productName,
          linkedRecordType: 'customer_transaction',
          linkedRecordId: tx.id,
          beforeValues: { outstanding: priorBal.outstanding },
          afterValues: {
            tx_type: 'delivery',
            product_name: tx.productName,
            quantity: tx.quantity,
            unit: tx.unit,
            unit_price_snapshot: tx.unitPriceSnapshot,
            amount: tx.amount,
            tx_date: tx.txDate,
            outstanding: Math.round((priorBal.outstanding + tx.amount) * 100) / 100,
          },
        }
      );
    }

    case 'RECORD_PAYMENT': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName, parsed.targetCustomerId);
      if (earlyReturn || !person) return earlyReturn!;
      const amount = Number(parsed.amount ?? 0);
      if (!(amount > 0)) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          {
            interpretedAction: `Record payment for ${person.full_name} — invalid amount`,
            structuredAction: { intent: 'RECORD_PAYMENT', customerId: person.id, amount },
            dbOperation: 'NONE',
            savedResult: 'Invalid payment amount',
            entityType: 'customer',
            customerId: person.id,
            customerNameSnapshot: person.full_name,
          }
        );
      }
      const priorBal = await getCustomerBalance(params.businessId, person.id);
      const pay = await recordCustomerPayment({
        businessId: params.businessId,
        customerId: person.id,
        amount,
        txDate: parsed.txDate,
        notes: `Voice: ${rawTrimmed}`,
      });
      const bal = await getCustomerBalance(params.businessId, person.id);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.paymentRecorded(person.preferred_name || person.full_name, pay.amount, bal.outstanding),
          data: { payment: pay, balance: bal, customerId: person.id },
        },
        {
          interpretedAction: `Record ₹${pay.amount} payment received from ${person.full_name}`,
          structuredAction: { intent: 'RECORD_PAYMENT', customerId: person.id, amount: pay.amount, txDate: pay.txDate },
          dbOperation: 'INSERT customer_transactions (payment)',
          savedResult: `Payment ₹${pay.amount} recorded; outstanding balance updated ₹${priorBal.outstanding} → ₹${bal.outstanding}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'customer_transaction',
          linkedRecordId: pay.id,
          beforeValues: { outstanding: priorBal.outstanding },
          afterValues: { tx_type: 'payment', amount: pay.amount, tx_date: pay.txDate, outstanding: bal.outstanding },
        }
      );
    }

    case 'GET_CUSTOMER_BALANCE': {
      let targetPerson: PersonRecord | undefined;

      if (params.resolvedPersonId) {
        const res = await resolveTarget('customer', parsed.personName);
        if (res.earlyReturn) return res.earlyReturn;
        targetPerson = res.person;
      } else if (parsed.isContextualTarget) {
        const lastCustId = session.context?.lastCustomerId;
        if (lastCustId) {
          const rows = await query<Record<string, unknown>>(
            `SELECT id, business_id, permanent_code, full_name, preferred_name, phone, is_active
             FROM customers
             WHERE id = $1 AND business_id = $2`,
            [lastCustId, params.businessId]
          );
          if (rows.rows.length > 0) {
            const r = rows.rows[0];
            const rawPhone = String(r.phone ?? '');
            targetPerson = {
              id: String(r.id),
              business_id: String(r.business_id),
              permanent_code: String(r.permanent_code),
              full_name: String(r.full_name),
              preferred_name: String(r.preferred_name),
              phone: rawPhone,
              masked_phone: maskRawPhoneString(rawPhone),
              is_active: Boolean(r.is_active),
              aliases: [],
            };
          }
        }

        if (!targetPerson) {
          const activeCusts = await query<Record<string, unknown>>(
            `SELECT id, permanent_code, full_name, preferred_name, phone
             FROM customers
             WHERE business_id = $1 AND is_active = TRUE
             ORDER BY updated_at DESC, full_name ASC
             LIMIT 6`,
            [params.businessId]
          );
          if (activeCusts.rows.length === 0) {
            return finish(
              {
                status: 'error',
                language: parsed.language,
                intent: parsed.intent,
                parserSource: parsed.parserSource,
                reply: pack.replies.personNotFound('customer', ''),
              },
              { interpretedAction: 'Contextual balance check failed — no customers found', dbOperation: 'NONE' }
            );
          }
          const cands = activeCusts.rows.map((c) => ({
            id: String(c.id),
            permanent_code: String(c.permanent_code),
            full_name: String(c.full_name),
            preferred_name: String(c.preferred_name ?? c.full_name),
            phone: maskRawPhoneString(String(c.phone ?? '')),
            masked_phone: maskRawPhoneString(String(c.phone ?? '')),
            entityType: 'customer' as const,
          }));
          return finish(
            {
              status: 'needs_clarification',
              language: parsed.language,
              intent: parsed.intent,
              parserSource: parsed.parserSource,
              reply: pack.replies.askWhichCustomerBalance(),
              candidates: cands,
              pendingAction: {
                rawCommand: rawTrimmed,
                parsed,
              },
            },
            {
              interpretedAction: 'Contextual balance query without active session customer — requesting clarification',
              structuredAction: { intent: 'GET_CUSTOMER_BALANCE', contextual: true },
              dbOperation: 'NONE (clarification required)',
              savedResult: 'Asked owner to choose customer',
              entityType: 'customer',
            },
            {
              type: 'pending_clarification',
              rawCommand: rawTrimmed,
              entityType: 'customer',
              candidates: cands.map((c) => ({ id: c.id, full_name: c.full_name, permanent_code: c.permanent_code })),
              language: parsed.language,
              replyScript: parsed.replyScript ?? 'latin',
            }
          );
        }
      } else {
        const res = await resolveTarget('customer', parsed.personName);
        if (res.earlyReturn) return res.earlyReturn;
        targetPerson = res.person;
      }

      if (!targetPerson) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.personNotFound('customer', parsed.personName || ''),
          },
          { interpretedAction: 'Customer not found for balance query', dbOperation: 'NONE' }
        );
      }

      const bal = await getCustomerBalance(params.businessId, targetPerson.id);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.customerBalance(
            targetPerson.preferred_name || targetPerson.full_name,
            bal.deliveries,
            bal.payments,
            bal.outstanding
          ),
          data: { customer: targetPerson, balance: bal },
        },
        {
          interpretedAction: `Check balance for ${targetPerson.full_name} (${targetPerson.permanent_code})`,
          structuredAction: { intent: 'GET_CUSTOMER_BALANCE', customerId: targetPerson.id, outstanding: bal.outstanding },
          dbOperation: 'SELECT customer_transactions (balance)',
          savedResult: `${targetPerson.full_name} outstanding balance ₹${bal.outstanding}`,
          entityType: 'customer',
          customerId: targetPerson.id,
          customerNameSnapshot: targetPerson.full_name,
          linkedRecordType: 'customer',
          linkedRecordId: targetPerson.id,
        }
      );
    }

    case 'GET_CUSTOMER_BILL': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const now = new Date();
      const month = parsed.month ?? now.getMonth() + 1;
      const year = parsed.year ?? now.getFullYear();
      const bill = await generateMonthlyBill({
        businessId: params.businessId,
        customerId: person.id,
        year,
        month,
      });
      const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`;
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.monthlyBillSummary(
            person.preferred_name || person.full_name,
            monthLabel,
            bill.deliveriesTotal,
            bill.paymentsTotal,
            bill.closingBalance
          ),
          data: { bill, customer: person },
        },
        {
          interpretedAction: `Calculate ${monthLabel} bill for ${person.full_name}`,
          structuredAction: { intent: 'GET_CUSTOMER_BILL', customerId: person.id, year, month },
          dbOperation: 'UPSERT monthly_bills',
          savedResult: `${monthLabel} bill: deliveries ₹${bill.deliveriesTotal}, payments ₹${bill.paymentsTotal}, closing ₹${bill.closingBalance}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'monthly_bill',
          linkedRecordId: `${person.id}:${year}-${String(month).padStart(2, '0')}`,
          beforeValues: { opening_balance: bill.openingBalance },
          afterValues: {
            deliveries_total: bill.deliveriesTotal,
            payments_total: bill.paymentsTotal,
            closing_balance: bill.closingBalance,
          },
        }
      );
    }

    case 'GENERATE_STATEMENT': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const now = new Date();
      const month = parsed.month ?? now.getMonth() + 1;
      const year = parsed.year ?? now.getFullYear();
      const [bill, contacts] = await Promise.all([
        generateBillOrStatement({
          businessId: params.businessId,
          customerId: person.id,
          userId: params.userId,
          periodType: 'monthly',
          year,
          month,
        }),
        listEntityContacts(params.businessId, 'customer', person.id),
      ]);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.statementGenerated(
            person.full_name,
            bill.bill_number,
            bill.deliveries_total,
            bill.payments_received,
            bill.current_outstanding
          ),
          data: { bill, contacts, customer: person },
        },
        {
          interpretedAction: `Generate formal statement ${bill.bill_number} for ${person.full_name}`,
          structuredAction: { intent: 'GENERATE_STATEMENT', customerId: person.id, billNumber: bill.bill_number, year, month },
          dbOperation: 'INSERT generated_bills',
          savedResult: `${bill.bill_number}: Deliveries ₹${bill.deliveries_total}, Paid ₹${bill.payments_received}, Due ₹${bill.current_outstanding}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'generated_bill',
          linkedRecordId: bill.id,
          beforeValues: { previous_balance: bill.previous_balance },
          afterValues: {
            bill_number: bill.bill_number,
            deliveries_total: bill.deliveries_total,
            payments_received: bill.payments_received,
            current_outstanding: bill.current_outstanding,
          },
        }
      );
    }

    case 'CREATE_PRODUCT': {
      const prodName = parsed.productName?.trim();
      const price = Number(parsed.amount ?? -1);
      const unit = parsed.unit?.trim() || 'piece';
      if (!prodName || price < 0 || Number.isNaN(price)) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          { interpretedAction: 'Create product failed — missing name or price', dbOperation: 'NONE' }
        );
      }
      const created = await upsertProduct({
        businessId: params.businessId,
        name: prodName,
        unit,
        price,
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.productCreated(created.name, created.price, created.unit),
          data: { product: created },
        },
        {
          interpretedAction: `Add product ${created.name} at ₹${created.price}/${created.unit}`,
          structuredAction: { intent: 'CREATE_PRODUCT', productId: created.id, price: created.price, unit: created.unit },
          dbOperation: 'UPSERT products',
          savedResult: `${created.name} saved at ₹${created.price}/${created.unit}`,
          entityType: 'product',
          productId: created.id,
          productNameSnapshot: created.name,
          linkedRecordType: 'product',
          linkedRecordId: created.id,
          beforeValues: null,
          afterValues: { name: created.name, price: created.price, unit: created.unit },
        }
      );
    }

    case 'UPDATE_PRODUCT_PRICE': {
      const product = await resolveProduct(params.businessId, parsed.productName || '');
      if (!product) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.productNotFound(parsed.productName || ''),
          },
          {
            interpretedAction: `Update price for "${parsed.productName || ''}" — product not found`,
            structuredAction: { intent: 'UPDATE_PRODUCT_PRICE', productQuery: parsed.productName || '' },
            dbOperation: 'NONE',
            savedResult: 'Product not found',
            entityType: 'product',
          }
        );
      }
      const nextPrice = Number(parsed.amount ?? product.price);
      const updated = await upsertProduct({
        businessId: params.businessId,
        name: product.name,
        unit: product.unit,
        price: nextPrice,
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.productUpdated(updated.name, updated.price, updated.unit),
          data: { product: updated },
        },
        {
          interpretedAction: `Update ${updated.name} price to ₹${updated.price}/${updated.unit}`,
          structuredAction: { intent: 'UPDATE_PRODUCT_PRICE', productId: updated.id, newPrice: updated.price },
          dbOperation: 'UPDATE products',
          savedResult: `${updated.name} rate updated ₹${product.price} → ₹${updated.price}/${updated.unit}`,
          entityType: 'product',
          productId: updated.id,
          productNameSnapshot: updated.name,
          linkedRecordType: 'product',
          linkedRecordId: updated.id,
          beforeValues: { price: product.price, unit: product.unit },
          afterValues: { price: updated.price, unit: updated.unit },
        }
      );
    }

    case 'ADD_EMPLOYEE': {
      const name = parsed.personName?.trim();
      if (!name) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          {
            interpretedAction: 'Add employee failed — missing employee name',
            structuredAction: { intent: parsed.intent },
            dbOperation: 'NONE',
            savedResult: 'No employee created',
            entityType: 'employee',
          }
        );
      }
      const created = await createEmployeeRecord({
        businessId: params.businessId,
        fullName: name,
        role: parsed.role || 'Staff',
        joiningDate: parsed.joiningDate,
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.employeeAdded(created.full_name, created.permanent_code),
          data: { employee: created },
        },
        {
          interpretedAction: `Create employee profile for ${created.full_name} (${created.role || 'Staff'})`,
          structuredAction: { intent: 'ADD_EMPLOYEE', fullName: created.full_name, role: created.role },
          dbOperation: 'INSERT employees + person_aliases',
          savedResult: `Employee ${created.full_name} (${created.permanent_code}) added`,
          entityType: 'employee',
          employeeId: created.id,
          employeeNameSnapshot: created.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: created.id,
          beforeValues: null,
          afterValues: {
            permanent_code: created.permanent_code,
            full_name: created.full_name,
            role: created.role,
            monthly_salary: created.monthly_salary,
            joining_date: created.joining_date,
          },
        }
      );
    }

    case 'UPDATE_EMPLOYEE_JOINING_DATE': {
      const targetName = parsed.personName?.trim() || '';
      const targetDate = parsed.joiningDate || new Date().toISOString().slice(0, 10);

      if (!targetName && !params.resolvedPersonId) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          { interpretedAction: 'Missing employee name for joining date update', dbOperation: 'NONE' }
        );
      }

      if (params.resolvedPersonId) {
        const { person, earlyReturn } = await resolveTarget('employee', targetName);
        if (earlyReturn || !person) return earlyReturn!;
        const prevRow = await query<{ joining_date: unknown }>(
          'SELECT joining_date FROM employees WHERE id = $1 AND business_id = $2',
          [person.id, params.businessId]
        );
        const prevDate = toIsoDateOnly(prevRow.rows[0]?.joining_date ?? targetDate);
        await query('UPDATE employees SET joining_date = $1, updated_at = NOW() WHERE id = $2 AND business_id = $3', [
          targetDate,
          person.id,
          params.businessId,
        ]);
        return finish(
          {
            status: 'executed',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.joiningDateUpdated(person.full_name, targetDate),
            data: { employeeId: person.id, joiningDate: targetDate },
          },
          {
            interpretedAction: `Update ${person.full_name}'s joining date to ${targetDate}`,
            structuredAction: { intent: 'UPDATE_EMPLOYEE_JOINING_DATE', employeeId: person.id, joiningDate: targetDate },
            dbOperation: 'UPDATE employees (joining_date)',
            savedResult: `${person.full_name} joining date updated to ${targetDate}`,
            entityType: 'employee',
            employeeId: person.id,
            employeeNameSnapshot: person.full_name,
            linkedRecordType: 'employee',
            linkedRecordId: person.id,
            beforeValues: { joining_date: prevDate },
            afterValues: { joining_date: targetDate },
          }
        );
      }

      const resolved = await resolvePerson(params.businessId, 'employee', targetName);
      if (resolved.status === 'ambiguous') {
        const { earlyReturn } = await resolveTarget('employee', targetName);
        return earlyReturn!;
      }
      if (resolved.status === 'resolved' && resolved.person) {
        const person = resolved.person;
        const prevRow = await query<{ joining_date: unknown }>(
          'SELECT joining_date FROM employees WHERE id = $1 AND business_id = $2',
          [person.id, params.businessId]
        );
        const prevDate = toIsoDateOnly(prevRow.rows[0]?.joining_date ?? targetDate);
        await query('UPDATE employees SET joining_date = $1, updated_at = NOW() WHERE id = $2 AND business_id = $3', [
          targetDate,
          person.id,
          params.businessId,
        ]);
        return finish(
          {
            status: 'executed',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.joiningDateUpdated(person.full_name, targetDate),
            data: { employeeId: person.id, joiningDate: targetDate },
          },
          {
            interpretedAction: `Update ${person.full_name}'s joining date to ${targetDate}`,
            structuredAction: { intent: 'UPDATE_EMPLOYEE_JOINING_DATE', employeeId: person.id, joiningDate: targetDate },
            dbOperation: 'UPDATE employees (joining_date)',
            savedResult: `${person.full_name} joining date updated to ${targetDate}`,
            entityType: 'employee',
            employeeId: person.id,
            employeeNameSnapshot: person.full_name,
            linkedRecordType: 'employee',
            linkedRecordId: person.id,
            beforeValues: { joining_date: prevDate },
            afterValues: { joining_date: targetDate },
          }
        );
      }

      // Not yet an employee -> start guided employee onboarding with joiningDate pre-filled
      return finish(
        {
          status: 'needs_clarification',
          language: parsed.language,
          intent: 'GUIDED_CREATE_EMPLOYEE',
          parserSource: parsed.parserSource,
          reply: pack.replies.askNewEmployeeWithJoiningDate(targetName, targetDate),
          guidedStep: { type: 'register_employee', step: 'ask_mobile', skippable: true, options: ['Skip', 'Cancel'] },
        },
        {
          interpretedAction: `Staff "${targetName}" not found — started guided onboarding with joining date ${targetDate}`,
          structuredAction: { intent: 'GUIDED_CREATE_EMPLOYEE', fullName: targetName, joiningDate: targetDate },
          dbOperation: 'NONE (guided session started)',
          savedResult: `Awaiting mobile number for ${targetName} (joining ${targetDate})`,
          entityType: 'employee',
        },
        {
          type: 'register_employee',
          step: 'ask_mobile',
          language: parsed.language,
          replyScript: parsed.replyScript ?? 'latin',
          draft: { fullName: targetName, role: 'Staff', joiningDate: targetDate },
        }
      );
    }

    case 'EDIT_EMPLOYEE': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const updates: string[] = [];
      const vals: unknown[] = [];
      let idx = 1;
      const after: Record<string, unknown> = {};
      if (parsed.role) {
        updates.push(`role = $${idx++}`);
        vals.push(parsed.role);
        after.role = parsed.role;
      }
      if (parsed.phone) {
        const formatted = parsePhoneInput(parsed.phone) || parsed.phone;
        updates.push(`phone = $${idx++}`);
        vals.push(formatted);
        after.phone = maskRawPhoneString(formatted);
        const parts = parsePhoneParts(formatted);
        await addEntityContact({
          businessId: params.businessId,
          entityType: 'employee',
          entityId: person.id,
          contactName: person.full_name,
          countryCode: parts.countryCode,
          mobileNumber: parts.mobileNumber,
          contactType: 'primary',
          isPrimary: true,
        });
      }
      if (updates.length > 0) {
        updates.push('updated_at = NOW()');
        vals.push(person.id, params.businessId);
        await query(`UPDATE employees SET ${updates.join(', ')} WHERE id = $${idx++} AND business_id = $${idx}`, vals);
      }
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.employeeUpdated(person.full_name),
          data: { employeeId: person.id, ...after },
        },
        {
          interpretedAction: `Update staff profile for ${person.full_name}`,
          structuredAction: { intent: 'EDIT_EMPLOYEE', employeeId: person.id, ...after },
          dbOperation: 'UPDATE employees',
          savedResult: `Updated ${person.full_name}`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: person.id,
          beforeValues: { role: person.role ?? '' },
          afterValues: after,
        }
      );
    }

    case 'SEARCH_EMPLOYEE': {
      const q = parsed.searchQuery || parsed.personName || '';
      const res = await searchBusinessRecords(params.businessId, q);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.searchSummary(q, 0, res.employees.length, 0),
          data: { query: q, employees: res.employees },
        },
        {
          interpretedAction: `Search staff records for "${q}"`,
          structuredAction: { intent: 'SEARCH_EMPLOYEE', query: q },
          dbOperation: 'SELECT employees',
          savedResult: `Found ${res.employees.length} matching staff`,
          entityType: 'employee',
        }
      );
    }

    case 'CONFIGURE_SALARY': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const amount = Number(parsed.amount ?? 0);
      if (!(amount > 0)) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.invalidNumberPrompt(),
          },
          {
            interpretedAction: `Configure salary for ${person.full_name} — invalid amount`,
            dbOperation: 'NONE',
            entityType: 'employee',
            employeeId: person.id,
            employeeNameSnapshot: person.full_name,
          }
        );
      }

      const salaryType: SalaryType = parsed.salaryType ?? person.salary_type ?? 'monthly';
      const monthlySalary = salaryType === 'monthly' ? amount : Number(person.monthly_salary ?? 0);

      await query(
        `UPDATE employees
         SET salary_type = $1, salary_rate = $2, monthly_salary = $3, updated_at = NOW()
         WHERE id = $4 AND business_id = $5`,
        [salaryType, amount, monthlySalary, person.id, params.businessId]
      );

      const breakdown = await calculateEmployeePayrollBreakdown(params.businessId, person.id);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.employeeSalaryConfigured(person.full_name, salaryType, amount),
          data: { employeeId: person.id, salaryType, salaryRate: amount, payrollBreakdown: breakdown },
        },
        {
          interpretedAction: `Configure ${person.full_name}'s ${salaryType} salary to ₹${amount}`,
          structuredAction: { intent: 'CONFIGURE_SALARY', employeeId: person.id, salaryType, salaryRate: amount },
          dbOperation: 'UPDATE employees (salary_type, salary_rate, monthly_salary)',
          savedResult: `${person.full_name} ${salaryType} salary set to ₹${amount}`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: person.id,
          beforeValues: { salary_type: person.salary_type ?? 'monthly', salary_rate: person.salary_rate ?? person.monthly_salary ?? 0 },
          afterValues: { salary_type: salaryType, salary_rate: amount, monthly_salary: monthlySalary },
        }
      );
    }

    case 'SEARCH_ATTENDANCE': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const now = new Date();
      const targetYear = parsed.year ?? now.getFullYear();
      const targetMonth = parsed.month ?? now.getMonth() + 1;
      const ym = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
      const att = await searchEmployeeAttendance({
        businessId: params.businessId,
        employeeId: person.id,
        yearMonth: ym,
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.attendanceSummary(
            person.full_name,
            ym,
            att.summary.fullDays,
            att.summary.halfDays,
            att.summary.paidLeaves + att.summary.legacyLeaves,
            att.summary.unpaidLeaves,
            att.summary.holidays + att.summary.weeklyOffs
          ),
          data: { employee: person, attendance: att.records, summary: att.summary, month: ym },
        },
        {
          interpretedAction: `Search ${person.full_name}'s attendance for ${ym}`,
          structuredAction: { intent: 'SEARCH_ATTENDANCE', employeeId: person.id, month: ym },
          dbOperation: 'SELECT employee_attendance',
          savedResult: `Found ${att.records.length} attendance entries (${att.summary.fullDays} full, ${att.summary.halfDays} half)`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: person.id,
        }
      );
    }

    case 'VIEW_SALARY_HISTORY': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const details = await getEmployeeDetails(params.businessId, person.id);
      const b = details.payrollBreakdown;
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.salaryBreakdownSummary(
            person.full_name,
            b.month,
            b.earnedSalary,
            b.advances + b.deductions,
            b.salaryPaid,
            b.netPayable
          ),
          data: {
            employee: details.employee,
            payrollBreakdown: b,
            ledger: details.ledger,
          },
        },
        {
          interpretedAction: `View payroll breakdown and salary history for ${person.full_name}`,
          structuredAction: { intent: 'VIEW_SALARY_HISTORY', employeeId: person.id, month: b.month },
          dbOperation: 'SELECT employee_ledger + calculateEmployeePayrollBreakdown',
          savedResult: `Net payable ₹${b.netPayable} (${b.formulaNote})`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: person.id,
        }
      );
    }

    case 'MARK_HOLIDAY_ALL': {
      const todayIso = new Date().toISOString().slice(0, 10);
      const emps = await query<{ id: string }>(
        'SELECT id FROM employees WHERE business_id = $1 AND is_active = TRUE',
        [params.businessId]
      );
      const attIds: string[] = [];
      for (const e of emps.rows) {
        const att = await markEmployeeAttendance({
          businessId: params.businessId,
          employeeId: e.id,
          status: 'holiday',
          date: todayIso,
          notes: 'Business holiday',
        });
        attIds.push(att.id);
      }
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.holidayAllMarked(todayIso),
          data: { count: emps.rows.length, date: todayIso },
        },
        {
          interpretedAction: `Mark paid holiday for all ${emps.rows.length} active staff on ${todayIso}`,
          structuredAction: { intent: 'MARK_HOLIDAY_ALL', date: todayIso, count: emps.rows.length },
          dbOperation: 'UPSERT employee_attendance (holiday)',
          savedResult: `Holiday marked for ${emps.rows.length} employees on ${todayIso}`,
          entityType: 'employee',
          linkedRecordType: 'employee_attendance',
          linkedRecordId: attIds[0] ?? '',
          beforeValues: { active_employees: emps.rows.length },
          afterValues: { status: 'holiday', date: todayIso, marked_count: emps.rows.length },
        }
      );
    }

    case 'MARK_ATTENDANCE': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName, parsed.targetEmployeeId);
      if (earlyReturn || !person) return earlyReturn!;
      const status = parsed.attendanceStatus ?? 'full_day';
      const targetIso = parsed.txDate || new Date().toISOString().slice(0, 10);
      const prevAtt = await query<{ status: string }>(
        'SELECT status FROM employee_attendance WHERE business_id = $1 AND employee_id = $2 AND attendance_date = $3',
        [params.businessId, person.id, targetIso]
      );
      const prevStatus = prevAtt.rows[0]?.status ?? 'unmarked';
      const att = await markEmployeeAttendance({
        businessId: params.businessId,
        employeeId: person.id,
        status,
        date: targetIso,
        notes: `Voice: ${rawTrimmed}`,
      });
      const label = status.replace(/_/g, ' ');
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.attendanceMarked(person.preferred_name || person.full_name, label),
          data: { attendance: att, employeeId: person.id },
        },
        {
          interpretedAction: `Mark ${person.full_name}'s attendance on ${targetIso} as ${label}`,
          structuredAction: { intent: 'MARK_ATTENDANCE', employeeId: person.id, status, date: targetIso },
          dbOperation: 'UPSERT employee_attendance',
          savedResult: `${person.full_name} attendance saved: ${prevStatus} → ${status} (${targetIso})`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee_attendance',
          linkedRecordId: att.id,
          beforeValues: { status: prevStatus, date: targetIso },
          afterValues: { status, date: targetIso },
        }
      );
    }

    case 'EMPLOYEE_ADVANCE':
    case 'EMPLOYEE_DEDUCTION':
    case 'PAY_SALARY': {
      const { person, earlyReturn } = await resolveTarget('employee', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const amount = Number(parsed.amount ?? 0);
      if (!(amount > 0)) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.unknownCommand(),
          },
          {
            interpretedAction: `${parsed.intent} for ${person.full_name} — invalid amount`,
            structuredAction: { intent: parsed.intent, employeeId: person.id, amount },
            dbOperation: 'NONE',
            savedResult: 'Invalid amount',
            entityType: 'employee',
            employeeId: person.id,
            employeeNameSnapshot: person.full_name,
          }
        );
      }

      if (parsed.intent === 'PAY_SALARY' && autoMode && !params.confirmed) {
        const breakdown = await calculateEmployeePayrollBreakdown(params.businessId, person.id);
        const breakdownNote = `Earned ₹${breakdown.earnedSalary}, Advances ₹${breakdown.advances}, Deductions ₹${breakdown.deductions}, Paid ₹${breakdown.salaryPaid}, Net Payable ₹${breakdown.netPayable} (${breakdown.formulaNote})`;
        return finish(
          {
            status: 'needs_confirmation',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.confirmSalary(person.preferred_name || person.full_name, amount, breakdownNote),
            pendingAction: {
              rawCommand: rawTrimmed,
              parsed,
              resolvedEntityId: person.id,
              confirmReason: 'salary_payout',
            },
            data: { payrollBreakdown: breakdown },
          },
          {
            interpretedAction: `Request confirmation to pay ₹${amount} salary to ${person.full_name} after showing payroll breakdown`,
            structuredAction: { intent: 'PAY_SALARY', employeeId: person.id, amount, netPayable: breakdown.netPayable },
            dbOperation: 'NONE (awaiting confirmation)',
            savedResult: 'Awaiting owner confirmation for salary payout',
            entityType: 'employee',
            employeeId: person.id,
            employeeNameSnapshot: person.full_name,
          },
          {
            type: 'pending_confirmation',
            rawCommand: rawTrimmed,
            resolvedEntityId: person.id,
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
          }
        );
      }

      const entryType =
        parsed.intent === 'EMPLOYEE_ADVANCE'
          ? 'advance'
          : parsed.intent === 'EMPLOYEE_DEDUCTION'
            ? 'deduction'
            : 'salary_paid';

      const entry = await recordEmployeeLedgerEntry({
        businessId: params.businessId,
        employeeId: person.id,
        entryType,
        amount,
        notes: `Voice: ${rawTrimmed}`,
      });
      const breakdown = await calculateEmployeePayrollBreakdown(params.businessId, person.id);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.employeeLedgerAdded(
            person.preferred_name || person.full_name,
            entryType.replace('_', ' '),
            amount
          ),
          data: { entry, employeeId: person.id, payrollBreakdown: breakdown },
        },
        {
          interpretedAction: `Record ₹${amount} ${entryType.replace('_', ' ')} for ${person.full_name}`,
          structuredAction: { intent: parsed.intent, employeeId: person.id, entryType, amount },
          dbOperation: 'INSERT employee_ledger',
          savedResult: `Recorded ₹${amount} ${entryType.replace('_', ' ')} for ${person.full_name}`,
          entityType: 'employee',
          employeeId: person.id,
          employeeNameSnapshot: person.full_name,
          linkedRecordType: 'employee_ledger',
          linkedRecordId: entry.id,
          beforeValues: null,
          afterValues: { entry_type: entryType, amount, entry_date: entry.entryDate },
        }
      );
    }

    case 'RECORD_EXPENSE': {
      const amount = Number(parsed.amount ?? 0);
      const description = parsed.description?.trim() || 'Business Expense';
      const category = parsed.category?.trim() || 'general';
      if (!(amount > 0)) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.invalidNumberPrompt(),
          },
          { interpretedAction: 'Record expense failed — invalid amount', dbOperation: 'NONE' }
        );
      }
      const expense = await recordBusinessExpense({
        businessId: params.businessId,
        userId: params.userId,
        category,
        description,
        amount,
        notes: `Voice: ${rawTrimmed}`,
      });
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.expenseRecorded(expense.description, expense.amount, expense.category),
          data: { expense },
        },
        {
          interpretedAction: `Record ₹${expense.amount} business expense for ${expense.description}`,
          structuredAction: { intent: 'RECORD_EXPENSE', amount: expense.amount, description: expense.description, category },
          dbOperation: 'INSERT business_expenses',
          savedResult: `Expense ₹${expense.amount} (${expense.description}) saved`,
          entityType: 'expense',
          linkedRecordType: 'business_expense',
          linkedRecordId: expense.id,
          beforeValues: null,
          afterValues: { amount: expense.amount, description: expense.description, category },
        }
      );
    }

    case 'SEARCH_RECORDS': {
      const q = parsed.searchQuery || '';
      const res = await searchBusinessRecords(params.businessId, q);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.searchSummary(q, res.customers.length, res.employees.length, res.transactions.length),
          data: { query: q, ...res },
        },
        {
          interpretedAction: `Search business records for "${q}"`,
          structuredAction: { intent: 'SEARCH_RECORDS', query: q },
          dbOperation: 'SELECT customers, employees, products, customer_transactions, business_expenses',
          savedResult: `Found ${res.customers.length} customers, ${res.employees.length} staff, ${res.transactions.length} transactions`,
        }
      );
    }

    case 'GENERATE_REPORT': {
      const period = parsed.reportPeriod ?? 'month';
      const report = await generateBusinessReport(params.businessId, period);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.reportSummary(
            period,
            report.deliveriesTotal,
            report.paymentsTotal,
            report.expensesTotal,
            report.totalOutstanding
          ),
          data: { report },
        },
        {
          interpretedAction: `Generate ${period} business summary report`,
          structuredAction: { intent: 'GENERATE_REPORT', period },
          dbOperation: 'SELECT aggregates (customer_transactions, business_expenses, employee_ledger)',
          savedResult: `${period} report: Deliveries ₹${report.deliveriesTotal}, Payments ₹${report.paymentsTotal}, Expenses ₹${report.expensesTotal}`,
        }
      );
    }

    case 'DEACTIVATE_CUSTOMER':
    case 'DEACTIVATE_EMPLOYEE': {
      const kind = parsed.intent === 'DEACTIVATE_CUSTOMER' ? 'customer' : 'employee';
      const { person, earlyReturn } = await resolveTarget(kind, parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;

      if (!params.confirmed) {
        return finish(
          {
            status: 'needs_confirmation',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.confirmDeactivate(kind, person.full_name, person.permanent_code),
            pendingAction: {
              rawCommand: rawTrimmed,
              parsed,
              resolvedEntityId: person.id,
              confirmReason: `deactivate_${kind}`,
            },
          },
          {
            interpretedAction: `Request confirmation to deactivate ${kind} ${person.full_name} (${person.permanent_code})`,
            structuredAction: { intent: parsed.intent, entityId: person.id },
            dbOperation: 'NONE (awaiting confirmation)',
            savedResult: 'Awaiting destructive action confirmation',
            entityType: kind,
            customerId: kind === 'customer' ? person.id : undefined,
            customerNameSnapshot: kind === 'customer' ? person.full_name : undefined,
            employeeId: kind === 'employee' ? person.id : undefined,
            employeeNameSnapshot: kind === 'employee' ? person.full_name : undefined,
          },
          {
            type: 'pending_confirmation',
            rawCommand: rawTrimmed,
            resolvedEntityId: person.id,
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
          }
        );
      }

      const table = kind === 'customer' ? 'customers' : 'employees';
      await query(`UPDATE ${table} SET is_active = FALSE, updated_at = NOW() WHERE id = $1 AND business_id = $2`, [
        person.id,
        params.businessId,
      ]);
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.deactivated(kind, person.full_name),
          data: { id: person.id, kind },
        },
        {
          interpretedAction: `Deactivate ${kind} ${person.full_name} (${person.permanent_code}) while preserving ledger history`,
          structuredAction: { intent: parsed.intent, entityId: person.id },
          dbOperation: `UPDATE ${table} SET is_active = FALSE`,
          savedResult: `${person.full_name} deactivated; historical transactions preserved`,
          entityType: kind,
          customerId: kind === 'customer' ? person.id : undefined,
          customerNameSnapshot: kind === 'customer' ? person.full_name : undefined,
          employeeId: kind === 'employee' ? person.id : undefined,
          employeeNameSnapshot: kind === 'employee' ? person.full_name : undefined,
          linkedRecordType: kind,
          linkedRecordId: person.id,
          beforeValues: { is_active: person.is_active },
          afterValues: { is_active: false },
        }
      );
    }

    case 'CANCEL_ACTION': {
      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.nothingToCancel(),
        },
        {
          interpretedAction: 'Owner said cancel with no active flow or pending confirmation',
          structuredAction: { intent: 'CANCEL_ACTION' },
          dbOperation: 'NONE',
          savedResult: 'No pending operation to cancel',
        }
      );
    }

    case 'GET_CUSTOMER_HISTORY': {
      const { person, earlyReturn } = await resolveTarget('customer', parsed.personName);
      if (earlyReturn || !person) return earlyReturn!;
      const [ledger, personHist] = await Promise.all([
        getCustomerLedger(params.businessId, person.id),
        getSinglePersonHistory(params.businessId, 'customer', person.id),
      ]);

      const recentSummary = ledger.transactions
        .slice(0, 3)
        .map((tx) => {
          const item =
            tx.tx_type === 'delivery'
              ? `${tx.quantity} ${tx.unit_snapshot} ${tx.product_name_snapshot}`
              : tx.tx_type === 'payment'
                ? 'Payment'
                : 'Adjustment';
          return `${tx.tx_date}: ${item} ₹${tx.amount}`;
        })
        .join('; ');

      const customerHistory = {
        customerId: person.id,
        customerCode: person.permanent_code,
        customerName: person.full_name,
        deliveriesTotal: ledger.balance.deliveries,
        paymentsTotal: ledger.balance.payments,
        outstanding: ledger.balance.outstanding,
        transactionCount: ledger.transactions.length,
        auditActionCount: Number(personHist.summary.actionCount ?? 0),
        recentTransactions: ledger.transactions.slice(0, 8),
      };

      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.customerFullHistory(
            person.preferred_name || person.full_name,
            ledger.balance.deliveries,
            ledger.balance.payments,
            ledger.balance.outstanding,
            ledger.transactions.length,
            recentSummary
          ),
          data: {
            customer: person,
            balance: ledger.balance,
            ledger,
            customerHistory,
          },
        },
        {
          interpretedAction: `Fetch complete ledger & history for ${person.full_name} (${person.permanent_code})`,
          structuredAction: {
            intent: 'GET_CUSTOMER_HISTORY',
            customerId: person.id,
            txCount: ledger.transactions.length,
            outstanding: ledger.balance.outstanding,
          },
          dbOperation: 'SELECT customer_transactions + audit_logs',
          savedResult: `${person.full_name}: ${ledger.transactions.length} transactions, Outstanding ₹${ledger.balance.outstanding}`,
          entityType: 'customer',
          customerId: person.id,
          customerNameSnapshot: person.full_name,
          linkedRecordType: 'customer',
          linkedRecordId: person.id,
        }
      );
    }

    case 'CORRECT_TRANSACTION': {
      const recent = await listRecentEditableEntries(
        params.businessId,
        parsed.personName?.trim() || undefined,
        parsed.txTypeFilter,
        parsed.dateFilter
      );
      if (recent.length === 0) {
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: pack.replies.correctionNoTarget(),
          },
          {
            interpretedAction: 'Requested transaction correction — no recent editable entries found',
            structuredAction: { intent: 'CORRECT_TRANSACTION', dateFilter: parsed.dateFilter || '' },
            dbOperation: 'NONE',
            savedResult: 'No target entry available',
          }
        );
      }

      // Check if last session audit corresponds directly to one of the recent entries
      let singleTarget: EditableCandidate | undefined;
      if (recent.length === 1) {
        singleTarget = recent[0];
      } else if (session.context.lastAuditId && !parsed.personName) {
        const lastAud = await query<{ linked_record_id: string }>(
          'SELECT linked_record_id FROM audit_logs WHERE id = $1 AND business_id = $2',
          [session.context.lastAuditId, params.businessId]
        );
        const linkedId = lastAud.rows[0]?.linked_record_id;
        if (linkedId) {
          singleTarget = recent.find((r) => r.recordId === linkedId);
        }
      }

      const providedVal = parsed.amount ?? parsed.quantity;
      const providedDate = parsed.txDate;
      if (singleTarget && ((providedVal && providedVal > 0) || (providedDate && singleTarget.recordType === 'customer_transaction'))) {
        const userRow = await query<{ name: string }>('SELECT name FROM users WHERE id = $1', [params.userId]);
        const userName = userRow.rows[0]?.name || 'Owner';
        const reason = parsed.correctionReason || `Voice correction: ${rawTrimmed}`;

        if (singleTarget.recordType === 'customer_transaction') {
          const hasNum = Boolean(providedVal && providedVal > 0);
          const useQty =
            hasNum &&
            singleTarget.txType === 'delivery' &&
            parsed.quantity !== undefined &&
            parsed.amount === undefined;
          const corr = await correctCustomerTransaction({
            businessId: params.businessId,
            customerId: singleTarget.personId,
            txId: singleTarget.recordId,
            userId: params.userId,
            userName,
            reason,
            quantity: hasNum && useQty ? providedVal : undefined,
            amount: hasNum && !useQty ? providedVal : undefined,
            txDate: providedDate || undefined,
          });
          const summaryText = !hasNum && providedDate
            ? `${singleTarget.personName} entry date updated from ${String(corr.beforeValues.tx_date)} to ${String(corr.afterValues.tx_date)}`
            : useQty
              ? `${singleTarget.personName} quantity updated to ${providedVal} (₹${Number(corr.afterValues.amount)})`
              : `${singleTarget.personName} amount updated from ₹${Number(corr.beforeValues.amount)} to ₹${Number(corr.afterValues.amount)}`;
          return finish(
            {
              status: 'executed',
              language: parsed.language,
              intent: 'CORRECT_TRANSACTION',
              parserSource: parsed.parserSource,
              reply: pack.replies.correctionApplied(summaryText),
              data: { correction: corr, customerId: singleTarget.personId },
            },
            {
              interpretedAction: `Corrected transaction ${singleTarget.recordId}: ${summaryText}`,
              dbOperation: 'UPDATE customer_transactions + INSERT record_corrections',
              savedResult: summaryText,
              customerId: singleTarget.personId,
              customerNameSnapshot: singleTarget.personName,
            },
            undefined,
            corr.auditLogId
          );
        } else if (providedVal && providedVal > 0) {
          const corr = await correctEmployeeLedgerEntry({
            businessId: params.businessId,
            employeeId: singleTarget.personId,
            entryId: singleTarget.recordId,
            userId: params.userId,
            userName,
            reason,
            amount: providedVal,
          });
          const summaryText = `${singleTarget.personName} ${singleTarget.txType.replace('_', ' ')} updated to ₹${providedVal}`;
          return finish(
            {
              status: 'executed',
              language: parsed.language,
              intent: 'CORRECT_TRANSACTION',
              parserSource: parsed.parserSource,
              reply: pack.replies.correctionApplied(summaryText),
              data: { correction: corr, employeeId: singleTarget.personId },
            },
            {
              interpretedAction: `Corrected employee ledger ${singleTarget.recordId}: ${summaryText}`,
              dbOperation: 'UPDATE employee_ledger + INSERT record_corrections',
              savedResult: summaryText,
              employeeId: singleTarget.personId,
              employeeNameSnapshot: singleTarget.personName,
            },
            undefined,
            corr.auditLogId
          );
        }
      }

      if (singleTarget) {
        return finish(
          {
            status: 'needs_clarification',
            language: parsed.language,
            intent: 'CORRECT_TRANSACTION',
            parserSource: parsed.parserSource,
            reply: pack.replies.askCorrectionValue(singleTarget.entrySummary),
            guidedStep: { type: 'correct_transaction', step: 'ask_new_value', skippable: false, options: ['Cancel'] },
          },
          {
            interpretedAction: `Identified recent entry "${singleTarget.entrySummary}" for correction; asking corrected value`,
            structuredAction: { intent: 'CORRECT_TRANSACTION', recordId: singleTarget.recordId },
            dbOperation: 'NONE (awaiting corrected value)',
            savedResult: 'Awaiting corrected value',
          },
          {
            type: 'correct_transaction',
            step: 'ask_new_value',
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
            reason: rawTrimmed,
            target: {
              recordType: singleTarget.recordType,
              recordId: singleTarget.recordId,
              personId: singleTarget.personId,
              personName: singleTarget.personName,
              txType: singleTarget.txType,
              unitPrice: singleTarget.unitPrice,
              entrySummary: singleTarget.entrySummary,
            },
          }
        );
      }

      const topCandidates = recent.slice(0, 5);
      return finish(
        {
          status: 'needs_clarification',
          language: parsed.language,
          intent: 'CORRECT_TRANSACTION',
          parserSource: parsed.parserSource,
          reply: pack.replies.askCorrectionTarget(),
          guidedStep: { type: 'correct_transaction', step: 'select_entry', skippable: false, options: ['Cancel'] },
          data: {
            actionChoices: topCandidates.map((c, idx) => ({
              id: c.recordId,
              label: `${idx + 1}. ${c.entrySummary}`,
              value: String(idx + 1),
            })),
          },
        },
        {
          interpretedAction: `Listed ${topCandidates.length} recent entries for owner to pick correction target`,
          structuredAction: { intent: 'CORRECT_TRANSACTION', candidateCount: topCandidates.length },
          dbOperation: 'NONE (awaiting entry selection)',
          savedResult: 'Asked owner which entry to correct',
        },
        {
          type: 'correct_transaction',
          step: 'select_entry',
          language: parsed.language,
          replyScript: parsed.replyScript ?? 'latin',
          reason: rawTrimmed,
          candidates: topCandidates.map((c) => ({
            recordType: c.recordType,
            recordId: c.recordId,
            personId: c.personId,
            personName: c.personName,
            txType: c.txType,
            unitPrice: c.unitPrice,
            entrySummary: c.entrySummary,
          })),
        }
      );
    }

    case 'UNDO_LAST_ACTION': {
      const reversible = await findReversibleAuditEntries(params.businessId, 25);
      let candidates = reversible;

      if (parsed.personName?.trim()) {
        const q = parsed.personName.trim().toLowerCase();
        candidates = candidates.filter(
          (e) =>
            e.customer_name_snapshot.toLowerCase().includes(q) ||
            e.employee_name_snapshot.toLowerCase().includes(q) ||
            e.original_command.toLowerCase().includes(q)
        );
      }

      if (parsed.txTypeFilter) {
        const allowedIntents =
          parsed.txTypeFilter === 'delivery'
            ? new Set(['RECORD_DELIVERY'])
            : parsed.txTypeFilter === 'payment'
              ? new Set(['RECORD_PAYMENT'])
              : parsed.txTypeFilter === 'attendance'
                ? new Set(['MARK_ATTENDANCE'])
                : parsed.txTypeFilter === 'advance'
                  ? new Set(['EMPLOYEE_ADVANCE', 'EMPLOYEE_DEDUCTION', 'PAY_SALARY'])
                  : new Set(['RECORD_EXPENSE']);
        candidates = candidates.filter((e) => allowedIntents.has(e.interpreted_intent));
      }

      let resolvedDateFilter: string | undefined;
      if (parsed.dateFilter) {
        const today = new Date();
        if (parsed.dateFilter === 'today') {
          resolvedDateFilter = today.toISOString().slice(0, 10);
        } else if (parsed.dateFilter === 'yesterday') {
          const y = new Date(today);
          y.setDate(y.getDate() - 1);
          resolvedDateFilter = y.toISOString().slice(0, 10);
        } else {
          resolvedDateFilter = parsed.dateFilter;
        }
        candidates = candidates.filter((e) => {
          const after = e.after_values ?? {};
          const entryDate =
            (typeof after.tx_date === 'string' && after.tx_date.slice(0, 10)) ||
            (typeof after.attendance_date === 'string' && after.attendance_date.slice(0, 10)) ||
            (typeof after.entry_date === 'string' && after.entry_date.slice(0, 10)) ||
            (typeof after.date === 'string' && after.date.slice(0, 10)) ||
            toIsoDateOnly(e.created_at);
          return entryDate === resolvedDateFilter;
        });
      }

      if (candidates.length === 0) {
        const hasFilter = Boolean(resolvedDateFilter || parsed.txTypeFilter || parsed.personName?.trim());
        const filterLabel = [
          parsed.dateFilter === 'yesterday' ? 'yesterday' : resolvedDateFilter,
          parsed.txTypeFilter,
          parsed.personName?.trim(),
        ]
          .filter(Boolean)
          .join(' ');
        return finish(
          {
            status: 'error',
            language: parsed.language,
            intent: parsed.intent,
            parserSource: parsed.parserSource,
            reply: hasFilter ? pack.replies.undoNotFoundForFilter(filterLabel) : pack.replies.undoUnavailable(),
          },
          {
            interpretedAction: `Attempted voice undo (${filterLabel || 'last action'}) — no matching reversible transaction found`,
            structuredAction: {
              intent: 'UNDO_LAST_ACTION',
              personFilter: parsed.personName || '',
              dateFilter: resolvedDateFilter || '',
              txTypeFilter: parsed.txTypeFilter || '',
            },
            dbOperation: 'NONE',
            savedResult: 'Nothing reversed',
          }
        );
      }

      // If a date filter matched multiple ambiguous entries, ask clarification instead of blindly cancelling one
      if (resolvedDateFilter && candidates.length > 1 && !parsed.personName) {
        const choices = candidates.slice(0, 5).map((e) => ({
          auditId: e.id,
          label: e.saved_result || e.interpreted_action,
          intent: e.interpreted_intent,
          date: resolvedDateFilter!,
        }));
        return finish(
          {
            status: 'needs_clarification',
            language: parsed.language,
            intent: 'UNDO_LAST_ACTION',
            parserSource: parsed.parserSource,
            reply: pack.replies.undoClarifyMultiple(),
            data: {
              actionChoices: choices.map((c, idx) => ({
                id: c.auditId,
                label: `${idx + 1}. ${c.label}`,
                value: String(idx + 1),
              })),
            },
          },
          {
            interpretedAction: `Multiple reversible entries found for ${resolvedDateFilter} — requesting clarification`,
            structuredAction: { intent: 'UNDO_LAST_ACTION', dateFilter: resolvedDateFilter, count: choices.length },
            dbOperation: 'NONE (clarification required)',
            savedResult: 'Asked owner which entry to cancel',
          },
          {
            type: 'pending_undo',
            rawCommand: rawTrimmed,
            candidates: choices,
            language: parsed.language,
            replyScript: parsed.replyScript ?? 'latin',
          }
        );
      }

      const target = candidates[0];
      const commandLogId = `cmd-${crypto.randomUUID().slice(0, 10)}`;
      await query(
        `INSERT INTO command_logs (id, business_id, user_id, raw_text, detected_language, intent, parser_source, status, reply_text, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'executed', '', '{}'::jsonb)`,
        [commandLogId, params.businessId, params.userId, rawTrimmed, parsed.language, parsed.intent, parsed.parserSource]
      );

      const undone = await reverseAuditAction({
        businessId: params.businessId,
        userId: params.userId,
        targetAuditId: target.id,
        rawCommand: rawTrimmed,
        language: parsed.language,
        commandLogId,
      });

      const replyText = pack.replies.undoExecuted(undone.summary);
      await query(`UPDATE command_logs SET reply_text = $1 WHERE id = $2`, [replyText, commandLogId]);

      return finish(
        {
          status: 'executed',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: replyText,
          data: {
            reversedAuditId: target.id,
            reversedIntent: target.interpreted_intent,
            compensatingRecordId: undone.compensatingRecordId,
            summary: undone.summary,
          },
        },
        {
          interpretedAction: `Reverse ${target.interpreted_intent}: ${undone.summary}`,
          dbOperation: 'Compensating reversal (original audit preserved)',
          savedResult: `Reversed ${undone.summary}`,
          customerId: target.customer_id ?? undefined,
          customerNameSnapshot: target.customer_name_snapshot,
          employeeId: target.employee_id ?? undefined,
          employeeNameSnapshot: target.employee_name_snapshot,
        },
        undefined,
        undone.auditLogId
      );
    }

    case 'CHAT_RESPONSE': {
      const replyText = parsed.naturalReply?.trim() || pack.replies.unknownCommand();
      const asksQuestion = replyText.includes('?');
      return finish(
        {
          status: asksQuestion ? 'needs_clarification' : 'executed',
          language: parsed.language,
          intent: 'CHAT_RESPONSE',
          parserSource: parsed.parserSource,
          reply: replyText,
        },
        {
          interpretedAction: 'Conversational follow-up / general chat response',
          structuredAction: { intent: 'CHAT_RESPONSE', parserSource: parsed.parserSource },
          dbOperation: 'NONE',
          savedResult: 'No database mutation',
        }
      );
    }

    default:
      return finish(
        {
          status: 'error',
          language: parsed.language,
          intent: parsed.intent,
          parserSource: parsed.parserSource,
          reply: pack.replies.unknownCommand(),
        },
        {
          interpretedAction: `Unsupported intent "${parsed.intent}"`,
          structuredAction: { intent: parsed.intent },
          dbOperation: 'NONE',
          savedResult: 'No data modified',
        }
      );
  }
}
