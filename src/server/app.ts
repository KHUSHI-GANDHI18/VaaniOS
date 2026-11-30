import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import { getEngineKind, initDatabase, query, withTransaction } from '../db/client.ts';
import { hashPassword, normalizeText, seedDatabase, verifyPassword } from '../db/seed.ts';
import { executeVoiceCommand } from './nlp/executor.ts';
import { LanguageCode } from './nlp/languages.ts';
import { getAiStatus } from './nlp/parser.ts';
import {
  synthesizeSpeechWithGemini,
  transcribeAudioWithGemini,
} from './services/gemini.ts';
import {
  correctCustomerTransaction,
  correctEmployeeLedgerEntry,
  getAuditEntryDetails,
  getPersonWiseBusinessHistory,
  getSinglePersonHistory,
  queryAuditHistory,
  recordAuditEvent,
  updateAuditDispute,
} from './services/audit.ts';
import {
  clearChatSession,
  getChatMessages,
} from './services/chat.ts';
import {
  addEntityContact,
  ContactEntityType,
  ContactType,
  deleteEntityContact,
  listEntityContacts,
  updateEntityContact,
  VerificationStatus,
} from './services/contacts.ts';
import {
  addPersonAlias,
  createCustomerRecord,
  createEmployeeRecord,
  listPeopleWithAliases,
  removePersonAlias,
  SalaryType,
} from './services/identity.ts';
import {
  AttendanceStatus,
  calculateEmployeePayrollBreakdown,
  generateBillOrStatement,
  generateBusinessReport,
  generateMonthlyBill,
  getCustomerBalance,
  getCustomerLedger,
  getDashboardOverview,
  getEmployeeDetails,
  listBusinessExpenses,
  listProducts,
  markEmployeeAttendance,
  recordBusinessExpense,
  recordCustomerDelivery,
  recordCustomerPayment,
  recordEmployeeLedgerEntry,
  searchBusinessRecords,
  upsertProduct,
} from './services/operations.ts';

