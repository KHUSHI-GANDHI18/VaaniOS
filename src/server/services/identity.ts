import crypto from 'node:crypto';
import { query, withTransaction } from '../../db/client.ts';
import { normalizeText } from '../../db/seed.ts';
import { transliterateIndicToLatin } from '../nlp/transliterate.ts';
import { maskRawPhoneString, parsePhoneParts } from './contacts.ts';

export type EntityType = 'customer' | 'employee';
export type SalaryType = 'monthly' | 'daily' | 'hourly';

export interface PersonRecord {
  id: string;
  business_id: string;
  permanent_code: string;
  full_name: string;
  preferred_name: string;
  phone: string;
  masked_phone: string;
  address?: string;
  notes?: string;
  role?: string;
  monthly_salary?: number;
  salary_type?: SalaryType;
  salary_rate?: number;
  joining_date?: string;
  weekly_off_day?: string;
  paid_leave_allowance?: number;
  half_day_factor?: number;
  working_days_per_month?: number;
  is_active: boolean;
  aliases: Array<{ id: string; alias: string; is_approved: boolean }>;
}

export interface ResolutionResult {
  status: 'resolved' | 'ambiguous' | 'not_found';
  person?: PersonRecord;
  candidates: PersonRecord[];
}

const HONORIFIC_RE = /\b(bhai|ben|ji|kaka|kaki|dada|mama|saheb|sir|madam)\b/g;

