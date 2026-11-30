export interface BusinessInfo {
  id: string;
  name: string;
  business_type: string;
  currency: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  isDemo: boolean;
}

export interface AliasItem {
  id: string;
  alias: string;
  is_approved: boolean;
}

export type ContactEntityType = 'customer' | 'employee';
export type ContactType = 'primary' | 'billing' | 'family' | 'alternate' | 'emergency';
export type ContactVerificationStatus = 'unverified' | 'pending' | 'verified';

export interface PersonContact {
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
  verification_status: ContactVerificationStatus;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerItem {
  id: string;
  business_id: string;
  permanent_code: string;
  full_name: string;
  preferred_name: string;
  phone: string;
  masked_phone?: string;
  address: string;
  notes?: string;
  is_active: boolean;
  balance: number;
  aliases: AliasItem[];
}

export type SalaryType = 'monthly' | 'daily' | 'hourly';

export interface EmployeeItem {
  id: string;
  business_id: string;
  permanent_code: string;
  full_name: string;
  preferred_name: string;
  role: string;
  phone: string;
  masked_phone?: string;
  monthly_salary: number;
  salary_type?: SalaryType;
  salary_rate?: number;
  joining_date?: string;
  weekly_off_day?: string;
  paid_leave_allowance?: number;
  half_day_factor?: number;
  working_days_per_month?: number;
  is_active: boolean;
  todayStatus: string;
  aliases: AliasItem[];
}

export interface ProductItem {
  id: string;
  business_id: string;
  name: string;
  unit: string;
  price: number;
  is_active: boolean;
}

export interface DashboardData {
  counts: {
    activeCustomers: number;
    totalCustomers: number;
    activeEmployees: number;
    totalEmployees: number;
  };
  today: {
    date: string;
    deliveriesAmount: number;
    paymentsAmount: number;
    expensesAmount?: number;
    transactionCount: number;
  };
  totalOutstanding: number;
  customerBalances: Array<{
    id: string;
    permanent_code: string;
    full_name: string;
    preferred_name: string;
    is_active: boolean;
    balance: number;
  }>;
  recentTransactions: Array<{
    id: string;
    tx_type: string;
    product_name_snapshot: string;
    unit_snapshot: string;
    quantity: number;
    unit_price_snapshot: number;
    amount: number;
    tx_date: string;
    customer_id: string;
    customer_name: string;
    permanent_code: string;
  }>;
  todayAttendance: Array<{
    id: string;
    attendance_date: string;
    status: string;
    employee_name: string;
    permanent_code: string;
  }>;
}

export interface CommandCandidate {
  id: string;
  permanent_code: string;
  full_name: string;
  preferred_name: string;
  phone: string;
  masked_phone?: string;
  entityType: 'customer' | 'employee';
}

export interface AiStatus {
  available: boolean;
  mode: 'gemini' | 'deterministic';
  model: string | null;
  sttModel?: string | null;
  ttsModel?: string | null;
  quotaExceeded?: boolean;
  verifiedAt?: string;
  reason?: string;
}

export interface VoiceTranscribeResponse {
  ok: boolean;
  transcript?: string;
  detectedLanguage?: 'en' | 'hi' | 'gu';
  confidence?: 'high' | 'medium' | 'low';
  model?: string;
  quotaExceeded?: boolean;
  reason?: string;
  audioStored?: boolean;
}

export interface VoiceTtsResponse {
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  model?: string;
  voiceName?: string;
  fallbackToDevice?: boolean;
  quotaExceeded?: boolean;
  reason?: string;
}

export interface CustomerHistoryPayload {
  customerId: string;
  customerCode: string;
  customerName: string;
  deliveriesTotal: number;
  paymentsTotal: number;
  outstanding: number;
  transactionCount: number;
  auditActionCount: number;
  recentTransactions: Array<{
    id: string;
    tx_type: string;
    product_name_snapshot: string;
    unit_snapshot: string;
    quantity: number;
    amount: number;
    tx_date: string;
  }>;
}

export interface CommandResponse {
  status: 'executed' | 'needs_clarification' | 'needs_confirmation' | 'error';
  language: 'en' | 'hi' | 'gu';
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
  candidates?: CommandCandidate[];
  pendingAction?: {
    rawCommand: string;
    resolvedEntityId?: string;
    confirmReason?: string;
  };
  data?: Record<string, unknown>;
}

export interface AuditLogEntry {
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

export interface CorrectionEntry {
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

export interface BillLineItem {
  id: string;
  tx_type: string;
  product_name_snapshot: string;
  unit_snapshot: string;
  quantity: number;
  unit_price_snapshot: number;
  amount: number;
  tx_date: string;
  notes?: string;
}

export interface GeneratedBill {
  id: string;
  bill_number: string;
  business_name: string;
  customer_id: string;
  customer_name: string;
  customer_code: string;
  period_type: 'monthly' | 'custom';
  period_start: string;
  period_end: string;
  billing_year: number | null;
  billing_month: number | null;
  previous_balance: number;
  deliveries_total: number;
  payments_received: number;
  current_outstanding: number;
  items: BillLineItem[];
  generated_at: string;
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

export interface BusinessExpenseItem {
  id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  notes: string;
  created_at: string;
}

export interface BusinessReport {
  period: 'today' | 'month';
  startDate: string;
  endDate: string;
  deliveriesTotal: number;
  paymentsTotal: number;
  expensesTotal: number;
  salaryPaidTotal: number;
  advancesTotal: number;
  netCashflow: number;
  totalOutstanding: number;
  transactionCount: number;
  expenseCount: number;
}

export interface ChatMessageItem {
  id: string;
  session_id: string;
  business_id: string;
  user_id: string;
  sender: 'user' | 'vaani';
  text: string;
  language: 'en' | 'hi' | 'gu';
  reply_script: 'latin' | 'devanagari';
  intent: string;
  status: string;
  audit_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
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

export interface PersonHistoryDetail {
  entityType: 'customer' | 'employee';
  person: PersonHistorySummary;
  summary: Record<string, unknown>;
  timeline: Array<AuditLogEntry & { corrections: CorrectionEntry[] }>;
}


