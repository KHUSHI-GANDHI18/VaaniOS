import { Type } from '@google/genai';
import { SalaryType } from '../services/identity.ts';
import { AttendanceStatus } from '../services/operations.ts';
import {
  AiStatus,
  createGeminiClient,
  getVerifiedAiCapabilities,
  markGeminiTransientFailure,
  promoteWorkingTextModel,
} from '../services/gemini.ts';
import { detectLanguage, detectReplyScript, LanguageCode, normalizeDigits, ReplyScript } from './languages.ts';
import { transliterateIndicToLatin } from './transliterate.ts';

export type { AiStatus } from '../services/gemini.ts';

export async function getAiStatus(forceRefresh = false): Promise<AiStatus> {
  return getVerifiedAiCapabilities(forceRefresh);
}

export type CommandIntent =
  | 'GUIDED_CREATE_CUSTOMER'
  | 'CREATE_CUSTOMER'
  | 'EDIT_CUSTOMER'
  | 'SEARCH_CUSTOMER'
  | 'ADD_ALIAS'
  | 'ADD_CONTACT'
  | 'RECORD_DELIVERY'
  | 'RECORD_PAYMENT'
  | 'GET_CUSTOMER_BALANCE'
  | 'GET_CUSTOMER_BILL'
  | 'GET_CUSTOMER_HISTORY'
  | 'GENERATE_STATEMENT'
  | 'UPDATE_PRODUCT_PRICE'
  | 'CREATE_PRODUCT'
  | 'MARK_ATTENDANCE'
  | 'MARK_HOLIDAY_ALL'
  | 'SEARCH_ATTENDANCE'
  | 'CONFIGURE_SALARY'
  | 'VIEW_SALARY_HISTORY'
  | 'EMPLOYEE_ADVANCE'
  | 'EMPLOYEE_DEDUCTION'
  | 'PAY_SALARY'
  | 'GUIDED_CREATE_EMPLOYEE'
  | 'ADD_EMPLOYEE'
  | 'EDIT_EMPLOYEE'
  | 'UPDATE_EMPLOYEE_JOINING_DATE'
  | 'SEARCH_EMPLOYEE'
  | 'RECORD_EXPENSE'
  | 'SEARCH_RECORDS'
  | 'GENERATE_REPORT'
  | 'DEACTIVATE_CUSTOMER'
  | 'DEACTIVATE_EMPLOYEE'
  | 'CORRECT_TRANSACTION'
  | 'CANCEL_ACTION'
  | 'UNDO_LAST_ACTION'
  | 'CHAT_RESPONSE'
  | 'UNKNOWN';

export interface ParsedCommand {
  intent: CommandIntent;
  language: LanguageCode;
  replyScript?: ReplyScript;
  parserSource: 'deterministic' | 'gemini';
  personName?: string;
  targetCustomerId?: string;
  targetEmployeeId?: string;
  targetProductId?: string;
  isContextualTarget?: boolean;
  alias?: string;
  phone?: string;
  address?: string;
  notes?: string;
  productName?: string;
  quantity?: number;
  unit?: string;
  amount?: number;
  month?: number;
  year?: number;
  txDate?: string;
  joiningDate?: string;
  dateFilter?: 'today' | 'yesterday' | 'parso' | string;
  txTypeFilter?: 'delivery' | 'payment' | 'attendance' | 'advance' | 'expense';
  correctionReason?: string;
  attendanceStatus?: AttendanceStatus;
  salaryType?: SalaryType;
  role?: string;
  category?: string;
  description?: string;
  searchQuery?: string;
  reportPeriod?: 'today' | 'month';
  naturalReply?: string;
}

