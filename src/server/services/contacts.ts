import crypto from 'node:crypto';
import { query, withTransaction } from '../../db/client.ts';

export type ContactEntityType = 'customer' | 'employee';
export type ContactType = 'primary' | 'billing' | 'family' | 'alternate' | 'emergency';
export type VerificationStatus = 'unverified' | 'pending' | 'verified';

export interface PersonContactRecord {
  id: string;
  business_id: string;
  entity_type: ContactEntityType;
  entity_id: string;
  contact_name: string;
  country_code: string;
  mobile_number: string;
  masked_mobile: string;
  contact_type: ContactType;
  email: string;
  masked_email: string;
  verification_status: VerificationStatus;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export function maskPhoneNumber(countryCode: string, mobileNumber: string): string {
  const clean = mobileNumber.trim();
  if (!clean) return '';
  const digits = clean.replace(/[^\d]/g, '');
  if (digits.length <= 4) return `${countryCode ? `${countryCode} ` : ''}****`;
  const last4 = digits.slice(-4);
  const cc = countryCode.trim();
  return `${cc ? `${cc} ` : ''}••••••${last4}`;
}

export function maskRawPhoneString(rawPhone: string): string {
  const clean = rawPhone.trim();
  if (!clean) return '';
  const match = clean.match(/^(\+\d{1,4})[\s-]*(.+)$/);
  if (match) {
    return maskPhoneNumber(match[1], match[2]);
  }
  return maskPhoneNumber('', clean);
}

export function maskEmailAddress(email: string): string {
  const clean = email.trim();
  if (!clean) return '';
  const at = clean.indexOf('@');
  if (at <= 1) return '***' + (at >= 0 ? clean.slice(at) : '');
  return `${clean[0]}***${clean.slice(at)}`;
}

export function normalizeCountryCode(cc?: string): string {
  const raw = (cc ?? '').trim();
  if (!raw) return '+91';
  const digits = raw.replace(/[^\d]/g, '').slice(0, 4);
  return digits ? `+${digits}` : '+91';
}

export function parsePhoneParts(rawPhone: string): { countryCode: string; mobileNumber: string } {
  const clean = rawPhone.trim();
  if (!clean) return { countryCode: '+91', mobileNumber: '' };
  const match = clean.match(/^(\+\d{1,4})[\s-]*(.+)$/);
  if (match) {
    return { countryCode: match[1], mobileNumber: match[2].trim() };
  }
  return { countryCode: '+91', mobileNumber: clean };
}

function mapRow(r: Record<string, unknown>): PersonContactRecord {
  const cc = String(r.country_code ?? '+91');
  const mobile = String(r.mobile_number ?? '');
  const email = String(r.email ?? '');
  return {
    id: String(r.id),
    business_id: String(r.business_id),
    entity_type: String(r.entity_type) as ContactEntityType,
    entity_id: String(r.entity_id),
    contact_name: String(r.contact_name ?? ''),
    country_code: cc,
    mobile_number: mobile,
    masked_mobile: maskPhoneNumber(cc, mobile),
    contact_type: String(r.contact_type ?? 'primary') as ContactType,
    email,
    masked_email: maskEmailAddress(email),
    verification_status: String(r.verification_status ?? 'unverified') as VerificationStatus,
    is_primary: Boolean(r.is_primary),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

export async function listEntityContacts(
  businessId: string,
  entityType: ContactEntityType,
  entityId: string
): Promise<PersonContactRecord[]> {
  const res = await query<Record<string, unknown>>(
    `SELECT *
     FROM person_contacts
     WHERE business_id = $1 AND entity_type = $2 AND entity_id = $3
     ORDER BY is_primary DESC, created_at ASC`,
    [businessId, entityType, entityId]
  );
  return res.rows.map(mapRow);
}

export async function syncPrimaryPhoneToPerson(
  businessId: string,
  entityType: ContactEntityType,
  entityId: string
): Promise<void> {
  const contacts = await listEntityContacts(businessId, entityType, entityId);
  const primary = contacts.find((c) => c.mobile_number.trim().length > 0);
  const formatted = primary
    ? `${primary.country_code ? `${primary.country_code} ` : ''}${primary.mobile_number}`.trim()
    : '';
  const table = entityType === 'customer' ? 'customers' : 'employees';
  await query(`UPDATE ${table} SET phone = $1, updated_at = NOW() WHERE id = $2 AND business_id = $3`, [
    formatted,
    entityId,
    businessId,
  ]);
}

export async function addEntityContact(params: {
  businessId: string;
  entityType: ContactEntityType;
  entityId: string;
  contactName: string;
  countryCode?: string;
  mobileNumber?: string;
  contactType?: ContactType;
  email?: string;
  verificationStatus?: VerificationStatus;
  isPrimary?: boolean;
}): Promise<PersonContactRecord> {
  const mobile = (params.mobileNumber ?? '').trim();
  const email = (params.email ?? '').trim();
  const contactName = params.contactName.trim();
  if (!contactName && !mobile && !email) {
    throw new Error('Provide a contact name, mobile number, or email');
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid email address format');
  }

  const table = params.entityType === 'customer' ? 'customers' : 'employees';
  const ownerCheck = await query(`SELECT id, full_name FROM ${table} WHERE id = $1 AND business_id = $2`, [
    params.entityId,
    params.businessId,
  ]);
  if (ownerCheck.rows.length === 0) {
    throw new Error('Profile not found in active business');
  }

  const cc = normalizeCountryCode(params.countryCode);
  const cType: ContactType = ['primary', 'billing', 'family', 'alternate', 'emergency'].includes(
    String(params.contactType)
  )
    ? (params.contactType as ContactType)
    : 'primary';
  const verStatus: VerificationStatus = ['unverified', 'pending', 'verified'].includes(
    String(params.verificationStatus)
  )
    ? (params.verificationStatus as VerificationStatus)
    : 'unverified';
  const id = `cnt-${crypto.randomUUID().slice(0, 8)}`;

  await withTransaction(async (tx) => {
    const existing = await tx.query<{ id: string }>(
      `SELECT id FROM person_contacts WHERE business_id = $1 AND entity_type = $2 AND entity_id = $3`,
      [params.businessId, params.entityType, params.entityId]
    );
    const makePrimary = params.isPrimary === true || existing.rows.length === 0;
    if (makePrimary) {
      await tx.query(
        `UPDATE person_contacts SET is_primary = FALSE WHERE business_id = $1 AND entity_type = $2 AND entity_id = $3`,
        [params.businessId, params.entityType, params.entityId]
      );
    }

    await tx.query(
      `INSERT INTO person_contacts
        (id, business_id, entity_type, entity_id, contact_name, country_code, mobile_number, contact_type, email, verification_status, is_primary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        params.businessId,
        params.entityType,
        params.entityId,
        contactName || String(ownerCheck.rows[0].full_name),
        cc,
        mobile,
        cType,
        email,
        verStatus,
        makePrimary,
      ]
    );
  });

  await syncPrimaryPhoneToPerson(params.businessId, params.entityType, params.entityId);

  const res = await query<Record<string, unknown>>('SELECT * FROM person_contacts WHERE id = $1', [id]);
  return mapRow(res.rows[0]);
}

export async function updateEntityContact(params: {
  businessId: string;
  contactId: string;
  contactName?: string;
  countryCode?: string;
  mobileNumber?: string;
  contactType?: ContactType;
  email?: string;
  verificationStatus?: VerificationStatus;
  isPrimary?: boolean;
}): Promise<PersonContactRecord> {
  const existingRes = await query<Record<string, unknown>>(
    'SELECT * FROM person_contacts WHERE id = $1 AND business_id = $2',
    [params.contactId, params.businessId]
  );
  if (existingRes.rows.length === 0) {
    throw new Error('Contact not found');
  }
  const cur = mapRow(existingRes.rows[0]);

  const email = params.email !== undefined ? params.email.trim() : cur.email;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid email address format');
  }

  const nextName = params.contactName !== undefined ? params.contactName.trim() : cur.contact_name;
  const nextCc = params.countryCode !== undefined ? normalizeCountryCode(params.countryCode) : cur.country_code;
  const nextMobile = params.mobileNumber !== undefined ? params.mobileNumber.trim() : cur.mobile_number;
  const nextType =
    params.contactType && ['primary', 'billing', 'family', 'alternate', 'emergency'].includes(params.contactType)
      ? params.contactType
      : cur.contact_type;
  const nextVer =
    params.verificationStatus && ['unverified', 'pending', 'verified'].includes(params.verificationStatus)
      ? params.verificationStatus
      : cur.verification_status;
  const makePrimary = params.isPrimary === true;

  await withTransaction(async (tx) => {
    if (makePrimary) {
      await tx.query(
        `UPDATE person_contacts SET is_primary = FALSE WHERE business_id = $1 AND entity_type = $2 AND entity_id = $3`,
        [params.businessId, cur.entity_type, cur.entity_id]
      );
    }
    await tx.query(
      `UPDATE person_contacts
       SET contact_name = $1,
           country_code = $2,
           mobile_number = $3,
           contact_type = $4,
           email = $5,
           verification_status = $6,
           is_primary = $7,
           updated_at = NOW()
       WHERE id = $8 AND business_id = $9`,
      [
        nextName,
        nextCc,
        nextMobile,
        nextType,
        email,
        nextVer,
        makePrimary || cur.is_primary,
        params.contactId,
        params.businessId,
      ]
    );
  });

  await syncPrimaryPhoneToPerson(params.businessId, cur.entity_type, cur.entity_id);
  const updated = await query<Record<string, unknown>>('SELECT * FROM person_contacts WHERE id = $1', [
    params.contactId,
  ]);
  return mapRow(updated.rows[0]);
}

export async function deleteEntityContact(businessId: string, contactId: string): Promise<void> {
  const existing = await query<Record<string, unknown>>(
    'SELECT entity_type, entity_id FROM person_contacts WHERE id = $1 AND business_id = $2',
    [contactId, businessId]
  );
  if (existing.rows.length === 0) return;
  const entityType = String(existing.rows[0].entity_type) as ContactEntityType;
  const entityId = String(existing.rows[0].entity_id);

  await query('DELETE FROM person_contacts WHERE id = $1 AND business_id = $2', [contactId, businessId]);
  await syncPrimaryPhoneToPerson(businessId, entityType, entityId);
}