function toIsoDateStr(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  const s = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

export function stripHonorifics(name: string): string {
  const latinized = transliterateIndicToLatin(name);
  const norm = normalizeText(latinized)
    .replace(/(bhai|ben|kaka|kaki|ji)$/i, '')
    .replace(HONORIFIC_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  return norm;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

export async function generateNextCode(businessId: string, entityType: EntityType): Promise<string> {
  const table = entityType === 'customer' ? 'customers' : 'employees';
  const prefix = entityType === 'customer' ? 'CUST' : 'EMP';
  const base = entityType === 'customer' ? 1001 : 2001;

  const res = await query<{ permanent_code: string }>(
    `SELECT permanent_code FROM ${table} WHERE business_id = $1`,
    [businessId]
  );

  let maxNum = base - 1;
  for (const row of res.rows) {
    const m = row.permanent_code.match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
}

export async function listPeopleWithAliases(
  businessId: string,
  entityType: EntityType,
  includeInactive = true
): Promise<PersonRecord[]> {
  const table = entityType === 'customer' ? 'customers' : 'employees';
  const extraCols =
    entityType === 'customer'
      ? 'address, notes'
      : 'role, monthly_salary, salary_type, salary_rate, joining_date, weekly_off_day, paid_leave_allowance, half_day_factor, working_days_per_month';
  const activeClause = includeInactive ? '' : 'AND is_active = TRUE';

  const peopleRes = await query<Record<string, unknown>>(
    `SELECT id, business_id, permanent_code, full_name, preferred_name, phone, ${extraCols}, is_active
     FROM ${table}
     WHERE business_id = $1 ${activeClause}
     ORDER BY is_active DESC, full_name ASC`,
    [businessId]
  );

  const aliasRes = await query<{
    id: string;
    entity_id: string;
    alias: string;
    is_approved: boolean;
  }>(
    `SELECT id, entity_id, alias, is_approved
     FROM person_aliases
     WHERE business_id = $1 AND entity_type = $2
     ORDER BY created_at ASC`,
    [businessId, entityType]
  );

  const aliasMap = new Map<string, Array<{ id: string; alias: string; is_approved: boolean }>>();
  for (const a of aliasRes.rows) {
    const arr = aliasMap.get(a.entity_id) ?? [];
    arr.push({ id: a.id, alias: a.alias, is_approved: a.is_approved });
    aliasMap.set(a.entity_id, arr);
  }

  return peopleRes.rows.map((r) => {
    const rawPhone = String(r.phone ?? '');
    const monthlySalary = r.monthly_salary !== undefined ? Number(r.monthly_salary) : undefined;
    const rawRate = r.salary_rate !== undefined ? Number(r.salary_rate) : undefined;
    return {
      id: String(r.id),
      business_id: String(r.business_id),
      permanent_code: String(r.permanent_code),
      full_name: String(r.full_name),
      preferred_name: String(r.preferred_name),
      phone: rawPhone,
      masked_phone: maskRawPhoneString(rawPhone),
      address: r.address !== undefined ? String(r.address ?? '') : undefined,
      notes: r.notes !== undefined ? String(r.notes ?? '') : undefined,
      role: r.role !== undefined ? String(r.role ?? '') : undefined,
      monthly_salary: monthlySalary,
      salary_type: r.salary_type ? (String(r.salary_type) as SalaryType) : undefined,
      salary_rate: rawRate !== undefined && rawRate > 0 ? rawRate : monthlySalary,
      joining_date: r.joining_date ? toIsoDateStr(r.joining_date) : undefined,
      weekly_off_day: r.weekly_off_day !== undefined ? String(r.weekly_off_day) : undefined,
      paid_leave_allowance: r.paid_leave_allowance !== undefined ? Number(r.paid_leave_allowance) : undefined,
      half_day_factor: r.half_day_factor !== undefined ? Number(r.half_day_factor) : undefined,
      working_days_per_month: r.working_days_per_month !== undefined ? Number(r.working_days_per_month) : undefined,
      is_active: Boolean(r.is_active),
      aliases: aliasMap.get(String(r.id)) ?? [],
    };
  });
}

export async function resolvePerson(
  businessId: string,
  entityType: EntityType,
  nameQuery: string,
  allowInactive = false
): Promise<ResolutionResult> {
  const raw = nameQuery.trim();
  if (!raw) return { status: 'not_found', candidates: [] };

  const latinizedRaw = transliterateIndicToLatin(raw);
  const normQuery = normalizeText(latinizedRaw);
  const strippedQuery = stripHonorifics(raw);
  const people = await listPeopleWithAliases(businessId, entityType, allowInactive);

  // 1. Exact permanent_code match (e.g. CUST-1001)
  const codeMatch = people.filter((p) => p.permanent_code.toLowerCase() === normQuery);
  if (codeMatch.length === 1) {
    return { status: 'resolved', person: codeMatch[0], candidates: codeMatch };
  }

  // 2. Exact full_name, preferred_name, or approved alias match
  const exactMatches = people.filter((p) => {
    const names = [
      normalizeText(p.full_name),
      normalizeText(p.preferred_name),
      ...p.aliases.filter((a) => a.is_approved).map((a) => normalizeText(a.alias)),
    ];
    return names.includes(normQuery);
  });

  if (exactMatches.length === 1) {
    return { status: 'resolved', person: exactMatches[0], candidates: exactMatches };
  }
  if (exactMatches.length > 1) {
    return { status: 'ambiguous', candidates: exactMatches };
  }

  // 3. Stripped-honorific + vowel-folded match (e.g. "Rameshbhai" -> "ramesh" matches "Ramesh", or "Ramu" matches "Ramu Kaka")
  if (strippedQuery.length >= 2) {
    const foldVowels = (s: string) =>
      s.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a').replace(/sh/g, 's');
    const foldedQuery = foldVowels(strippedQuery);
    const strippedMatches = people.filter((p) => {
      const candidates = [
        stripHonorifics(p.full_name),
        stripHonorifics(p.preferred_name),
        ...p.aliases.filter((a) => a.is_approved).map((a) => stripHonorifics(a.alias)),
      ].map(foldVowels);
      return candidates.some(
        (c) =>
          c === foldedQuery ||
          c.split(' ').includes(foldedQuery) ||
          (foldedQuery.split(' ').length === 1 && c.startsWith(foldedQuery))
      );
    });

    if (strippedMatches.length === 1) {
      return { status: 'resolved', person: strippedMatches[0], candidates: strippedMatches };
    }
    if (strippedMatches.length > 1) {
      return { status: 'ambiguous', candidates: strippedMatches };
    }

    // 4. Mild spelling variation match (1-character edit on names >= 5 chars)
    if (foldedQuery.length >= 5) {
      const fuzzyMatches = people.filter((p) => {
        const candidates = [
          stripHonorifics(p.full_name),
          stripHonorifics(p.preferred_name),
          ...p.aliases.filter((a) => a.is_approved).map((a) => stripHonorifics(a.alias)),
        ].map(foldVowels);
        return candidates.some((c) => editDistanceAtMostOne(c, foldedQuery));
      });
      if (fuzzyMatches.length === 1) {
        return { status: 'resolved', person: fuzzyMatches[0], candidates: fuzzyMatches };
      }
      if (fuzzyMatches.length > 1) {
        return { status: 'ambiguous', candidates: fuzzyMatches };
      }
    }
  }

  return { status: 'not_found', candidates: [] };
}

export async function createCustomerRecord(params: {
  businessId: string;
  fullName: string;
  preferredName?: string;
  phone?: string;
  address?: string;
  notes?: string;
  openingBalance?: number;
  extraAliases?: string[];
}): Promise<PersonRecord> {
  const fullName = params.fullName.trim();
  const preferredName = (params.preferredName || fullName.split(' ')[0]).trim();
  const code = await generateNextCode(params.businessId, 'customer');
  const id = `cust-${crypto.randomUUID().slice(0, 8)}`;

  const aliasSet = new Set<string>([fullName, preferredName, ...(params.extraAliases ?? [])]);
  const firstToken = fullName.split(/\s+/)[0];
  if (firstToken && firstToken.length >= 2) {
    aliasSet.add(firstToken);
  }
  const stripped = stripHonorifics(fullName);
  if (stripped && stripped.length >= 2) {
    const titleCase = stripped.replace(/\b\w/g, (c) => c.toUpperCase());
    aliasSet.add(titleCase);
  }

  const openingBal = Number(params.openingBalance ?? 0);

  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO customers (id, business_id, permanent_code, full_name, preferred_name, phone, address, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        params.businessId,
        code,
        fullName,
        preferredName,
        params.phone?.trim() ?? '',
        params.address?.trim() ?? '',
        params.notes?.trim() ?? '',
      ]
    );

    for (const alias of aliasSet) {
      const clean = alias.trim();
      if (!clean) continue;
      await tx.query(
        `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
         VALUES ($1, $2, 'customer', $3, $4, $5, TRUE)
         ON CONFLICT (business_id, entity_type, entity_id, normalized_alias) DO NOTHING`,
        [`als-${crypto.randomUUID().slice(0, 8)}`, params.businessId, id, clean, normalizeText(clean)]
      );
    }

    if (params.phone?.trim()) {
      const { countryCode, mobileNumber } = parsePhoneParts(params.phone);
      await tx.query(
        `INSERT INTO person_contacts
           (id, business_id, entity_type, entity_id, contact_name, country_code, mobile_number, contact_type, email, verification_status, is_primary)
         VALUES ($1, $2, 'customer', $3, $4, $5, $6, 'primary', '', 'unverified', TRUE)`,
        [`cnt-${crypto.randomUUID().slice(0, 8)}`, params.businessId, id, fullName, countryCode, mobileNumber]
      );
    }

    if (!Number.isNaN(openingBal) && openingBal !== 0) {
      await tx.query(
        `INSERT INTO customer_transactions
           (id, business_id, customer_id, tx_type, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date)
         VALUES ($1, $2, $3, 'adjustment', NULL, 'Opening Balance', '', 0, 0, $4, 'Initial opening balance', CURRENT_DATE)`,
        [`tx-${crypto.randomUUID().slice(0, 10)}`, params.businessId, id, Math.round(openingBal * 100) / 100]
      );
    }
  });

  const all = await listPeopleWithAliases(params.businessId, 'customer', true);
  return all.find((c) => c.id === id)!;
}

export async function createEmployeeRecord(params: {
  businessId: string;
  fullName: string;
  preferredName?: string;
  role?: string;
  phone?: string;
  monthlySalary?: number;
  salaryType?: SalaryType;
  salaryRate?: number;
  joiningDate?: string;
  weeklyOffDay?: string;
  paidLeaveAllowance?: number;
  halfDayFactor?: number;
  workingDaysPerMonth?: number;
  extraAliases?: string[];
}): Promise<PersonRecord> {
  const fullName = params.fullName.trim();
  const preferredName = (params.preferredName || fullName.split(' ')[0]).trim();
  const code = await generateNextCode(params.businessId, 'employee');
  const id = `emp-${crypto.randomUUID().slice(0, 8)}`;

  const aliasSet = new Set<string>([fullName, preferredName, ...(params.extraAliases ?? [])]);
  const firstToken = fullName.split(/\s+/)[0];
  if (firstToken && firstToken.length >= 2) aliasSet.add(firstToken);

  const salaryType: SalaryType = params.salaryType ?? 'monthly';
  const salaryRate = Number(params.salaryRate ?? params.monthlySalary ?? 0);
  const monthlySalary =
    params.monthlySalary !== undefined
      ? Number(params.monthlySalary)
      : salaryType === 'monthly'
        ? salaryRate
        : 0;
  const joiningDate = params.joiningDate?.trim() || new Date().toISOString().slice(0, 10);
  const weeklyOffDay = params.weeklyOffDay?.trim().toLowerCase() || 'sunday';
  const paidLeaveAllowance = Number(params.paidLeaveAllowance ?? 2);
  const halfDayFactor = Number(params.halfDayFactor ?? 0.5);
  const workingDaysPerMonth = Number(params.workingDaysPerMonth ?? 30);

  await withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO employees (
         id, business_id, permanent_code, full_name, preferred_name, role, phone,
         monthly_salary, salary_type, salary_rate, joining_date, weekly_off_day,
         paid_leave_allowance, half_day_factor, working_days_per_month
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        id,
        params.businessId,
        code,
        fullName,
        preferredName,
        params.role?.trim() || 'Staff',
        params.phone?.trim() ?? '',
        monthlySalary,
        salaryType,
        salaryRate,
        joiningDate,
        weeklyOffDay,
        paidLeaveAllowance,
        halfDayFactor,
        workingDaysPerMonth,
      ]
    );

    for (const alias of aliasSet) {
      const clean = alias.trim();
      if (!clean) continue;
      await tx.query(
        `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
         VALUES ($1, $2, 'employee', $3, $4, $5, TRUE)
         ON CONFLICT (business_id, entity_type, entity_id, normalized_alias) DO NOTHING`,
        [`als-${crypto.randomUUID().slice(0, 8)}`, params.businessId, id, clean, normalizeText(clean)]
      );
    }

    if (params.phone?.trim()) {
      const { countryCode, mobileNumber } = parsePhoneParts(params.phone);
      await tx.query(
        `INSERT INTO person_contacts
           (id, business_id, entity_type, entity_id, contact_name, country_code, mobile_number, contact_type, email, verification_status, is_primary)
         VALUES ($1, $2, 'employee', $3, $4, $5, $6, 'primary', '', 'unverified', TRUE)`,
        [`cnt-${crypto.randomUUID().slice(0, 8)}`, params.businessId, id, fullName, countryCode, mobileNumber]
      );
    }
  });

  const all = await listPeopleWithAliases(params.businessId, 'employee', true);
  return all.find((e) => e.id === id)!;
}

export async function addPersonAlias(
  businessId: string,
  entityType: EntityType,
  entityId: string,
  alias: string
): Promise<{ id: string; alias: string; is_approved: boolean }> {
  const clean = alias.trim();
  if (!clean) throw new Error('Alias cannot be empty');
  const norm = normalizeText(clean);
  const id = `als-${crypto.randomUUID().slice(0, 8)}`;

  await query(
    `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
     VALUES ($1, $2, $3, $4, $5, $6, TRUE)
     ON CONFLICT (business_id, entity_type, entity_id, normalized_alias)
     DO UPDATE SET alias = EXCLUDED.alias, is_approved = TRUE`,
    [id, businessId, entityType, entityId, clean, norm]
  );

  const res = await query<{ id: string; alias: string; is_approved: boolean }>(
    `SELECT id, alias, is_approved FROM person_aliases
     WHERE business_id = $1 AND entity_type = $2 AND entity_id = $3 AND normalized_alias = $4`,
    [businessId, entityType, entityId, norm]
  );
  return res.rows[0];
}

export async function removePersonAlias(businessId: string, aliasId: string): Promise<void> {
  await query('DELETE FROM person_aliases WHERE id = $1 AND business_id = $2', [aliasId, businessId]);
}
