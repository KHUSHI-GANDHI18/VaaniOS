import crypto from 'node:crypto';
import { query, withTransaction } from '../../db/client.ts';
import { maskRawPhoneString } from './contacts.ts';

export interface AuditLogInput {
  businessId: string;
  userId: string;
  userName?: string;
  commandLogId?: string | null;
  source?: 'voice' | 'manual' | 'correction' | 'billing';
  originalCommand: string;
  detectedLanguage?: string;
  interpretedIntent: string;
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
  status?: 'executed' | 'needs_clarification' | 'needs_confirmation' | 'error';
}

export interface AuditLogRecord {
  id: string;
  business_id: string;
  user_id: string;
  user_name: string;
  command_log_id: string | null;
  source: string;
  original_command: string;
  detected_language: string;
  interpreted_intent: string;
  interpreted_action: string;
  structured_action: Record<string, unknown>;
  db_operation: string;
  saved_result: string;
  entity_type: string;
  customer_id: string | null;
  customer_name_snapshot: string;
  employee_id: string | null;
  employee_name_snapshot: string;
  product_id: string | null;
  product_name_snapshot: string;
  linked_record_type: string;
  linked_record_id: string;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
  status: string;
  is_disputed: boolean;
  dispute_reason: string;
  disputed_by: string;
  disputed_at: string | null;
  dispute_resolved: boolean;
  dispute_resolution_note: string;
  created_at: string;
}

export interface CorrectionRecord {
  id: string;
  business_id: string;
  audit_log_id: string | null;
  record_type: string;
  record_id: string;
  original_audit_id: string | null;
  corrected_by_user_id: string;
  corrected_by_name: string;
  reason: string;
  before_values: Record<string, unknown>;
  after_values: Record<string, unknown>;
  created_at: string;
}

function toIsoDateStr(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function parseJsonCol<T = Record<string, unknown>>(val: unknown): T | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return null;
    }
  }
  return val as T;
}

function mapAuditRow(r: Record<string, unknown>): AuditLogRecord {
  return {
    id: String(r.id),
    business_id: String(r.business_id),
    user_id: String(r.user_id),
    user_name: String(r.user_name ?? ''),
    command_log_id: r.command_log_id ? String(r.command_log_id) : null,
    source: String(r.source ?? 'voice'),
    original_command: String(r.original_command ?? ''),
    detected_language: String(r.detected_language ?? 'en'),
    interpreted_intent: String(r.interpreted_intent ?? 'UNKNOWN'),
    interpreted_action: String(r.interpreted_action ?? ''),
    structured_action: parseJsonCol(r.structured_action) ?? {},
    db_operation: String(r.db_operation ?? ''),
    saved_result: String(r.saved_result ?? ''),
    entity_type: String(r.entity_type ?? ''),
    customer_id: r.customer_id ? String(r.customer_id) : null,
    customer_name_snapshot: String(r.customer_name_snapshot ?? ''),
    employee_id: r.employee_id ? String(r.employee_id) : null,
    employee_name_snapshot: String(r.employee_name_snapshot ?? ''),
    product_id: r.product_id ? String(r.product_id) : null,
    product_name_snapshot: String(r.product_name_snapshot ?? ''),
    linked_record_type: String(r.linked_record_type ?? ''),
    linked_record_id: String(r.linked_record_id ?? ''),
    before_values: parseJsonCol(r.before_values),
    after_values: parseJsonCol(r.after_values),
    status: String(r.status ?? 'executed'),
    is_disputed: Boolean(r.is_disputed),
    dispute_reason: String(r.dispute_reason ?? ''),
    disputed_by: String(r.disputed_by ?? ''),
    disputed_at: r.disputed_at ? String(r.disputed_at) : null,
    dispute_resolved: Boolean(r.dispute_resolved),
    dispute_resolution_note: String(r.dispute_resolution_note ?? ''),
    created_at: String(r.created_at),
  };
}

function mapCorrectionRow(r: Record<string, unknown>): CorrectionRecord {
  return {
    id: String(r.id),
    business_id: String(r.business_id),
    audit_log_id: r.audit_log_id ? String(r.audit_log_id) : null,
    record_type: String(r.record_type),
    record_id: String(r.record_id),
    original_audit_id: r.original_audit_id ? String(r.original_audit_id) : null,
    corrected_by_user_id: String(r.corrected_by_user_id),
    corrected_by_name: String(r.corrected_by_name ?? ''),
    reason: String(r.reason ?? ''),
    before_values: parseJsonCol(r.before_values) ?? {},
    after_values: parseJsonCol(r.after_values) ?? {},
    created_at: String(r.created_at),
  };
}

export async function recordAuditEvent(input: AuditLogInput): Promise<AuditLogRecord> {
  const id = `aud-${crypto.randomUUID().slice(0, 10)}`;
  let userName = input.userName ?? '';
  if (!userName && input.userId) {
    const uRes = await query<{ name: string }>('SELECT name FROM users WHERE id = $1', [input.userId]);
    userName = uRes.rows[0]?.name ?? '';
  }

  await query(
    `INSERT INTO audit_logs (
       id, business_id, user_id, user_name, command_log_id, source,
       original_command, detected_language, interpreted_intent, interpreted_action,
       structured_action, db_operation, saved_result, entity_type,
       customer_id, customer_name_snapshot, employee_id, employee_name_snapshot,
       product_id, product_name_snapshot, linked_record_type, linked_record_id,
       before_values, after_values, status
     )
     VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10,
       $11::jsonb, $12, $13, $14,
       $15, $16, $17, $18,
       $19, $20, $21, $22,
       $23::jsonb, $24::jsonb, $25
     )`,
    [
      id,
      input.businessId,
      input.userId,
      userName,
      input.commandLogId ?? null,
      input.source ?? 'voice',
      input.originalCommand,
      input.detectedLanguage ?? 'en',
      input.interpretedIntent,
      input.interpretedAction,
      JSON.stringify(input.structuredAction ?? {}),
      input.dbOperation ?? '',
      input.savedResult ?? '',
      input.entityType ?? '',
      input.customerId ?? null,
      input.customerNameSnapshot ?? '',
      input.employeeId ?? null,
      input.employeeNameSnapshot ?? '',
      input.productId ?? null,
      input.productNameSnapshot ?? '',
      input.linkedRecordType ?? '',
      input.linkedRecordId ?? '',
      input.beforeValues ? JSON.stringify(input.beforeValues) : null,
      input.afterValues ? JSON.stringify(input.afterValues) : null,
      input.status ?? 'executed',
    ]
  );

  const res = await query<Record<string, unknown>>('SELECT * FROM audit_logs WHERE id = $1', [id]);
  return mapAuditRow(res.rows[0]);
}

