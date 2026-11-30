import crypto from 'node:crypto';
import { query, withTransaction } from '../../db/client.ts';
import { normalizeText } from '../../db/seed.ts';
import { transliterateIndicToLatin } from '../nlp/transliterate.ts';
import { listEntityContacts, maskRawPhoneString } from './contacts.ts';
import { SalaryType } from './identity.ts';

function toIsoDateStr(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

export type AttendanceStatus =
  | 'full_day'
  | 'half_day'
  | 'paid_leave'
  | 'unpaid_leave'
  | 'leave'
  | 'holiday'
  | 'weekly_off';

export interface ProductRecord {
  id: string;
  business_id: string;
  name: string;
  unit: string;
  price: number;
  is_active: boolean;
}

export interface PayrollBreakdown {
  month: string;
  salaryType: SalaryType;
  salaryRate: number;
  monthlySalary: number;
  dailyRate: number;
  hourlyRate: number;
  workingDaysPerMonth: number;
  weeklyOffDay: string;
  paidLeaveAllowance: number;
  halfDayFactor: number;
  fullDays: number;
  halfDays: number;
  paidLeaves: number;
  unpaidLeaves: number;
  legacyLeaves: number;
  leaves: number;
  holidays: number;
  weeklyOffs: number;
  billableUnpaidLeaveDays: number;
  baseSalaryAmount: number;
  leaveDeduction: number;
  halfDayDeduction: number;
  earnedSalary: number;
  bonuses: number;
  advances: number;
  deductions: number;
  salaryPaid: number;
  netPayable: number;
  formulaNote: string;
}

const PRODUCT_SYNONYMS: Record<string, string[]> = {
  'amul gold': ['gold', 'amul gold', 'full cream', 'અમૂલ ગોલ્ડ', 'अमूल गोल्ड'],
  'amul shakti': ['shakti', 'amul shakti', 'અમૂલ શક્તિ', 'अमूल शक्ति'],
  'amul taaza': ['taaza', 'taza', 'amul taaza', 'toned', 'અમૂલ તાજા', 'अमूल ताजा'],
  'fresh curd': ['curd', 'dahi', 'yogurt', 'दही', 'દહીં', 'fresh curd'],
  'amul butter': ['butter', 'makhan', 'amul butter', 'માખણ', 'मक्खन'],
};

export async function listProducts(businessId: string, includeInactive = false): Promise<ProductRecord[]> {
  const activeClause = includeInactive ? '' : 'AND is_active = TRUE';
  const res = await query<Record<string, unknown>>(
    `SELECT id, business_id, name, unit, price, is_active
     FROM products
     WHERE business_id = $1 ${activeClause}
     ORDER BY name ASC`,
    [businessId]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    business_id: String(r.business_id),
    name: String(r.name),
    unit: String(r.unit),
    price: Number(r.price),
    is_active: Boolean(r.is_active),
  }));
}

export async function resolveProduct(businessId: string, rawQuery: string): Promise<ProductRecord | null> {
  const products = await listProducts(businessId, false);
  const latinized = transliterateIndicToLatin(rawQuery);
  const norm = normalizeText(latinized);
  if (!norm) return null;

  const exact = products.find((p) => p.id === rawQuery || normalizeText(p.name) === norm);
  if (exact) return exact;

  for (const p of products) {
    const pNorm = normalizeText(p.name);
    const syns = PRODUCT_SYNONYMS[pNorm] ?? [pNorm];
    if (syns.some((s) => norm === s || norm.includes(s) || pNorm.includes(norm))) {
      return p;
    }
  }

  const partial = products.find((p) => {
    const pNorm = normalizeText(p.name);
    return pNorm.includes(norm) || norm.includes(pNorm);
  });
  return partial ?? null;
}

export async function upsertProduct(params: {
  businessId: string;
  name: string;
  unit: string;
  price: number;
}): Promise<ProductRecord> {
  const cleanName = params.name.trim();
  const norm = normalizeText(cleanName);
  const id = `prd-${crypto.randomUUID().slice(0, 8)}`;

  await query(
    `INSERT INTO products (id, business_id, name, normalized_name, unit, price, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     ON CONFLICT (business_id, normalized_name)
     DO UPDATE SET name = EXCLUDED.name, unit = EXCLUDED.unit, price = EXCLUDED.price, is_active = TRUE, updated_at = NOW()`,
    [id, params.businessId, cleanName, norm, params.unit.trim() || 'unit', Number(params.price)]
  );

  const res = await query<Record<string, unknown>>(
    'SELECT id, business_id, name, unit, price, is_active FROM products WHERE business_id = $1 AND normalized_name = $2',
    [params.businessId, norm]
  );
  const r = res.rows[0];
  return {
    id: String(r.id),
    business_id: String(r.business_id),
    name: String(r.name),
    unit: String(r.unit),
    price: Number(r.price),
    is_active: Boolean(r.is_active),
  };
}

