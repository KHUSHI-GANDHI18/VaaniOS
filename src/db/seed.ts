import crypto from 'node:crypto';
import { query, withTransaction } from './client.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:'"()[\]{}]/g, '')
    .replace(/\s+/g, ' ');
}

let seeded = false;

export async function seedDatabase(): Promise<void> {
  if (seeded) return;

  const existingUsers = await query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
    'owner@vaanios.local',
  ]);

  if (existingUsers.rows.length > 0) {
    seeded = true;
    return;
  }

  await withTransaction(async (tx) => {
    const doubleCheck = await tx.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [
      'owner@vaanios.local',
    ]);
    if (doubleCheck.rows.length > 0) return;

    const ownerId = 'usr-demo-rajesh';
    const bizDairyId = 'biz-patel-dairy';
    const bizKiranaId = 'biz-ganesh-kirana';

    await tx.query(
      `INSERT INTO users (id, email, name, password_hash, is_demo)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [ownerId, 'owner@vaanios.local', 'Rajesh Patel', hashPassword('demo1234')]
    );

    await tx.query(
      `INSERT INTO businesses (id, owner_id, name, business_type, currency, billing_cycle_day)
       VALUES ($1, $2, $3, 'dairy', 'INR', 1),
              ($4, $2, $5, 'grocery', 'INR', 1)
       ON CONFLICT (id) DO NOTHING`,
      [bizDairyId, ownerId, 'Patel Dairy & Provisions', bizKiranaId, 'Shree Ganesh Kirana']
    );

    // Dairy Products
    const dairyProducts = [
      { id: 'prd-amul-gold', name: 'Amul Gold', unit: 'litre', price: 66.0 },
      { id: 'prd-amul-shakti', name: 'Amul Shakti', unit: 'litre', price: 60.0 },
      { id: 'prd-amul-taaza', name: 'Amul Taaza', unit: 'litre', price: 54.0 },
      { id: 'prd-curd', name: 'Fresh Curd', unit: 'pack', price: 45.0 },
      { id: 'prd-amul-butter', name: 'Amul Butter', unit: 'pack', price: 58.0 },
    ];

    for (const p of dairyProducts) {
      await tx.query(
        `INSERT INTO products (id, business_id, name, normalized_name, unit, price)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, bizDairyId, p.name, normalizeText(p.name), p.unit, p.price]
      );
    }

    // Grocery Products (isolated business 2)
    const kiranaProducts = [
      { id: 'prd-atta', name: 'Aashirvaad Atta 5kg', unit: 'pack', price: 245.0 },
      { id: 'prd-ghee', name: 'Amul Pure Ghee', unit: 'litre', price: 640.0 },
      { id: 'prd-toor-dal', name: 'Toor Dal', unit: 'kg', price: 165.0 },
    ];

    for (const p of kiranaProducts) {
      await tx.query(
        `INSERT INTO products (id, business_id, name, normalized_name, unit, price)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [p.id, bizKiranaId, p.name, normalizeText(p.name), p.unit, p.price]
      );
    }

    // Dairy Customers + Approved Aliases
    const dairyCustomers = [
      {
        id: 'cust-ramesh-patel',
        code: 'CUST-1001',
        fullName: 'Ramesh Patel',
        preferredName: 'Rameshbhai',
        phone: '+91 98250 11201',
        address: '12 Shantinagar Society',
        aliases: ['Ramesh', 'Rameshbhai', 'Ramesh Patel'],
      },
      {
        id: 'cust-kiran-shah',
        code: 'CUST-1002',
        fullName: 'Kiran Shah',
        preferredName: 'Kiranbhai',
        phone: '+91 98250 22410',
        address: '4B Ambika Flats',
        aliases: ['Kiran', 'Kiranbhai', 'Kiran Shah'],
      },
      {
        id: 'cust-kiran-desai',
        code: 'CUST-1003',
        fullName: 'Kiran Desai',
        preferredName: 'Kiranben',
        phone: '+91 98250 33892',
        address: '9 Navrangpark',
        aliases: ['Kiran', 'Kiranben', 'Kiran Desai'],
      },
      {
        id: 'cust-meena-mehta',
        code: 'CUST-1004',
        fullName: 'Meena Mehta',
        preferredName: 'Meenaben',
        phone: '+91 98250 44105',
        address: '21 Gokuldham',
        aliases: ['Meena', 'Meenaben', 'Meena Mehta'],
      },
    ];

    for (const c of dairyCustomers) {
      await tx.query(
        `INSERT INTO customers (id, business_id, permanent_code, full_name, preferred_name, phone, address)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, bizDairyId, c.code, c.fullName, c.preferredName, c.phone, c.address]
      );
      for (const alias of c.aliases) {
        await tx.query(
          `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
           VALUES ($1, $2, 'customer', $3, $4, $5, TRUE)
           ON CONFLICT (business_id, entity_type, entity_id, normalized_alias) DO NOTHING`,
          [`als-${c.id}-${normalizeText(alias).replace(/\s+/g, '-')}`, bizDairyId, c.id, alias, normalizeText(alias)]
        );
      }
    }

    // Isolated Business 2 Customer
    await tx.query(
      `INSERT INTO customers (id, business_id, permanent_code, full_name, preferred_name, phone, address)
       VALUES ($1, $2, 'CUST-1001', 'Hitesh Modi', 'Hiteshbhai', '+91 98790 55110', 'Main Bazaar Road')
       ON CONFLICT (id) DO NOTHING`,
      ['cust-hitesh-modi', bizKiranaId]
    );
    for (const alias of ['Hitesh', 'Hiteshbhai', 'Hitesh Modi']) {
      await tx.query(
        `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
         VALUES ($1, $2, 'customer', 'cust-hitesh-modi', $3, $4, TRUE)
         ON CONFLICT (business_id, entity_type, entity_id, normalized_alias) DO NOTHING`,
        [`als-hitesh-${normalizeText(alias).replace(/\s+/g, '-')}`, bizKiranaId, alias, normalizeText(alias)]
      );
    }

    // Historical Transactions (Demonstrating historical price preservation: Ramesh had ₹64 price earlier in Nov, now ₹66)
    const todayIso = new Date().toISOString().slice(0, 10);
    const currentYear = new Date().getFullYear();
    const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');

    const seedTransactions = [
      {
        id: 'tx-seed-1',
        biz: bizDairyId,
        cust: 'cust-ramesh-patel',
        type: 'delivery',
        prd: 'prd-amul-gold',
        prdName: 'Amul Gold',
        unit: 'litre',
        qty: 2,
        unitPrice: 64.0, // historical price before revision
        amount: 128.0,
        notes: 'Morning route delivery (historical ₹64 rate)',
        date: `${currentYear}-${currentMonth}-02`,
      },
      {
        id: 'tx-seed-2',
        biz: bizDairyId,
        cust: 'cust-ramesh-patel',
        type: 'delivery',
        prd: 'prd-amul-gold',
        prdName: 'Amul Gold',
        unit: 'litre',
        qty: 2,
        unitPrice: 66.0,
        amount: 132.0,
        notes: 'Morning route delivery',
        date: `${currentYear}-${currentMonth}-10`,
      },
      {
        id: 'tx-seed-3',
        biz: bizDairyId,
        cust: 'cust-ramesh-patel',
        type: 'delivery',
        prd: 'prd-curd',
        prdName: 'Fresh Curd',
        unit: 'pack',
        qty: 2,
        unitPrice: 45.0,
        amount: 90.0,
        notes: 'Curd packs',
        date: todayIso,
      },
      {
        id: 'tx-seed-4',
        biz: bizDairyId,
        cust: 'cust-ramesh-patel',
        type: 'payment',
        prd: null,
        prdName: '',
        unit: '',
        qty: 0,
        unitPrice: 0,
        amount: 200.0,
        notes: 'Cash received at counter',
        date: `${currentYear}-${currentMonth}-12`,
      },
      {
        id: 'tx-seed-5',
        biz: bizDairyId,
        cust: 'cust-kiran-shah',
        type: 'delivery',
        prd: 'prd-amul-shakti',
        prdName: 'Amul Shakti',
        unit: 'litre',
        qty: 3,
        unitPrice: 60.0,
        amount: 180.0,
        notes: 'Morning delivery',
        date: todayIso,
      },
      {
        id: 'tx-seed-6',
        biz: bizDairyId,
        cust: 'cust-meena-mehta',
        type: 'delivery',
        prd: 'prd-amul-taaza',
        prdName: 'Amul Taaza',
        unit: 'litre',
        qty: 2,
        unitPrice: 54.0,
        amount: 108.0,
        notes: 'Morning delivery',
        date: todayIso,
      },
      {
        id: 'tx-seed-7',
        biz: bizKiranaId,
        cust: 'cust-hitesh-modi',
        type: 'delivery',
        prd: 'prd-atta',
        prdName: 'Aashirvaad Atta 5kg',
        unit: 'pack',
        qty: 1,
        unitPrice: 245.0,
        amount: 245.0,
        notes: 'Kirana credit order',
        date: todayIso,
      },
    ];

    for (const t of seedTransactions) {
      await tx.query(
        `INSERT INTO customer_transactions
          (id, business_id, customer_id, tx_type, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price_snapshot, amount, notes, tx_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, t.biz, t.cust, t.type, t.prd, t.prdName, t.unit, t.qty, t.unitPrice, t.amount, t.notes, t.date]
      );
    }

    // Dairy Employees + Aliases
    const dairyEmployees = [
      {
        id: 'emp-ramu-kaka',
        code: 'EMP-2001',
        fullName: 'Ramu Solanki',
        preferredName: 'Ramu Kaka',
        role: 'Morning Delivery',
        phone: '+91 97120 10001',
        salary: 14000,
        aliases: ['Ramu', 'Ramu Kaka', 'Ramubhai', 'Ramu Solanki'],
      },
      {
        id: 'emp-dinesh-parmar',
        code: 'EMP-2002',
        fullName: 'Dinesh Parmar',
        preferredName: 'Dinesh',
        role: 'Counter & Billing',
        phone: '+91 97120 10002',
        salary: 16000,
        aliases: ['Dinesh', 'Dineshbhai', 'Dinesh Parmar'],
      },
      {
        id: 'emp-suresh-yadav',
        code: 'EMP-2003',
        fullName: 'Suresh Yadav',
        preferredName: 'Suresh',
        role: 'Evening Route',
        phone: '+91 97120 10003',
        salary: 13500,
        aliases: ['Suresh', 'Sureshbhai', 'Suresh Yadav'],
      },
    ];

    for (const e of dairyEmployees) {
      await tx.query(
        `INSERT INTO employees (id, business_id, permanent_code, full_name, preferred_name, role, phone, monthly_salary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO NOTHING`,
        [e.id, bizDairyId, e.code, e.fullName, e.preferredName, e.role, e.phone, e.salary]
      );
      for (const alias of e.aliases) {
        await tx.query(
          `INSERT INTO person_aliases (id, business_id, entity_type, entity_id, alias, normalized_alias, is_approved)
           VALUES ($1, $2, 'employee', $3, $4, $5, TRUE)
           ON CONFLICT (business_id, entity_type, entity_id, normalized_alias) DO NOTHING`,
          [`als-${e.id}-${normalizeText(alias).replace(/\s+/g, '-')}`, bizDairyId, e.id, alias, normalizeText(alias)]
        );
      }
    }

    // Isolated Kirana Employee
    await tx.query(
      `INSERT INTO employees (id, business_id, permanent_code, full_name, preferred_name, role, phone, monthly_salary)
       VALUES ('emp-mahesh', $1, 'EMP-2001', 'Mahesh Chauhan', 'Mahesh', 'Store Helper', '+91 97120 20001', 12000)
       ON CONFLICT (id) DO NOTHING`,
      [bizKiranaId]
    );

    // Seed Employee Attendance & Ledger
    await tx.query(
      `INSERT INTO employee_attendance (id, business_id, employee_id, attendance_date, status, notes)
       VALUES ('att-seed-1', $1, 'emp-ramu-kaka', $2, 'full_day', 'Morning shift completed'),
              ('att-seed-2', $1, 'emp-dinesh-parmar', $2, 'full_day', 'Counter shift')
       ON CONFLICT (business_id, employee_id, attendance_date) DO NOTHING`,
      [bizDairyId, todayIso]
    );

    await tx.query(
      `INSERT INTO employee_ledger (id, business_id, employee_id, entry_type, amount, notes, entry_date)
       VALUES ('eled-seed-1', $1, 'emp-dinesh-parmar', 'advance', 1500, 'Mid-month cash advance', $2)
       ON CONFLICT (id) DO NOTHING`,
      [bizDairyId, `${currentYear}-${currentMonth}-10`]
    );

    // Seed optional contacts ONLY for existing demo profiles that already have demo phone numbers
    const parseDemoPhone = (raw: string) => {
      const m = raw.trim().match(/^(\+\d{1,4})\s+(.+)$/);
      return m ? { cc: m[1], num: m[2] } : { cc: '+91', num: raw.trim() };
    };

    for (const c of dairyCustomers) {
      const { cc, num } = parseDemoPhone(c.phone);
      await tx.query(
        `INSERT INTO person_contacts
           (id, business_id, entity_type, entity_id, contact_name, country_code, mobile_number, contact_type, email, verification_status, is_primary)
         VALUES ($1, $2, 'customer', $3, $4, $5, $6, 'primary', '', 'verified', TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [`cnt-${c.id}`, bizDairyId, c.id, c.fullName, cc, num]
      );
    }

    for (const e of dairyEmployees) {
      const { cc, num } = parseDemoPhone(e.phone);
      await tx.query(
        `INSERT INTO person_contacts
           (id, business_id, entity_type, entity_id, contact_name, country_code, mobile_number, contact_type, email, verification_status, is_primary)
         VALUES ($1, $2, 'employee', $3, $4, $5, $6, 'primary', '', 'verified', TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [`cnt-${e.id}`, bizDairyId, e.id, e.fullName, cc, num]
      );
    }

    // Seed two initial voice audit trail entries linked to demo transactions & attendance
    await tx.query(
      `INSERT INTO audit_logs (
         id, business_id, user_id, user_name, source,
         original_command, detected_language, interpreted_intent, interpreted_action,
         structured_action, db_operation, saved_result, entity_type,
         customer_id, customer_name_snapshot, product_id, product_name_snapshot,
         linked_record_type, linked_record_id, before_values, after_values, status
       )
       VALUES (
         'aud-seed-1', $1, $2, 'Rajesh Patel', 'voice',
         'Rameshbhai ko 2 litre Amul Gold de do.', 'hi', 'RECORD_DELIVERY',
         'Add 2 litre of Amul Gold to Ramesh Patel''s account',
         '{"intent":"RECORD_DELIVERY","quantity":2,"unit":"litre","unitPrice":66,"amount":132}'::jsonb,
         'INSERT customer_transactions (delivery)',
         '2 litre Amul Gold recorded at ₹66/litre (Total ₹132)', 'customer',
         'cust-ramesh-patel', 'Ramesh Patel', 'prd-amul-gold', 'Amul Gold',
         'customer_transaction', 'tx-seed-2',
         '{"outstanding":128}'::jsonb,
         '{"tx_type":"delivery","product_name":"Amul Gold","quantity":2,"unit_price_snapshot":66,"amount":132}'::jsonb,
         'executed'
       )
       ON CONFLICT (id) DO NOTHING`,
      [bizDairyId, ownerId]
    );

    await tx.query(
      `INSERT INTO audit_logs (
         id, business_id, user_id, user_name, source,
         original_command, detected_language, interpreted_intent, interpreted_action,
         structured_action, db_operation, saved_result, entity_type,
         employee_id, employee_name_snapshot,
         linked_record_type, linked_record_id, before_values, after_values, status
       )
       VALUES (
         'aud-seed-2', $1, $2, 'Rajesh Patel', 'voice',
         'Ramu kaka full day present', 'en', 'MARK_ATTENDANCE',
         'Mark Ramu Solanki''s attendance as full day',
         '{"intent":"MARK_ATTENDANCE","status":"full_day"}'::jsonb,
         'UPSERT employee_attendance',
         'Ramu Solanki attendance saved: full_day', 'employee',
         'emp-ramu-kaka', 'Ramu Solanki',
         'employee_attendance', 'att-seed-1',
         '{"status":"unmarked"}'::jsonb,
         '{"status":"full_day"}'::jsonb,
         'executed'
       )
       ON CONFLICT (id) DO NOTHING`,
      [bizDairyId, ownerId]
    );
  });

  seeded = true;
}