export async function queryAuditHistory(params: {
  businessId: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  customerId?: string;
  employeeId?: string;
  actionType?: string;
  status?: string;
  disputedOnly?: boolean;
  limit?: number;
}): Promise<{ entries: AuditLogRecord[]; totalDisputed: number }> {
  const clauses: string[] = ['business_id = $1'];
  const values: unknown[] = [params.businessId];
  let idx = 2;

  if (params.search?.trim()) {
    const q = `%${params.search.trim()}%`;
    clauses.push(
      `(original_command ILIKE $${idx} OR interpreted_action ILIKE $${idx} OR saved_result ILIKE $${idx} OR customer_name_snapshot ILIKE $${idx} OR employee_name_snapshot ILIKE $${idx} OR linked_record_id ILIKE $${idx})`
    );
    values.push(q);
    idx++;
  }

  if (params.dateFrom?.trim()) {
    clauses.push(`created_at >= $${idx++}::date`);
    values.push(params.dateFrom.trim());
  }

  if (params.dateTo?.trim()) {
    clauses.push(`created_at < ($${idx++}::date + INTERVAL '1 day')`);
    values.push(params.dateTo.trim());
  }

  if (params.customerId?.trim()) {
    clauses.push(`customer_id = $${idx++}`);
    values.push(params.customerId.trim());
  }

  if (params.employeeId?.trim()) {
    clauses.push(`employee_id = $${idx++}`);
    values.push(params.employeeId.trim());
  }

  if (params.actionType?.trim()) {
    clauses.push(`interpreted_intent = $${idx++}`);
    values.push(params.actionType.trim());
  }

  if (params.status?.trim()) {
    clauses.push(`status = $${idx++}`);
    values.push(params.status.trim());
  }

  if (params.disputedOnly) {
    clauses.push('is_disputed = TRUE');
  }

  const limit = Math.min(Math.max(Number(params.limit ?? 80), 1), 200);
  values.push(limit);

  const [rowsRes, disputedCountRes] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT * FROM audit_logs
       WHERE ${clauses.join(' AND ')}
       ORDER BY created_at DESC
       LIMIT $${idx}`,
      values
    ),
    query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt FROM audit_logs WHERE business_id = $1 AND is_disputed = TRUE AND dispute_resolved = FALSE`,
      [params.businessId]
    ),
  ]);

  return {
    entries: rowsRes.rows.map(mapAuditRow),
    totalDisputed: Number(disputedCountRes.rows[0]?.cnt ?? 0),
  };
}

export async function getAuditEntryDetails(businessId: string, auditId: string) {
  const audRes = await query<Record<string, unknown>>(
    'SELECT * FROM audit_logs WHERE id = $1 AND business_id = $2',
    [auditId, businessId]
  );
  if (audRes.rows.length === 0) {
    throw new Error('Audit record not found in active business');
  }
  const entry = mapAuditRow(audRes.rows[0]);

  let currentRecord: Record<string, unknown> | null = null;
  if (entry.linked_record_id) {
    if (entry.linked_record_type === 'customer_transaction' || entry.linked_record_type === 'payment') {
      const tx = await query<Record<string, unknown>>(
        `SELECT t.*, c.full_name AS customer_name, c.permanent_code AS customer_code
         FROM customer_transactions t
         LEFT JOIN customers c ON c.id = t.customer_id
         WHERE t.id = $1 AND t.business_id = $2`,
        [entry.linked_record_id, businessId]
      );
      if (tx.rows.length > 0) {
        const r = tx.rows[0];
        currentRecord = {
          ...r,
          quantity: Number(r.quantity),
          unit_price_snapshot: Number(r.unit_price_snapshot),
          amount: Number(r.amount),
          tx_date: toIsoDateStr(r.tx_date),
        };
      }
    } else if (entry.linked_record_type === 'employee_ledger') {
      const ed = await query<Record<string, unknown>>(
        `SELECT l.*, e.full_name AS employee_name, e.permanent_code AS employee_code
         FROM employee_ledger l
         LEFT JOIN employees e ON e.id = l.employee_id
         WHERE l.id = $1 AND l.business_id = $2`,
        [entry.linked_record_id, businessId]
      );
      if (ed.rows.length > 0) {
        const r = ed.rows[0];
        currentRecord = {
          ...r,
          amount: Number(r.amount),
          entry_date: toIsoDateStr(r.entry_date),
        };
      }
    } else if (entry.linked_record_type === 'employee_attendance') {
      const att = await query<Record<string, unknown>>(
        `SELECT a.*, e.full_name AS employee_name, e.permanent_code AS employee_code
         FROM employee_attendance a
         LEFT JOIN employees e ON e.id = a.employee_id
         WHERE a.id = $1 AND a.business_id = $2`,
        [entry.linked_record_id, businessId]
      );
      if (att.rows.length > 0) {
        const r = att.rows[0];
        currentRecord = {
          ...r,
          attendance_date: toIsoDateStr(r.attendance_date),
        };
      }
    }
  }

  let corrections: CorrectionRecord[] = [];
  if (entry.linked_record_id) {
    const corrRes = await query<Record<string, unknown>>(
      `SELECT * FROM record_corrections
       WHERE business_id = $1 AND record_id = $2
       ORDER BY created_at DESC`,
      [businessId, entry.linked_record_id]
    );
    corrections = corrRes.rows.map(mapCorrectionRow);
  }

  // Also fetch any related audit events sharing the same linked_record_id
  let relatedAudits: AuditLogRecord[] = [];
  if (entry.linked_record_id) {
    const relRes = await query<Record<string, unknown>>(
      `SELECT * FROM audit_logs
       WHERE business_id = $1 AND linked_record_id = $2
       ORDER BY created_at ASC`,
      [businessId, entry.linked_record_id]
    );
    relatedAudits = relRes.rows.map(mapAuditRow);
  }

  return { entry, currentRecord, corrections, relatedAudits };
}