export async function recordCustomerDelivery(params: {
  businessId: string;
  customerId: string;
  productId: string;
  quantity: number;
  txDate?: string;
  notes?: string;
}) {
  const prodRes = await query<Record<string, unknown>>(
    'SELECT id, name, unit, price FROM products WHERE id = $1 AND business_id = $2',
    [params.productId, params.businessId]
  );
  if (prodRes.rows.length === 0) {
    throw new Error('Product not found in active business');
  }
  const prod = prodRes.rows[0];
  const unitPrice = Number(prod.price);
  const qty = Number(params.quantity);
  if (!(qty > 0)) throw new Error('Quantity must be greater than zero');

  const amount = Math.round(unitPrice * qty * 100) / 100;
  const txId = `tx-${crypto.randomUUID().slice(0, 10)}`;
  const txDate = params.txDate || new Date().toISOString().slice(0, 10);

  await query(
    `INSERT INTO customer_transactions
      (id, business_id, customer_id, tx_type, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date)
     VALUES ($1, $2, $3, 'delivery', $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      txId,
      params.businessId,
      params.customerId,
      String(prod.id),
      String(prod.name),
      String(prod.unit),
      qty,
      unitPrice,
      amount,
      params.notes ?? '',
      txDate,
    ]
  );

  return {
    id: txId,
    productName: String(prod.name),
    unit: String(prod.unit),
    quantity: qty,
    unitPriceSnapshot: unitPrice,
    amount,
    txDate,
  };
}

export async function recordCustomerPayment(params: {
  businessId: string;
  customerId: string;
  amount: number;
  txDate?: string;
  notes?: string;
}) {
  const amt = Number(params.amount);
  if (!(amt > 0)) throw new Error('Payment amount must be greater than zero');

  const txId = `tx-${crypto.randomUUID().slice(0, 10)}`;
  const txDate = params.txDate || new Date().toISOString().slice(0, 10);

  await query(
    `INSERT INTO customer_transactions
      (id, business_id, customer_id, tx_type, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date)
     VALUES ($1, $2, $3, 'payment', NULL, 'Payment Received', '', 0, 0, $4, $5, $6)`,
    [txId, params.businessId, params.customerId, amt, params.notes || 'Payment received', txDate]
  );

  return { id: txId, amount: amt, txDate };
}

export async function getCustomerBalance(businessId: string, customerId: string) {
  const res = await query<{ deliveries: string; payments: string; adjustments: string }>(
    `SELECT
       COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
       COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
       COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
     FROM customer_transactions
     WHERE business_id = $1 AND customer_id = $2`,
    [businessId, customerId]
  );
  const deliveries = Number(res.rows[0]?.deliveries ?? 0);
  const payments = Number(res.rows[0]?.payments ?? 0);
  const adjustments = Number(res.rows[0]?.adjustments ?? 0);
  return {
    deliveries: Math.round((deliveries + Math.max(0, adjustments)) * 100) / 100,
    payments: Math.round((payments + Math.max(0, -adjustments)) * 100) / 100,
    outstanding: Math.round((deliveries + adjustments - payments) * 100) / 100,
  };
}

export async function getCustomerLedger(businessId: string, customerId: string) {
  const custRes = await query<Record<string, unknown>>(
    'SELECT id, permanent_code, full_name, preferred_name, phone, address, notes, is_active FROM customers WHERE id = $1 AND business_id = $2',
    [customerId, businessId]
  );
  if (custRes.rows.length === 0) throw new Error('Customer not found');

  const txRes = await query<Record<string, unknown>>(
    `SELECT id, tx_type, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date, created_at
     FROM customer_transactions
     WHERE business_id = $1 AND customer_id = $2
     ORDER BY tx_date DESC, created_at DESC`,
    [businessId, customerId]
  );

  const billsRes = await query<Record<string, unknown>>(
    `SELECT id, billing_year, billing_month, opening_balance, deliveries_total, payments_total, closing_balance, generated_at
     FROM monthly_bills
     WHERE business_id = $1 AND customer_id = $2
     ORDER BY billing_year DESC, billing_month DESC`,
    [businessId, customerId]
  );

  const [balance, contacts, generatedBillsRes] = await Promise.all([
    getCustomerBalance(businessId, customerId),
    listEntityContacts(businessId, 'customer', customerId),
    query<Record<string, unknown>>(
      `SELECT id, bill_number, business_name_snapshot, customer_name_snapshot, customer_code_snapshot,
              period_type, period_start, period_end, billing_year, billing_month,
              previous_balance, deliveries_total, payments_received, current_outstanding,
              items_json, generated_at
       FROM generated_bills
       WHERE business_id = $1 AND customer_id = $2
       ORDER BY generated_at DESC
       LIMIT 24`,
      [businessId, customerId]
    ),
  ]);

  const rawPhone = String(custRes.rows[0].phone ?? '');

  return {
    customer: {
      id: String(custRes.rows[0].id),
      permanent_code: String(custRes.rows[0].permanent_code),
      full_name: String(custRes.rows[0].full_name),
      preferred_name: String(custRes.rows[0].preferred_name),
      phone: rawPhone,
      masked_phone: maskRawPhoneString(rawPhone),
      address: String(custRes.rows[0].address ?? ''),
      notes: String(custRes.rows[0].notes ?? ''),
      is_active: Boolean(custRes.rows[0].is_active),
    },
    contacts,
    balance,
    transactions: txRes.rows.map((r) => ({
      id: String(r.id),
      tx_type: String(r.tx_type),
      product_name_snapshot: String(r.product_name_snapshot ?? ''),
      unit_snapshot: String(r.unit_snapshot ?? ''),
      quantity: Number(r.quantity),
      unit_price_snapshot: Number(r.unit_price_snapshot),
      amount: Number(r.amount),
      notes: String(r.notes ?? ''),
      tx_date: toIsoDateStr(r.tx_date),
      created_at: String(r.created_at),
    })),
    monthlyBills: billsRes.rows.map((b) => ({
      id: String(b.id),
      billing_year: Number(b.billing_year),
      billing_month: Number(b.billing_month),
      opening_balance: Number(b.opening_balance),
      deliveries_total: Number(b.deliveries_total),
      payments_total: Number(b.payments_total),
      closing_balance: Number(b.closing_balance),
      generated_at: String(b.generated_at),
    })),
    generatedBills: generatedBillsRes.rows.map((gb) => ({
      id: String(gb.id),
      bill_number: String(gb.bill_number),
      business_name: String(gb.business_name_snapshot),
      customer_id: customerId,
      customer_name: String(gb.customer_name_snapshot),
      customer_code: String(gb.customer_code_snapshot),
      period_type: String(gb.period_type) as 'monthly' | 'custom',
      period_start: toIsoDateStr(gb.period_start),
      period_end: toIsoDateStr(gb.period_end),
      billing_year: gb.billing_year !== null ? Number(gb.billing_year) : null,
      billing_month: gb.billing_month !== null ? Number(gb.billing_month) : null,
      previous_balance: Number(gb.previous_balance),
      deliveries_total: Number(gb.deliveries_total),
      payments_received: Number(gb.payments_received),
      current_outstanding: Number(gb.current_outstanding),
      items: typeof gb.items_json === 'string' ? JSON.parse(gb.items_json) : gb.items_json ?? [],
      generated_at: String(gb.generated_at),
    })),
  };
}

export async function generateMonthlyBill(params: {
  businessId: string;
  customerId: string;
  year: number;
  month: number;
}) {
  const startDate = `${params.year}-${String(params.month).padStart(2, '0')}-01`;
  const nextMonthYear = params.month === 12 ? params.year + 1 : params.year;
  const nextMonth = params.month === 12 ? 1 : params.month + 1;
  const endDateExclusive = `${nextMonthYear}-${String(nextMonth).padStart(2, '0')}-01`;

  return withTransaction(async (tx) => {
    const priorRes = await tx.query<{ deliveries: string; payments: string; adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date < $3`,
      [params.businessId, params.customerId, startDate]
    );

    const periodRes = await tx.query<{ deliveries: string; payments: string; adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date >= $3 AND tx_date < $4`,
      [params.businessId, params.customerId, startDate, endDateExclusive]
    );

    const itemsRes = await tx.query<Record<string, unknown>>(
      `SELECT id, tx_type, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, tx_date
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date >= $3 AND tx_date < $4
       ORDER BY tx_date ASC, created_at ASC`,
      [params.businessId, params.customerId, startDate, endDateExclusive]
    );

    const opening =
      Math.round(
        (Number(priorRes.rows[0]?.deliveries ?? 0) +
          Number(priorRes.rows[0]?.adjustments ?? 0) -
          Number(priorRes.rows[0]?.payments ?? 0)) *
          100
      ) / 100;
    const periodAdj = Number(periodRes.rows[0]?.adjustments ?? 0);
    const deliveriesTotal =
      Math.round((Number(periodRes.rows[0]?.deliveries ?? 0) + Math.max(0, periodAdj)) * 100) / 100;
    const paymentsTotal =
      Math.round((Number(periodRes.rows[0]?.payments ?? 0) + Math.max(0, -periodAdj)) * 100) / 100;
    const closing = Math.round((opening + deliveriesTotal - paymentsTotal) * 100) / 100;

    const billId = `bill-${crypto.randomUUID().slice(0, 8)}`;
    await tx.query(
      `INSERT INTO monthly_bills
        (id, business_id, customer_id, billing_year, billing_month, opening_balance, deliveries_total, payments_total, closing_balance, generated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       ON CONFLICT (business_id, customer_id, billing_year, billing_month)
       DO UPDATE SET
         opening_balance = EXCLUDED.opening_balance,
         deliveries_total = EXCLUDED.deliveries_total,
         payments_total = EXCLUDED.payments_total,
         closing_balance = EXCLUDED.closing_balance,
         generated_at = NOW()`,
      [
        billId,
        params.businessId,
        params.customerId,
        params.year,
        params.month,
        opening,
        deliveriesTotal,
        paymentsTotal,
        closing,
      ]
    );

    return {
      year: params.year,
      month: params.month,
      openingBalance: opening,
      deliveriesTotal,
      paymentsTotal,
      closingBalance: closing,
      items: itemsRes.rows.map((r) => ({
        id: String(r.id),
        tx_type: String(r.tx_type),
        product_name_snapshot: String(r.product_name_snapshot ?? ''),
        unit_snapshot: String(r.unit_snapshot ?? ''),
        quantity: Number(r.quantity),
        unit_price_snapshot: Number(r.unit_price_snapshot),
        amount: Number(r.amount),
        tx_date: toIsoDateStr(r.tx_date),
      })),
    };
  });
}

export async function generateBillOrStatement(params: {
  businessId: string;
  customerId: string;
  userId?: string;
  periodType: 'monthly' | 'custom';
  year?: number;
  month?: number;
  startDate?: string;
  endDate?: string;
}) {
  let periodStart: string;
  let periodEnd: string;
  let billingYear: number | null = null;
  let billingMonth: number | null = null;

  if (params.periodType === 'monthly') {
    const now = new Date();
    billingYear = Number(params.year ?? now.getFullYear());
    billingMonth = Number(params.month ?? now.getMonth() + 1);
    const lastDay = new Date(billingYear, billingMonth, 0).getDate();
    periodStart = `${billingYear}-${String(billingMonth).padStart(2, '0')}-01`;
    periodEnd = `${billingYear}-${String(billingMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  } else {
    if (!params.startDate || !params.endDate) {
      throw new Error('Start date and end date are required for custom statements');
    }
    periodStart = params.startDate.slice(0, 10);
    periodEnd = params.endDate.slice(0, 10);
    if (periodStart > periodEnd) {
      throw new Error('Start date cannot be after end date');
    }
  }

  return withTransaction(async (tx) => {
    const bizRes = await tx.query<{ name: string }>('SELECT name FROM businesses WHERE id = $1', [params.businessId]);
    const custRes = await tx.query<Record<string, unknown>>(
      'SELECT id, permanent_code, full_name, preferred_name, phone FROM customers WHERE id = $1 AND business_id = $2',
      [params.customerId, params.businessId]
    );
    if (custRes.rows.length === 0) throw new Error('Customer not found');

    const businessName = bizRes.rows[0]?.name ?? 'VaaniOS Store';
    const customer = custRes.rows[0];
    const customerName = String(customer.full_name);
    const customerCode = String(customer.permanent_code);

    const priorRes = await tx.query<{ deliveries: string; payments: string; adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date < $3`,
      [params.businessId, params.customerId, periodStart]
    );

    const periodRes = await tx.query<{ deliveries: string; payments: string; adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date >= $3 AND tx_date <= $4`,
      [params.businessId, params.customerId, periodStart, periodEnd]
    );

    const itemsRes = await tx.query<Record<string, unknown>>(
      `SELECT id, tx_type, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, tx_date, notes
       FROM customer_transactions
       WHERE business_id = $1 AND customer_id = $2 AND tx_date >= $3 AND tx_date <= $4
       ORDER BY tx_date ASC, created_at ASC`,
      [params.businessId, params.customerId, periodStart, periodEnd]
    );

    const previousBalance =
      Math.round(
        (Number(priorRes.rows[0]?.deliveries ?? 0) +
          Number(priorRes.rows[0]?.adjustments ?? 0) -
          Number(priorRes.rows[0]?.payments ?? 0)) *
          100
      ) / 100;
    const periodAdj = Number(periodRes.rows[0]?.adjustments ?? 0);
    const deliveriesTotal =
      Math.round((Number(periodRes.rows[0]?.deliveries ?? 0) + Math.max(0, periodAdj)) * 100) / 100;
    const paymentsReceived =
      Math.round((Number(periodRes.rows[0]?.payments ?? 0) + Math.max(0, -periodAdj)) * 100) / 100;
    const currentOutstanding = Math.round((previousBalance + deliveriesTotal - paymentsReceived) * 100) / 100;

    const items = itemsRes.rows.map((r) => ({
      id: String(r.id),
      tx_type: String(r.tx_type),
      product_name_snapshot: String(r.product_name_snapshot ?? ''),
      unit_snapshot: String(r.unit_snapshot ?? ''),
      quantity: Number(r.quantity),
      unit_price_snapshot: Number(r.unit_price_snapshot),
      amount: Number(r.amount),
      tx_date: toIsoDateStr(r.tx_date),
      notes: String(r.notes ?? ''),
    }));

    const id = `gbill-${crypto.randomUUID().slice(0, 8)}`;
    const billNumber = `${params.periodType === 'monthly' ? 'BILL' : 'STMT'}-${periodStart.replace(/-/g, '').slice(0, 6)}-${crypto
      .randomBytes(2)
      .toString('hex')
      .toUpperCase()}`;

    await tx.query(
      `INSERT INTO generated_bills (
         id, bill_number, business_id, business_name_snapshot, customer_id,
         customer_name_snapshot, customer_code_snapshot, period_type, period_start, period_end,
         billing_year, billing_month, previous_balance, deliveries_total, payments_received,
         current_outstanding, items_json, generated_by_user_id, generated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb, $18, NOW())`,
      [
        id,
        billNumber,
        params.businessId,
        businessName,
        params.customerId,
        customerName,
        customerCode,
        params.periodType,
        periodStart,
        periodEnd,
        billingYear,
        billingMonth,
        previousBalance,
        deliveriesTotal,
        paymentsReceived,
        currentOutstanding,
        JSON.stringify(items),
        params.userId ?? null,
      ]
    );

    if (params.periodType === 'monthly' && billingYear && billingMonth) {
      await tx.query(
        `INSERT INTO monthly_bills
          (id, business_id, customer_id, billing_year, billing_month, opening_balance, deliveries_total, payments_total, closing_balance, generated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (business_id, customer_id, billing_year, billing_month)
         DO UPDATE SET
           opening_balance = EXCLUDED.opening_balance,
           deliveries_total = EXCLUDED.deliveries_total,
           payments_total = EXCLUDED.payments_total,
           closing_balance = EXCLUDED.closing_balance,
           generated_at = NOW()`,
        [
          `bill-${crypto.randomUUID().slice(0, 8)}`,
          params.businessId,
          params.customerId,
          billingYear,
          billingMonth,
          previousBalance,
          deliveriesTotal,
          paymentsReceived,
          currentOutstanding,
        ]
      );
    }

    const saved = await tx.query<Record<string, unknown>>('SELECT * FROM generated_bills WHERE id = $1', [id]);
    const row = saved.rows[0];
    return {
      id: String(row.id),
      bill_number: String(row.bill_number),
      business_name: String(row.business_name_snapshot),
      customer_id: params.customerId,
      customer_name: customerName,
      customer_code: customerCode,
      period_type: String(row.period_type) as 'monthly' | 'custom',
      period_start: toIsoDateStr(row.period_start),
      period_end: toIsoDateStr(row.period_end),
      billing_year: row.billing_year !== null ? Number(row.billing_year) : null,
      billing_month: row.billing_month !== null ? Number(row.billing_month) : null,
      previous_balance: previousBalance,
      deliveries_total: deliveriesTotal,
      payments_received: paymentsReceived,
      current_outstanding: currentOutstanding,
      items,
      generated_at: String(row.generated_at),
    };
  });
}

export async function markEmployeeAttendance(params: {
  businessId: string;
  employeeId: string;
  status: AttendanceStatus;
  date?: string;
  notes?: string;
}) {
  const attendanceDate = params.date || new Date().toISOString().slice(0, 10);
  const newId = `att-${crypto.randomUUID().slice(0, 8)}`;

  await query(
    `INSERT INTO employee_attendance (id, business_id, employee_id, attendance_date, status, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (business_id, employee_id, attendance_date)
     DO UPDATE SET status = EXCLUDED.status, notes = EXCLUDED.notes`,
    [newId, params.businessId, params.employeeId, attendanceDate, params.status, params.notes ?? '']
  );

  const rowRes = await query<{ id: string }>(
    `SELECT id FROM employee_attendance WHERE business_id = $1 AND employee_id = $2 AND attendance_date = $3`,
    [params.businessId, params.employeeId, attendanceDate]
  );

  return {
    id: rowRes.rows[0]?.id ?? newId,
    employeeId: params.employeeId,
    attendanceDate,
    status: params.status,
  };
}

export async function searchEmployeeAttendance(params: {
  businessId: string;
  employeeId: string;
  yearMonth?: string;
}) {
  const ym = params.yearMonth || new Date().toISOString().slice(0, 7);
  const res = await query<Record<string, unknown>>(
    `SELECT id, attendance_date, status, notes
     FROM employee_attendance
     WHERE business_id = $1 AND employee_id = $2
     ORDER BY attendance_date DESC
     LIMIT 62`,
    [params.businessId, params.employeeId]
  );
  const records = res.rows
    .map((r) => ({
      id: String(r.id),
      attendance_date: toIsoDateStr(r.attendance_date),
      status: String(r.status),
      notes: String(r.notes ?? ''),
    }))
    .filter((r) => !params.yearMonth || r.attendance_date.startsWith(ym));

  return {
    month: ym,
    records,
    summary: {
      fullDays: records.filter((r) => r.status === 'full_day').length,
      halfDays: records.filter((r) => r.status === 'half_day').length,
      paidLeaves: records.filter((r) => r.status === 'paid_leave').length,
      unpaidLeaves: records.filter((r) => r.status === 'unpaid_leave').length,
      legacyLeaves: records.filter((r) => r.status === 'leave').length,
      holidays: records.filter((r) => r.status === 'holiday').length,
      weeklyOffs: records.filter((r) => r.status === 'weekly_off').length,
    },
  };
}

export async function recordEmployeeLedgerEntry(params: {
  businessId: string;
  employeeId: string;
  entryType: 'advance' | 'deduction' | 'salary_paid' | 'bonus';
  amount: number;
  date?: string;
  notes?: string;
}) {
  const amt = Number(params.amount);
  if (!(amt > 0)) throw new Error('Amount must be greater than zero');
  const entryDate = params.date || new Date().toISOString().slice(0, 10);
  const id = `eled-${crypto.randomUUID().slice(0, 8)}`;

  await query(
    `INSERT INTO employee_ledger (id, business_id, employee_id, entry_type, amount, notes, entry_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, params.businessId, params.employeeId, params.entryType, amt, params.notes ?? '', entryDate]
  );

  return { id, entryType: params.entryType, amount: amt, entryDate };
}

export async function calculateEmployeePayrollBreakdown(
  businessId: string,
  employeeId: string,
  targetYear?: number,
  targetMonth?: number
): Promise<PayrollBreakdown> {
  const now = new Date();
  const y = targetYear ?? now.getFullYear();
  const m = targetMonth ?? now.getMonth() + 1;
  const currentYm = `${y}-${String(m).padStart(2, '0')}`;

  const empRes = await query<Record<string, unknown>>(
    `SELECT id, monthly_salary, salary_type, salary_rate, weekly_off_day,
            paid_leave_allowance, half_day_factor, working_days_per_month
     FROM employees
     WHERE id = $1 AND business_id = $2`,
    [employeeId, businessId]
  );
  if (empRes.rows.length === 0) throw new Error('Employee not found');
  const emp = empRes.rows[0];

  const attRes = await query<Record<string, unknown>>(
    `SELECT attendance_date, status FROM employee_attendance
     WHERE business_id = $1 AND employee_id = $2`,
    [businessId, employeeId]
  );
  const ledRes = await query<Record<string, unknown>>(
    `SELECT entry_type, amount, entry_date FROM employee_ledger
     WHERE business_id = $1 AND employee_id = $2`,
    [businessId, employeeId]
  );

  let fullDays = 0;
  let halfDays = 0;
  let paidLeaves = 0;
  let unpaidLeaves = 0;
  let legacyLeaves = 0;
  let holidays = 0;
  let weeklyOffs = 0;

  for (const a of attRes.rows) {
    const d = toIsoDateStr(a.attendance_date).slice(0, 7);
    if (d !== currentYm) continue;
    const st = String(a.status);
    if (st === 'full_day') fullDays++;
    else if (st === 'half_day') halfDays++;
    else if (st === 'paid_leave') paidLeaves++;
    else if (st === 'unpaid_leave') unpaidLeaves++;
    else if (st === 'leave') legacyLeaves++;
    else if (st === 'holiday') holidays++;
    else if (st === 'weekly_off') weeklyOffs++;
  }

  let advances = 0;
  let deductions = 0;
  let salaryPaid = 0;
  let bonuses = 0;
  for (const l of ledRes.rows) {
    const d = toIsoDateStr(l.entry_date).slice(0, 7);
    if (d !== currentYm) continue;
    const amt = Number(l.amount);
    if (l.entry_type === 'advance') advances += amt;
    else if (l.entry_type === 'deduction') deductions += amt;
    else if (l.entry_type === 'salary_paid') salaryPaid += amt;
    else if (l.entry_type === 'bonus') bonuses += amt;
  }

  const salaryType = (String(emp.salary_type || 'monthly') as SalaryType);
  const monthlySalary = Number(emp.monthly_salary ?? 0);
  const rawRate = Number(emp.salary_rate ?? 0);
  const salaryRate = rawRate > 0 ? rawRate : monthlySalary;
  const workingDaysPerMonth = Math.max(1, Number(emp.working_days_per_month ?? 30));
  const weeklyOffDay = String(emp.weekly_off_day || 'sunday');
  const paidLeaveAllowance = Math.max(0, Number(emp.paid_leave_allowance ?? 2));
  const halfDayFactor = Math.min(1, Math.max(0, Number(emp.half_day_factor ?? 0.5)));

  const dailyRate =
    salaryType === 'monthly'
      ? Math.round((salaryRate / workingDaysPerMonth) * 100) / 100
      : salaryType === 'daily'
        ? salaryRate
        : Math.round(salaryRate * 8 * 100) / 100;
  const hourlyRate =
    salaryType === 'hourly' ? salaryRate : Math.round((dailyRate / 8) * 100) / 100;

  const remainingAllowanceAfterExplicitPaid = Math.max(0, paidLeaveAllowance - paidLeaves);
  const coveredLegacyLeaves = Math.min(legacyLeaves, remainingAllowanceAfterExplicitPaid);
  const excessLegacyLeaves = Math.max(0, legacyLeaves - coveredLegacyLeaves);
  const billableUnpaidLeaveDays = unpaidLeaves + excessLegacyLeaves;

  let baseSalaryAmount = 0;
  let leaveDeduction = 0;
  let halfDayDeduction = 0;
  let earnedSalary = 0;
  let formulaNote = '';

  const totalLoggedDays = fullDays + halfDays + paidLeaves + unpaidLeaves + legacyLeaves + holidays + weeklyOffs;

  if (salaryType === 'monthly') {
    baseSalaryAmount = salaryRate;
    leaveDeduction = Math.round(billableUnpaidLeaveDays * dailyRate * 100) / 100;
    halfDayDeduction = Math.round(halfDays * (1 - halfDayFactor) * dailyRate * 100) / 100;
    earnedSalary =
      totalLoggedDays > 0
        ? Math.max(0, Math.round((baseSalaryAmount - leaveDeduction - halfDayDeduction) * 100) / 100)
        : baseSalaryAmount;
    formulaNote = `Monthly ₹${baseSalaryAmount} / ${workingDaysPerMonth}d = ₹${dailyRate}/day · Paid leave allowance ${paidLeaveAllowance}d (unpaid ${billableUnpaidLeaveDays}d, half-day credit ${halfDayFactor}×)`;
  } else if (salaryType === 'daily') {
    const paidDays = fullDays + paidLeaves + coveredLegacyLeaves + holidays + weeklyOffs + halfDays * halfDayFactor;
    baseSalaryAmount = Math.round(paidDays * salaryRate * 100) / 100;
    earnedSalary = baseSalaryAmount;
    formulaNote = `Daily ₹${salaryRate}/day × ${paidDays} payable days (incl. ${paidLeaves + coveredLegacyLeaves} paid leave, ${holidays} holidays, ${weeklyOffs} weekly offs, ${halfDays}×${halfDayFactor} half-days)`;
  } else {
    const payableHours = (fullDays + paidLeaves + coveredLegacyLeaves + holidays + weeklyOffs) * 8 + halfDays * 8 * halfDayFactor;
    baseSalaryAmount = Math.round(payableHours * salaryRate * 100) / 100;
    earnedSalary = baseSalaryAmount;
    formulaNote = `Hourly ₹${salaryRate}/hr × ${payableHours} payable hours (8h/full day, ${halfDayFactor * 8}h/half day)`;
  }

  const netPayable = Math.max(
    0,
    Math.round((earnedSalary + bonuses - advances - deductions - salaryPaid) * 100) / 100
  );

  return {
    month: currentYm,
    salaryType,
    salaryRate,
    monthlySalary,
    dailyRate,
    hourlyRate,
    workingDaysPerMonth,
    weeklyOffDay,
    paidLeaveAllowance,
    halfDayFactor,
    fullDays,
    halfDays,
    paidLeaves,
    unpaidLeaves,
    legacyLeaves,
    leaves: paidLeaves + unpaidLeaves + legacyLeaves,
    holidays,
    weeklyOffs,
    billableUnpaidLeaveDays,
    baseSalaryAmount,
    leaveDeduction,
    halfDayDeduction,
    earnedSalary,
    bonuses,
    advances,
    deductions,
    salaryPaid,
    netPayable,
    formulaNote,
  };
}

export async function getEmployeeDetails(businessId: string, employeeId: string) {
  const empRes = await query<Record<string, unknown>>(
    `SELECT id, permanent_code, full_name, preferred_name, role, phone, monthly_salary,
            salary_type, salary_rate, joining_date, weekly_off_day,
            paid_leave_allowance, half_day_factor, working_days_per_month, is_active
     FROM employees WHERE id = $1 AND business_id = $2`,
    [employeeId, businessId]
  );
  if (empRes.rows.length === 0) throw new Error('Employee not found');
  const emp = empRes.rows[0];

  const [attRes, ledRes, contacts, breakdown] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT id, attendance_date, status, notes
       FROM employee_attendance
       WHERE business_id = $1 AND employee_id = $2
       ORDER BY attendance_date DESC
       LIMIT 62`,
      [businessId, employeeId]
    ),
    query<Record<string, unknown>>(
      `SELECT id, entry_type, amount, notes, entry_date, created_at
       FROM employee_ledger
       WHERE business_id = $1 AND employee_id = $2
       ORDER BY entry_date DESC, created_at DESC`,
      [businessId, employeeId]
    ),
    listEntityContacts(businessId, 'employee', employeeId),
    calculateEmployeePayrollBreakdown(businessId, employeeId),
  ]);

  const rawPhone = String(emp.phone ?? '');
  const baseMonthly = Number(emp.monthly_salary);
  const rate = Number(emp.salary_rate ?? 0) > 0 ? Number(emp.salary_rate) : baseMonthly;

  return {
    employee: {
      id: String(emp.id),
      permanent_code: String(emp.permanent_code),
      full_name: String(emp.full_name),
      preferred_name: String(emp.preferred_name),
      role: String(emp.role),
      phone: rawPhone,
      masked_phone: maskRawPhoneString(rawPhone),
      monthly_salary: baseMonthly,
      salary_type: String(emp.salary_type || 'monthly') as SalaryType,
      salary_rate: rate,
      joining_date: emp.joining_date ? toIsoDateStr(emp.joining_date) : new Date().toISOString().slice(0, 10),
      weekly_off_day: String(emp.weekly_off_day || 'sunday'),
      paid_leave_allowance: Number(emp.paid_leave_allowance ?? 2),
      half_day_factor: Number(emp.half_day_factor ?? 0.5),
      working_days_per_month: Number(emp.working_days_per_month ?? 30),
      is_active: Boolean(emp.is_active),
    },
    contacts,
    monthSummary: {
      month: breakdown.month,
      fullDays: breakdown.fullDays,
      halfDays: breakdown.halfDays,
      leaves: breakdown.leaves,
      paidLeaves: breakdown.paidLeaves,
      unpaidLeaves: breakdown.unpaidLeaves,
      holidays: breakdown.holidays,
      weeklyOffs: breakdown.weeklyOffs,
      advances: breakdown.advances,
      deductions: breakdown.deductions,
      bonuses: breakdown.bonuses,
      salaryPaid: breakdown.salaryPaid,
      earnedSalary: breakdown.earnedSalary,
      netPayable: breakdown.netPayable,
    },
    payrollBreakdown: breakdown,
    attendance: attRes.rows.map((r) => ({
      id: String(r.id),
      attendance_date: toIsoDateStr(r.attendance_date),
      status: String(r.status),
      notes: String(r.notes ?? ''),
    })),
    ledger: ledRes.rows.map((r) => ({
      id: String(r.id),
      entry_type: String(r.entry_type),
      amount: Number(r.amount),
      notes: String(r.notes ?? ''),
      entry_date: toIsoDateStr(r.entry_date),
    })),
  };
}

export async function recordBusinessExpense(params: {
  businessId: string;
  userId?: string;
  category?: string;
  description: string;
  amount: number;
  expenseDate?: string;
  notes?: string;
}) {
  const amt = Number(params.amount);
  if (!(amt > 0)) throw new Error('Expense amount must be greater than zero');
  const id = `exp-${crypto.randomUUID().slice(0, 8)}`;
  const expenseDate = params.expenseDate?.trim() || new Date().toISOString().slice(0, 10);
  const category = params.category?.trim() || 'general';
  const description = params.description.trim() || 'Business expense';

  await query(
    `INSERT INTO business_expenses (id, business_id, category, description, amount, expense_date, notes, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, params.businessId, category, description, amt, expenseDate, params.notes ?? '', params.userId ?? null]
  );

  return { id, category, description, amount: amt, expenseDate };
}

export async function listBusinessExpenses(businessId: string, limit = 50) {
  const res = await query<Record<string, unknown>>(
    `SELECT id, category, description, amount, expense_date, notes, created_at
     FROM business_expenses
     WHERE business_id = $1
     ORDER BY expense_date DESC, created_at DESC
     LIMIT $2`,
    [businessId, limit]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    category: String(r.category),
    description: String(r.description),
    amount: Number(r.amount),
    expense_date: toIsoDateStr(r.expense_date),
    notes: String(r.notes ?? ''),
    created_at: String(r.created_at),
  }));
}

export async function searchBusinessRecords(businessId: string, rawQuery: string) {
  const q = `%${rawQuery.trim()}%`;
  const [custs, emps, prods, txs, exps] = await Promise.all([
    query<Record<string, unknown>>(
      `SELECT id, permanent_code, full_name, preferred_name, is_active
       FROM customers WHERE business_id = $1 AND (full_name ILIKE $2 OR preferred_name ILIKE $2 OR permanent_code ILIKE $2)
       LIMIT 10`,
      [businessId, q]
    ),
    query<Record<string, unknown>>(
      `SELECT id, permanent_code, full_name, preferred_name, role, is_active
       FROM employees WHERE business_id = $1 AND (full_name ILIKE $2 OR preferred_name ILIKE $2 OR permanent_code ILIKE $2 OR role ILIKE $2)
       LIMIT 10`,
      [businessId, q]
    ),
    query<Record<string, unknown>>(
      `SELECT id, name, unit, price, is_active FROM products WHERE business_id = $1 AND name ILIKE $2 LIMIT 10`,
      [businessId, q]
    ),
    query<Record<string, unknown>>(
      `SELECT t.id, t.tx_type, t.product_name_snapshot, t.amount, t.tx_date, c.full_name AS customer_name
       FROM customer_transactions t JOIN customers c ON c.id = t.customer_id
       WHERE t.business_id = $1 AND (t.product_name_snapshot ILIKE $2 OR c.full_name ILIKE $2 OR t.notes ILIKE $2)
       ORDER BY t.tx_date DESC LIMIT 10`,
      [businessId, q]
    ),
    query<Record<string, unknown>>(
      `SELECT id, category, description, amount, expense_date
       FROM business_expenses WHERE business_id = $1 AND (description ILIKE $2 OR category ILIKE $2)
       ORDER BY expense_date DESC LIMIT 10`,
      [businessId, q]
    ),
  ]);

  return {
    customers: custs.rows,
    employees: emps.rows,
    products: prods.rows.map((p) => ({ ...p, price: Number(p.price) })),
    transactions: txs.rows.map((t) => ({ ...t, amount: Number(t.amount), tx_date: toIsoDateStr(t.tx_date) })),
    expenses: exps.rows.map((e) => ({ ...e, amount: Number(e.amount), expense_date: toIsoDateStr(e.expense_date) })),
  };
}

export async function generateBusinessReport(businessId: string, period: 'today' | 'month' = 'month') {
  const todayIso = new Date().toISOString().slice(0, 10);
  const startDate = period === 'today' ? todayIso : `${todayIso.slice(0, 7)}-01`;

  const [txAgg, expAgg, empAgg, custOut] = await Promise.all([
    query<{ deliveries: string; payments: string; tx_count: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
         COUNT(*) AS tx_count
       FROM customer_transactions
       WHERE business_id = $1 AND tx_date >= $2`,
      [businessId, startDate]
    ),
    query<{ expenses: string; exp_count: string }>(
      `SELECT COALESCE(SUM(amount), 0) AS expenses, COUNT(*) AS exp_count
       FROM business_expenses
       WHERE business_id = $1 AND expense_date >= $2`,
      [businessId, startDate]
    ),
    query<{ salary_paid: string; advances: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type = 'salary_paid' THEN amount ELSE 0 END), 0) AS salary_paid,
         COALESCE(SUM(CASE WHEN entry_type = 'advance' THEN amount ELSE 0 END), 0) AS advances
       FROM employee_ledger
       WHERE business_id = $1 AND entry_date >= $2`,
      [businessId, startDate]
    ),
    query<{ total_deliveries: string; total_payments: string; total_adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS total_deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS total_payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS total_adjustments
       FROM customer_transactions WHERE business_id = $1`,
      [businessId]
    ),
  ]);

  const deliveriesTotal = Number(txAgg.rows[0]?.deliveries ?? 0);
  const paymentsTotal = Number(txAgg.rows[0]?.payments ?? 0);
  const expensesTotal = Number(expAgg.rows[0]?.expenses ?? 0);
  const salaryPaidTotal = Number(empAgg.rows[0]?.salary_paid ?? 0);
  const advancesTotal = Number(empAgg.rows[0]?.advances ?? 0);
  const totalOutstanding =
    Math.round(
      (Number(custOut.rows[0]?.total_deliveries ?? 0) +
        Number(custOut.rows[0]?.total_adjustments ?? 0) -
        Number(custOut.rows[0]?.total_payments ?? 0)) *
        100
    ) / 100;

  return {
    period,
    startDate,
    endDate: todayIso,
    deliveriesTotal,
    paymentsTotal,
    expensesTotal,
    salaryPaidTotal,
    advancesTotal,
    netCashflow: Math.round((paymentsTotal - expensesTotal - salaryPaidTotal - advancesTotal) * 100) / 100,
    totalOutstanding,
    transactionCount: Number(txAgg.rows[0]?.tx_count ?? 0),
    expenseCount: Number(expAgg.rows[0]?.exp_count ?? 0),
  };
}