export interface AiParseContext {
  businessName?: string;
  businessType?: string;
  customers?: Array<{ id?: string; code: string; fullName: string; preferredName: string; aliases: string[] }>;
  employees?: Array<{ id?: string; code: string; fullName: string; preferredName: string; role?: string; aliases: string[] }>;
  products?: Array<{ id?: string; name: string; unit: string; price: number }>;
  recentMessages?: Array<{ sender: 'user' | 'vaani'; text: string; intent?: string }>;
  sessionContext?: {
    lastCustomerId?: string;
    lastCustomerName?: string;
    lastEmployeeId?: string;
    lastEmployeeName?: string;
    lastProductName?: string;
    lastTxDate?: string;
    lastIntent?: string;
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const SPOKEN_NUMBER_WORDS: Record<string, number> = {
  ek: 1, one: 1,
  do: 2, two: 2, be: 2,
  teen: 3, three: 3, tran: 3,
  char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5,
  chhah: 6, chha: 6, six: 6,
  saat: 7, sat: 7, seven: 7,
  aath: 8, ath: 8, eight: 8,
  nau: 9, nav: 9, nine: 9,
  das: 10, ten: 10,
  gyarah: 11, agiyar: 11,
  barah: 12, baar: 12,
  pandrah: 15, pandar: 15,
  bees: 20, vis: 20,
  pachas: 50, pachis: 25,
  sau: 100, so: 100,
  aadha: 0.5, adha: 0.5, ardho: 0.5, half: 0.5,
  sava: 1.25,
  dedh: 1.5, dodh: 1.5,
  dhai: 2.5, adhi: 2.5,
};

const SPOKEN_NUM_TOKEN_RE =
  '\\d+(?:,\\d{3})*(?:\\.\\d+)?|ek|one|do|two|be|teen|three|tran|char|chaar|four|paanch|panch|five|chhah|chha|six|saat|sat|seven|aath|ath|eight|nau|nav|nine|das|ten|gyarah|agiyar|barah|baar|pandrah|pandar|bees|vis|pachis|pachas|sau|so|aadha|adha|ardho|half|sava|dedh|dodh|dhai|adhi';

export function parseSpokenNumber(rawToken: string): number | null {
  const clean = rawToken.trim().toLowerCase().replace(/,/g, '');
  if (!clean) return null;
  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const n = Number(clean);
    return Number.isFinite(n) ? n : null;
  }
  return SPOKEN_NUMBER_WORDS[clean] ?? null;
}

export function parseNaturalDate(rawDate: string): string | undefined {
  const cleaned = normalizeDigits(rawDate)
    .replace(/(\d)(?:st|nd|rd|th)\b/gi, '$1')
    .replace(/[.!?।,]+$/g, '')
    .trim()
    .toLowerCase();
  if (!cleaned) return undefined;

  const now = new Date();
  if (/^(?:today|aaj|aaje|now)$/.test(cleaned)) {
    return now.toISOString().slice(0, 10);
  }
  if (/^(?:yesterday|kal|gaikal|gaya\s+kal)$/.test(cleaned)) {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  if (/^(?:parso|parson|param\s+divas|day\s+before\s+yesterday)$/.test(cleaned)) {
    const d = new Date(now);
    d.setDate(d.getDate() - 2);
    return d.toISOString().slice(0, 10);
  }
  if (/^(?:tarso|tarson)$/.test(cleaned)) {
    const d = new Date(now);
    d.setDate(d.getDate() - 3);
    return d.toISOString().slice(0, 10);
  }

  const iso = cleaned.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmy = cleaned.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const yRaw = Number(dmy[3]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dMonth = cleaned.match(/\b(\d{1,2})\s+(?:of\s+)?([a-z]+)(?:\s+(\d{4}))?\b/i);
  if (dMonth) {
    const d = Number(dMonth[1]);
    const m = MONTH_MAP[dMonth[2].toLowerCase()];
    const y = dMonth[3] ? Number(dMonth[3]) : now.getFullYear();
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const monthD = cleaned.match(/\b([a-z]+)\s+(\d{1,2})(?:[,\s]+(\d{4}))?\b/i);
  if (monthD) {
    const m = MONTH_MAP[monthD[1].toLowerCase()];
    const d = Number(monthD[2]);
    const y = monthD[3] ? Number(monthD[3]) : now.getFullYear();
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return undefined;
}

function cleanEntity(str: string): string {
  return str
    .replace(/[.!?।,:]+$/g, '')
    .replace(/^[,.:;\s]+/, '')
    .replace(/['’]s\s*(?:ledger|account|khata|attendance|salary|profile|bill|statement|balance)\s*$/i, '')
    .replace(/\b(?:ledger|account|khata)\s*$/i, '')
    .replace(/['’]s\s*$/i, '')
    .replace(/\b(?:please|pls|ko|ne|ni|nu|no|ki|ka|ke|ma|mein|se|from|to|for|che|chhe|hai|hain|de\s*do|de\s*dena|dena|aapo)\s*$/i, '')
    .trim();
}

export function cleanPersonName(raw: string): string {
  let s = raw
    .replace(/[.!?।]+$/g, '')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .replace(/['’]s\s*(?:ledger|account|khata|attendance|salary|profile|bill|statement|balance|history|hisaab|joining)\s*$/i, '')
    .trim();

  const leadingNoise =
    /^(?:(?:aaj|aaje|today|kal|yesterday|his|her|their|the|a|an|ek|navo|navi|naya|nayi|nava|new|staff|employee|worker|karmachari|customer|grahak|client|khata|member|person|name|naam|named|called|naame|add|create|register|hire|join|banao|banavo|karo|kar\s+do|kari\s+do|jodo|is|as|to|of|for|ko|ne|ma|mein)\b[\s,.:;-]*)+/i;
  const trailingNoise =
    /(?:[\s,.:;-]*\b(?:che|chhe|chho|hai|hain|hati|hato|karo|kar\s+do|kari\s+do|bana\s+do|banao|banavo|jodo|add|ledger|account|khata|member|staff|employee|worker|karmachari|customer|grahak|ko|ne|ni|nu|no|ki|ka|ke|ma|mein|se|mathi|please|pls|name|naam|is|called)\b)+$/i;

  for (let i = 0; i < 4; i++) {
    const next = s.replace(leadingNoise, '').replace(trailingNoise, '').replace(/['’]s$/i, '').trim();
    if (next === s) break;
    s = next;
  }

  return s.replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '').trim();
}

export function parseDeterministicCommand(rawInput: string): ParsedCommand {
  const normalized = normalizeDigits(rawInput).trim();
  const language = detectLanguage(normalized);
  const replyScript = detectReplyScript(normalized);
  const latinized = transliterateIndicToLatin(normalized);
  const text = latinized.replace(/[.!?।]+$/g, '').trim();
  return {
    ...matchDeterministicRules(text, language),
    replyScript,
  };
}

function matchDeterministicRules(text: string, language: LanguageCode): ParsedCommand {
  // -2. Cancel active command / flow
  if (
    /^(?:cancel(?:\s+(?:this|it|that|now|command|setup|flow|karo|kar\s*do|kari\s*do))?|(?:aa|ye|yeh|is|isko|isse)\s+(?:command|setup|action)?\s*cancel(?:\s+(?:karo|kar\s*do|kari\s*do))?|nahi[,\s]+cancel(?:\s+karo)?|rehne\s*do|rehne\s*de|abort|stop(?:\s+this)?|bandh\s*karo|chhodo\s*sab|radd\s*karo)$/i.test(
      text
    )
  ) {
    return {
      intent: 'CANCEL_ACTION',
      language,
      parserSource: 'deterministic',
    };
  }

  // -1a. Natural Date / Type-aware Undo or Cancel Entry (e.g. "Kal jo entry kari thi usko cancel kar do", "Undo the previous delivery", "Cancel my last entry")
  const hasUndoTrigger =
    /\b(?:undo|reverse|revert|hata\s*do|hatao|delete|cancel)\b/i.test(text) ||
    /(?:last|pichla|pichli)\s+(?:entry|transaction)\s+galat/i.test(text);
  const hasEntryRef =
    /\b(?:last|previous|recent|pichla|pichli|chhellu|aakhri|entry|transaction|hisab|hisaab|delivery|payment|advance|attendance|expense|kal|yesterday|gaikal)\b/i.test(
      text
    );
  const isDeactivatePhrase = /\b(?:customer|grahak|employee|staff|worker|karmachari)\b/i.test(text) && /\b(?:deactivate|remove|delete|hatao|hata\s*do|nikalo|bandh)\b/i.test(text);

  if (hasUndoTrigger && hasEntryRef && !isDeactivatePhrase && !/\b(?:correct|sudhar|change\s+to)\b/i.test(text)) {
    const dateFilter: 'yesterday' | 'today' | undefined = /\b(?:kal|yesterday|gaikal)\b/i.test(text)
      ? 'yesterday'
      : /\b(?:today|aaj|aaje)\b/i.test(text)
        ? 'today'
        : undefined;
    const txTypeFilter: ParsedCommand['txTypeFilter'] = /\b(?:delivery|deliveries|maal)\b/i.test(text)
      ? 'delivery'
      : /\b(?:payment|jama)\b/i.test(text)
        ? 'payment'
        : /\b(?:attendance|haziri|leave|half)\b/i.test(text)
          ? 'attendance'
          : /\badvance\b/i.test(text)
            ? 'advance'
            : /\b(?:expense|kharch)\b/i.test(text)
              ? 'expense'
              : undefined;

    return {
      intent: 'UNDO_LAST_ACTION',
      language,
      parserSource: 'deterministic',
      dateFilter,
      txTypeFilter,
    };
  }

  // -1b. Natural Voice Correction (e.g. "Maine galat amount dala tha, correct it", "Kal wali entry galat thi, use correct karo", "Nahi, kal nahi, parso")
  const dateCorrectionMatch = text.match(
    /^(?:nahi|no|nope|not\s+(?:yesterday|today))?[,\s]*(?:(?:kal|yesterday|aaj|today)\s+(?:nahi|nai|not))?[,\s]*(parso|parson|day\s+before\s+yesterday|kal|yesterday|aaj|today)$/i
  );
  if (dateCorrectionMatch) {
    const resolved = parseNaturalDate(dateCorrectionMatch[1]);
    if (resolved) {
      return {
        intent: 'CORRECT_TRANSACTION',
        language,
        parserSource: 'deterministic',
        txDate: resolved,
        correctionReason: `Date updated via voice (${rawInputLike(text)})`,
      };
    }
  }

  const explicitCorrectMatch = text.match(
    /(?:correct|change|fix|update|edit|sudharo|theek\s+karo)\s+(?:the\s+)?(?:(?:last|previous|pichla|pichli)\s+)?(?:(.+?)(?:['’]s|ka|ki|ke|no|ni)\s+)?(?:last|previous|pichla|pichli)?\s*(?:entry|transaction|amount|payment|delivery|quantity|qty)\s*(?:to|as|=|ko)\s*(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)/i
  );
  if (explicitCorrectMatch) {
    const who = explicitCorrectMatch[1] ? cleanPersonName(explicitCorrectMatch[1]) : '';
    const num = Number(explicitCorrectMatch[2].replace(/,/g, ''));
    const isQty = /\b(?:quantity|qty|litre|liter|ltr|kg|pack|delivery)\b/i.test(text);
    return {
      intent: 'CORRECT_TRANSACTION',
      language,
      parserSource: 'deterministic',
      personName: who && !/^(?:my|the|last|previous|pichla|pichli)$/i.test(who) ? who : undefined,
      quantity: isQty ? num : undefined,
      amount: isQty ? undefined : num,
      txTypeFilter: /\bdelivery\b/i.test(text) ? 'delivery' : /\bpayment\b/i.test(text) ? 'payment' : undefined,
    };
  }

  if (
    /(?:galat\s+(?:amount|entry|rate|quantity|transaction|paisa|rupaye|thi|tha|hai|hatu)|(?:entry|amount|delivery|payment)\s+galat\s+(?:thi|tha|hai)|wrong\s+(?:amount|entry|quantity)|mistake\s+(?:in|with)\s+(?:amount|entry)|galti\s+se).*(?:correct|fix|change|sudhar|update|theek)/i.test(
      text
    ) ||
    /^(?:correct|fix|sudharo|theek\s+karo)\s+(?:it|that|this|the\s+amount|the\s+entry|last\s+entry|last\s+amount|pichli\s+entry)$/i.test(
      text
    )
  ) {
    const dateFilter = /\b(?:kal|yesterday|gaikal)\b/i.test(text)
      ? 'yesterday'
      : /\b(?:parso|parson)\b/i.test(text)
        ? 'parso'
        : /\b(?:aaj|today|aaje)\b/i.test(text)
          ? 'today'
          : undefined;
    return {
      intent: 'CORRECT_TRANSACTION',
      language,
      parserSource: 'deterministic',
      dateFilter,
    };
  }

  // 0. Deactivate / Delete / Remove customer or employee
  const deactCust =
    text.match(/(?:deactivate|remove|bandh\s+karo|disable|delete|hatao|hata\s+do|nikalo)\s+customer\s+(.+)$/i) ||
    text.match(/(.+?)\s+(?:ko|ne)\s+customer(?:\s+list)?\s+(?:se|mathi)\s+(?:delete|remove|deactivate|hatao|hata\s+do|nikalo|bandh)\s*(?:karo|kar\s+do|kari\s+do)?$/i) ||
    text.match(/(.+?)\s+customer\s+(?:delete|remove|deactivate|bandh)\s*(?:karo|kar\s+do|kari\s+do)?$/i);
  if (deactCust) {
    return {
      intent: 'DEACTIVATE_CUSTOMER',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(deactCust[1]),
    };
  }

  const deactEmp =
    text.match(/(?:deactivate|remove|disable|delete|hatao|hata\s+do|nikalo)\s+(?:employee|staff|worker|karmachari)\s+(.+)$/i) ||
    text.match(/(.+?)\s+(?:ko|ne)\s+(?:staff|employee|worker|karmachari)(?:\s+list)?\s+(?:se|mathi)\s+(?:delete|remove|deactivate|hatao|hata\s+do|nikalo|bandh)\s*(?:karo|kar\s+do|kari\s+do)?$/i) ||
    text.match(/(.+?)\s+(?:staff|employee)\s+(?:delete|remove|deactivate)\s*(?:karo|kar\s+do|kari\s+do)?$/i);
  if (deactEmp) {
    return {
      intent: 'DEACTIVATE_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(deactEmp[1]),
    };
  }

  // 0a. Employee joining date ("Ramesh joined on 30 November.", "Ramesh ni joining 30 November hati.")
  const joinMatch =
    text.match(/^(.+?)\s+joined\s+(?:on\s+)?(.+)$/i) ||
    text.match(/^(.+?)\s+(?:ni|no|ki|ka|['’]s)\s+joining(?:\s+date)?\s+(?:is\s+|was\s+|hai\s+|thi\s+|hati\s+|che\s+|chhe\s+)?(.+?)(?:\s+(?:hai|thi|hati|che|chhe|ko|par|on))?$/i) ||
    text.match(/(?:set|update)\s+(.+?)(?:['’]s)?\s+joining\s+date\s+(?:to|as|=)?\s*(.+)$/i);
  if (joinMatch) {
    const parsedDate = parseNaturalDate(joinMatch[2]);
    const personName = cleanPersonName(joinMatch[1]);
    if (parsedDate && personName) {
      return {
        intent: 'UPDATE_EMPLOYEE_JOINING_DATE',
        language,
        parserSource: 'deterministic',
        personName,
        joiningDate: parsedDate,
      };
    }
  }

  // 0b. Guided Customer Registration vs Quick Customer Khata
  if (/(?:naya|nava|navo)\s+(?:customer|grahak)\s+khata\s+(?:banao|banavo|banaye)\s+(.+)$/i.test(text)) {
    const m = text.match(/(?:naya|nava|navo)\s+(?:customer|grahak)\s+khata\s+(?:banao|banavo|banaye)\s+(.+)$/i)!;
    return {
      intent: 'CREATE_CUSTOMER',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(m[1]),
    };
  }

  const guidedCustExplicitName = text.match(
    /(?:ek\s+)?(?:add|create|register|new|naya|navo|nava)\s+(?:new\s+)?(?:customer|grahak|client)(?:\s+(?:add|banao|banavo|jodo|karo|kar\s*do|kari\s*do|register|aaya\s+hai|aavyo\s+che))?[,\s]+(?:whose\s+|jiska\s+|jenu\s+)?(?:name|naam)(?:\s+(?:is|hai|che|chhe))?\s+(.+?)(?:\s+(?:che|chhe|hai))?$/i
  );
  if (guidedCustExplicitName) {
    const personName = cleanPersonName(guidedCustExplicitName[1]);
    return {
      intent: 'GUIDED_CREATE_CUSTOMER',
      language,
      parserSource: 'deterministic',
      personName: personName || undefined,
    };
  }

  const guidedCustMatch =
    text.match(
      /(.+?)\s+(?:ko|ne)\s+(?:naya\s+|navo\s+|nava\s+)?(?:customer|grahak|client)(?:\s+ma|\s+mein|\s+list\s+ma|\s+list\s+mein)?\s+(?:bana\s*do|banao|banavo|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|jodo|karo|kar\s*do|kari\s*do)$/i
    ) ||
    text.match(
      /(?:ek\s+)?(?:add|create|register|new|naya|navo|nava)\s+(?:new\s+)?(?:customer|grahak|client)(?:\s+(?:member|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|banao|banavo|jodo|karo|kar\s*do|kari\s*do|register))?(?:[,\s]+(.+))?$/i
    );
  if (
    guidedCustMatch &&
    !/\b(?:de\s*do|de\s*dena|litre|liter|payment|bill|statement|hisaab|balance|search|find|deactivate|remove|delete|edit|update)\b/i.test(
      text
    )
  ) {
    const extracted = guidedCustMatch[1] ? cleanPersonName(guidedCustMatch[1]) : '';
    return {
      intent: 'GUIDED_CREATE_CUSTOMER',
      language,
      parserSource: 'deterministic',
      personName: extracted || undefined,
    };
  }

  // 0c. Guided Employee / Staff Registration
  const quickEmpBanao = text.match(/^naya\s+employee\s+banao\s+(.+)$/i);
  if (quickEmpBanao) {
    return {
      intent: 'ADD_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(quickEmpBanao[1]),
    };
  }

  const guidedEmpExplicitName =
    text.match(
      /(?:ek\s+)?(?:add|create|register|hire|new|naya|navo)\s+(?:new\s+)?(?:staff|employee|worker|karmachari|aadmi|banda|person|ladka|manas)(?:\s+(?:member|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|banao|banavo|jodo|karo|kar\s*do|kari\s*do|register|join\s+hua(?:\s+hai)?|join\s+thayo(?:\s+che|\s+chhe)?))?[,\s]+(?:whose\s+|jiska\s+|jenu\s+)?(?:name|naam)(?:\s+(?:is|hai|che|chhe))?\s+(.+?)(?:\s+(?:che|chhe|hai))?$/i
    ) ||
    text.match(
      /(?:ek\s+)?(?:add|create|register|hire|new|naya|navo)\s+(?:new\s+)?(?:staff|employee|worker|karmachari|aadmi|banda|person|ladka|manas)(?:\s+(?:member|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|banao|banavo|jodo|karo|kar\s*do|kari\s*do|register|join\s+hua(?:\s+hai)?|join\s+thayo(?:\s+che|\s+chhe)?))?[,\s]+(.+?)\s+(?:name|naam)\s+(?:is|hai|che|chhe)?$/i
    );
  if (guidedEmpExplicitName) {
    const personName = cleanPersonName(guidedEmpExplicitName[1]);
    return {
      intent: 'GUIDED_CREATE_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      personName: personName || undefined,
    };
  }

  const guidedEmpMatch =
    text.match(
      /(.+?)\s+(?:ko|ne)\s+(?:naya\s+|navo\s+)?(?:staff|employee|worker|karmachari|aadmi|banda)(?:\s+(?:ma|mein|list\s+ma|list\s+mein))?\s+(?:bana\s*do|banao|banavo|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|kari\s*do|kar\s*do|karo|jodo|rakh\s*lo)$/i
    ) ||
    text.match(
      /(?:ek\s+)?(?:add|create|register|hire|new|naya|navo)\s+(?:new\s+)?(?:staff|employee|worker|karmachari|aadmi|banda|person|ladka|manas)(?:\s+(?:member|add\s+karo|add\s+kar\s*do|add\s+kari\s*do|add|banao|banavo|jodo|karo|kar\s*do|kari\s*do|register))?(?:[,\s]+(.+))?$/i
    );
  if (
    guidedEmpMatch &&
    !/\b(?:search|find|deactivate|remove|delete|edit|update|attendance|salary|leave|half)\b/i.test(text)
  ) {
    const extracted = guidedEmpMatch[1] ? cleanPersonName(guidedEmpMatch[1]) : '';
    return {
      intent: 'GUIDED_CREATE_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      personName: extracted || undefined,
    };
  }

  // 1. Add Alias
  const aliasMatch1 = text.match(/(.+?)\s+(?:ka|no|ni|for)\s+alias\s+(.+?)(?:\s+(?:add|save|link)\s*(?:karo|kar)?)?$/i);
  const aliasMatch2 = text.match(/(?:add|save|link)\s+alias\s+(.+?)\s+(?:to|for)\s+(.+)$/i);
  if (aliasMatch1) {
    return {
      intent: 'ADD_ALIAS',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(aliasMatch1[1]),
      alias: cleanEntity(aliasMatch1[2]),
    };
  }
  if (aliasMatch2) {
    return {
      intent: 'ADD_ALIAS',
      language,
      parserSource: 'deterministic',
      alias: cleanEntity(aliasMatch2[1]),
      personName: cleanPersonName(aliasMatch2[2]),
    };
  }

  // 2. Save / Add Contact Number
  const contactMatch1 = text.match(
    /(?:save|add|set|update)\s+(.+?)(?:['’]s)?\s+(?:mobile|phone|number|contact)(?:\s+(?:number|to|as))?\s+(\+?\d[\d\s-]{7,15}\d)$/i
  );
  const contactMatch2 = text.match(
    /(?:save|add)\s+(?:mobile|phone|number)\s+(\+?\d[\d\s-]{7,15}\d)\s+(?:for|to|of)\s+(.+)$/i
  );
  const contactMatch3 = text.match(
    /(.+?)\s+(?:ka|ki|no)\s+(?:mobile|phone|number)\s+(\+?\d[\d\s-]{7,15}\d)\s*(?:save|add|likho|karo|kar\s*do)?$/i
  );
  if (contactMatch1) {
    return {
      intent: 'ADD_CONTACT',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(contactMatch1[1]),
      phone: contactMatch1[2].trim(),
    };
  }
  if (contactMatch2) {
    return {
      intent: 'ADD_CONTACT',
      language,
      parserSource: 'deterministic',
      phone: contactMatch2[1].trim(),
      personName: cleanPersonName(contactMatch2[2]),
    };
  }
  if (contactMatch3) {
    return {
      intent: 'ADD_CONTACT',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(contactMatch3[1]),
      phone: contactMatch3[2].trim(),
    };
  }

  // 4. Configure Staff Salary
  const setSal1 = text.match(
    /(?:set|update|change|make)\s+(.+?)(?:['’]s)?\s+(?:(monthly|daily|hourly)\s+)?(?:salary|pay|wage|pagar)\s+(?:to|as|=)?\s*(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*(monthly|daily|hourly))?$/i
  );
  const setSal2 = text.match(
    /(.+?)\s+(?:ki|ka|no)\s+(?:(monthly|daily|hourly)\s+)?(?:salary|pagar|tankha)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*(monthly|daily|hourly))?\s*(?:kar\s*do|karo|set\s*karo|rakh\s*do)?$/i
  );
  if (setSal1) {
    const salType = (setSal1[2] || setSal1[4])?.toLowerCase() as SalaryType | undefined;
    return {
      intent: 'CONFIGURE_SALARY',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(setSal1[1]),
      amount: Number(setSal1[3].replace(/,/g, '')),
      salaryType: salType,
    };
  }
  if (setSal2) {
    const salType = (setSal2[2] || setSal2[4])?.toLowerCase() as SalaryType | undefined;
    return {
      intent: 'CONFIGURE_SALARY',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(setSal2[1]),
      amount: Number(setSal2[3].replace(/,/g, '')),
      salaryType: salType,
    };
  }

  // 5. View Salary History / Payroll Breakdown (including natural questions like "Dinesh ko is month kitni salary deni hai?")
  const salHistMatch =
    text.match(
      /(.+?)\s+(?:ko|ne)\s+(?:(?:is|this|aa)\s+(?:month|mahine|mahina)\s+)?(?:kitni|ketlo|ketli|how\s+much)\s+(?:salary|pagar|tankha|payment)\s+(?:deni|dene|aapvano|aapvani|baki|due|payable)\s*(?:hai|che|chhe)?$/i
    ) ||
    text.match(
      /(?:how\s+much|calculate|what\s+is)\s+(?:salary|pagar)\s+(?:is\s+due\s+|to\s+pay\s+|payable\s+)?(?:to|for|of)\s+(.+?)(?:\s+(?:this|for)\s+month)?$/i
    ) ||
    text.match(
      /(?:show|view|check|get|calculate)\s+(.+?)(?:['’]s)?\s+(?:salary\s+history|payroll|salary\s+breakdown|salary|pagar)(?:\s+(?:history|details|summary))?$/i
    ) ||
    text.match(
      /(.+?)\s+(?:ki|ka|no)\s+(?:salary\s+history|salary\s+hisaab|pagar\s+hisab|salary|pagar)\s*(?:batao|batavo|dikhao|show|calculate)$/i
    );
  if (salHistMatch) {
    return {
      intent: 'VIEW_SALARY_HISTORY',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(salHistMatch[1]),
    };
  }

  // 6. Search / View Employee Attendance
  const searchAttMatch =
    text.match(
      /(?:search|show|view|check|get|find)\s+(?:attendance\s+(?:of|for)\s+)?(.+?)(?:['’]s)?\s+(?:attendance|haziri)(?:\s+(?:history|log|record|records|today))?$/i
    ) ||
    text.match(/(?:search|show|check|get)\s+attendance\s+(?:for|of)\s+(.+)$/i) ||
    text.match(/(.+?)\s+(?:ki|ni|ka)\s+(?:attendance|haziri)\s*(?:dikhao|batao|batavo|search|check|show)?$/i);
  if (searchAttMatch && !/\b(?:mark|half|present|leave|holiday|absent|laga)\b/i.test(text)) {
    return {
      intent: 'SEARCH_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(searchAttMatch[1]),
    };
  }

  // 7. Search Customer / Staff / Records
  const searchCustMatch = text.match(/(?:search|find|lookup|show)\s+customer\s+(.+)$/i);
  if (searchCustMatch && !/\b(?:balance|history|ledger|hisaab)\b/i.test(text)) {
    return {
      intent: 'SEARCH_CUSTOMER',
      language,
      parserSource: 'deterministic',
      searchQuery: cleanPersonName(searchCustMatch[1]),
    };
  }
  const searchEmpMatch = text.match(/(?:search|find|lookup|show)\s+(?:staff|employee|worker)\s+(.+)$/i);
  if (searchEmpMatch) {
    return {
      intent: 'SEARCH_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      searchQuery: cleanPersonName(searchEmpMatch[1]),
    };
  }
  const searchRecordsMatch = text.match(/(?:search|find|lookup)\s+(?:records?|entries|for)?\s*(.+)$/i);
  if (searchRecordsMatch && !/\b(?:bill|statement|attendance|salary|balance|history|hisaab)\b/i.test(text)) {
    return {
      intent: 'SEARCH_RECORDS',
      language,
      parserSource: 'deterministic',
      searchQuery: cleanEntity(searchRecordsMatch[1]),
    };
  }

  // 8. Holiday for all staff
  if (/(?:all\s+staff|sabhi\s+staff|badha\s+staff|aaj\s+sabki\s+chutti|today\s+is\s+holiday)/i.test(text)) {
    return {
      intent: 'MARK_HOLIDAY_ALL',
      language,
      parserSource: 'deterministic',
    };
  }

  // 9. Employee attendance
  const weeklyOffMatch =
    text.match(/mark\s+(.+?)\s+(?:on\s+)?weekly[\s-]?off(?:\s+(?:today|aaj))?$/i) ||
    text.match(/(.+?)(?:\s+(?:ki|ni|ka|aaj|today))*\s+weekly[\s-]?off(?:\s+(?:mark|kar\s*do|karo|laga\s*do|hain|hai))?$/i);
  if (weeklyOffMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(weeklyOffMatch[1]),
      attendanceStatus: 'weekly_off',
    };
  }

  const paidLeaveMatch =
    text.match(/mark\s+(.+?)\s+(?:on\s+)?paid[\s-]?leave(?:\s+(?:today|aaj))?$/i) ||
    text.match(/(.+?)(?:\s+(?:ki|ni|ka|aaj|today))*\s+paid[\s-]?leave(?:\s+(?:mark|kar\s*do|karo|laga\s*do|par|hain|hai))?$/i);
  if (paidLeaveMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(paidLeaveMatch[1]),
      attendanceStatus: 'paid_leave',
    };
  }

  const unpaidLeaveMatch =
    text.match(/mark\s+(.+?)\s+(?:on\s+)?unpaid[\s-]?leave(?:\s+(?:today|aaj))?$/i) ||
    text.match(/(.+?)(?:\s+(?:ki|ni|ka|aaj|today))*\s+unpaid[\s-]?leave(?:\s+(?:mark|kar\s*do|karo|laga\s*do|par|hain|hai))?$/i);
  if (unpaidLeaveMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(unpaidLeaveMatch[1]),
      attendanceStatus: 'unpaid_leave',
    };
  }

  const halfDayMatch =
    text.match(/mark\s+(.+?)\s+(?:as\s+)?half[\s-]?day(?:\s+(?:today|aaj))?$/i) ||
    text.match(
      /(.+?)(?:\s+(?:ki|ni|ka|is|on))?(?:\s+aaj|\s+today)?\s+half[\s-]?day(?:\s+(?:today|aaj|mark\s+kar\s*do|mark\s+karo|mark\s+kar|mark|laga\s*do|lagao|lagaavi\s*do|kar\s*do|kari\s*do|karo|chhe|che|hai|hain))*$/i
    );
  if (halfDayMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(halfDayMatch[1]),
      attendanceStatus: 'half_day',
    };
  }

  const leaveMatch =
    text.match(
      /(.+?)(?:\s+(?:aaj|today|ki|ni))*\s+(?:chutti|chhutti|leave|raja|absent)(?:\s+(?:par|pe|hain|hai|chhe|che|today|aaj|mark\s+kar\s*do|mark\s+karo|mark|laga\s*do|lagao|kar\s*do|karo))*$/i
    ) || text.match(/mark\s+(.+?)\s+(?:on\s+)?(?:leave|absent)(?:\s+(?:today|aaj))?$/i);
  if (leaveMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(leaveMatch[1]),
      attendanceStatus: 'leave',
    };
  }

  const holidayEmpMatch = text.match(/(.+?)\s+(?:holiday|raja)\s+(?:mark|kar\s*do|laga\s*do)/i);
  if (holidayEmpMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(holidayEmpMatch[1]),
      attendanceStatus: 'holiday',
    };
  }

  const presentMatch =
    text.match(/mark\s+(.+?)\s+(?:as\s+)?(?:present|full[\s-]?day)(?:\s+(?:today|aaj))?$/i) ||
    text.match(
      /(.+?)(?:\s+(?:aaj|today|ki|ni))*\s+(?:present|full[\s-]?day|hazir)(?:\s+(?:today|aaj|hain|hai|chhe|che|mark\s+kar\s*do|mark\s+karo|mark|laga\s*do|lagao|kar\s*do|karo))*$/i
    );
  if (presentMatch) {
    return {
      intent: 'MARK_ATTENDANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(presentMatch[1]),
      attendanceStatus: 'full_day',
    };
  }

  // 10. Employee Advance / Deduction / Salary Payout
  const advMatch1 = text.match(
    /(.+?)\s+(?:ko|ne)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹)?\s*advance\s*(?:diya|diye|aapya|aapo|de\s*do|given)?/i
  );
  const advMatch2 = text.match(/(?:give|add|record)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s+advance\s+(?:to|for)\s+(.+)$/i);
  if (advMatch1) {
    return {
      intent: 'EMPLOYEE_ADVANCE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(advMatch1[1]),
      amount: Number(advMatch1[2].replace(/,/g, '')),
    };
  }
  if (advMatch2) {
    return {
      intent: 'EMPLOYEE_ADVANCE',
      language,
      parserSource: 'deterministic',
      amount: Number(advMatch2[1].replace(/,/g, '')),
      personName: cleanPersonName(advMatch2[2]),
    };
  }

  const dedMatch1 = text.match(/(?:deduct|kat|kato)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s+(?:from|for)\s+(.+)$/i);
  const dedMatch2 = text.match(
    /(.+?)\s+(?:se|ko|ma)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya)?\s*(?:deduct|deduction|kaat|kato)/i
  );
  if (dedMatch1) {
    return {
      intent: 'EMPLOYEE_DEDUCTION',
      language,
      parserSource: 'deterministic',
      amount: Number(dedMatch1[1].replace(/,/g, '')),
      personName: cleanPersonName(dedMatch1[2]),
    };
  }
  if (dedMatch2) {
    return {
      intent: 'EMPLOYEE_DEDUCTION',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(dedMatch2[1]),
      amount: Number(dedMatch2[2].replace(/,/g, '')),
    };
  }

  const salMatch =
    text.match(/pay\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s+salary\s+(?:to\s+)?(.+)$/i) ||
    text.match(/pay\s+salary\s+(?:of\s+)?(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s+(?:to\s+)?(.+)$/i) ||
    text.match(/(.+?)\s+(?:ko|ne)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:salary|pagar)\s*(?:diya|aapya|pay|de\s*do)/i);
  if (salMatch) {
    const isFirstNum = /^[\d,]/.test(salMatch[1]);
    return {
      intent: 'PAY_SALARY',
      language,
      parserSource: 'deterministic',
      amount: Number((isFirstNum ? salMatch[1] : salMatch[2]).replace(/,/g, '')),
      personName: cleanPersonName(isFirstNum ? salMatch[2] : salMatch[1]),
    };
  }

  // 11. Generate Business Report
  if (
    /(?:generate|show|get|create)\s+(?:today(?:'s)?|daily|monthly|business|expense)?\s*(?:report|summary)\b/i.test(text) ||
    /(?:business|aaj\s+ki|mahine\s+ki)\s+(?:report|summary)\s*(?:batao|dikhao|nikalo)?$/i.test(text)
  ) {
    const isToday = /\b(?:today|daily|aaj)\b/i.test(text);
    return {
      intent: 'GENERATE_REPORT',
      language,
      parserSource: 'deterministic',
      reportPeriod: isToday ? 'today' : 'month',
    };
  }

  // 12. Generate Formal Customer Statement / Bill
  const stmtMatch =
    text.match(
      /(?:generate|create|make|prepare|send|show|get)\s+(?:a\s+)?(?:customer\s+)?(?:statement|invoice)\s+(?:for|of)\s+(.+)$/i
    ) || text.match(/(.+?)\s+(?:ka|no|ni)\s+(?:statement|invoice)\s*(?:banao|nikalo|dikhao|batao)?$/i);
  if (stmtMatch) {
    const now = new Date();
    return {
      intent: 'GENERATE_STATEMENT',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(stmtMatch[1]),
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    };
  }

  // 13. Customer Complete History ("Ramesh ka pura hisaab dikhao.", "Show Ramesh's complete history")
  const fullHistMatch =
    text.match(
      /(.+?)\s+(?:ka|ki|ke|nu|no|ni|['’]s)\s+(?:pura|poora|complete|full|all|total|sab|badhu|saghlu)\s+(?:hisaab|hisab|khata|ledger|history|record|records|transactions)\s*(?:batao|batavo|dikhao|show|check|do|de\s*do)?$/i
    ) ||
    text.match(
      /(?:show|view|get|check|give)\s+(?:me\s+)?(.+?)(?:['’]s)?\s+(?:complete|full|entire|all|total)\s+(?:history|ledger|hisaab|hisab|transactions|records|account)$/i
    ) ||
    text.match(
      /(?:show|view|get|check)\s+(?:complete|full|entire)\s+(?:history|ledger|hisaab|hisab|account)\s+(?:of|for)\s+(.+)$/i
    );
  if (fullHistMatch) {
    return {
      intent: 'GET_CUSTOMER_HISTORY',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(fullHistMatch[1]),
    };
  }

  // 13a. Customer Balance (contextual OR named)
  if (
    /^(?:pela|pehla|pehle|first|that|woh|wo|aa)\s+(?:customer|grahak)\s+(?:nu|no|ni|ka|ki|ke|['’]s)?\s*(?:balance|baki|hisaab|hisab)(?:\s+(?:ketlu|ketla|kitna|kitni))?(?:\s+(?:che|chhe|hai))?(?:\s+(?:batavo|batao|dikhao|show|check))?$/i.test(
      text
    ) ||
    /^(?:show|check|get|tell|what\s+is)\s+(?:me\s+)?(?:the\s+)?(?:that|first|previous|last|his|her)\s+(?:customer(?:['’]s)?\s+)?balance$/i.test(
      text
    ) ||
    /^(?:unka|unke|uska|uske|emnu|emno|ene)\s+(?:total\s+)?(?:balance|baki|hisab|hisaab)(?:\s+(?:ketlu|ketla|kitna|kitni))?(?:\s+(?:che|chhe|hai|hua))?(?:\s+(?:batavo|batao|dikhao))?$/i.test(
      text
    ) ||
    /^(?:ene|emne|usko|unhe)\s+(?:ketlu|ketla|kitna|kitni)\s+(?:baki|baaki|baki\s+che|dena\s+hai)\s*(?:che|chhe|hai)?$/i.test(
      text
    )
  ) {
    return {
      intent: 'GET_CUSTOMER_BALANCE',
      language,
      parserSource: 'deterministic',
      isContextualTarget: true,
    };
  }

  const balanceNamedMatch =
    text.match(
      /(.+?)\s+(?:nu|no|ni|ka|ki|ke)\s+(?:total\s+)?(?:balance|baki|outstanding)(?:\s+(?:ketlu|ketla|kitna|kitni))?(?:\s+(?:che|chhe|hai))?(?:\s+(?:batavo|batao|dikhao|show|check))?$/i
    ) ||
    text.match(
      /(?:what\s+is|show|check|get|tell)\s+(?:the\s+)?(?:balance|outstanding)(?:\s+(?:of|for))?\s+(.+)$/i
    ) ||
    text.match(/(?:show|check|get)\s+(.+?)(?:['’]s)?\s+(?:balance|outstanding)$/i);
  if (
    balanceNamedMatch &&
    !/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|month)\b/i.test(
      text
    )
  ) {
    const candidateName = cleanPersonName(balanceNamedMatch[1]);
    const isCtx = /^(?:pela|pehla|pehle|first|that|woh|wo)\s*(?:customer|grahak)?$/i.test(candidateName);
    return {
      intent: 'GET_CUSTOMER_BALANCE',
      language,
      parserSource: 'deterministic',
      personName: isCtx ? undefined : candidateName,
      isContextualTarget: isCtx,
    };
  }

  // 13b. Monthly Bill / Hisaab
  const hisaabMatch =
    text.match(
      /(.+?)\s+(?:ka|no|ni|nu)\s+(?:([a-z]+)\s+(?:ka|no|month\s+ka)\s+)?(?:hisaab|hisab|bill|balance|khata)\s*(?:batao|batavo|dikhao|show|calculate|banao|ketlu|che|chhe|hai)*$/i
    ) ||
    text.match(/(?:show|get|calculate|generate)\s+(?:([a-z]+)\s+)?(?:bill|balance|ledger|hisaab)\s+(?:for|of)\s+(.+)$/i);
  if (hisaabMatch) {
    const isShowFirst = /^(?:show|get|calculate|generate)/i.test(text);
    const nameRaw = isShowFirst ? hisaabMatch[2] : hisaabMatch[1];
    const monthToken = (isShowFirst ? hisaabMatch[1] : hisaabMatch[2])?.toLowerCase();
    const now = new Date();
    const month = monthToken && MONTH_MAP[monthToken] ? MONTH_MAP[monthToken] : now.getMonth() + 1;
    return {
      intent: 'GET_CUSTOMER_BILL',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(nameRaw),
      month,
      year: now.getFullYear(),
    };
  }

  // 14. Record Business Expense
  const expMatch1 = text.match(
    /(?:record|add|log)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rs|₹)?\s+(?:for\s+)?(.+?)\s+expense$/i
  );
  const expMatch2 = text.match(
    /(?:record|add|log)\s+expense\s+(?:of\s+)?(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:for|on)?\s*(.+)$/i
  );
  const expMatch3 = text.match(
    /(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹)?\s*(?:ka|ke|ki|na)?\s*(.+?)\s+(?:kharch|kharcha|expense)\s*(?:hua|ho\s*gaya|thayo|thaya|likho|add\s+karo|darj\s+karo|record|karo)?$/i
  );
  if (expMatch1 || expMatch2 || expMatch3) {
    const m = (expMatch1 || expMatch2 || expMatch3)!;
    const amt = Number(m[1].replace(/,/g, ''));
    const desc = cleanEntity(m[2]);
    return {
      intent: 'RECORD_EXPENSE',
      language,
      parserSource: 'deterministic',
      amount: amt,
      description: desc || 'Business Expense',
      category: /diesel|petrol|fuel|transport/i.test(desc)
        ? 'fuel'
        : /ice|cool|chiller|electricity|bijli/i.test(desc)
          ? 'utilities'
          : /rent|kiraya/i.test(desc)
            ? 'rent'
            : 'general',
    };
  }

  // 15. Add Product
  const addProdMatch = text.match(
    /(?:add|create|naya|new)\s+(?:product|item)\s+(.+?)\s+(?:at\s+|rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:per\s+|\/)?\s*(litre|liter|ltr|kg|pack|packet|piece|bottle)?(?:\s+add\s+karo)?$/i
  );
  if (addProdMatch) {
    return {
      intent: 'CREATE_PRODUCT',
      language,
      parserSource: 'deterministic',
      productName: cleanEntity(addProdMatch[1]),
      amount: Number(addProdMatch[2].replace(/,/g, '')),
      unit: addProdMatch[3]?.toLowerCase() || 'litre',
    };
  }

  // 16. Update Product Price
  const priceMatch =
    text.match(/(.+?)\s+(?:price|rate|bhav)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)(?:\s*(?:kar\s*do|karo|set))?$/i) ||
    text.match(/(?:set|update|change)\s+(.+?)\s+(?:price|rate)\s+(?:to\s+)?(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)$/i);
  if (priceMatch) {
    return {
      intent: 'UPDATE_PRODUCT_PRICE',
      language,
      parserSource: 'deterministic',
      productName: cleanEntity(priceMatch[1]),
      amount: Number(priceMatch[2].replace(/,/g, '')),
    };
  }

  // 17. Edit Customer / Edit Employee
  const editCustMatch = text.match(
    /(?:edit|update|change)\s+customer\s+(.+?)\s+(address|phone|mobile|notes?|name)\s+(?:to\s+|as\s+)?(.+)$/i
  );
  if (editCustMatch) {
    const field = editCustMatch[2].toLowerCase();
    return {
      intent: 'EDIT_CUSTOMER',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(editCustMatch[1]),
      address: field === 'address' ? editCustMatch[3].trim() : undefined,
      phone: field === 'phone' || field === 'mobile' ? editCustMatch[3].trim() : undefined,
      notes: field.startsWith('note') ? editCustMatch[3].trim() : undefined,
    };
  }

  const editEmpMatch = text.match(
    /(?:edit|update|change)\s+(?:staff|employee)\s+(.+?)\s+(role|phone|mobile)\s+(?:to\s+|as\s+)?(.+)$/i
  );
  if (editEmpMatch) {
    const field = editEmpMatch[2].toLowerCase();
    return {
      intent: 'EDIT_EMPLOYEE',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(editEmpMatch[1]),
      role: field === 'role' ? editEmpMatch[3].trim() : undefined,
      phone: field === 'phone' || field === 'mobile' ? editEmpMatch[3].trim() : undefined,
    };
  }

  // 18. Customer Payment (including contextual "Ene 500 rupiya aapi didha", "Usne 500 diye")
  const ctxPayMatch = text.match(
    /^(?:ene|emne|usne|unhone|woh|wo|he|she)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹|rupees?)?(?:\s*(?:aapi\s*didh[au]|aapi\s*gaya|aapiya|aapya|aapela|de\s*diye|de\s*diya|de\s*didha|diye|diya|jama|paid|received|chukavya))?$/i
  );
  if (
    ctxPayMatch &&
    /(?:rupaye|rupiya|rupees?|₹|rs\b|aapi\s*didh[au]|aapi\s*gaya|aapiya|aapya|de\s*diye|de\s*diya|jama|paid|gave|chukavya|diye|diya)/i.test(
      text
    )
  ) {
    return {
      intent: 'RECORD_PAYMENT',
      language,
      parserSource: 'deterministic',
      isContextualTarget: true,
      amount: Number(ctxPayMatch[1].replace(/,/g, '')),
    };
  }

  const payMatchEn = text.match(
    /(?:record|add|log|received|got|jama)\s+(?:a\s+)?(?:payment\s+(?:of\s+)?|rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹|rupees?)?(?:\s+payment)?\s+(?:from|by)\s+(.+)$/i
  );
  const payMatchEn2 = text.match(
    /(.+?)\s+paid\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹|rupees?)?$/i
  );
  const payMatch1 = text.match(
    /(.+?)\s+(?:ne|e|se|paid|gave)\s+(?:rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)\s*(?:rupaye|rupiya|rs|₹|rupees?)?(?:\s*(?:aapi\s*didh[au]|aapi\s*gaya|aapiya|aapya|aapela|de\s*diye|de\s*diya|de\s*didha|diye|diya|jama|paid|received|chukavya))?$/i
  );
  if (payMatchEn) {
    return {
      intent: 'RECORD_PAYMENT',
      language,
      parserSource: 'deterministic',
      amount: Number(payMatchEn[1].replace(/,/g, '')),
      personName: cleanPersonName(payMatchEn[2]),
    };
  }
  if (payMatchEn2) {
    return {
      intent: 'RECORD_PAYMENT',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(payMatchEn2[1]),
      amount: Number(payMatchEn2[2].replace(/,/g, '')),
    };
  }
  if (
    payMatch1 &&
    /(?:rupaye|rupiya|rupees?|₹|rs\b|aapi\s*didh[au]|aapi\s*gaya|aapiya|aapya|de\s*diye|de\s*diya|jama|paid|gave|chukavya)/i.test(
      text
    ) &&
    !/(?:litre|liter|litres|liters|ltr|\bl\b|kg|pack|packet|piece|bottle|amul|curd|dahi|butter|milk)/i.test(text)
  ) {
    return {
      intent: 'RECORD_PAYMENT',
      language,
      parserSource: 'deterministic',
      personName: cleanPersonName(payMatch1[1]),
      amount: Number(payMatch1[2].replace(/,/g, '')),
    };
  }

  // 19. Dairy / Grocery Delivery (supports digit/word numbers, optional date aaj/kal/parso, and contextual "Aur kal ek litre diya tha")
  let extractedTxDate: string | undefined;
  let deliveryBody = text;
  const dateLead = deliveryBody.match(/^(?:aur\s+)?(aaj|aaje|today|kal|yesterday|gaikal|parso|parson)\s+(.+)$/i);
  if (dateLead) {
    extractedTxDate = parseNaturalDate(dateLead[1]);
    deliveryBody = dateLead[2].trim();
  }

  const ctxDelRegex = new RegExp(
    `^(?:aur\\s+)?(${SPOKEN_NUM_TOKEN_RE})\\s*(litres?|liters?|ltr|l|kg|pack|packet|packets|packs|piece|pieces|bottle|bottles)(?:\\s+(?:of\\s+)?(.+?))?\\s*(?:de\\s*do|de\\s*dena|de\\s*diya|de\\s*diye|diya\\s*tha|diye\\s*the|diya|dena|aapo|aapjo|aapi\\s*do|aapi\\s*didh[au]|aapy[au]|dedo)$`,
    'i'
  );
  const ctxDelMatch = deliveryBody.match(ctxDelRegex);
  if (ctxDelMatch) {
    const qty = parseSpokenNumber(ctxDelMatch[1]);
    if (qty && qty > 0) {
      return {
        intent: 'RECORD_DELIVERY',
        language,
        parserSource: 'deterministic',
        isContextualTarget: true,
        quantity: qty,
        unit: ctxDelMatch[2]?.toLowerCase(),
        productName: ctxDelMatch[3] ? cleanEntity(ctxDelMatch[3]) : undefined,
        txDate: extractedTxDate,
      };
    }
  }

  const delRegex1 = new RegExp(
    `(.+?)\\s+(?:ko|ne)\\s+(${SPOKEN_NUM_TOKEN_RE})\\s*(litres?|liters?|ltr|l|kg|pack|packet|packets|packs|piece|pieces|bottle|bottles)?\\s+(.+?)(?:\\s+(?:de\\s*do|de\\s*dena|de\\s*diya|de\\s*diye|diya\\s*tha|diye\\s*the|diya|dena|aapo|aapjo|aapi\\s*do|aapi\\s*de|aapi\\s*didh[au]|aapy[au]|diddha|dedo|do|lakhjo|lakhi\\s*lo|add\\s+kar\\s*do|add\\s+kari\\s*do))?$`,
    'i'
  );
  const delRegex2 = new RegExp(
    `(?:give|deliver|add|record)\\s+(${SPOKEN_NUM_TOKEN_RE})\\s*(litres?|liters?|ltr|l|kg|pack|packet|packets|packs|piece|pieces|bottle|bottles)?\\s+(?:of\\s+)?(.+?)\\s+(?:to|for)\\s+(.+)$`,
    'i'
  );

  const delMatch2 = deliveryBody.match(delRegex2);
  if (delMatch2) {
    const qty = parseSpokenNumber(delMatch2[1]);
    const prod = cleanEntity(delMatch2[3]);
    if (qty && qty > 0 && prod && !/^(?:rupaye|rupiya|rupees?|rs|advance|salary)$/i.test(prod)) {
      return {
        intent: 'RECORD_DELIVERY',
        language,
        parserSource: 'deterministic',
        quantity: qty,
        unit: delMatch2[2]?.toLowerCase(),
        productName: prod,
        personName: cleanPersonName(delMatch2[4]),
        txDate: extractedTxDate,
      };
    }
  }

  const delMatch1 = deliveryBody.match(delRegex1);
  if (delMatch1) {
    const qty = parseSpokenNumber(delMatch1[2]);
    const prod = cleanEntity(delMatch1[4]);
    if (qty && qty > 0 && prod && !/^(?:rupaye|rupiya|rupees?|rs|advance|salary|pagar)$/i.test(prod)) {
      const rawWho = cleanPersonName(delMatch1[1]);
      const isPronoun = /^(?:ene|emne|usko|unko|unhe|him|her)$/i.test(rawWho);
      return {
        intent: 'RECORD_DELIVERY',
        language,
        parserSource: 'deterministic',
        personName: isPronoun ? undefined : rawWho,
        isContextualTarget: isPronoun,
        quantity: qty,
        unit: delMatch1[3]?.toLowerCase(),
        productName: prod,
        txDate: extractedTxDate,
      };
    }
  }

  return {
    intent: 'UNKNOWN',
    language,
    parserSource: 'deterministic',
  };
}

function rawInputLike(s: string): string {
  return s.slice(0, 60);
}

const VALID_INTENTS: CommandIntent[] = [
  'GUIDED_CREATE_CUSTOMER',
  'CREATE_CUSTOMER',
  'EDIT_CUSTOMER',
  'SEARCH_CUSTOMER',
  'ADD_ALIAS',
  'ADD_CONTACT',
  'RECORD_DELIVERY',
  'RECORD_PAYMENT',
  'GET_CUSTOMER_BALANCE',
  'GET_CUSTOMER_BILL',
  'GET_CUSTOMER_HISTORY',
  'GENERATE_STATEMENT',
  'UPDATE_PRODUCT_PRICE',
  'CREATE_PRODUCT',
  'MARK_ATTENDANCE',
  'MARK_HOLIDAY_ALL',
  'SEARCH_ATTENDANCE',
  'CONFIGURE_SALARY',
  'VIEW_SALARY_HISTORY',
  'EMPLOYEE_ADVANCE',
  'EMPLOYEE_DEDUCTION',
  'PAY_SALARY',
  'GUIDED_CREATE_EMPLOYEE',
  'ADD_EMPLOYEE',
  'EDIT_EMPLOYEE',
  'UPDATE_EMPLOYEE_JOINING_DATE',
  'SEARCH_EMPLOYEE',
  'RECORD_EXPENSE',
  'SEARCH_RECORDS',
  'GENERATE_REPORT',
  'DEACTIVATE_CUSTOMER',
  'DEACTIVATE_EMPLOYEE',
  'CORRECT_TRANSACTION',
  'CANCEL_ACTION',
  'UNDO_LAST_ACTION',
  'CHAT_RESPONSE',
  'UNKNOWN',
];

function isTrivialGuidedChip(rawInput: string): boolean {
  const s = rawInput.trim();
  return /^(?:\d{1,2}|skip|pass|none|done|save|finish|cancel|yes|no|haan|nahi|monthly|daily|hourly|today|aaj|yesterday|kal|\+?\d[\d\s-]{6,15})$/i.test(
    s
  );
}

export async function parseCommand(rawInput: string, aiContext?: AiParseContext): Promise<ParsedCommand> {
  const det = parseDeterministicCommand(rawInput);

  // Skip LLM round-trip only for trivial 1-word guided buttons/digits/cancellations
  if (isTrivialGuidedChip(rawInput)) {
    return det;
  }

  const aiStatus = await getVerifiedAiCapabilities();
  const ai = createGeminiClient();
  if (!aiStatus.available || !aiStatus.model || !ai) {
    return det;
  }

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const parso = new Date(today);
  parso.setDate(today.getDate() - 2);
  const isoToday = today.toISOString().slice(0, 10);
  const isoYesterday = yesterday.toISOString().slice(0, 10);
  const isoParso = parso.toISOString().slice(0, 10);

  const contextBlock = aiContext
    ? JSON.stringify({
        businessName: aiContext.businessName || 'VaaniOS',
        calendar: {
          today: isoToday,
          yesterday: isoYesterday,
          parso_day_before_yesterday: isoParso,
        },
        customers: (aiContext.customers ?? []).slice(0, 45),
        employees: (aiContext.employees ?? []).slice(0, 45),
        products: (aiContext.products ?? []).slice(0, 35),
        recentMessages: (aiContext.recentMessages ?? []).slice(-10),
        sessionContext: aiContext.sessionContext ?? {},
        deterministicHint: det,
      })
    : JSON.stringify({
        calendar: {
          today: isoToday,
          yesterday: isoYesterday,
          parso_day_before_yesterday: isoParso,
        },
        deterministicHint: det,
      });

  const candidateModels =
    aiStatus.textCandidateModels && aiStatus.textCandidateModels.length > 0
      ? aiStatus.textCandidateModels
      : [aiStatus.model];

  const systemInstruction = [
    'You are Vaani, the intelligent multilingual conversational brain for an Indian small business OS.',
    'Understand natural human speech across English, Hindi, Hinglish, Gujarati, Gujlish, Devanagari, and Gujarati script—including colloquial expressions, code-switching, incomplete follow-ups, pronouns ("usko", "uska", "ene", "emne", "pichla wala", "pela customer"), and corrections.',
    'NEVER trust deterministicHint blindly if it missed context, pronouns, dates, or misparsed conversational nuance.',
    'CRITICAL SAFETY RULES:',
    '1. NEVER guess or pick one person silently when multiple customers or employees in Business Context could match the spoken name (e.g., if user says "Dinesh" and both "Dinesh Patel" and "Dinesh Kumar" exist, set personName="Dinesh" and leave targetCustomerId/targetEmployeeId UNSET so backend asks the user to clarify).',
    '2. Only set targetCustomerId / targetEmployeeId when the name is 100% unambiguous OR when resolving an explicit pronoun ("usko", "ene", "emne", "that customer", "aur kal ek litre diya tha") to sessionContext.lastCustomerId / lastEmployeeId.',
    '3. For contextual follow-ups like "Aur kal ek litre diya tha", carry forward lastCustomerName/targetCustomerId and lastProductName if product is omitted, and set txDate to yesterday.',
    '4. For date corrections like "Nahi, kal nahi, parso", set intent="CORRECT_TRANSACTION" and txDate to parso_day_before_yesterday.',
    '5. For "Ene 500 rupiya aapi didha" after a customer conversation, treat as RECORD_PAYMENT with isContextualTarget=true (unless last conversation was explicitly staff advance).',
    '6. Return a short, natural, warm conversational confirmation/question phrase in naturalReply matching the user exact language and casual style (Hinglish if user spoke Hinglish, Gujlish if Gujlish, Hindi if Hindi, English if English). Do NOT invent financial totals or balances in naturalReply—backend computes and formats numbers safely.',
    '7. Use CHAT_RESPONSE ONLY when the user is greeting, asking how to use Vaani, or missing core info that requires a conversational follow-up question.',
  ].join(' ');

  const schemaConfig = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        intent: { type: Type.STRING, enum: VALID_INTENTS },
        language: { type: Type.STRING, enum: ['en', 'hi', 'gu'] },
        personName: { type: Type.STRING },
        targetCustomerId: { type: Type.STRING },
        targetEmployeeId: { type: Type.STRING },
        targetProductId: { type: Type.STRING },
        isContextualTarget: { type: Type.BOOLEAN },
        alias: { type: Type.STRING },
        phone: { type: Type.STRING },
        address: { type: Type.STRING },
        notes: { type: Type.STRING },
        productName: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        amount: { type: Type.NUMBER },
        month: { type: Type.INTEGER },
        txDate: { type: Type.STRING },
        joiningDate: { type: Type.STRING },
        dateFilter: { type: Type.STRING },
        txTypeFilter: { type: Type.STRING, enum: ['delivery', 'payment', 'attendance', 'advance', 'expense'] },
        attendanceStatus: {
          type: Type.STRING,
          enum: ['full_day', 'half_day', 'paid_leave', 'unpaid_leave', 'leave', 'holiday', 'weekly_off'],
        },
        salaryType: { type: Type.STRING, enum: ['monthly', 'daily', 'hourly'] },
        description: { type: Type.STRING },
        searchQuery: { type: Type.STRING },
        reportPeriod: { type: Type.STRING, enum: ['today', 'month'] },
        naturalReply: { type: Type.STRING },
      },
      required: ['intent', 'language'],
    },
  };

  for (let i = 0; i < candidateModels.length; i++) {
    const modelName = candidateModels[i];
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [
          `Business & Conversation Context:\n${contextBlock}`,
          `User Message:\n"${rawInput}"`,
        ].join('\n\n'),
        config: {
          ...schemaConfig,
          abortSignal: AbortSignal.timeout(12000),
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<ParsedCommand>;
      if (parsed.intent && VALID_INTENTS.includes(parsed.intent) && parsed.intent !== 'UNKNOWN') {
        promoteWorkingTextModel(modelName);
        const qty = typeof parsed.quantity === 'number' && Number.isFinite(parsed.quantity) && parsed.quantity > 0 ? parsed.quantity : undefined;
        const amt = typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount > 0 ? parsed.amount : undefined;
        const normalizedTxDate = parsed.txDate ? parseNaturalDate(parsed.txDate) || (/^\d{4}-\d{2}-\d{2}$/.test(parsed.txDate) ? parsed.txDate : undefined) : undefined;
        return {
          intent: parsed.intent,
          language: (['en', 'hi', 'gu'].includes(String(parsed.language)) ? parsed.language : det.language) as LanguageCode,
          replyScript: det.replyScript,
          parserSource: 'gemini',
          personName: parsed.personName ? cleanPersonName(parsed.personName) : undefined,
          targetCustomerId: parsed.targetCustomerId || undefined,
          targetEmployeeId: parsed.targetEmployeeId || undefined,
          targetProductId: parsed.targetProductId || undefined,
          isContextualTarget: Boolean(parsed.isContextualTarget),
          alias: parsed.alias || undefined,
          phone: parsed.phone || undefined,
          address: parsed.address || undefined,
          notes: parsed.notes || undefined,
          productName: parsed.productName || undefined,
          quantity: qty,
          unit: parsed.unit || undefined,
          amount: amt,
          month: typeof parsed.month === 'number' && parsed.month >= 1 && parsed.month <= 12 ? parsed.month : undefined,
          year: new Date().getFullYear(),
          txDate: normalizedTxDate,
          joiningDate: parsed.joiningDate ? parseNaturalDate(parsed.joiningDate) || parsed.joiningDate : undefined,
          dateFilter: parsed.dateFilter || undefined,
          txTypeFilter: parsed.txTypeFilter,
          attendanceStatus: parsed.attendanceStatus,
          salaryType: parsed.salaryType,
          description: parsed.description || undefined,
          searchQuery: parsed.searchQuery || undefined,
          reportPeriod: parsed.reportPeriod,
          naturalReply: parsed.naturalReply?.trim() || undefined,
        };
      }
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed; using deterministic fallback.';
      const quotaHit = /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);
      if (quotaHit) {
        markGeminiTransientFailure(msg, true);
        break;
      }
      // Try next verified free-tier model if current model is transiently overloaded (503) or unavailable
      if (i === candidateModels.length - 1) {
        markGeminiTransientFailure(msg, false);
      }
    }
  }

  return det;
}