export async function updateAuditDispute(params: {
  businessId: string;
  auditId: string;
  userName: string;
  isDisputed: boolean;
  reason?: string;
  disputeResolved?: boolean;
  resolutionNote?: string;
}): Promise<AuditLogRecord> {
  const existing = await query<Record<string, unknown>>(
    'SELECT * FROM audit_logs WHERE id = $1 AND business_id = $2',
    [params.auditId, params.businessId]
  );
  if (existing.rows.length === 0) {
    throw new Error('Audit entry not found');
  }

  const cur = mapAuditRow(existing.rows[0]);
  const nextDisputed = params.isDisputed;
  const nextReason = params.reason !== undefined ? params.reason.trim() : cur.dispute_reason;
  const nextResolved = params.disputeResolved !== undefined ? params.disputeResolved : cur.dispute_resolved;
  const nextResNote = params.resolutionNote !== undefined ? params.resolutionNote.trim() : cur.dispute_resolution_note;

  await query(
    `UPDATE audit_logs
     SET is_disputed = $1,
         dispute_reason = $2,
         disputed_by = $3,
         disputed_at = COALESCE(disputed_at, NOW()),
         dispute_resolved = $4,
         dispute_resolution_note = $5
     WHERE id = $6 AND business_id = $7`,
    [
      nextDisputed,
      nextReason,
      cur.disputed_by || params.userName,
      nextResolved,
      nextResNote,
      params.auditId,
      params.businessId,
    ]
  );

  const updated = await query<Record<string, unknown>>('SELECT * FROM audit_logs WHERE id = $1', [params.auditId]);
  return mapAuditRow(updated.rows[0]);
}

export async function correctCustomerTransaction(params: {
  businessId: string;
  customerId: string;
  txId: string;
  userId: string;
  userName: string;
  reason: string;
  quantity?: number;
  unitPrice?: number;
  amount?: number;
  notes?: string;
  txDate?: string;
}) {
  const reason = params.reason.trim();
  if (!reason) throw new Error('A correction reason is required');

  return withTransaction(async (tx) => {
    const curRes = await tx.query<Record<string, unknown>>(
      `SELECT t.*, c.full_name AS customer_name
       FROM customer_transactions t
       JOIN customers c ON c.id = t.customer_id
       WHERE t.id = $1 AND t.customer_id = $2 AND t.business_id = $3`,
      [params.txId, params.customerId, params.businessId]
    );
    if (curRes.rows.length === 0) {
      throw new Error('Transaction not found in active business');
    }
    const cur = curRes.rows[0];
    const txType = String(cur.tx_type);
    const prevQty = Number(cur.quantity);
    const prevPrice = Number(cur.unit_price_snapshot);
    const prevAmt = Number(cur.amount);
    const prevNotes = String(cur.notes ?? '');
    const prevDate = toIsoDateStr(cur.tx_date);

    const nextQty = params.quantity !== undefined ? Number(params.quantity) : prevQty;
    const nextPrice = params.unitPrice !== undefined ? Number(params.unitPrice) : prevPrice;
    let nextAmt = params.amount !== undefined ? Number(params.amount) : prevAmt;
    if (txType === 'delivery' && params.amount === undefined && (params.quantity !== undefined || params.unitPrice !== undefined)) {
      nextAmt = Math.round(nextQty * nextPrice * 100) / 100;
    }
    if (nextAmt <= 0 || Number.isNaN(nextAmt)) {
      throw new Error('Corrected amount must be greater than zero');
    }
    if (txType === 'delivery' && (nextQty <= 0 || Number.isNaN(nextQty))) {
      throw new Error('Corrected quantity must be greater than zero');
    }

    const nextNotes = params.notes !== undefined ? params.notes.trim() : prevNotes;
    const nextDate = params.txDate?.trim() || prevDate;

    const beforeValues = {
      tx_type: txType,
      product_name: String(cur.product_name_snapshot ?? ''),
      quantity: prevQty,
      unit_price_snapshot: prevPrice,
      amount: prevAmt,
      notes: prevNotes,
      tx_date: prevDate,
    };

    const afterValues = {
      tx_type: txType,
      product_name: String(cur.product_name_snapshot ?? ''),
      quantity: nextQty,
      unit_price_snapshot: nextPrice,
      amount: nextAmt,
      notes: nextNotes,
      tx_date: nextDate,
    };

    await tx.query(
      `UPDATE customer_transactions
       SET quantity = $1, unit_price_snapshot = $2, amount = $3, notes = $4, tx_date = $5
       WHERE id = $6 AND business_id = $7`,
      [nextQty, nextPrice, nextAmt, nextNotes, nextDate, params.txId, params.businessId]
    );

    // Find original audit record if one exists (never modify it)
    const origAuditRes = await tx.query<{ id: string }>(
      `SELECT id FROM audit_logs
       WHERE business_id = $1 AND linked_record_id = $2
       ORDER BY created_at ASC LIMIT 1`,
      [params.businessId, params.txId]
    );
    const originalAuditId = origAuditRes.rows[0]?.id ?? null;

    const correctionAuditId = `aud-${crypto.randomUUID().slice(0, 10)}`;
    const customerName = String(cur.customer_name ?? '');
    const productName = String(cur.product_name_snapshot ?? '');

    const dateChanged = prevDate !== nextDate;
    const amtChanged = prevAmt !== nextAmt || prevQty !== nextQty;
    const savedSummary =
      txType === 'delivery'
        ? amtChanged && dateChanged
          ? `Corrected delivery for ${customerName}: ${prevQty}→${nextQty} ${cur.unit_snapshot} ${productName}, ₹${prevAmt}→₹${nextAmt}, Date ${prevDate}→${nextDate}`
          : dateChanged
            ? `Corrected delivery date for ${customerName} (${nextQty} ${cur.unit_snapshot} ${productName}): ${prevDate}→${nextDate}`
            : `Corrected delivery for ${customerName}: ${prevQty}→${nextQty} ${cur.unit_snapshot} ${productName}, ₹${prevAmt}→₹${nextAmt}`
        : amtChanged && dateChanged
          ? `Corrected payment for ${customerName}: ₹${prevAmt}→₹${nextAmt}, Date ${prevDate}→${nextDate}`
          : dateChanged
            ? `Corrected payment date for ${customerName} (₹${nextAmt}): ${prevDate}→${nextDate}`
            : `Corrected payment for ${customerName}: ₹${prevAmt}→₹${nextAmt}`;

    await tx.query(
      `INSERT INTO audit_logs (
         id, business_id, user_id, user_name, source,
         original_command, detected_language, interpreted_intent, interpreted_action,
         structured_action, db_operation, saved_result, entity_type,
         customer_id, customer_name_snapshot, product_id, product_name_snapshot,
         linked_record_type, linked_record_id, before_values, after_values, status
       )
       VALUES (
         $1, $2, $3, $4, 'correction',
         $5, 'en', 'CORRECT_TRANSACTION', $6,
         $7::jsonb, 'UPDATE customer_transactions', $8, 'customer',
         $9, $10, $11, $12,
         'customer_transaction', $13, $14::jsonb, $15::jsonb, 'executed'
       )`,
      [
        correctionAuditId,
        params.businessId,
        params.userId,
        params.userName,
        `Correction: ${reason}`,
        `Correct transaction ${params.txId} (${reason})`,
        JSON.stringify({ reason, originalAuditId, txId: params.txId }),
        savedSummary,
        params.customerId,
        customerName,
        cur.product_id ? String(cur.product_id) : null,
        productName,
        params.txId,
        JSON.stringify(beforeValues),
        JSON.stringify(afterValues),
      ]
    );

    const correctionId = `corr-${crypto.randomUUID().slice(0, 8)}`;
    await tx.query(
      `INSERT INTO record_corrections (
         id, business_id, audit_log_id, record_type, record_id,
         original_audit_id, corrected_by_user_id, corrected_by_name, reason,
         before_values, after_values
       )
       VALUES ($1, $2, $3, 'customer_transaction', $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)`,
      [
        correctionId,
        params.businessId,
        correctionAuditId,
        params.txId,
        originalAuditId,
        params.userId,
        params.userName,
        reason,
        JSON.stringify(beforeValues),
        JSON.stringify(afterValues),
      ]
    );

    return {
      correctionId,
      auditLogId: correctionAuditId,
      originalAuditId,
      beforeValues,
      afterValues,
    };
  });
}