export async function getDashboardOverview(businessId: string) {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [custCounts, empCounts, todayStats, outstandingRes, recentTx, recentAttendance, todayExpRes] = await Promise.all([
    query<{ active: string; total: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE is_active = TRUE) AS active,
         COUNT(*) AS total
       FROM customers WHERE business_id = $1`,
      [businessId]
    ),
    query<{ active: string; total: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE is_active = TRUE) AS active,
         COUNT(*) AS total
       FROM employees WHERE business_id = $1`,
      [businessId]
    ),
    query<{ deliveries_today: string; payments_today: string; tx_count_today: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries_today,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments_today,
         COUNT(*) AS tx_count_today
       FROM customer_transactions
       WHERE business_id = $1 AND tx_date = $2`,
      [businessId, todayIso]
    ),
    query<{ total_deliveries: string; total_payments: string; total_adjustments: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS total_deliveries,
         COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS total_payments,
         COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS total_adjustments
       FROM customer_transactions
       WHERE business_id = $1`,
      [businessId]
    ),
    query<Record<string, unknown>>(
      `SELECT t.id, t.tx_type, t.product_name_snapshot, t.unit_snapshot, t.quantity, t.unit_price_snapshot, t.amount, t.tx_date, t.created_at,
              c.id AS customer_id, c.preferred_name, c.full_name, c.permanent_code
       FROM customer_transactions t
       JOIN customers c ON c.id = t.customer_id
       WHERE t.business_id = $1
       ORDER BY t.tx_date DESC, t.created_at DESC
       LIMIT 12`,
      [businessId]
    ),
    query<Record<string, unknown>>(
      `SELECT a.id, a.attendance_date, a.status, e.preferred_name, e.full_name, e.permanent_code
       FROM employee_attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.business_id = $1 AND a.attendance_date = $2
       ORDER BY a.created_at DESC`,
      [businessId, todayIso]
    ),
    query<{ expenses_today: string }>(
      `SELECT COALESCE(SUM(amount), 0) AS expenses_today
       FROM business_expenses WHERE business_id = $1 AND expense_date = $2`,
      [businessId, todayIso]
    ),
  ]);

  const totalDeliveries = Number(outstandingRes.rows[0]?.total_deliveries ?? 0);
  const totalPayments = Number(outstandingRes.rows[0]?.total_payments ?? 0);
  const totalAdjustments = Number(outstandingRes.rows[0]?.total_adjustments ?? 0);

  const custBalances = await query<Record<string, unknown>>(
    `SELECT c.id, c.permanent_code, c.full_name, c.preferred_name, c.is_active,
            COALESCE(SUM(CASE WHEN t.tx_type = 'delivery' THEN t.amount ELSE 0 END), 0) +
            COALESCE(SUM(CASE WHEN t.tx_type = 'adjustment' THEN t.amount ELSE 0 END), 0) -
            COALESCE(SUM(CASE WHEN t.tx_type = 'payment' THEN t.amount ELSE 0 END), 0) AS balance
     FROM customers c
     LEFT JOIN customer_transactions t ON t.customer_id = c.id AND t.business_id = c.business_id
     WHERE c.business_id = $1
     GROUP BY c.id, c.permanent_code, c.full_name, c.preferred_name, c.is_active
     ORDER BY balance DESC`,
    [businessId]
  );

  return {
    counts: {
      activeCustomers: Number(custCounts.rows[0]?.active ?? 0),
      totalCustomers: Number(custCounts.rows[0]?.total ?? 0),
      activeEmployees: Number(empCounts.rows[0]?.active ?? 0),
      totalEmployees: Number(empCounts.rows[0]?.total ?? 0),
    },
    today: {
      date: todayIso,
      deliveriesAmount: Number(todayStats.rows[0]?.deliveries_today ?? 0),
      paymentsAmount: Number(todayStats.rows[0]?.payments_today ?? 0),
      expensesAmount: Number(todayExpRes.rows[0]?.expenses_today ?? 0),
      transactionCount: Number(todayStats.rows[0]?.tx_count_today ?? 0),
    },
    totalOutstanding: Math.round((totalDeliveries + totalAdjustments - totalPayments) * 100) / 100,
    customerBalances: custBalances.rows.map((r) => ({
      id: String(r.id),
      permanent_code: String(r.permanent_code),
      full_name: String(r.full_name),
      preferred_name: String(r.preferred_name),
      is_active: Boolean(r.is_active),
      balance: Math.round(Number(r.balance) * 100) / 100,
    })),
    recentTransactions: recentTx.rows.map((r) => ({
      id: String(r.id),
      tx_type: String(r.tx_type),
      product_name_snapshot: String(r.product_name_snapshot ?? ''),
      unit_snapshot: String(r.unit_snapshot ?? ''),
      quantity: Number(r.quantity),
      unit_price_snapshot: Number(r.unit_price_snapshot),
      amount: Number(r.amount),
      tx_date: toIsoDateStr(r.tx_date),
      customer_id: String(r.customer_id),
      customer_name: String(r.preferred_name || r.full_name),
      permanent_code: String(r.permanent_code),
    })),
    todayAttendance: recentAttendance.rows.map((r) => ({
      id: String(r.id),
      attendance_date: toIsoDateStr(r.attendance_date),
      status: String(r.status),
      employee_name: String(r.preferred_name || r.full_name),
      permanent_code: String(r.permanent_code),
    })),
  };
}