interface AuthContext {
  userId: string;
  email: string;
  name: string;
  isDemo: boolean;
  businessId: string;
  tokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET?.trim() || 'vaanios-local-session-salt';
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

async function createSession(userId: string, preferredBusinessId?: string): Promise<{ token: string; businessId: string }> {
  const bizRes = await query<{ id: string }>(
    'SELECT id FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
    [userId]
  );
  if (bizRes.rows.length === 0) {
    throw new Error('No business found for account');
  }
  const activeBizId =
    preferredBusinessId && bizRes.rows.some((b) => b.id === preferredBusinessId)
      ? preferredBusinessId
      : bizRes.rows[0].id;

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  await query(
    `INSERT INTO sessions (token_hash, user_id, active_business_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenHash, userId, activeBizId, expiresAt]
  );

  return { token, businessId: activeBizId };
}

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authorization token' });
    return;
  }
  const tokenHash = hashToken(token);

  const sessRes = await query<{
    user_id: string;
    active_business_id: string | null;
    email: string;
    name: string;
    is_demo: boolean;
  }>(
    `SELECT s.user_id, s.active_business_id, u.email, u.name, u.is_demo
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );

  if (sessRes.rows.length === 0) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  const row = sessRes.rows[0];
  let businessId = row.active_business_id;
  if (!businessId) {
    const biz = await query<{ id: string }>('SELECT id FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 1', [
      row.user_id,
    ]);
    if (biz.rows.length === 0) {
      res.status(400).json({ error: 'No business associated with account' });
      return;
    }
    businessId = biz.rows[0].id;
  } else {
    // Verify ownership strictly
    const owned = await query<{ id: string }>('SELECT id FROM businesses WHERE id = $1 AND owner_id = $2', [
      businessId,
      row.user_id,
    ]);
    if (owned.rows.length === 0) {
      res.status(403).json({ error: 'Business access denied' });
      return;
    }
  }

  req.auth = {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    isDemo: Boolean(row.is_demo),
    businessId,
    tokenHash,
  };
  next();
}

export async function createApiApp(): Promise<express.Express> {
  await initDatabase();
  await seedDatabase();

  const app = express();
  app.use((req, res, next) => {
    if (req.path === '/api/voice/transcribe') {
      express.json({ limit: '10mb' })(req, res, next);
    } else {
      express.json({ limit: '1mb' })(req, res, next);
    }
  });

  // Health Check
  app.get('/api/health', async (_req, res) => {
    try {
      await query('SELECT 1');
      const ai = await getAiStatus();
      res.json({
        ok: true,
        service: 'vaanios-api',
        engine: getEngineKind(),
        ai,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Database unavailable',
      });
    }
  });

  // Auth Routes
  app.post('/api/auth/demo', async (_req, res) => {
    try {
      const userRes = await query<{ id: string; email: string; name: string }>(
        'SELECT id, email, name FROM users WHERE email = $1',
        ['owner@vaanios.local']
      );
      if (userRes.rows.length === 0) {
        res.status(500).json({ error: 'Demo account missing' });
        return;
      }
      const user = userRes.rows[0];
      const { token, businessId } = await createSession(user.id, 'biz-patel-dairy');
      const businesses = await query(
        'SELECT id, name, business_type, currency FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
        [user.id]
      );
      res.json({
        token,
        user: { id: user.id, email: user.email, name: user.name, isDemo: true },
        activeBusinessId: businessId,
        businesses: businesses.rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Demo sign-in failed' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }
      const userRes = await query<{ id: string; email: string; name: string; password_hash: string; is_demo: boolean }>(
        'SELECT id, email, name, password_hash, is_demo FROM users WHERE email = $1',
        [email]
      );
      if (userRes.rows.length === 0 || !verifyPassword(password, userRes.rows[0].password_hash)) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      const user = userRes.rows[0];
      const { token, businessId } = await createSession(user.id);
      const businesses = await query(
        'SELECT id, name, business_type, currency FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
        [user.id]
      );
      res.json({
        token,
        user: { id: user.id, email: user.email, name: user.name, isDemo: Boolean(user.is_demo) },
        activeBusinessId: businessId,
        businesses: businesses.rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');
      const businessName = String(req.body?.businessName ?? '').trim();
      const businessType = String(req.body?.businessType ?? 'dairy').trim() || 'dairy';

      if (!name || !email || password.length < 6 || !businessName) {
        res.status(400).json({ error: 'Name, email, business name, and 6+ char password are required' });
        return;
      }

      const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
      const bizId = `biz-${crypto.randomUUID().slice(0, 8)}`;

      await withTransaction(async (tx) => {
        await tx.query(
          'INSERT INTO users (id, email, name, password_hash, is_demo) VALUES ($1, $2, $3, $4, FALSE)',
          [userId, email, name, hashPassword(password)]
        );
        await tx.query(
          `INSERT INTO businesses (id, owner_id, name, business_type, currency, billing_cycle_day)
           VALUES ($1, $2, $3, $4, 'INR', 1)`,
          [bizId, userId, businessName, businessType]
        );
      });

      const { token } = await createSession(userId, bizId);
      const businesses = await query(
        'SELECT id, name, business_type, currency FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
        [userId]
      );
      res.status(201).json({
        token,
        user: { id: userId, email, name, isDemo: false },
        activeBusinessId: bizId,
        businesses: businesses.rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed' });
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req, res) => {
    await query('DELETE FROM sessions WHERE token_hash = $1', [req.auth!.tokenHash]);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    const businesses = await query(
      'SELECT id, name, business_type, currency FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
      [req.auth!.userId]
    );
    res.json({
      user: {
        id: req.auth!.userId,
        email: req.auth!.email,
        name: req.auth!.name,
        isDemo: req.auth!.isDemo,
      },
      activeBusinessId: req.auth!.businessId,
      businesses: businesses.rows,
    });
  });

  // Businesses (Multi-business isolation)
  app.post('/api/businesses', requireAuth, async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const businessType = String(req.body?.businessType ?? 'dairy').trim() || 'dairy';
      if (!name) {
        res.status(400).json({ error: 'Business name is required' });
        return;
      }
      const id = `biz-${crypto.randomUUID().slice(0, 8)}`;
      await query(
        `INSERT INTO businesses (id, owner_id, name, business_type, currency, billing_cycle_day)
         VALUES ($1, $2, $3, $4, 'INR', 1)`,
        [id, req.auth!.userId, name, businessType]
      );
      await query('UPDATE sessions SET active_business_id = $1 WHERE token_hash = $2', [
        id,
        req.auth!.tokenHash,
      ]);
      const businesses = await query(
        'SELECT id, name, business_type, currency FROM businesses WHERE owner_id = $1 ORDER BY created_at ASC',
        [req.auth!.userId]
      );
      res.status(201).json({ activeBusinessId: id, businesses: businesses.rows });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not create business' });
    }
  });

  app.post('/api/businesses/switch', requireAuth, async (req, res) => {
    const businessId = String(req.body?.businessId ?? '').trim();
    const owned = await query('SELECT id FROM businesses WHERE id = $1 AND owner_id = $2', [
      businessId,
      req.auth!.userId,
    ]);
    if (owned.rows.length === 0) {
      res.status(404).json({ error: 'Business not found' });
      return;
    }
    await query('UPDATE sessions SET active_business_id = $1 WHERE token_hash = $2', [
      businessId,
      req.auth!.tokenHash,
    ]);
    res.json({ activeBusinessId: businessId });
  });

  // Dashboard
  app.get('/api/dashboard', requireAuth, async (req, res) => {
    try {
      const overview = await getDashboardOverview(req.auth!.businessId);
      res.json(overview);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard' });
    }
  });

  // Voice Commands & Conversational Chat Persistence
  app.post('/api/commands', requireAuth, async (req, res) => {
    try {
      const rawText = String(req.body?.rawText ?? '').trim();
      if (!rawText) {
        res.status(400).json({ error: 'Command text is required' });
        return;
      }
      const result = await executeVoiceCommand({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        rawText,
        autoMode: req.body?.autoMode !== false,
        confirmed: req.body?.confirmed === true,
        resolvedPersonId: req.body?.resolvedPersonId ? String(req.body.resolvedPersonId) : undefined,
        skipUserBubble: req.body?.skipUserBubble === true,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Command execution failed' });
    }
  });

  app.get('/api/chat/messages', requireAuth, async (req, res) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const data = await getChatMessages(req.auth!.businessId, req.auth!.userId, limit);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load chat history' });
    }
  });

  app.post('/api/chat/reset', requireAuth, async (req, res) => {
    try {
      await clearChatSession(req.auth!.businessId, req.auth!.userId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset conversation flow' });
    }
  });

  app.post('/api/voice/transcribe', requireAuth, async (req, res) => {
    try {
      const rawAudio = String(req.body?.audioBase64 ?? '').trim();
      const base64Audio = rawAudio.replace(/^data:audio\/[^;]+;base64,/i, '').trim();
      const mimeType = String(req.body?.mimeType ?? 'audio/webm').trim();
      const preferredLocale = req.body?.preferredLocale ? String(req.body.preferredLocale).trim() : undefined;

      if (!base64Audio || base64Audio.length < 32) {
        res.status(400).json({ error: 'Valid audio recording is required for transcription.' });
        return;
      }
      if (base64Audio.length > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Audio clip is too large. Please keep voice clips under 60 seconds.' });
        return;
      }

      const result = await transcribeAudioWithGemini({
        base64Audio,
        mimeType,
        preferredLocale,
      });

      res.json({
        ...result,
        audioStored: false,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        audioStored: false,
        error: err instanceof Error ? err.message : 'Audio transcription failed',
      });
    }
  });

  app.post('/api/voice/tts', requireAuth, async (req, res) => {
    try {
      const rawText = String(req.body?.text ?? '').trim();
      if (!rawText) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const langRaw = String(req.body?.language ?? 'hi').trim().toLowerCase();
      const language: LanguageCode = langRaw === 'en' ? 'en' : langRaw === 'gu' ? 'gu' : 'hi';
      const voiceName = req.body?.voiceName ? String(req.body.voiceName).trim() : undefined;

      const hasGujarati = /[\u0A80-\u0AFF]/.test(rawText);
      const hasDevanagari = /[\u0900-\u097F]/.test(rawText);
      const currencyWord =
        language === 'en'
          ? 'rupees'
          : language === 'gu'
            ? hasGujarati
              ? 'રૂપિયા'
              : 'rupiya'
            : hasDevanagari
              ? 'रुपये'
              : 'rupaye';
      const toWord = language === 'en' ? ' to ' : ' se ';

      const cleanSpokenText = rawText
        .replace(/\s*\((?:CUST|EMP|BILL)-[A-Z0-9-]+\)/gi, '')
        .replace(/[{}\[\]`*#_~]/g, ' ')
        .replace(/₹\s*(\d+(?:[.,]\d+)?)/g, `$1 ${currencyWord}`)
        .replace(/₹/g, ` ${currencyWord} `)
        .replace(/\s*→\s*/g, toWord)
        .replace(/\/(litre|liter|kg|pack|piece|bottle)/gi, language === 'en' ? ' per $1' : ' prati $1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1200);

      if (!cleanSpokenText) {
        res.status(400).json({ error: 'No speakable text provided.' });
        return;
      }

      const ttsResult = await synthesizeSpeechWithGemini({
        text: cleanSpokenText,
        language,
        voiceName,
      });

      res.json(ttsResult);
    } catch (err) {
      res.status(500).json({
        ok: false,
        fallbackToDevice: true,
        error: err instanceof Error ? err.message : 'Speech synthesis failed',
      });
    }
  });

  app.get('/api/commands/history', requireAuth, async (req, res) => {
    const rows = await query(
      `SELECT id, raw_text, detected_language, intent, parser_source, status, reply_text, created_at
       FROM command_logs
       WHERE business_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.auth!.businessId]
    );
    res.json({ commands: rows.rows });
  });

  // Business Expenses, Search & Reports
  app.get('/api/expenses', requireAuth, async (req, res) => {
    try {
      const expenses = await listBusinessExpenses(req.auth!.businessId);
      res.json({ expenses });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load expenses' });
    }
  });

  app.post('/api/expenses', requireAuth, async (req, res) => {
    try {
      const description = String(req.body?.description ?? '').trim();
      const amount = Number(req.body?.amount ?? 0);
      if (!description || !(amount > 0)) {
        res.status(400).json({ error: 'Description and positive amount are required' });
        return;
      }
      const expense = await recordBusinessExpense({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        category: req.body?.category ? String(req.body.category) : 'general',
        description,
        amount,
        expenseDate: req.body?.expenseDate ? String(req.body.expenseDate) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : '',
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual expense: ${expense.description} (₹${expense.amount})`,
        detectedLanguage: 'en',
        interpretedIntent: 'RECORD_EXPENSE',
        interpretedAction: `Record ₹${expense.amount} expense for ${expense.description}`,
        structuredAction: { expenseId: expense.id, category: expense.category, amount: expense.amount },
        dbOperation: 'INSERT business_expenses',
        savedResult: `Expense ₹${expense.amount} (${expense.description}) saved`,
        entityType: 'expense',
        linkedRecordType: 'business_expense',
        linkedRecordId: expense.id,
        beforeValues: null,
        afterValues: { amount: expense.amount, description: expense.description, category: expense.category },
        status: 'executed',
      });
      res.status(201).json({ expense });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record expense' });
    }
  });

  app.get('/api/reports', requireAuth, async (req, res) => {
    try {
      const period = req.query.period === 'today' ? 'today' : 'month';
      const report = await generateBusinessReport(req.auth!.businessId, period);
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate report' });
    }
  });

  app.get('/api/search', requireAuth, async (req, res) => {
    try {
      const q = String(req.query.q ?? '').trim();
      if (!q) {
        res.json({ customers: [], employees: [], products: [], transactions: [], expenses: [] });
        return;
      }
      const results = await searchBusinessRecords(req.auth!.businessId, q);
      res.json(results);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  // Customers & Ledgers
  app.get('/api/customers', requireAuth, async (req, res) => {
    try {
      const people = await listPeopleWithAliases(req.auth!.businessId, 'customer', true);
      const balances = await query<{ customer_id: string; deliveries: string; payments: string; adjustments: string }>(
        `SELECT customer_id,
                COALESCE(SUM(CASE WHEN tx_type = 'delivery' THEN amount ELSE 0 END), 0) AS deliveries,
                COALESCE(SUM(CASE WHEN tx_type = 'payment' THEN amount ELSE 0 END), 0) AS payments,
                COALESCE(SUM(CASE WHEN tx_type = 'adjustment' THEN amount ELSE 0 END), 0) AS adjustments
         FROM customer_transactions
         WHERE business_id = $1
         GROUP BY customer_id`,
        [req.auth!.businessId]
      );
      const balMap = new Map<string, number>();
      for (const b of balances.rows) {
        balMap.set(
          b.customer_id,
          Math.round((Number(b.deliveries) + Number(b.adjustments) - Number(b.payments)) * 100) / 100
        );
      }
      res.json({
        customers: people.map((p) => ({
          ...p,
          phone: p.masked_phone,
          balance: balMap.get(p.id) ?? 0,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load customers' });
    }
  });

  app.post('/api/customers', requireAuth, async (req, res) => {
    try {
      const fullName = String(req.body?.fullName ?? '').trim();
      if (!fullName) {
        res.status(400).json({ error: 'Customer full name is required' });
        return;
      }
      const customer = await createCustomerRecord({
        businessId: req.auth!.businessId,
        fullName,
        preferredName: req.body?.preferredName ? String(req.body.preferredName) : undefined,
        phone: req.body?.phone ? String(req.body.phone) : '',
        address: req.body?.address ? String(req.body.address) : '',
        notes: req.body?.notes ? String(req.body.notes) : '',
        openingBalance: req.body?.openingBalance !== undefined ? Number(req.body.openingBalance) : 0,
        extraAliases: Array.isArray(req.body?.aliases) ? req.body.aliases.map(String) : [],
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual customer creation: ${customer.full_name}`,
        detectedLanguage: 'en',
        interpretedIntent: 'CREATE_CUSTOMER',
        interpretedAction: `Create customer account for ${customer.full_name} (${customer.permanent_code})`,
        structuredAction: { customerId: customer.id, code: customer.permanent_code },
        dbOperation: 'INSERT customers + person_aliases',
        savedResult: `Customer ${customer.full_name} (${customer.permanent_code}) saved`,
        entityType: 'customer',
        customerId: customer.id,
        customerNameSnapshot: customer.full_name,
        linkedRecordType: 'customer',
        linkedRecordId: customer.id,
        beforeValues: null,
        afterValues: { permanent_code: customer.permanent_code, full_name: customer.full_name },
        status: 'executed',
      });
      res.status(201).json({ customer });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create customer' });
    }
  });

  app.patch('/api/customers/:id', requireAuth, async (req, res) => {
    try {
      const existing = await query<Record<string, unknown>>(
        'SELECT id, full_name, preferred_name, address, notes, is_active FROM customers WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      const prevCust = existing.rows[0];
      const updates: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      if (req.body?.fullName !== undefined) {
        updates.push(`full_name = $${idx++}`);
        values.push(String(req.body.fullName).trim());
      }
      if (req.body?.preferredName !== undefined) {
        updates.push(`preferred_name = $${idx++}`);
        values.push(String(req.body.preferredName).trim());
      }
      if (req.body?.phone !== undefined) {
        updates.push(`phone = $${idx++}`);
        values.push(String(req.body.phone).trim());
      }
      if (req.body?.address !== undefined) {
        updates.push(`address = $${idx++}`);
        values.push(String(req.body.address).trim());
      }
      if (req.body?.notes !== undefined) {
        updates.push(`notes = $${idx++}`);
        values.push(String(req.body.notes).trim());
      }
      if (req.body?.isActive !== undefined) {
        updates.push(`is_active = $${idx++}`);
        values.push(Boolean(req.body.isActive));
      }

      if (updates.length > 0) {
        updates.push('updated_at = NOW()');
        values.push(req.params.id, req.auth!.businessId);
        await query(
          `UPDATE customers SET ${updates.join(', ')} WHERE id = $${idx++} AND business_id = $${idx}`,
          values
        );
      }
      const people = await listPeopleWithAliases(req.auth!.businessId, 'customer', true);
      const updatedCust = people.find((c) => c.id === req.params.id);
      if (updatedCust && updates.length > 0) {
        const isDeactivate = req.body?.isActive === false;
        await recordAuditEvent({
          businessId: req.auth!.businessId,
          userId: req.auth!.userId,
          userName: req.auth!.name,
          source: 'manual',
          originalCommand: isDeactivate
            ? `Manual deactivate customer: ${updatedCust.full_name}`
            : `Manual customer update: ${updatedCust.full_name}`,
          detectedLanguage: 'en',
          interpretedIntent: isDeactivate ? 'DEACTIVATE_CUSTOMER' : 'EDIT_CUSTOMER',
          interpretedAction: isDeactivate
            ? `Deactivate customer ${updatedCust.full_name} while preserving history`
            : `Update customer profile for ${updatedCust.full_name}`,
          structuredAction: { customerId: updatedCust.id, isActive: updatedCust.is_active },
          dbOperation: 'UPDATE customers',
          savedResult: isDeactivate
            ? `${updatedCust.full_name} deactivated (history preserved)`
            : `Updated ${updatedCust.full_name}`,
          entityType: 'customer',
          customerId: updatedCust.id,
          customerNameSnapshot: updatedCust.full_name,
          linkedRecordType: 'customer',
          linkedRecordId: updatedCust.id,
          beforeValues: { is_active: Boolean(prevCust.is_active), full_name: String(prevCust.full_name) },
          afterValues: { is_active: updatedCust.is_active, full_name: updatedCust.full_name },
          status: 'executed',
        });
      }
      res.json({ customer: updatedCust });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update customer' });
    }
  });

  app.get('/api/customers/:id/ledger', requireAuth, async (req, res) => {
    try {
      const ledger = await getCustomerLedger(req.auth!.businessId, req.params.id);
      res.json(ledger);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Ledger not found' });
    }
  });

  app.post('/api/customers/:id/deliveries', requireAuth, async (req, res) => {
    try {
      const cust = await query<{ id: string; full_name: string }>(
        'SELECT id, full_name FROM customers WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (cust.rows.length === 0) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      const priorBal = await getCustomerBalance(req.auth!.businessId, req.params.id);
      const delivery = await recordCustomerDelivery({
        businessId: req.auth!.businessId,
        customerId: req.params.id,
        productId: String(req.body?.productId ?? ''),
        quantity: Number(req.body?.quantity ?? 0),
        txDate: req.body?.txDate ? String(req.body.txDate) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : '',
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual delivery entry for ${cust.rows[0].full_name}`,
        detectedLanguage: 'en',
        interpretedIntent: 'RECORD_DELIVERY',
        interpretedAction: `Add ${delivery.quantity} ${delivery.unit} of ${delivery.productName} to ${cust.rows[0].full_name}'s account`,
        structuredAction: { customerId: req.params.id, productId: String(req.body?.productId ?? ''), quantity: delivery.quantity },
        dbOperation: 'INSERT customer_transactions (delivery)',
        savedResult: `${delivery.quantity} ${delivery.unit} ${delivery.productName} at ₹${delivery.unitPriceSnapshot} (₹${delivery.amount})`,
        entityType: 'customer',
        customerId: req.params.id,
        customerNameSnapshot: cust.rows[0].full_name,
        productId: String(req.body?.productId ?? ''),
        productNameSnapshot: delivery.productName,
        linkedRecordType: 'customer_transaction',
        linkedRecordId: delivery.id,
        beforeValues: { outstanding: priorBal.outstanding },
        afterValues: {
          tx_type: 'delivery',
          quantity: delivery.quantity,
          unit_price_snapshot: delivery.unitPriceSnapshot,
          amount: delivery.amount,
          outstanding: Math.round((priorBal.outstanding + delivery.amount) * 100) / 100,
        },
        status: 'executed',
      });
      res.status(201).json({ delivery });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record delivery' });
    }
  });

  app.post('/api/customers/:id/payments', requireAuth, async (req, res) => {
    try {
      const cust = await query<{ id: string; full_name: string }>(
        'SELECT id, full_name FROM customers WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (cust.rows.length === 0) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      const priorBal = await getCustomerBalance(req.auth!.businessId, req.params.id);
      const payment = await recordCustomerPayment({
        businessId: req.auth!.businessId,
        customerId: req.params.id,
        amount: Number(req.body?.amount ?? 0),
        txDate: req.body?.txDate ? String(req.body.txDate) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : '',
      });
      const newBal = await getCustomerBalance(req.auth!.businessId, req.params.id);
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual payment entry for ${cust.rows[0].full_name}`,
        detectedLanguage: 'en',
        interpretedIntent: 'RECORD_PAYMENT',
        interpretedAction: `Record ₹${payment.amount} payment received from ${cust.rows[0].full_name}`,
        structuredAction: { customerId: req.params.id, amount: payment.amount },
        dbOperation: 'INSERT customer_transactions (payment)',
        savedResult: `Payment ₹${payment.amount} recorded; outstanding ₹${priorBal.outstanding} → ₹${newBal.outstanding}`,
        entityType: 'customer',
        customerId: req.params.id,
        customerNameSnapshot: cust.rows[0].full_name,
        linkedRecordType: 'customer_transaction',
        linkedRecordId: payment.id,
        beforeValues: { outstanding: priorBal.outstanding },
        afterValues: { tx_type: 'payment', amount: payment.amount, outstanding: newBal.outstanding },
        status: 'executed',
      });
      res.status(201).json({ payment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record payment' });
    }
  });

  app.delete('/api/customers/:id/transactions/:txId', requireAuth, async (req, res) => {
    try {
      const existingTx = await query<Record<string, unknown>>(
        `SELECT t.*, c.full_name AS customer_name
         FROM customer_transactions t
         JOIN customers c ON c.id = t.customer_id
         WHERE t.id = $1 AND t.customer_id = $2 AND t.business_id = $3`,
        [req.params.txId, req.params.id, req.auth!.businessId]
      );
      if (existingTx.rows.length === 0) {
        res.status(404).json({ error: 'Transaction not found' });
        return;
      }
      const prev = existingTx.rows[0];
      await query(
        `DELETE FROM customer_transactions WHERE id = $1 AND customer_id = $2 AND business_id = $3`,
        [req.params.txId, req.params.id, req.auth!.businessId]
      );
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Undo transaction ${req.params.txId}`,
        detectedLanguage: 'en',
        interpretedIntent: 'UNDO_TRANSACTION',
        interpretedAction: `Revert ${String(prev.tx_type)} entry (₹${Number(prev.amount)}) for ${String(prev.customer_name)}`,
        structuredAction: { txId: req.params.txId, customerId: req.params.id },
        dbOperation: 'DELETE customer_transactions',
        savedResult: `Reverted transaction ${req.params.txId} (₹${Number(prev.amount)})`,
        entityType: 'customer',
        customerId: req.params.id,
        customerNameSnapshot: String(prev.customer_name),
        linkedRecordType: 'customer_transaction',
        linkedRecordId: req.params.txId,
        beforeValues: {
          tx_type: String(prev.tx_type),
          product_name: String(prev.product_name_snapshot ?? ''),
          quantity: Number(prev.quantity),
          amount: Number(prev.amount),
        },
        afterValues: { deleted: true },
        status: 'executed',
      });
      res.json({ ok: true, id: req.params.txId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to undo transaction' });
    }
  });

  app.post('/api/customers/:id/transactions/:txId/correct', requireAuth, async (req, res) => {
    try {
      const result = await correctCustomerTransaction({
        businessId: req.auth!.businessId,
        customerId: req.params.id,
        txId: req.params.txId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        reason: String(req.body?.reason ?? ''),
        quantity: req.body?.quantity !== undefined ? Number(req.body.quantity) : undefined,
        unitPrice: req.body?.unitPrice !== undefined ? Number(req.body.unitPrice) : undefined,
        amount: req.body?.amount !== undefined ? Number(req.body.amount) : undefined,
        notes: req.body?.notes !== undefined ? String(req.body.notes) : undefined,
        txDate: req.body?.txDate ? String(req.body.txDate) : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to correct transaction' });
    }
  });

  app.post('/api/customers/:id/monthly-bill', requireAuth, async (req, res) => {
    try {
      const cust = await query('SELECT id FROM customers WHERE id = $1 AND business_id = $2', [
        req.params.id,
        req.auth!.businessId,
      ]);
      if (cust.rows.length === 0) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      const now = new Date();
      const year = Number(req.body?.year ?? now.getFullYear());
      const month = Number(req.body?.month ?? now.getMonth() + 1);
      const bill = await generateMonthlyBill({
        businessId: req.auth!.businessId,
        customerId: req.params.id,
        year,
        month,
      });
      res.json({ bill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to calculate monthly bill' });
    }
  });

  app.post('/api/customers/:id/bills', requireAuth, async (req, res) => {
    try {
      const periodType = req.body?.periodType === 'custom' ? 'custom' : 'monthly';
      const bill = await generateBillOrStatement({
        businessId: req.auth!.businessId,
        customerId: req.params.id,
        userId: req.auth!.userId,
        periodType,
        year: req.body?.year !== undefined ? Number(req.body.year) : undefined,
        month: req.body?.month !== undefined ? Number(req.body.month) : undefined,
        startDate: req.body?.startDate ? String(req.body.startDate) : undefined,
        endDate: req.body?.endDate ? String(req.body.endDate) : undefined,
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'billing',
        originalCommand: `Generate ${periodType} statement for ${bill.customer_name}`,
        detectedLanguage: 'en',
        interpretedIntent: 'GENERATE_BILL',
        interpretedAction: `Generate ${periodType} bill ${bill.bill_number} (${bill.period_start} to ${bill.period_end}) for ${bill.customer_name}`,
        structuredAction: { billId: bill.id, billNumber: bill.bill_number, periodType },
        dbOperation: 'INSERT generated_bills',
        savedResult: `${bill.bill_number}: Total ₹${bill.deliveries_total}, Paid ₹${bill.payments_received}, Due ₹${bill.current_outstanding}`,
        entityType: 'customer',
        customerId: req.params.id,
        customerNameSnapshot: bill.customer_name,
        linkedRecordType: 'generated_bill',
        linkedRecordId: bill.id,
        beforeValues: { previous_balance: bill.previous_balance },
        afterValues: {
          bill_number: bill.bill_number,
          deliveries_total: bill.deliveries_total,
          payments_received: bill.payments_received,
          current_outstanding: bill.current_outstanding,
        },
        status: 'executed',
      });
      res.status(201).json({ bill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate bill' });
    }
  });

  app.get('/api/customers/:id/bills', requireAuth, async (req, res) => {
    try {
      const cust = await query('SELECT id FROM customers WHERE id = $1 AND business_id = $2', [
        req.params.id,
        req.auth!.businessId,
      ]);
      if (cust.rows.length === 0) {
        res.status(404).json({ error: 'Customer not found' });
        return;
      }
      const billsRes = await query<Record<string, unknown>>(
        `SELECT * FROM generated_bills WHERE business_id = $1 AND customer_id = $2 ORDER BY generated_at DESC LIMIT 30`,
        [req.auth!.businessId, req.params.id]
      );
      res.json({
        bills: billsRes.rows.map((gb) => ({
          id: String(gb.id),
          bill_number: String(gb.bill_number),
          business_name: String(gb.business_name_snapshot),
          customer_id: String(gb.customer_id),
          customer_name: String(gb.customer_name_snapshot),
          customer_code: String(gb.customer_code_snapshot),
          period_type: String(gb.period_type),
          period_start: gb.period_start instanceof Date ? gb.period_start.toISOString().slice(0, 10) : String(gb.period_start).slice(0, 10),
          period_end: gb.period_end instanceof Date ? gb.period_end.toISOString().slice(0, 10) : String(gb.period_end).slice(0, 10),
          billing_year: gb.billing_year !== null ? Number(gb.billing_year) : null,
          billing_month: gb.billing_month !== null ? Number(gb.billing_month) : null,
          previous_balance: Number(gb.previous_balance),
          deliveries_total: Number(gb.deliveries_total),
          payments_received: Number(gb.payments_received),
          current_outstanding: Number(gb.current_outstanding),
          items: typeof gb.items_json === 'string' ? JSON.parse(gb.items_json) : gb.items_json ?? [],
          generated_at: String(gb.generated_at),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch bills' });
    }
  });

  app.get('/api/bills/:billId', requireAuth, async (req, res) => {
    const billsRes = await query<Record<string, unknown>>(
      'SELECT * FROM generated_bills WHERE id = $1 AND business_id = $2',
      [req.params.billId, req.auth!.businessId]
    );
    if (billsRes.rows.length === 0) {
      res.status(404).json({ error: 'Bill not found' });
      return;
    }
    const gb = billsRes.rows[0];
    res.json({
      bill: {
        id: String(gb.id),
        bill_number: String(gb.bill_number),
        business_name: String(gb.business_name_snapshot),
        customer_id: String(gb.customer_id),
        customer_name: String(gb.customer_name_snapshot),
        customer_code: String(gb.customer_code_snapshot),
        period_type: String(gb.period_type),
        period_start: gb.period_start instanceof Date ? gb.period_start.toISOString().slice(0, 10) : String(gb.period_start).slice(0, 10),
        period_end: gb.period_end instanceof Date ? gb.period_end.toISOString().slice(0, 10) : String(gb.period_end).slice(0, 10),
        billing_year: gb.billing_year !== null ? Number(gb.billing_year) : null,
        billing_month: gb.billing_month !== null ? Number(gb.billing_month) : null,
        previous_balance: Number(gb.previous_balance),
        deliveries_total: Number(gb.deliveries_total),
        payments_received: Number(gb.payments_received),
        current_outstanding: Number(gb.current_outstanding),
        items: typeof gb.items_json === 'string' ? JSON.parse(gb.items_json) : gb.items_json ?? [],
        generated_at: String(gb.generated_at),
      },
    });
  });

  // Products
  app.get('/api/products', requireAuth, async (req, res) => {
    const products = await listProducts(req.auth!.businessId, true);
    res.json({ products });
  });

  app.post('/api/products', requireAuth, async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const unit = String(req.body?.unit ?? 'litre').trim();
      const price = Number(req.body?.price ?? -1);
      if (!name || price < 0 || Number.isNaN(price)) {
        res.status(400).json({ error: 'Valid product name, unit, and non-negative price are required' });
        return;
      }
      const product = await upsertProduct({
        businessId: req.auth!.businessId,
        name,
        unit,
        price,
      });
      res.status(201).json({ product });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save product' });
    }
  });

  app.patch('/api/products/:id', requireAuth, async (req, res) => {
    try {
      const existing = await query<{ id: string; name: string; unit: string; price: string; is_active: boolean }>(
        'SELECT id, name, unit, price, is_active FROM products WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      const prevProd = existing.rows[0];
      const updates: string[] = [];
      const values: unknown[] = [];
      let idx = 1;
      if (req.body?.name !== undefined) {
        const nm = String(req.body.name).trim();
        updates.push(`name = $${idx++}`);
        values.push(nm);
        updates.push(`normalized_name = $${idx++}`);
        values.push(normalizeText(nm));
      }
      if (req.body?.unit !== undefined) {
        updates.push(`unit = $${idx++}`);
        values.push(String(req.body.unit).trim());
      }
      if (req.body?.price !== undefined) {
        const p = Number(req.body.price);
        if (Number.isNaN(p) || p < 0) {
          res.status(400).json({ error: 'Invalid price' });
          return;
        }
        updates.push(`price = $${idx++}`);
        values.push(p);
      }
      if (req.body?.isActive !== undefined) {
        updates.push(`is_active = $${idx++}`);
        values.push(Boolean(req.body.isActive));
      }
      if (updates.length > 0) {
        updates.push('updated_at = NOW()');
        values.push(req.params.id, req.auth!.businessId);
        await query(
          `UPDATE products SET ${updates.join(', ')} WHERE id = $${idx++} AND business_id = $${idx}`,
          values
        );
      }
      const products = await listProducts(req.auth!.businessId, true);
      const updatedProd = products.find((p) => p.id === req.params.id);
      if (updatedProd) {
        await recordAuditEvent({
          businessId: req.auth!.businessId,
          userId: req.auth!.userId,
          userName: req.auth!.name,
          source: 'manual',
          originalCommand: `Manual product update: ${updatedProd.name}`,
          detectedLanguage: 'en',
          interpretedIntent: 'UPDATE_PRODUCT_PRICE',
          interpretedAction: `Update ${updatedProd.name} rate to ₹${updatedProd.price}/${updatedProd.unit}`,
          structuredAction: { productId: updatedProd.id, price: updatedProd.price, unit: updatedProd.unit },
          dbOperation: 'UPDATE products',
          savedResult: `${updatedProd.name}: ₹${Number(prevProd.price)} → ₹${updatedProd.price}/${updatedProd.unit}`,
          entityType: 'product',
          productId: updatedProd.id,
          productNameSnapshot: updatedProd.name,
          linkedRecordType: 'product',
          linkedRecordId: updatedProd.id,
          beforeValues: { price: Number(prevProd.price), unit: prevProd.unit },
          afterValues: { price: updatedProd.price, unit: updatedProd.unit },
          status: 'executed',
        });
      }
      res.json({ product: updatedProd });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update product' });
    }
  });

  // Employees
  app.get('/api/employees', requireAuth, async (req, res) => {
    try {
      const people = await listPeopleWithAliases(req.auth!.businessId, 'employee', true);
      const todayIso = new Date().toISOString().slice(0, 10);
      const attToday = await query<{ employee_id: string; status: string }>(
        'SELECT employee_id, status FROM employee_attendance WHERE business_id = $1 AND attendance_date = $2',
        [req.auth!.businessId, todayIso]
      );
      const attMap = new Map<string, string>();
      for (const a of attToday.rows) attMap.set(a.employee_id, a.status);

      res.json({
        employees: people.map((p) => ({
          ...p,
          phone: p.masked_phone,
          todayStatus: attMap.get(p.id) ?? 'unmarked',
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load employees' });
    }
  });

  app.post('/api/employees', requireAuth, async (req, res) => {
    try {
      const fullName = String(req.body?.fullName ?? '').trim();
      if (!fullName) {
        res.status(400).json({ error: 'Employee name is required' });
        return;
      }
      const salaryType: SalaryType = ['monthly', 'daily', 'hourly'].includes(String(req.body?.salaryType))
        ? (req.body.salaryType as SalaryType)
        : 'monthly';
      const rawSalary =
        req.body?.salaryRate !== undefined
          ? Number(req.body.salaryRate)
          : req.body?.monthlySalary !== undefined
            ? Number(req.body.monthlySalary)
            : 12000;
      const employee = await createEmployeeRecord({
        businessId: req.auth!.businessId,
        fullName,
        preferredName: req.body?.preferredName ? String(req.body.preferredName) : undefined,
        role: req.body?.role ? String(req.body.role) : 'Staff',
        phone: req.body?.phone ? String(req.body.phone) : '',
        monthlySalary: salaryType === 'monthly' ? rawSalary : 0,
        salaryType,
        salaryRate: rawSalary,
        joiningDate: req.body?.joiningDate ? String(req.body.joiningDate) : undefined,
        weeklyOffDay: req.body?.weeklyOffDay ? String(req.body.weeklyOffDay) : undefined,
        paidLeaveAllowance: req.body?.paidLeaveAllowance !== undefined ? Number(req.body.paidLeaveAllowance) : undefined,
        halfDayFactor: req.body?.halfDayFactor !== undefined ? Number(req.body.halfDayFactor) : undefined,
        workingDaysPerMonth: req.body?.workingDaysPerMonth !== undefined ? Number(req.body.workingDaysPerMonth) : undefined,
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual employee addition: ${employee.full_name}`,
        detectedLanguage: 'en',
        interpretedIntent: 'ADD_EMPLOYEE',
        interpretedAction: `Add staff ${employee.full_name} (${employee.permanent_code}, ${salaryType} ₹${rawSalary})`,
        structuredAction: { employeeId: employee.id, salaryType, salaryRate: rawSalary },
        dbOperation: 'INSERT employees + person_aliases',
        savedResult: `Staff ${employee.full_name} (${employee.permanent_code}) added`,
        entityType: 'employee',
        employeeId: employee.id,
        employeeNameSnapshot: employee.full_name,
        linkedRecordType: 'employee',
        linkedRecordId: employee.id,
        beforeValues: null,
        afterValues: { permanent_code: employee.permanent_code, full_name: employee.full_name, salary_type: salaryType, salary_rate: rawSalary },
        status: 'executed',
      });
      res.status(201).json({ employee });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create employee' });
    }
  });

  app.patch('/api/employees/:id', requireAuth, async (req, res) => {
    try {
      const existing = await query<{ full_name: string; salary_type: string; salary_rate: string; monthly_salary: string; is_active: boolean }>(
        'SELECT full_name, salary_type, salary_rate, monthly_salary, is_active FROM employees WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }
      const cur = existing.rows[0];
      const updates: string[] = [];
      const values: unknown[] = [];
      let idx = 1;
      const nextSalaryType: SalaryType =
        req.body?.salaryType !== undefined && ['monthly', 'daily', 'hourly'].includes(String(req.body.salaryType))
          ? (req.body.salaryType as SalaryType)
          : (String(cur.salary_type || 'monthly') as SalaryType);

      if (req.body?.role !== undefined) {
        updates.push(`role = $${idx++}`);
        values.push(String(req.body.role).trim());
      }
      if (req.body?.salaryType !== undefined) {
        updates.push(`salary_type = $${idx++}`);
        values.push(nextSalaryType);
      }
      if (req.body?.salaryRate !== undefined) {
        const rate = Number(req.body.salaryRate);
        updates.push(`salary_rate = $${idx++}`);
        values.push(rate);
        if (nextSalaryType === 'monthly') {
          updates.push(`monthly_salary = $${idx++}`);
          values.push(rate);
        }
      } else if (req.body?.monthlySalary !== undefined) {
        const ms = Number(req.body.monthlySalary);
        updates.push(`monthly_salary = $${idx++}`);
        values.push(ms);
        if (nextSalaryType === 'monthly') {
          updates.push(`salary_rate = $${idx++}`);
          values.push(ms);
        }
      }
      if (req.body?.joiningDate !== undefined) {
        updates.push(`joining_date = $${idx++}`);
        values.push(String(req.body.joiningDate).slice(0, 10));
      }
      if (req.body?.weeklyOffDay !== undefined) {
        updates.push(`weekly_off_day = $${idx++}`);
        values.push(String(req.body.weeklyOffDay).trim().toLowerCase());
      }
      if (req.body?.paidLeaveAllowance !== undefined) {
        updates.push(`paid_leave_allowance = $${idx++}`);
        values.push(Math.max(0, Number(req.body.paidLeaveAllowance)));
      }
      if (req.body?.halfDayFactor !== undefined) {
        updates.push(`half_day_factor = $${idx++}`);
        values.push(Math.min(1, Math.max(0, Number(req.body.halfDayFactor))));
      }
      if (req.body?.workingDaysPerMonth !== undefined) {
        updates.push(`working_days_per_month = $${idx++}`);
        values.push(Math.max(1, Number(req.body.workingDaysPerMonth)));
      }
      if (req.body?.phone !== undefined) {
        updates.push(`phone = $${idx++}`);
        values.push(String(req.body.phone).trim());
      }
      if (req.body?.isActive !== undefined) {
        updates.push(`is_active = $${idx++}`);
        values.push(Boolean(req.body.isActive));
      }
      if (updates.length > 0) {
        updates.push('updated_at = NOW()');
        values.push(req.params.id, req.auth!.businessId);
        await query(
          `UPDATE employees SET ${updates.join(', ')} WHERE id = $${idx++} AND business_id = $${idx}`,
          values
        );
      }
      const people = await listPeopleWithAliases(req.auth!.businessId, 'employee', true);
      const updatedEmp = people.find((e) => e.id === req.params.id);
      if (updatedEmp && updates.length > 0) {
        const isDeactivate = req.body?.isActive === false;
        const isSalaryUpdate = req.body?.salaryRate !== undefined || req.body?.monthlySalary !== undefined || req.body?.salaryType !== undefined;
        await recordAuditEvent({
          businessId: req.auth!.businessId,
          userId: req.auth!.userId,
          userName: req.auth!.name,
          source: 'manual',
          originalCommand: isDeactivate
            ? `Manual deactivate employee: ${updatedEmp.full_name}`
            : isSalaryUpdate
              ? `Manual salary update: ${updatedEmp.full_name}`
              : `Manual staff update: ${updatedEmp.full_name}`,
          detectedLanguage: 'en',
          interpretedIntent: isDeactivate ? 'DEACTIVATE_EMPLOYEE' : isSalaryUpdate ? 'CONFIGURE_SALARY' : 'EDIT_EMPLOYEE',
          interpretedAction: isDeactivate
            ? `Deactivate staff ${updatedEmp.full_name} while preserving history`
            : isSalaryUpdate
              ? `Update ${updatedEmp.full_name}'s ${updatedEmp.salary_type} salary to ₹${updatedEmp.salary_rate}`
              : `Update staff profile for ${updatedEmp.full_name}`,
          structuredAction: { employeeId: updatedEmp.id, salaryRate: updatedEmp.salary_rate, isActive: updatedEmp.is_active },
          dbOperation: 'UPDATE employees',
          savedResult: isDeactivate
            ? `${updatedEmp.full_name} deactivated (history preserved)`
            : `Updated ${updatedEmp.full_name}`,
          entityType: 'employee',
          employeeId: updatedEmp.id,
          employeeNameSnapshot: updatedEmp.full_name,
          linkedRecordType: 'employee',
          linkedRecordId: updatedEmp.id,
          beforeValues: { salary_rate: Number(cur.salary_rate || cur.monthly_salary || 0), is_active: Boolean(cur.is_active) },
          afterValues: { salary_rate: updatedEmp.salary_rate, is_active: updatedEmp.is_active },
          status: 'executed',
        });
      }
      res.json({ employee: updatedEmp });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update employee' });
    }
  });

  app.get('/api/employees/:id/details', requireAuth, async (req, res) => {
    try {
      const details = await getEmployeeDetails(req.auth!.businessId, req.params.id);
      res.json(details);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Employee not found' });
    }
  });

  app.get('/api/employees/:id/payroll-breakdown', requireAuth, async (req, res) => {
    try {
      const year = req.query.year ? Number(req.query.year) : undefined;
      const month = req.query.month ? Number(req.query.month) : undefined;
      const payrollBreakdown = await calculateEmployeePayrollBreakdown(req.auth!.businessId, req.params.id, year, month);
      res.json({ payrollBreakdown });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Employee not found' });
    }
  });

  app.post('/api/employees/:id/attendance', requireAuth, async (req, res) => {
    try {
      const existing = await query<{ id: string; full_name: string }>(
        'SELECT id, full_name FROM employees WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }
      const status = String(req.body?.status ?? '');
      const validStatuses: AttendanceStatus[] = [
        'full_day',
        'half_day',
        'paid_leave',
        'unpaid_leave',
        'leave',
        'holiday',
        'weekly_off',
      ];
      if (!validStatuses.includes(status as AttendanceStatus)) {
        res.status(400).json({ error: 'Invalid attendance status' });
        return;
      }
      const targetDate = req.body?.date ? String(req.body.date) : new Date().toISOString().slice(0, 10);
      const prevAtt = await query<{ status: string }>(
        'SELECT status FROM employee_attendance WHERE business_id = $1 AND employee_id = $2 AND attendance_date = $3',
        [req.auth!.businessId, req.params.id, targetDate]
      );
      const attendance = await markEmployeeAttendance({
        businessId: req.auth!.businessId,
        employeeId: req.params.id,
        status: status as AttendanceStatus,
        date: targetDate,
        notes: req.body?.notes ? String(req.body.notes) : '',
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual attendance: ${existing.rows[0].full_name} → ${status}`,
        detectedLanguage: 'en',
        interpretedIntent: 'MARK_ATTENDANCE',
        interpretedAction: `Mark ${existing.rows[0].full_name} as ${status.replace('_', ' ')} on ${targetDate}`,
        structuredAction: { employeeId: req.params.id, status, date: targetDate },
        dbOperation: 'UPSERT employee_attendance',
        savedResult: `${existing.rows[0].full_name}: ${prevAtt.rows[0]?.status ?? 'unmarked'} → ${status}`,
        entityType: 'employee',
        employeeId: req.params.id,
        employeeNameSnapshot: existing.rows[0].full_name,
        linkedRecordType: 'employee_attendance',
        linkedRecordId: attendance.id,
        beforeValues: { status: prevAtt.rows[0]?.status ?? 'unmarked', date: targetDate },
        afterValues: { status, date: targetDate },
        status: 'executed',
      });
      res.json({ attendance });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to mark attendance' });
    }
  });

  app.post('/api/employees/:id/ledger', requireAuth, async (req, res) => {
    try {
      const existing = await query<{ id: string; full_name: string }>(
        'SELECT id, full_name FROM employees WHERE id = $1 AND business_id = $2',
        [req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }
      const entryType = String(req.body?.entryType ?? '');
      if (!['advance', 'deduction', 'salary_paid', 'bonus'].includes(entryType)) {
        res.status(400).json({ error: 'Invalid ledger entry type' });
        return;
      }
      const entry = await recordEmployeeLedgerEntry({
        businessId: req.auth!.businessId,
        employeeId: req.params.id,
        entryType: entryType as 'advance' | 'deduction' | 'salary_paid' | 'bonus',
        amount: Number(req.body?.amount ?? 0),
        date: req.body?.date ? String(req.body.date) : undefined,
        notes: req.body?.notes ? String(req.body.notes) : '',
      });
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Manual payroll entry (${entryType}) for ${existing.rows[0].full_name}`,
        detectedLanguage: 'en',
        interpretedIntent: entryType === 'advance' ? 'EMPLOYEE_ADVANCE' : entryType === 'deduction' ? 'EMPLOYEE_DEDUCTION' : 'PAY_SALARY',
        interpretedAction: `Record ₹${entry.amount} ${entryType.replace('_', ' ')} for ${existing.rows[0].full_name}`,
        structuredAction: { employeeId: req.params.id, entryType, amount: entry.amount },
        dbOperation: 'INSERT employee_ledger',
        savedResult: `Recorded ₹${entry.amount} ${entryType.replace('_', ' ')} for ${existing.rows[0].full_name}`,
        entityType: 'employee',
        employeeId: req.params.id,
        employeeNameSnapshot: existing.rows[0].full_name,
        linkedRecordType: 'employee_ledger',
        linkedRecordId: entry.id,
        beforeValues: null,
        afterValues: { entry_type: entryType, amount: entry.amount, entry_date: entry.entryDate },
        status: 'executed',
      });
      res.status(201).json({ entry });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save employee entry' });
    }
  });

  app.delete('/api/employees/:id/attendance', requireAuth, async (req, res) => {
    try {
      const targetDate = req.query.date ? String(req.query.date) : new Date().toISOString().slice(0, 10);
      await query(
        `DELETE FROM employee_attendance
         WHERE employee_id = $1 AND business_id = $2 AND attendance_date = $3`,
        [req.params.id, req.auth!.businessId, targetDate]
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to revert attendance' });
    }
  });

  app.post('/api/employees/:id/ledger/:entryId/correct', requireAuth, async (req, res) => {
    try {
      const result = await correctEmployeeLedgerEntry({
        businessId: req.auth!.businessId,
        employeeId: req.params.id,
        entryId: req.params.entryId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        reason: String(req.body?.reason ?? ''),
        amount: req.body?.amount !== undefined ? Number(req.body.amount) : undefined,
        entryType: req.body?.entryType,
        notes: req.body?.notes !== undefined ? String(req.body.notes) : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to correct employee ledger' });
    }
  });

  app.delete('/api/employees/:id/ledger/:entryId', requireAuth, async (req, res) => {
    try {
      const existing = await query<Record<string, unknown>>(
        `SELECT l.*, e.full_name AS employee_name
         FROM employee_ledger l
         JOIN employees e ON e.id = l.employee_id
         WHERE l.id = $1 AND l.employee_id = $2 AND l.business_id = $3`,
        [req.params.entryId, req.params.id, req.auth!.businessId]
      );
      if (existing.rows.length === 0) {
        res.status(404).json({ error: 'Ledger entry not found' });
        return;
      }
      const prev = existing.rows[0];
      await query(
        `DELETE FROM employee_ledger WHERE id = $1 AND employee_id = $2 AND business_id = $3`,
        [req.params.entryId, req.params.id, req.auth!.businessId]
      );
      await recordAuditEvent({
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        userName: req.auth!.name,
        source: 'manual',
        originalCommand: `Undo employee ledger entry ${req.params.entryId}`,
        detectedLanguage: 'en',
        interpretedIntent: 'UNDO_EMPLOYEE_LEDGER',
        interpretedAction: `Revert ${String(prev.entry_type)} (₹${Number(prev.amount)}) for ${String(prev.employee_name)}`,
        structuredAction: { entryId: req.params.entryId, employeeId: req.params.id },
        dbOperation: 'DELETE employee_ledger',
        savedResult: `Reverted entry ${req.params.entryId}`,
        entityType: 'employee',
        employeeId: req.params.id,
        employeeNameSnapshot: String(prev.employee_name),
        linkedRecordType: 'employee_ledger',
        linkedRecordId: req.params.entryId,
        beforeValues: { entry_type: String(prev.entry_type), amount: Number(prev.amount) },
        afterValues: { deleted: true },
        status: 'executed',
      });
      res.json({ ok: true, id: req.params.entryId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to undo ledger entry' });
    }
  });

  // Voice Command History & Immutable Audit Trail (Restricted strictly to active authenticated business)
  app.get('/api/audit-logs', requireAuth, async (req, res) => {
    try {
      const result = await queryAuditHistory({
        businessId: req.auth!.businessId,
        search: req.query.search ? String(req.query.search) : undefined,
        dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
        dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
        customerId: req.query.customerId ? String(req.query.customerId) : undefined,
        employeeId: req.query.employeeId ? String(req.query.employeeId) : undefined,
        actionType: req.query.actionType ? String(req.query.actionType) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        disputedOnly: req.query.disputedOnly === 'true',
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({
        ...result,
        accessPolicy: {
          businessId: req.auth!.businessId,
          immutable: true,
          audioStored: false,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch audit history' });
    }
  });

  app.get('/api/audit-logs/:id', requireAuth, async (req, res) => {
    try {
      const details = await getAuditEntryDetails(req.auth!.businessId, req.params.id);
      res.json(details);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Audit record not found' });
    }
  });

  app.get('/api/history/people', requireAuth, async (req, res) => {
    try {
      const data = await getPersonWiseBusinessHistory(req.auth!.businessId);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch person-wise history' });
    }
  });

  app.get('/api/history/person/:entityType/:personId', requireAuth, async (req, res) => {
    try {
      const entityType = req.params.entityType === 'employee' ? 'employee' : req.params.entityType === 'customer' ? 'customer' : null;
      if (!entityType) {
        res.status(400).json({ error: 'entityType must be customer or employee' });
        return;
      }
      const data = await getSinglePersonHistory(req.auth!.businessId, entityType, req.params.personId);
      res.json(data);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Person history not found' });
    }
  });

  app.post('/api/audit-logs/:id/dispute', requireAuth, async (req, res) => {
    try {
      const updated = await updateAuditDispute({
        businessId: req.auth!.businessId,
        auditId: req.params.id,
        userName: req.auth!.name,
        isDisputed: req.body?.isDisputed !== false,
        reason: req.body?.reason !== undefined ? String(req.body.reason) : undefined,
        disputeResolved: req.body?.disputeResolved !== undefined ? Boolean(req.body.disputeResolved) : undefined,
        resolutionNote: req.body?.resolutionNote !== undefined ? String(req.body.resolutionNote) : undefined,
      });
      res.json({ entry: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update dispute status' });
    }
  });

  // Optional Contact Management (Customer & Employee)
  app.get('/api/contacts/:entityType/:entityId', requireAuth, async (req, res) => {
    try {
      const entityType: ContactEntityType = req.params.entityType === 'employee' ? 'employee' : 'customer';
      const table = entityType === 'customer' ? 'customers' : 'employees';
      const owned = await query(`SELECT id FROM ${table} WHERE id = $1 AND business_id = $2`, [
        req.params.entityId,
        req.auth!.businessId,
      ]);
      if (owned.rows.length === 0) {
        res.status(404).json({ error: 'Profile not found in active business' });
        return;
      }
      const contacts = await listEntityContacts(req.auth!.businessId, entityType, req.params.entityId);
      res.json({ contacts });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load contacts' });
    }
  });

  app.post('/api/contacts/:entityType/:entityId', requireAuth, async (req, res) => {
    try {
      const entityType: ContactEntityType = req.params.entityType === 'employee' ? 'employee' : 'customer';
      const contact = await addEntityContact({
        businessId: req.auth!.businessId,
        entityType,
        entityId: req.params.entityId,
        contactName: String(req.body?.contactName ?? ''),
        countryCode: req.body?.countryCode ? String(req.body.countryCode) : '+91',
        mobileNumber: req.body?.mobileNumber ? String(req.body.mobileNumber) : '',
        contactType: req.body?.contactType as ContactType | undefined,
        email: req.body?.email ? String(req.body.email) : '',
        verificationStatus: req.body?.verificationStatus as VerificationStatus | undefined,
        isPrimary: Boolean(req.body?.isPrimary),
      });
      res.status(201).json({ contact });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add contact' });
    }
  });

  app.patch('/api/contacts/:id', requireAuth, async (req, res) => {
    try {
      const contact = await updateEntityContact({
        businessId: req.auth!.businessId,
        contactId: req.params.id,
        contactName: req.body?.contactName !== undefined ? String(req.body.contactName) : undefined,
        countryCode: req.body?.countryCode !== undefined ? String(req.body.countryCode) : undefined,
        mobileNumber: req.body?.mobileNumber !== undefined ? String(req.body.mobileNumber) : undefined,
        contactType: req.body?.contactType as ContactType | undefined,
        email: req.body?.email !== undefined ? String(req.body.email) : undefined,
        verificationStatus: req.body?.verificationStatus as VerificationStatus | undefined,
        isPrimary: req.body?.isPrimary !== undefined ? Boolean(req.body.isPrimary) : undefined,
      });
      res.json({ contact });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update contact' });
    }
  });

  app.delete('/api/contacts/:id', requireAuth, async (req, res) => {
    try {
      await deleteEntityContact(req.auth!.businessId, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to remove contact' });
    }
  });

  // Business Memory (Identities & Aliases - phone numbers masked)
  app.get('/api/memory', requireAuth, async (req, res) => {
    const [customers, employees] = await Promise.all([
      listPeopleWithAliases(req.auth!.businessId, 'customer', true),
      listPeopleWithAliases(req.auth!.businessId, 'employee', true),
    ]);
    res.json({
      customers: customers.map((c) => ({ ...c, phone: c.masked_phone })),
      employees: employees.map((e) => ({ ...e, phone: e.masked_phone })),
    });
  });

  app.post('/api/memory/aliases', requireAuth, async (req, res) => {
    try {
      const entityType = req.body?.entityType === 'employee' ? 'employee' : 'customer';
      const entityId = String(req.body?.entityId ?? '').trim();
      const alias = String(req.body?.alias ?? '').trim();
      if (!entityId || !alias) {
        res.status(400).json({ error: 'Entity ID and alias are required' });
        return;
      }
      const table = entityType === 'customer' ? 'customers' : 'employees';
      const exists = await query(`SELECT id FROM ${table} WHERE id = $1 AND business_id = $2`, [
        entityId,
        req.auth!.businessId,
      ]);
      if (exists.rows.length === 0) {
        res.status(404).json({ error: 'Record not found in active business' });
        return;
      }
      const saved = await addPersonAlias(req.auth!.businessId, entityType, entityId, alias);
      res.status(201).json({ alias: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add alias' });
    }
  });

  app.delete('/api/memory/aliases/:id', requireAuth, async (req, res) => {
    await removePersonAlias(req.auth!.businessId, req.params.id);
    res.json({ ok: true });
  });

  return app;
}