export async function correctEmployeeLedgerEntry(params: {
  businessId: string;
  employeeId: string;
  entryId: string;
  userId: string;
  userName: string;
  reason: string;
  amount?: number;
  entryType?: 'advance' | 'deduction' | 'salary_paid' | 'bonus';
  notes?: string;
}) {
  const reason = params.reason.trim();
  if (!reason) throw new Error('A correction reason is required');

  return withTransaction(async (tx) => {
    const curRes = await tx.query<Record<string, unknown>>(
      `SELECT l.*, e.full_name AS employee_name
       FROM employee_ledger l
       JOIN employees e ON e.id = l.employee_id
       WHERE l.id = $1 AND l.employee_id = $2 AND l.business_id = $3`,
      [params.entryId, params.employeeId, params.businessId]
    );
    if (curRes.rows.length === 0) throw new Error('Employee ledger entry not found');
    const cur = curRes.rows[0];

    const prevAmt = Number(cur.amount);
    const prevType = String(cur.entry_type);
    const prevNotes = String(cur.notes ?? '');

    const nextAmt = params.amount !== undefined ? Number(params.amount) : prevAmt;
    if (nextAmt <= 0 || Number.isNaN(nextAmt)) throw new Error('Corrected amount must be greater than zero');
    const nextType = params.entryType ?? prevType;
    const nextNotes = params.notes !== undefined ? params.notes.trim() : prevNotes;

    const beforeValues = { entry_type: prevType, amount: prevAmt, notes: prevNotes };
    const afterValues = { entry_type: nextType, amount: nextAmt, notes: nextNotes };

    await tx.query(
      `UPDATE employee_ledger SET entry_type = $1, amount = $2, notes = $3 WHERE id = $4 AND business_id = $5`,
      [nextType, nextAmt, nextNotes, params.entryId, params.businessId]
    );

    const origAuditRes = await tx.query<{ id: string }>(
      `SELECT id FROM audit_logs WHERE business_id = $1 AND linked_record_id = $2 ORDER BY created_at ASC LIMIT 1`,
      [params.businessId, params.entryId]
    );
    const originalAuditId = origAuditRes.rows[0]?.id ?? null;

    const correctionAuditId = `aud-${crypto.randomUUID().slice(0, 10)}`;
    const employeeName = String(cur.employee_name ?? '');

    await tx.query(
      `INSERT INTO audit_logs (
         id, business_id, user_id, user_name, source,
         original_command, detected_language, interpreted_intent, interpreted_action,
         structured_action, db_operation, saved_result, entity_type,
         employee_id, employee_name_snapshot,
         linked_record_type, linked_record_id, before_values, after_values, status
       )
       VALUES (
         $1, $2, $3, $4, 'correction',
         $5, 'en', 'CORRECT_EMPLOYEE_LEDGER', $6,
         $7::jsonb, 'UPDATE employee_ledger', $8, 'employee',
         $9, $10,
         'employee_ledger', $11, $12::jsonb, $13::jsonb, 'executed'
       )`,
      [
        correctionAuditId,
        params.businessId,
        params.userId,
        params.userName,
        `Correction: ${reason}`,
        `Correct employee ledger entry ${params.entryId} (${reason})`,
        JSON.stringify({ reason, originalAuditId, entryId: params.entryId }),
        `Corrected ${employeeName} payroll entry: ₹${prevAmt}→₹${nextAmt}`,
        params.employeeId,
        employeeName,
        params.entryId,
        JSON.stringify(beforeValues),
        JSON.stringify(afterValues),
      ]
    );

    const correctionId = `corr-${crypto.randomUUID().slice(0, 8)}`;
    await tx.query(
      `INSERT INTO record_corrections (
         id, business_id, audit_log_id, record_type, record_id,
         original_audit_id, corrected_by_user_id, corrected_by_name, reason,
         before_values, after_values
       )
       VALUES ($1, $2, $3, 'employee_ledger', $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)`,
      [
        correctionId,
        params.businessId,
        correctionAuditId,
        params.entryId,
        originalAuditId,
        params.userId,
        params.userName,
        reason,
        JSON.stringify(beforeValues),
        JSON.stringify(afterValues),
      ]
    );

    return { correctionId, auditLogId: correctionAuditId, originalAuditId, beforeValues, afterValues };
  });
}

export interface PersonHistorySummary {
  id: string;
  entityType: 'customer' | 'employee';
  permanent_code: string;
  full_name: string;
  preferred_name: string;
  masked_phone: string;
  is_active: boolean;
  actionCount: number;
  lastActivityAt: string | null;
  lastActivitySummary: string;
  outstanding?: number;
  role?: string;
  todayStatus?: string;
  salaryType?: string;
  salaryRate?: number;
}

export async function getPersonWiseBusinessHistory(businessId: string): Promise<{
  customers: PersonHistorySummary[];
  employees: PersonHistorySummary[];
}> {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [custRows, empRows, balRows, attRows, custAuditRows, empAuditRows] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT id, permanent_code, full_name, preferred_name, phone, is_active, created_at
       FROM customers
       WHERE business_id = $1
       ORDER BY is_active DESC, full_name ASC`,
      [businessId]
    ),
    query<Record<string, unknown>>(
      `SELECT id, permanent_code, full_name, preferred_name, role, phone, salary_type, salary_rate, monthly_salary, is_active, created_at
       FROM employees
       WHERE business_id = $1
       ORDER BY is_active DESC, full_name ASC`,
      [businessId]
    ),
    query<{ customer_id: string; deliveries: string; payments: string; adjustments: string }>(
      `SELECT customer_id,
              COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
              COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
              COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
       FROM customer_transactions
       WHERE business_id = $1
       GROUP BY customer_id`,
      [businessId]
    ),
    query<{ employee_id: string; status: string }>(
      `SELECT employee_id, status
       FROM employee_attendance
       WHERE business_id = $1 AND attendance_date = $2`,
      [businessId, todayIso]
    ),
    query<Record<string, unknown>>(
      `SELECT customer_id, saved_result, interpreted_action, created_at
       FROM audit_logs
       WHERE business_id = $1 AND customer_id IS NOT NULL
       ORDER BY created_at DESC`,
      [businessId]
    ),
    query<Record<string, unknown>>(
      `SELECT employee_id, saved_result, interpreted_action, created_at
       FROM audit_logs
       WHERE business_id = $1 AND employee_id IS NOT NULL
       ORDER BY created_at DESC`,
      [businessId]
    ),
  ]);

  const balMap = new Map<string, number>();
  for (const b of balRows.rows) {
    balMap.set(
      b.customer_id,
      Math.round((Number(b.deliveries) + Number(b.adjustments) - Number(b.payments)) * 100) / 100
    );
  }

  const attMap = new Map<string, string>();
  for (const a of attRows.rows) {
    attMap.set(a.employee_id, a.status);
  }

  const custStatMap = new Map<string, { count: number; lastAt: string | null; lastSummary: string }>();
  for (const r of custAuditRows.rows) {
    const cid = String(r.customer_id);
    const existing = custStatMap.get(cid);
    if (!existing) {
      custStatMap.set(cid, {
        count: 1,
        lastAt: String(r.created_at),
        lastSummary: String(r.saved_result || r.interpreted_action || ''),
      });
    } else {
      existing.count += 1;
    }
  }

  const empStatMap = new Map<string, { count: number; lastAt: string | null; lastSummary: string }>();
  for (const r of empAuditRows.rows) {
    const eid = String(r.employee_id);
    const existing = empStatMap.get(eid);
    if (!existing) {
      empStatMap.set(eid, {
        count: 1,
        lastAt: String(r.created_at),
        lastSummary: String(r.saved_result || r.interpreted_action || ''),
      });
    } else {
      existing.count += 1;
    }
  }

  const customers: PersonHistorySummary[] = custRows.rows.map((c) => {
    const id = String(c.id);
    const stat = custStatMap.get(id);
    return {
      id,
      entityType: 'customer',
      permanent_code: String(c.permanent_code),
      full_name: String(c.full_name),
      preferred_name: String(c.preferred_name ?? c.full_name),
      masked_phone: maskRawPhoneString(String(c.phone ?? '')),
      is_active: Boolean(c.is_active),
      actionCount: stat?.count ?? 0,
      lastActivityAt: stat?.lastAt ?? String(c.created_at),
      lastActivitySummary: stat?.lastSummary ?? '',
      outstanding: balMap.get(id) ?? 0,
    };
  });

  const employees: PersonHistorySummary[] = empRows.rows.map((e) => {
    const id = String(e.id);
    const stat = empStatMap.get(id);
    const salaryRate = Number(e.salary_rate || e.monthly_salary || 0);
    return {
      id,
      entityType: 'employee',
      permanent_code: String(e.permanent_code),
      full_name: String(e.full_name),
      preferred_name: String(e.preferred_name ?? e.full_name),
      masked_phone: maskRawPhoneString(String(e.phone ?? '')),
      is_active: Boolean(e.is_active),
      actionCount: stat?.count ?? 0,
      lastActivityAt: stat?.lastAt ?? String(e.created_at),
      lastActivitySummary: stat?.lastSummary ?? '',
      role: String(e.role ?? 'Staff'),
      todayStatus: attMap.get(id) ?? 'unmarked',
      salaryType: String(e.salary_type || 'monthly'),
      salaryRate,
    };
  });

  return { customers, employees };
}

export async function getSinglePersonHistory(
  businessId: string,
  entityType: 'customer' | 'employee',
  personId: string
): Promise<{
  entityType: 'customer' | 'employee';
  person: PersonHistorySummary;
  summary: Record<string, unknown>;
  timeline: Array<AuditLogRecord & { corrections: CorrectionRecord[] }>;
}> {
  const table = entityType === 'customer' ? 'customers' : 'employees';
  const personRes = await query<Record<string, unknown>>(
    `SELECT * FROM ${table} WHERE id = $1 AND business_id = $2`,
    [personId, businessId]
  );
  if (personRes.rows.length === 0) {
    throw new Error(`${entityType === 'customer' ? 'Customer' : 'Employee'} not found in active business`);
  }
  const p = personRes.rows[0];
  const col = entityType === 'customer' ? 'customer_id' : 'employee_id';

  const auditRes = await query<Record<string, unknown>>(
    `SELECT * FROM audit_logs
     WHERE business_id = $1 AND ${col} = $2
     ORDER BY created_at DESC`,
    [businessId, personId]
  );
  const entries = auditRes.rows.map(mapAuditRow);

  const linkedIds = Array.from(new Set(entries.map((e) => e.linked_record_id).filter(Boolean)));
  const corrByRecordId = new Map<string, CorrectionRecord[]>();
  if (linkedIds.length > 0) {
    const corrRes = await query<Record<string, unknown>>(
      `SELECT * FROM record_corrections
       WHERE business_id = $1 AND record_id = ANY($2::text[])
       ORDER BY created_at DESC`,
      [businessId, linkedIds]
    );
    for (const row of corrRes.rows) {
      const mapped = mapCorrectionRow(row);
      const list = corrByRecordId.get(mapped.record_id) ?? [];
      list.push(mapped);
      corrByRecordId.set(mapped.record_id, list);
    }
  }

  const timeline = entries.map((e) => ({
    ...e,
    corrections: e.linked_record_id ? corrByRecordId.get(e.linked_record_id) ?? [] : [],
  }));

  const summary: Record<string, unknown> = {
    actionCount: entries.length,
    disputedCount: entries.filter((e) => e.is_disputed && !e.dispute_resolved).length,
  };

  let personSummary: PersonHistorySummary = {
    id: String(p.id),
    entityType,
    permanent_code: String(p.permanent_code),
    full_name: String(p.full_name),
    preferred_name: String(p.preferred_name ?? p.full_name),
    masked_phone: maskRawPhoneString(String(p.phone ?? '')),
    is_active: Boolean(p.is_active),
    actionCount: entries.length,
    lastActivityAt: entries[0]?.created_at ?? String(p.created_at),
    lastActivitySummary: entries[0] ? entries[0].saved_result || entries[0].interpreted_action : '',
  };

  if (entityType === 'customer') {
    const balRes = await query<{ deliveries: string; payments: string; adjustments: string; tx_count: string }>(
      `SELECT COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
              COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
              COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments,
              COUNT(*) AS tx_count
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2`,
      [businessId, personId]
    );
    const b = balRes.rows[0];
    const deliveries = Number(b?.deliveries ?? 0);
    const payments = Number(b?.payments ?? 0);
    const adjustments = Number(b?.adjustments ?? 0);
    const outstanding = Math.round((deliveries + adjustments - payments) * 100) / 100;
    summary.totalDeliveries = deliveries;
    summary.totalPayments = payments;
    summary.outstanding = outstanding;
    summary.transactionCount = Number(b?.tx_count ?? 0);
    personSummary.outstanding = outstanding;
  } else {
    const todayIso = new Date().toISOString().slice(0, 10);
    const [attToday, attCountRes, ledgerCountRes] = await Promise.all([
      query<{ status: string }>(
        `SELECT status FROM employee_attendance WHERE business_id = $1 AND employee_id = $2 AND attendance_date = $3`,
        [businessId, personId, todayIso]
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*) AS cnt FROM employee_attendance WHERE business_id = $1 AND employee_id = $2`,
        [businessId, personId]
      ),
      query<{ cnt: string }>(
        `SELECT COUNT(*) AS cnt FROM employee_ledger WHERE business_id = $1 AND employee_id = $2`,
        [businessId, personId]
      ),
    ]);
    const todayStatus = attToday.rows[0]?.status ?? 'unmarked';
    const salaryRate = Number(p.salary_rate || p.monthly_salary || 0);
    summary.role = String(p.role ?? 'Staff');
    summary.salaryType = String(p.salary_type || 'monthly');
    summary.salaryRate = salaryRate;
    summary.todayStatus = todayStatus;
    summary.attendanceCount = Number(attCountRes.rows[0]?.cnt ?? 0);
    summary.ledgerCount = Number(ledgerCountRes.rows[0]?.cnt ?? 0);
    personSummary = {
      ...personSummary,
      role: String(p.role ?? 'Staff'),
      salaryType: String(p.salary_type || 'monthly'),
      salaryRate,
      todayStatus,
    };
  }

  return {
    entityType,
    person: personSummary,
    summary,
    timeline,
  };
}

const REVERSIBLE_INTENTS = new Set([
  'RECORD_DELIVERY',
  'RECORD_PAYMENT',
  'EMPLOYEE_ADVANCE',
  'EMPLOYEE_DEDUCTION',
  'PAY_SALARY',
  'MARK_ATTENDANCE',
  'RECORD_EXPENSE',
  'CREATE_CUSTOMER',
  'ADD_EMPLOYEE',
]);

export async function findReversibleAuditEntries(businessId: string, limit = 10): Promise<AuditLogRecord[]> {
  const [recentRes, reversedRes] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT * FROM audit_logs
       WHERE business_id = $1 AND status = 'executed'
       ORDER BY created_at DESC
       LIMIT 60`,
      [businessId]
    ),
    query<{ structured_action: unknown; linked_record_id: string; interpreted_intent: string }>(
      `SELECT structured_action, linked_record_id, interpreted_intent
       FROM audit_logs
       WHERE business_id = $1
         AND status = 'executed'
         AND interpreted_intent IN ('UNDO_LAST_ACTION', 'UNDO_TRANSACTION', 'UNDO_EMPLOYEE_LEDGER')`,
      [businessId]
    ),
  ]);

  const reversedAuditIds = new Set<string>();
  const reversedRecordIds = new Set<string>();
  for (const r of reversedRes.rows) {
    const sa = parseJsonCol<Record<string, unknown>>(r.structured_action) ?? {};
    if (sa.reversedAuditId) reversedAuditIds.add(String(sa.reversedAuditId));
    if (sa.reversedRecordId) reversedRecordIds.add(String(sa.reversedRecordId));
    if (r.linked_record_id && r.interpreted_intent !== 'UNDO_LAST_ACTION') {
      reversedRecordIds.add(String(r.linked_record_id));
    }
  }

  const results: AuditLogRecord[] = [];
  for (const row of recentRes.rows) {
    const entry = mapAuditRow(row);
    if (!REVERSIBLE_INTENTS.has(entry.interpreted_intent)) continue;
    if (reversedAuditIds.has(entry.id)) continue;
    if (entry.linked_record_id && reversedRecordIds.has(entry.linked_record_id)) continue;

    // Verify underlying record still exists / isn't already reversed
    if (entry.linked_record_type === 'customer_transaction' && entry.linked_record_id) {
      const check = await query<{ id: string }>(
        'SELECT id FROM customer_transactions WHERE id = $1 AND business_id = $2',
        [entry.linked_record_id, businessId]
      );
      if (check.rows.length === 0) continue;
    } else if (entry.linked_record_type === 'employee_ledger' && entry.linked_record_id) {
      const check = await query<{ id: string; notes: string }>(
        'SELECT id, notes FROM employee_ledger WHERE id = $1 AND business_id = $2',
        [entry.linked_record_id, businessId]
      );
      if (check.rows.length === 0 || String(check.rows[0].notes).startsWith('[REVERSED]')) continue;
    } else if (entry.linked_record_type === 'business_expense' && entry.linked_record_id) {
      const check = await query<{ id: string; notes: string }>(
        'SELECT id, notes FROM business_expenses WHERE id = $1 AND business_id = $2',
        [entry.linked_record_id, businessId]
      );
      if (check.rows.length === 0 || String(check.rows[0].notes).startsWith('[REVERSED]')) continue;
    } else if (entry.linked_record_type === 'employee_attendance' && entry.linked_record_id) {
      const check = await query<{ id: string }>(
        'SELECT id FROM employee_attendance WHERE id = $1 AND business_id = $2',
        [entry.linked_record_id, businessId]
      );
      if (check.rows.length === 0) continue;
    }

    results.push(entry);
    if (results.length >= limit) break;
  }

  return results;
}

export async function reverseAuditAction(params: {
  businessId: string;
  userId: string;
  userName?: string;
  targetAuditId: string;
  rawCommand: string;
  language: string;
  commandLogId?: string | null;
}): Promise<{
  auditLogId: string;
  summary: string;
  reversedAudit: AuditLogRecord;
  compensatingRecordId: string;
}> {
  return withTransaction(async (tx) => {
    const audRes = await tx.query<Record<string, unknown>>(
      'SELECT * FROM audit_logs WHERE id = $1 AND business_id = $2',
      [params.targetAuditId, params.businessId]
    );
    if (audRes.rows.length === 0) {
      throw new Error('Target audit entry not found');
    }
    const target = mapAuditRow(audRes.rows[0]);
    if (target.status !== 'executed' || !REVERSIBLE_INTENTS.has(target.interpreted_intent)) {
      throw new Error('Selected entry cannot be reversed');
    }

    let userName = params.userName ?? '';
    if (!userName && params.userId) {
      const uRes = await tx.query<{ name: string }>('SELECT name FROM users WHERE id = $1', [params.userId]);
      userName = uRes.rows[0]?.name ?? '';
    }

    let summary = '';
    let dbOp = '';
    let compensatingRecordId = '';
    let beforeValues: Record<string, unknown> | null = target.after_values;
    let afterValues: Record<string, unknown> | null = { reversed: true };

    if (target.linked_record_type === 'customer_transaction' && target.linked_record_id) {
      const rowRes = await tx.query<Record<string, unknown>>(
        `SELECT t.*, c.full_name AS customer_name
         FROM customer_transactions t
         JOIN customers c ON c.id = t.customer_id
         WHERE t.id = $1 AND t.business_id = $2`,
        [target.linked_record_id, params.businessId]
      );
      if (rowRes.rows.length === 0) {
        throw new Error('Transaction already removed');
      }
      const row = rowRes.rows[0];
      const txType = String(row.tx_type);
      const amt = Number(row.amount);
      const adjAmount = txType === 'payment' ? amt : -amt;
      const compId = `ctx-${crypto.randomUUID().slice(0, 10)}`;
      compensatingRecordId = compId;
      const todayIso = new Date().toISOString().slice(0, 10);
      const note = `[REVERSAL of ${row.id}] Voice undo: ${params.rawCommand}`;

      await tx.query(
        `INSERT INTO customer_transactions
           (id, business_id, customer_id, tx_type, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date)
         VALUES ($1, $2, $3, 'adjustment', $4, $5, $6, 0, 0, $7, $8, $9)`,
        [
          compId,
          params.businessId,
          String(row.customer_id),
          row.product_id ? String(row.product_id) : null,
          String(row.product_name_snapshot ?? ''),
          String(row.unit_snapshot ?? ''),
          adjAmount,
          note,
          todayIso,
        ]
      );

      dbOp = 'INSERT compensating customer_transactions (adjustment)';
      beforeValues = {
        original_tx_id: String(row.id),
        tx_type: txType,
        amount: amt,
        product: String(row.product_name_snapshot ?? ''),
      };
      afterValues = {
        compensating_tx_id: compId,
        tx_type: 'adjustment',
        amount: adjAmount,
        reversed: true,
      };
      summary = `${String(row.customer_name)} ₹${amt} ${txType}`;

      const corrId = `corr-${crypto.randomUUID().slice(0, 8)}`;
      await tx.query(
        `INSERT INTO record_corrections
           (id, business_id, record_type, record_id, original_audit_id, corrected_by_user_id, corrected_by_name, reason, before_values, after_values)
         VALUES ($1, $2, 'customer_transaction', $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
        [
          corrId,
          params.businessId,
          String(row.id),
          target.id,
          params.userId,
          userName,
          `Voice undo: ${params.rawCommand}`,
          JSON.stringify(beforeValues),
          JSON.stringify(afterValues),
        ]
      );
    } else if (target.linked_record_type === 'employee_ledger' && target.linked_record_id) {
      const rowRes = await tx.query<Record<string, unknown>>(
        `SELECT l.*, e.full_name AS employee_name
         FROM employee_ledger l
         JOIN employees e ON e.id = l.employee_id
         WHERE l.id = $1 AND l.business_id = $2`,
        [target.linked_record_id, params.businessId]
      );
      if (rowRes.rows.length === 0) throw new Error('Employee ledger entry not found');
      const row = rowRes.rows[0];
      const prevAmt = Number(row.amount);
      const prevNotes = String(row.notes ?? '');
      const nextNotes = `[REVERSED] ${prevNotes}`.trim();
      compensatingRecordId = String(row.id);

      await tx.query(
        `UPDATE employee_ledger SET amount = 0, notes = $1 WHERE id = $2 AND business_id = $3`,
        [nextNotes, row.id, params.businessId]
      );
      dbOp = 'UPDATE employee_ledger SET amount = 0 (non-destructive reversal)';
      beforeValues = { entry_type: String(row.entry_type), amount: prevAmt, notes: prevNotes };
      afterValues = { entry_type: String(row.entry_type), amount: 0, reversed: true };
      summary = `${String(row.employee_name)} ₹${prevAmt} ${String(row.entry_type).replace('_', ' ')}`;

      const corrId = `corr-${crypto.randomUUID().slice(0, 8)}`;
      await tx.query(
        `INSERT INTO record_corrections
           (id, business_id, record_type, record_id, original_audit_id, corrected_by_user_id, corrected_by_name, reason, before_values, after_values)
         VALUES ($1, $2, 'employee_ledger', $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
        [
          corrId,
          params.businessId,
          String(row.id),
          target.id,
          params.userId,
          userName,
          `Voice undo: ${params.rawCommand}`,
          JSON.stringify(beforeValues),
          JSON.stringify(afterValues),
        ]
      );
    } else if (target.linked_record_type === 'employee_attendance' && target.linked_record_id) {
      const rowRes = await tx.query<Record<string, unknown>>(
        `SELECT a.*, e.full_name AS employee_name
         FROM employee_attendance a
         JOIN employees e ON e.id = a.employee_id
         WHERE a.id = $1 AND a.business_id = $2`,
        [target.linked_record_id, params.businessId]
      );
      if (rowRes.rows.length === 0) throw new Error('Attendance record not found');
      const row = rowRes.rows[0];
      const prevStatus = String(target.before_values?.status ?? 'unmarked');
      const validRestore = new Set(['full_day', 'half_day', 'paid_leave', 'unpaid_leave', 'leave', 'holiday', 'weekly_off']);
      compensatingRecordId = String(row.id);

      if (validRestore.has(prevStatus)) {
        await tx.query(
          `UPDATE employee_attendance SET status = $1, notes = $2 WHERE id = $3 AND business_id = $4`,
          [prevStatus, `[RESTORED by undo] ${String(row.notes ?? '')}`, row.id, params.businessId]
        );
        dbOp = `UPDATE employee_attendance SET status = ${prevStatus}`;
      } else {
        await tx.query(
          `DELETE FROM employee_attendance WHERE id = $1 AND business_id = $2`,
          [row.id, params.businessId]
        );
        dbOp = 'DELETE employee_attendance (restored to unmarked)';
      }

      beforeValues = { status: String(row.status), date: toIsoDateStr(row.attendance_date) };
      afterValues = { status: prevStatus, reversed: true };
      summary = `${String(row.employee_name)} ${String(row.status).replace('_', ' ')} attendance`;

      const corrId = `corr-${crypto.randomUUID().slice(0, 8)}`;
      await tx.query(
        `INSERT INTO record_corrections
           (id, business_id, record_type, record_id, original_audit_id, corrected_by_user_id, corrected_by_name, reason, before_values, after_values)
         VALUES ($1, $2, 'employee_attendance', $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
        [
          corrId,
          params.businessId,
          String(row.id),
          target.id,
          params.userId,
          userName,
          `Voice undo: ${params.rawCommand}`,
          JSON.stringify(beforeValues),
          JSON.stringify(afterValues),
        ]
      );
    } else if (target.linked_record_type === 'business_expense' && target.linked_record_id) {
      const rowRes = await tx.query<Record<string, unknown>>(
        'SELECT * FROM business_expenses WHERE id = $1 AND business_id = $2',
        [target.linked_record_id, params.businessId]
      );
      if (rowRes.rows.length === 0) throw new Error('Expense record not found');
      const row = rowRes.rows[0];
      const prevAmt = Number(row.amount);
      compensatingRecordId = String(row.id);

      await tx.query(
        `UPDATE business_expenses SET amount = 0, notes = $1 WHERE id = $2 AND business_id = $3`,
        [`[REVERSED] ${String(row.notes ?? '')}`.trim(), row.id, params.businessId]
      );
      dbOp = 'UPDATE business_expenses SET amount = 0 (reversed)';
      beforeValues = { description: String(row.description), amount: prevAmt };
      afterValues = { description: String(row.description), amount: 0, reversed: true };
      summary = `₹${prevAmt} expense (${String(row.description)})`;
    } else if (
      (target.interpreted_intent === 'CREATE_CUSTOMER' && target.customer_id) ||
      (target.interpreted_intent === 'ADD_EMPLOYEE' && target.employee_id)
    ) {
      const isCust = target.interpreted_intent === 'CREATE_CUSTOMER';
      const table = isCust ? 'customers' : 'employees';
      const personId = isCust ? target.customer_id! : target.employee_id!;
      await tx.query(
        `UPDATE ${table} SET is_active = FALSE, updated_at = NOW() WHERE id = $1 AND business_id = $2`,
        [personId, params.businessId]
      );
      compensatingRecordId = personId;
      dbOp = `UPDATE ${table} SET is_active = FALSE (undid creation)`;
      beforeValues = { is_active: true };
      afterValues = { is_active: false, reversed: true };
      summary = `${isCust ? target.customer_name_snapshot : target.employee_name_snapshot} registration`;
    } else {
      throw new Error('Action is not reversible');
    }

    const undoAuditId = `aud-${crypto.randomUUID().slice(0, 10)}`;
    await tx.query(
      `INSERT INTO audit_logs (
         id, business_id, user_id, user_name, command_log_id, source,
         original_command, detected_language, interpreted_intent, interpreted_action,
         structured_action, db_operation, saved_result, entity_type,
         customer_id, customer_name_snapshot, employee_id, employee_name_snapshot,
         linked_record_type, linked_record_id, before_values, after_values, status
       )
       VALUES (
         $1, $2, $3, $4, $5, 'correction',
         $6, $7, 'UNDO_LAST_ACTION', $8,
         $9::jsonb, $10, $11, $12,
         $13, $14, $15, $16,
         $17, $18, $19::jsonb, $20::jsonb, 'executed'
       )`,
      [
        undoAuditId,
        params.businessId,
        params.userId,
        userName,
        params.commandLogId ?? null,
        params.rawCommand,
        params.language,
        `Reverse ${target.interpreted_intent}: ${summary}`,
        JSON.stringify({
          reversedAuditId: target.id,
          reversedIntent: target.interpreted_intent,
          reversedRecordId: target.linked_record_id,
          compensatingRecordId,
        }),
        dbOp,
        `Reversed ${summary} (original audit ${target.id} preserved)`,
        target.entity_type,
        target.customer_id,
        target.customer_name_snapshot,
        target.employee_id,
        target.employee_name_snapshot,
        target.linked_record_type,
        compensatingRecordId || target.linked_record_id,
        beforeValues ? JSON.stringify(beforeValues) : null,
        afterValues ? JSON.stringify(afterValues) : null,
      ]
    );

    return {
      auditLogId: undoAuditId,
      summary,
      reversedAudit: target,
      compensatingRecordId,
    };
  });
}
