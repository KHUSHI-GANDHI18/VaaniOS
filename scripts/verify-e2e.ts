import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { closeDatabase } from '../src/db/client.ts';
import { normalizeTextForSpeech, selectBestVoice } from '../src/lib/tts.ts';
import { createApiApp } from '../src/server/app.ts';

async function main() {
  const testDataDir = path.resolve(process.cwd(), 'data', 'pglite');
  fs.rmSync(testDataDir, { recursive: true, force: true });

  const app = await createApiApp();
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 3999;
  const base = `http://127.0.0.1:${port}`;

  async function req(p: string, opts: RequestInit = {}, token?: string) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${p}`, { ...opts, headers });
    const json = await res.json();
    return { status: res.status, json };
  }

  // 1. Health check
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);

  // 2. Demo login
  const demo = await req('/api/auth/demo', { method: 'POST' });
  assert.equal(demo.status, 200);
  const token = demo.json.token as string;
  assert.ok(token);

  // 3. Create customer via Hindi voice command + verify empty ledger
  const c1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Naya customer khata banao Sureshbhai Patel.' }) },
    token
  );
  assert.equal(c1.json.status, 'executed');
  assert.equal(c1.json.language, 'hi');
  const sureshId = c1.json.data.customer.id as string;
  assert.ok(c1.json.data.customer.permanent_code.startsWith('CUST-'));

  const sureshLedger = await req(`/api/customers/${sureshId}/ledger`, {}, token);
  assert.equal(sureshLedger.json.transactions.length, 0);

  // 4. Dairy delivery via alias ("Rameshbhai")
  const del = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ko 2 litre Amul Gold de do.' }) },
    token
  );
  assert.equal(del.json.status, 'executed');
  assert.equal(del.json.data.transaction.amount, 132);
  assert.equal(del.json.data.transaction.unitPriceSnapshot, 66);

  // 5. Ambiguous name ("Kiran") -> must ask clarification, never randomly select
  const ambig = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Kiran ko 1 litre Amul Gold de do.' }) },
    token
  );
  assert.equal(ambig.json.status, 'needs_clarification');
  assert.equal(ambig.json.candidates.length, 2);

  // Resolve clarification explicitly
  const resolved = await req(
    '/api/commands',
    {
      method: 'POST',
      body: JSON.stringify({
        rawText: 'Kiran ko 1 litre Amul Gold de do.',
        resolvedPersonId: ambig.json.candidates[0].id,
      }),
    },
    token
  );
  assert.equal(resolved.json.status, 'executed');

  // 6. Payment via voice
  const pay = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ne 500 rupaye de diye.' }) },
    token
  );
  assert.equal(pay.json.status, 'executed');

  // 7. Monthly bill via voice
  const bill = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ka November ka hisaab batao.' }) },
    token
  );
  assert.equal(bill.json.status, 'executed');
  assert.ok(bill.json.data.bill.deliveriesTotal > 0);

  // 8. Historical price preservation
  const prods = await req('/api/products', {}, token);
  const gold = prods.json.products.find((p: { name: string }) => p.name === 'Amul Gold');
  await req(`/api/products/${gold.id}`, { method: 'PATCH', body: JSON.stringify({ price: 72 }) }, token);
  const delAfter = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ko 1 litre Amul Gold de do.' }) },
    token
  );
  assert.equal(delAfter.json.data.transaction.unitPriceSnapshot, 72);
  const rameshLedger = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  const goldTxs = rameshLedger.json.transactions.filter(
    (t: { product_name_snapshot: string }) => t.product_name_snapshot === 'Amul Gold'
  );
  assert.ok(goldTxs.some((t: { unit_price_snapshot: number }) => t.unit_price_snapshot === 66));
  assert.ok(goldTxs.some((t: { unit_price_snapshot: number }) => t.unit_price_snapshot === 72));

  // 9. Employee attendance, advance & destructive confirmation check
  const att1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ramu kaka aaj chutti par hain.' }) },
    token
  );
  assert.equal(att1.json.status, 'executed');
  assert.equal(att1.json.data.attendance.status, 'leave');

  const att2 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Dinesh ki half day mark kar do.' }) },
    token
  );
  assert.equal(att2.json.status, 'executed');
  assert.equal(att2.json.data.attendance.status, 'half_day');

  const adv = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Dinesh ko 2000 advance diya.' }) },
    token
  );
  assert.equal(adv.json.status, 'executed');
  assert.equal(adv.json.data.entry.amount, 2000);

  const deactAsk = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Deactivate employee Ramu kaka' }) },
    token
  );
  assert.equal(deactAsk.json.status, 'needs_confirmation');

  // 10. Multi-business isolation
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-ganesh-kirana' }) }, token);
  const isolated = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ko 1 litre Amul Gold de do.' }) },
    token
  );
  assert.equal(isolated.json.status, 'error');

  // 11. Gujarati reply check
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-patel-dairy' }) }, token);
  const guj = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ne 2 litre Amul Taaza aapo.' }) },
    token
  );
  assert.equal(guj.json.status, 'executed');
  assert.equal(guj.json.language, 'gu');

  // 12. Devanagari Hindi Unicode voice commands + Devanagari replies
  const hiUnicodeDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'रमेशभाई को 2 लीटर अमूल गोल्ड दे दो।' }) },
    token
  );
  assert.equal(hiUnicodeDel.json.status, 'executed');
  assert.equal(hiUnicodeDel.json.language, 'hi');
  assert.match(hiUnicodeDel.json.reply, /[\u0900-\u097F]/);

  const hiUnicodeAtt = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'रामू काका आज छुट्टी पर हैं।' }) },
    token
  );
  assert.equal(hiUnicodeAtt.json.status, 'executed');
  assert.equal(hiUnicodeAtt.json.language, 'hi');
  assert.equal(hiUnicodeAtt.json.data.attendance.status, 'leave');
  assert.match(hiUnicodeAtt.json.reply, /[\u0900-\u097F]/);

  const hiUnicodePay = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'रमेशभाई ने 500 रुपये दे दिए।' }) },
    token
  );
  assert.equal(hiUnicodePay.json.status, 'executed');
  assert.equal(hiUnicodePay.json.language, 'hi');
  assert.match(hiUnicodePay.json.reply, /[\u0900-\u097F]/);

  // 13. English voice command stays English
  const enDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Give 1 litre Amul Taaza to Meena.' }) },
    token
  );
  assert.equal(enDel.json.status, 'executed');
  assert.equal(enDel.json.language, 'en');
  assert.doesNotMatch(enDel.json.reply, /[\u0900-\u097F]/);

  // 14. Undo endpoints for transactions, employee attendance & payroll ledger
  const undoCustTx = await req(
    `/api/customers/cust-ramesh-patel/transactions/${hiUnicodeDel.json.data.transaction.id}`,
    { method: 'DELETE' },
    token
  );
  assert.equal(undoCustTx.status, 200);
  assert.equal(undoCustTx.json.ok, true);

  const today = new Date().toISOString().slice(0, 10);
  const undoEmpAtt = await req(
    `/api/employees/emp-ramu-kaka/attendance?date=${today}`,
    { method: 'DELETE' },
    token
  );
  assert.equal(undoEmpAtt.status, 200);
  assert.equal(undoEmpAtt.json.ok, true);

  const undoEmpLedger = await req(
    `/api/employees/emp-dinesh-parmar/ledger/${adv.json.data.entry.id}`,
    { method: 'DELETE' },
    token
  );
  assert.equal(undoEmpLedger.status, 200);
  assert.equal(undoEmpLedger.json.ok, true);

  // 15. i18n dictionary key parity (en vs hi Unicode)
  const { TRANSLATIONS } = await import('../src/i18n/translations.ts');
  function collectKeys(obj: unknown, prefix = ''): string[] {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [prefix];
    return Object.entries(obj).flatMap(([k, v]) => collectKeys(v, prefix ? `${prefix}.${k}` : k));
  }
  const enKeys = collectKeys(TRANSLATIONS.en).sort();
  const hiKeys = collectKeys(TRANSLATIONS.hi).sort();
  assert.deepEqual(enKeys, hiKeys);

  // 17. Voice Audit Trail Verification
  const auditIdDel = del.json.auditId as string;
  assert.ok(auditIdDel);
  const auditList = await req('/api/audit-logs?customerId=cust-ramesh-patel', {}, token);
  assert.equal(auditList.status, 200);
  const delAudit = auditList.json.entries.find((e: { id: string }) => e.id === auditIdDel);
  assert.ok(delAudit);
  assert.equal(delAudit.original_command, 'Rameshbhai ko 2 litre Amul Gold de do.');
  assert.equal(delAudit.detected_language, 'hi');
  assert.equal(delAudit.customer_id, 'cust-ramesh-patel');
  assert.equal(delAudit.linked_record_id, del.json.data.transaction.id);
  assert.equal(auditList.json.accessPolicy.audioStored, false);

  const auditDetailBefore = await req(`/api/audit-logs/${auditIdDel}`, {}, token);
  assert.equal(auditDetailBefore.status, 200);
  assert.equal(auditDetailBefore.json.currentRecord.id, del.json.data.transaction.id);

  // 18. Immutable Transaction & Employee Ledger Corrections + Dispute Flow
  const txCorrection = await req(
    `/api/customers/cust-ramesh-patel/transactions/${del.json.data.transaction.id}/correct`,
    {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Customer took 1.5 litre instead of 2 litre',
        quantity: 1.5,
        unitPrice: 66,
      }),
    },
    token
  );
  assert.equal(txCorrection.status, 201);

  const auditDetailAfter = await req(`/api/audit-logs/${auditIdDel}`, {}, token);
  assert.equal(auditDetailAfter.status, 200);
  // Original command & saved snapshot in original audit entry must NEVER be overwritten
  assert.equal(auditDetailAfter.json.entry.original_command, 'Rameshbhai ko 2 litre Amul Gold de do.');
  assert.ok(auditDetailAfter.json.corrections.length >= 1);
  assert.equal(auditDetailAfter.json.corrections[0].reason, 'Customer took 1.5 litre instead of 2 litre');
  assert.equal(auditDetailAfter.json.currentRecord.quantity, 1.5);
  assert.equal(auditDetailAfter.json.currentRecord.amount, 99);

  // Employee ledger correction
  const dineshAdv2 = await req(
    '/api/employees/emp-dinesh-parmar/ledger',
    { method: 'POST', body: JSON.stringify({ entryType: 'advance', amount: 1500, notes: 'Cash advance' }) },
    token
  );
  assert.equal(dineshAdv2.status, 201);
  const empCorr = await req(
    `/api/employees/emp-dinesh-parmar/ledger/${dineshAdv2.json.entry.id}/correct`,
    {
      method: 'POST',
      body: JSON.stringify({ reason: 'Updated cash receipt amount', amount: 1200 }),
    },
    token
  );
  assert.equal(empCorr.status, 201);

  // Dispute flagging & resolution
  const disputeFlag = await req(
    `/api/audit-logs/${auditIdDel}/dispute`,
    { method: 'POST', body: JSON.stringify({ isDisputed: true, reason: 'Quantity check requested' }) },
    token
  );
  assert.equal(disputeFlag.status, 200);
  assert.equal(disputeFlag.json.entry.is_disputed, true);
  assert.equal(disputeFlag.json.entry.dispute_resolved, false);

  const disputeResolve = await req(
    `/api/audit-logs/${auditIdDel}/dispute`,
    {
      method: 'POST',
      body: JSON.stringify({ isDisputed: true, disputeResolved: true, resolutionNote: 'Verified with delivery boy' }),
    },
    token
  );
  assert.equal(disputeResolve.status, 200);
  assert.equal(disputeResolve.json.entry.dispute_resolved, true);

  // 19. Optional Contacts Privacy & Business Isolation
  const sureshContactsBefore = await req(`/api/contacts/customer/${sureshId}`, {}, token);
  assert.equal(sureshContactsBefore.status, 200);
  assert.equal(sureshContactsBefore.json.contacts.length, 0); // Never invented or auto-filled!

  const sureshContactAdd = await req(
    `/api/contacts/customer/${sureshId}`,
    {
      method: 'POST',
      body: JSON.stringify({
        contactName: 'Sureshbhai Patel',
        countryCode: '+91',
        mobileNumber: '9876501234',
        contactType: 'billing',
        email: 'suresh@example.com',
        verificationStatus: 'verified',
        isPrimary: true,
      }),
    },
    token
  );
  assert.equal(sureshContactAdd.status, 201);
  assert.match(sureshContactAdd.json.contact.masked_mobile, /\*{4,}1234|•+1234/);

  const maskedCustomers = await req('/api/customers', {}, token);
  const sureshMasked = maskedCustomers.json.customers.find((c: { id: string }) => c.id === sureshId);
  assert.ok(sureshMasked);
  assert.ok(!sureshMasked.phone.includes('9876501234'));

  // Switch business and confirm strict isolation on contacts & audit logs
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-ganesh-kirana' }) }, token);
  const isolatedContact = await req(`/api/contacts/customer/${sureshId}`, {}, token);
  assert.equal(isolatedContact.status, 404);
  const isolatedAudit = await req(`/api/audit-logs/${auditIdDel}`, {}, token);
  assert.equal(isolatedAudit.status, 404);

  // 20. Monthly Bill & Custom-Date Statement Persistence
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-patel-dairy' }) }, token);
  const nowDate = new Date();
  const monthlyStatement = await req(
    '/api/customers/cust-ramesh-patel/bills',
    {
      method: 'POST',
      body: JSON.stringify({ periodType: 'monthly', year: nowDate.getFullYear(), month: nowDate.getMonth() + 1 }),
    },
    token
  );
  assert.equal(monthlyStatement.status, 201);
  assert.ok(monthlyStatement.json.bill.bill_number.startsWith('BILL-'));
  assert.equal(monthlyStatement.json.bill.customer_name, 'Ramesh Patel');
  assert.ok(Array.isArray(monthlyStatement.json.bill.items));

  const customStatement = await req(
    '/api/customers/cust-ramesh-patel/bills',
    {
      method: 'POST',
      body: JSON.stringify({ periodType: 'custom', startDate: '2025-01-01', endDate: today }),
    },
    token
  );
  assert.equal(customStatement.status, 201);
  assert.equal(customStatement.json.bill.period_type, 'custom');
  assert.ok(customStatement.json.bill.items.length > 0);

  // 21. Priority 12 End-to-End Conversational Scenarios
  // Reset active flow first so chat starts fresh
  await req('/api/chat/reset', { method: 'POST' }, token);

  // Scenario 1-3: Guided Employee Registration ("Add new staff Dinesh Patel.")
  const gEmp1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Add new staff Dinesh Patel.' }) },
    token
  );
  assert.equal(gEmp1.json.status, 'needs_clarification');
  assert.equal(gEmp1.json.guidedStep?.type, 'register_employee');
  assert.equal(gEmp1.json.guidedStep?.step, 'ask_mobile');

  const gEmp2 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '9876543210' }) },
    token
  );
  assert.equal(gEmp2.json.status, 'needs_clarification');
  assert.equal(gEmp2.json.guidedStep?.step, 'ask_salary_type');

  const gEmp3 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'monthly' }) },
    token
  );
  assert.equal(gEmp3.json.status, 'needs_clarification');
  assert.equal(gEmp3.json.guidedStep?.step, 'ask_salary_amount');

  const gEmp4 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '15000' }) },
    token
  );
  assert.equal(gEmp4.json.status, 'needs_clarification');
  assert.equal(gEmp4.json.guidedStep?.step, 'ask_joining_date');

  const gEmp5 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'today' }) },
    token
  );
  assert.equal(gEmp5.json.status, 'executed');
  assert.ok(gEmp5.json.data.employee.permanent_code.startsWith('EMP-'));
  assert.equal(gEmp5.json.data.employee.full_name, 'Dinesh Patel');
  assert.equal(gEmp5.json.data.employee.salary_type, 'monthly');
  assert.equal(gEmp5.json.data.employee.salary_rate, 15000);
  const dineshPatelId = gEmp5.json.data.employee.id as string;

  // Also verify conversational salary configuration command
  const setSalCmd = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: "Set Dinesh Patel's salary to 15000." }) },
    token
  );
  assert.equal(setSalCmd.json.status, 'executed');
  assert.equal(setSalCmd.json.data.payrollBreakdown.salaryRate, 15000);

  // Scenario 4: Ambiguous "Dinesh" must clarify between Dinesh Parmar and Dinesh Patel; explicit "Dinesh Patel" resolves immediately
  const ambigDinesh = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Mark Dinesh half-day today.' }) },
    token
  );
  assert.equal(ambigDinesh.json.status, 'needs_clarification');
  assert.equal(ambigDinesh.json.candidates.length, 2);

  // Clear pending clarification flow cleanly via exact staff command
  await req('/api/chat/reset', { method: 'POST' }, token);
  const markDineshPatel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Mark Dinesh Patel half-day today.' }) },
    token
  );
  assert.equal(markDineshPatel.json.status, 'executed');
  assert.equal(markDineshPatel.json.data.attendance.status, 'half_day');

  // Scenario 5: Search Dinesh Patel's attendance
  const searchDineshAtt = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: "Search Dinesh Patel's attendance." }) },
    token
  );
  assert.equal(searchDineshAtt.json.status, 'executed');
  assert.ok(searchDineshAtt.json.data.summary.halfDays >= 1);
  assert.ok(searchDineshAtt.json.data.attendance.some((r: { status: string }) => r.status === 'half_day'));

  // Verify explicit payroll breakdown includes half-day math
  const dineshBreakdown = await req(`/api/employees/${dineshPatelId}/payroll-breakdown`, {}, token);
  assert.equal(dineshBreakdown.status, 200);
  assert.equal(dineshBreakdown.json.payrollBreakdown.halfDays, 1);
  assert.ok(dineshBreakdown.json.payrollBreakdown.halfDayDeduction > 0);
  assert.ok(dineshBreakdown.json.payrollBreakdown.formulaNote.length > 0);

  // Scenario 6-7: Guided Customer Registration ("Add new customer Suresh Patel.")
  const gCust1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Add new customer Suresh Patel.' }) },
    token
  );
  assert.equal(gCust1.json.status, 'needs_clarification');
  assert.equal(gCust1.json.guidedStep?.type, 'register_customer');
  assert.equal(gCust1.json.guidedStep?.step, 'ask_mobile');

  const gCust2 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '+91 9825011223' }) },
    token
  );
  assert.equal(gCust2.json.status, 'needs_clarification');
  assert.equal(gCust2.json.guidedStep?.step, 'ask_address');

  const gCust3 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'MG Road' }) },
    token
  );
  assert.equal(gCust3.json.status, 'needs_clarification');
  assert.equal(gCust3.json.guidedStep?.step, 'ask_balance');

  const gCust4 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '0' }) },
    token
  );
  assert.equal(gCust4.json.status, 'needs_clarification');
  assert.equal(gCust4.json.guidedStep?.step, 'ask_notes');

  const gCust5 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Morning route' }) },
    token
  );
  assert.equal(gCust5.json.status, 'executed');
  assert.ok(gCust5.json.data.customer.permanent_code.startsWith('CUST-'));
  assert.equal(gCust5.json.data.customer.full_name, 'Suresh Patel');
  const sureshPatelId = gCust5.json.data.customer.id as string;

  // Scenario 8: Add 2 litres of Amul Gold to Suresh Patel's ledger
  const sDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: "Add 2 litres of Amul Gold to Suresh Patel's ledger." }) },
    token
  );
  assert.equal(sDel.json.status, 'executed');
  assert.equal(sDel.json.data.transaction.quantity, 2);
  assert.equal(sDel.json.data.transaction.amount, 144); // 2 * 72 (after price update in step 8)

  // Scenario 9: Suresh Patel paid 100 rupees
  const sPay = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Suresh Patel paid 100 rupees.' }) },
    token
  );
  assert.equal(sPay.json.status, 'executed');
  assert.equal(sPay.json.data.balance.outstanding, 44);

  // Scenario 10: Generate statement for Suresh Patel
  const sStmt = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Generate statement for Suresh Patel.' }) },
    token
  );
  assert.equal(sStmt.json.status, 'executed');
  assert.ok(sStmt.json.data.bill.bill_number.startsWith('BILL-'));
  assert.equal(sStmt.json.data.bill.current_outstanding, 44);

  // Business Expenses, Universal Search & Report via Voice + API
  const expVoice = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Record expense 350 for ice blocks.' }) },
    token
  );
  assert.equal(expVoice.json.status, 'executed');
  assert.equal(expVoice.json.data.expense.amount, 350);

  const reportRes = await req('/api/reports?period=month', {}, token);
  assert.equal(reportRes.status, 200);
  assert.ok(reportRes.json.report.expensesTotal >= 350);

  // Scenario 11: Audit trail matches original commands, interpreted actions & transaction refs
  const sAuditList = await req(`/api/audit-logs?customerId=${sureshPatelId}`, {}, token);
  assert.equal(sAuditList.status, 200);
  assert.ok(
    sAuditList.json.entries.some(
      (e: { original_command: string; linked_record_id: string }) =>
        e.original_command === "Add 2 litres of Amul Gold to Suresh Patel's ledger." &&
        e.linked_record_id === sDel.json.data.transaction.id
    )
  );

  // Verify persisted chat thread has messages
  const chatBeforeClose = await req('/api/chat/messages', {}, token);
  assert.equal(chatBeforeClose.status, 200);
  assert.ok(chatBeforeClose.json.messages.length >= 10);

  // 22. Priority 7 — Natural Multilingual Understanding, Clean Name Extraction, Skip, Cancel, Context, Undo & Person-Wise History
  await req('/api/chat/reset', { method: 'POST' }, token);

  // 22a. "Add new staff name Arif." -> must extract "Arif" (NEVER "name Arif") + skip mobile naturally
  const arif1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Add new staff name Arif.' }) },
    token
  );
  assert.equal(arif1.json.status, 'needs_clarification');
  assert.equal(arif1.json.guidedStep?.type, 'register_employee');
  assert.equal(arif1.json.guidedStep?.step, 'ask_mobile');
  assert.ok(arif1.json.reply.includes('Arif'));
  assert.ok(!arif1.json.reply.toLowerCase().includes('name arif'));

  const arifSkip = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Arif ka mobile number skip karo' }) },
    token
  );
  assert.equal(arifSkip.json.status, 'needs_clarification');
  assert.equal(arifSkip.json.guidedStep?.step, 'ask_salary_type');

  const arifSalType = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'monthly' }) },
    token
  );
  assert.equal(arifSalType.json.guidedStep?.step, 'ask_salary_amount');

  const arifSalAmt = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '12000' }) },
    token
  );
  assert.equal(arifSalAmt.json.guidedStep?.step, 'ask_joining_date');

  const arifJoin = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'today' }) },
    token
  );
  assert.equal(arifJoin.json.status, 'executed');
  assert.equal(arifJoin.json.data.employee.full_name, 'Arif');
  assert.equal(arifJoin.json.data.employee.salary_rate, 12000);
  const arifId = arifJoin.json.data.employee.id as string;

  // 22b. Gujlish customer name extraction + Voice Cancel ("Rehne do") -> zero partial record created
  const kavitaStart = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ek navo customer add karo, naam Kavita Shah che.' }) },
    token
  );
  assert.equal(kavitaStart.json.status, 'needs_clarification');
  assert.equal(kavitaStart.json.language, 'gu');
  assert.equal(kavitaStart.json.guidedStep?.type, 'register_customer');
  assert.ok(kavitaStart.json.reply.includes('Kavita Shah'));

  const cancelFlow = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rehne do' }) },
    token
  );
  assert.equal(cancelFlow.json.status, 'executed');
  assert.equal(cancelFlow.json.intent, 'CANCEL_ACTION');

  const custAfterCancel = await req('/api/customers', {}, token);
  assert.ok(!custAfterCancel.json.customers.some((c: { full_name: string }) => c.full_name === 'Kavita Shah'));

  // Cancel when idle should respond gracefully without creating records
  const cancelIdle = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Cancel this' }) },
    token
  );
  assert.equal(cancelIdle.json.status, 'executed');
  assert.equal(cancelIdle.json.intent, 'CANCEL_ACTION');

  // 22c. Gujlish & Hinglish staff creation variations -> clean name extraction, then cancel cleanly
  const gujArif = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Imran ne staff ma add kari do.' }) },
    token
  );
  assert.equal(gujArif.json.language, 'gu');
  assert.equal(gujArif.json.guidedStep?.type, 'register_employee');
  assert.ok(gujArif.json.reply.includes('Imran'));
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Aa command cancel karo' }) }, token);

  const hiArif = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Arif bhai ko employee bana do.' }) },
    token
  );
  assert.equal(hiArif.json.language, 'hi');
  assert.equal(hiArif.json.guidedStep?.type, 'register_employee');
  assert.ok(hiArif.json.reply.includes('Arif'));
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel this' }) }, token);

  // 22d. Casual Hinglish & Gujlish commands ("Dinesh ki half day laga do.", "Rameshbhai ko 2 litre Amul Gold de dena.", "Rameshbhai e 500 rupiya aapi didha.")
  const dineshAmbigCasual = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Dinesh ki half day laga do.' }) },
    token
  );
  assert.equal(dineshAmbigCasual.json.status, 'needs_clarification');
  assert.equal(dineshAmbigCasual.json.candidates.length, 2);
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel this' }) }, token);

  const casualDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ko 2 litre Amul Gold de dena.' }) },
    token
  );
  assert.equal(casualDel.json.status, 'executed');
  assert.equal(casualDel.json.language, 'hi');
  assert.equal(casualDel.json.data.transaction.amount, 144);

  const gujPay = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai e 500 rupiya aapi didha.' }) },
    token
  );
  assert.equal(gujPay.json.status, 'executed');
  assert.equal(gujPay.json.language, 'gu');
  assert.equal(gujPay.json.data.payment.amount, 500);

  // 22e. Contextual Customer Reference ("Pela customer nu balance batavo.") -> resolves Ramesh Patel from session context
  const ctxBal = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Pela customer nu balance batavo.' }) },
    token
  );
  assert.equal(ctxBal.json.status, 'executed');
  assert.equal(ctxBal.json.language, 'gu');
  assert.equal(ctxBal.json.intent, 'GET_CUSTOMER_BALANCE');
  assert.equal(ctxBal.json.data.customer.id, 'cust-ramesh-patel');
  assert.equal(typeof ctxBal.json.data.balance.outstanding, 'number');
  const rameshBalBeforeUndo = ctxBal.json.data.balance.outstanding as number;

  // Verify contextual command without prior session customer clarifies instead of guessing randomly
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-ganesh-kirana' }) }, token);
  const ctxBalNoCtx = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Pela customer nu balance batavo.' }) },
    token
  );
  assert.equal(ctxBalNoCtx.json.status, 'needs_clarification');
  assert.ok(Array.isArray(ctxBalNoCtx.json.candidates) && ctxBalNoCtx.json.candidates.length >= 1);
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel this' }) }, token);
  await req('/api/businesses/switch', { method: 'POST', body: JSON.stringify({ businessId: 'biz-patel-dairy' }) }, token);

  // 22f. Voice Undo ("Pichla transaction hata do") -> compensating reversal preserving original audit log
  const delToUndo = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rameshbhai ko 1 litre Amul Gold de do.' }) },
    token
  );
  assert.equal(delToUndo.json.status, 'executed');
  const origUndoAuditId = delToUndo.json.auditId as string;
  const origUndoTxId = delToUndo.json.data.transaction.id as string;

  const rameshLedgerMid = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  assert.equal(rameshLedgerMid.json.balance.outstanding, rameshBalBeforeUndo + 72);

  const undoCmd = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Pichla transaction hata do' }) },
    token
  );
  assert.equal(undoCmd.json.status, 'executed');
  assert.equal(undoCmd.json.intent, 'UNDO_LAST_ACTION');

  const rameshLedgerAfterUndo = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  assert.equal(rameshLedgerAfterUndo.json.balance.outstanding, rameshBalBeforeUndo);

  const origAuditPreserved = await req(`/api/audit-logs/${origUndoAuditId}`, {}, token);
  assert.equal(origAuditPreserved.status, 200);
  assert.equal(origAuditPreserved.json.entry.original_command, 'Rameshbhai ko 1 litre Amul Gold de do.');
  assert.equal(origAuditPreserved.json.entry.linked_record_id, origUndoTxId);
  assert.ok(origAuditPreserved.json.corrections.length >= 1);

  // 22g. Voice Delete/Deactivate ("Arif ko staff list se delete karo") -> confirmation -> deactivated while history preserved
  const delArifAsk = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Arif ko staff list se delete karo' }) },
    token
  );
  assert.equal(delArifAsk.json.status, 'needs_confirmation');
  assert.equal(delArifAsk.json.intent, 'DEACTIVATE_EMPLOYEE');

  const delArifConfirm = await req(
    '/api/commands',
    {
      method: 'POST',
      body: JSON.stringify({
        rawText: 'Arif ko staff list se delete karo',
        confirmed: true,
        resolvedPersonId: arifId,
      }),
    },
    token
  );
  assert.equal(delArifConfirm.json.status, 'executed');

  const empListAfterDeact = await req('/api/employees', {}, token);
  const arifAfterDeact = empListAfterDeact.json.employees.find((e: { id: string }) => e.id === arifId);
  assert.ok(arifAfterDeact);
  assert.equal(arifAfterDeact.is_active, false);

  // 22h. Person-Wise History API & Strict Entity Isolation
  const peopleHist = await req('/api/history/people', {}, token);
  assert.equal(peopleHist.status, 200);
  assert.ok(peopleHist.json.customers.some((c: { id: string; actionCount: number }) => c.id === 'cust-ramesh-patel' && c.actionCount >= 1));
  assert.ok(peopleHist.json.employees.some((e: { id: string }) => e.id === 'emp-dinesh-parmar'));
  assert.ok(peopleHist.json.employees.some((e: { id: string }) => e.id === dineshPatelId));
  assert.ok(peopleHist.json.employees.some((e: { id: string; is_active: boolean }) => e.id === arifId && e.is_active === false));

  const dineshPatelHist = await req(`/api/history/person/employee/${dineshPatelId}`, {}, token);
  assert.equal(dineshPatelHist.status, 200);
  assert.equal(dineshPatelHist.json.person.full_name, 'Dinesh Patel');
  assert.ok(dineshPatelHist.json.timeline.length >= 2);
  assert.ok(dineshPatelHist.json.timeline.every((t: { employee_id: string }) => t.employee_id === dineshPatelId));

  const arifHist = await req(`/api/history/person/employee/${arifId}`, {}, token);
  assert.equal(arifHist.status, 200);
  assert.equal(arifHist.json.person.full_name, 'Arif');
  assert.equal(arifHist.json.person.is_active, false);
  assert.ok(arifHist.json.timeline.length >= 2);

  const rameshHist = await req('/api/history/person/customer/cust-ramesh-patel', {}, token);
  assert.equal(rameshHist.status, 200);
  assert.ok(rameshHist.json.timeline.length >= 4);
  assert.ok(rameshHist.json.timeline.every((t: { customer_id: string }) => t.customer_id === 'cust-ramesh-patel'));

  // =========================================================================
  // 23. CONVERSATIONAL AI, MULTILINGUAL VOICE NLU, CORRECTIONS & TTS UPGRADE
  // =========================================================================

  // 23a. Health endpoint exposes verified AI status cleanly without inventing models
  const aiHealth = await req('/api/health');
  assert.equal(aiHealth.status, 200);
  assert.equal(aiHealth.json.ok, true);
  assert.ok(aiHealth.json.ai);
  assert.ok(['gemini', 'deterministic'].includes(aiHealth.json.ai.mode));

  // 23b. Natural Hinglish employee onboarding phrases + joining date extraction
  const hinglishStaff1 = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Dinesh ko naya staff add kar do.' }) },
    token
  );
  assert.equal(hinglishStaff1.json.status, 'needs_clarification');
  assert.equal(hinglishStaff1.json.intent, 'GUIDED_CREATE_EMPLOYEE');
  assert.equal(hinglishStaff1.json.guidedStep.step, 'ask_mobile');
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel' }) }, token);

  const naturalEmp = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ek naya employee join hua hai, naam Rohan hai.' }) },
    token
  );
  assert.equal(naturalEmp.json.status, 'needs_clarification');
  assert.equal(naturalEmp.json.intent, 'GUIDED_CREATE_EMPLOYEE');
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'skip' }) }, token);
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'monthly' }) }, token);
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: '12000' }) }, token);
  const rohanDone = await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: '30 November' }) }, token);
  assert.equal(rohanDone.json.status, 'executed');
  assert.equal(rohanDone.json.intent, 'ADD_EMPLOYEE');
  assert.equal(rohanDone.json.data.employee.full_name, 'Rohan');
  assert.ok(String(rohanDone.json.data.employee.joining_date).endsWith('-11-30'));

  // 23c. Natural joining date updates in English & Gujlish
  const joinEn = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rohan joined on 29 November.' }) },
    token
  );
  assert.equal(joinEn.json.status, 'executed');
  assert.equal(joinEn.json.intent, 'UPDATE_EMPLOYEE_JOINING_DATE');
  assert.ok(String(joinEn.json.data.joiningDate).endsWith('-11-29'));

  const joinGu = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rohan ni joining 28 November hati.' }) },
    token
  );
  assert.equal(joinGu.json.status, 'executed');
  assert.equal(joinGu.json.intent, 'UPDATE_EMPLOYEE_JOINING_DATE');
  assert.ok(String(joinGu.json.data.joiningDate).endsWith('-11-28'));

  // 23d. Spoken word-number Hindi delivery ("do Amul Gold") + Gujarati Unicode delivery
  const ledgerBeforeWordDel = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  const wordDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Aaj Ramesh ko do Amul Gold dena.' }) },
    token
  );
  assert.equal(wordDel.json.status, 'executed');
  assert.equal(wordDel.json.intent, 'RECORD_DELIVERY');
  assert.equal(wordDel.json.data.transaction.quantity, 2);

  const guUnicodeDel = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'રમેશને ૨ લીટર અમૂલ ગોલ્ડ આપી દો.' }) },
    token
  );
  assert.equal(guUnicodeDel.json.status, 'executed');
  assert.equal(guUnicodeDel.json.language, 'gu');
  assert.equal(guUnicodeDel.json.intent, 'RECORD_DELIVERY');
  assert.equal(guUnicodeDel.json.data.transaction.quantity, 2);

  // 23e. Natural salary query (unambiguous Rohan vs ambiguous Dinesh)
  const rohanSalaryQ = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Rohan ko is month kitni salary deni hai?' }) },
    token
  );
  assert.equal(rohanSalaryQ.json.status, 'executed');
  assert.equal(rohanSalaryQ.json.intent, 'VIEW_SALARY_HISTORY');
  assert.ok(rohanSalaryQ.json.data.payrollBreakdown);

  const dineshSalaryQ = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Dinesh ko is month kitni salary deni hai?' }) },
    token
  );
  assert.equal(dineshSalaryQ.json.status, 'needs_clarification');
  assert.ok(dineshSalaryQ.json.candidates.length >= 2);
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel' }) }, token);

  // 23f. Complete customer history via natural query
  const rameshFullHistCmd = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ramesh ka pura hisaab dikhao.' }) },
    token
  );
  assert.equal(rameshFullHistCmd.json.status, 'executed');
  assert.equal(rameshFullHistCmd.json.intent, 'GET_CUSTOMER_HISTORY');
  assert.ok(rameshFullHistCmd.json.data.customerHistory);
  assert.ok(rameshFullHistCmd.json.data.customerHistory.transactionCount >= 2);

  // 23g. Natural conversational correction ("Maine galat amount dala tha, correct it.")
  const corrStart = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Maine galat amount dala tha, correct it.' }) },
    token
  );
  assert.equal(corrStart.json.status, 'needs_clarification');
  assert.equal(corrStart.json.intent, 'CORRECT_TRANSACTION');
  assert.equal(corrStart.json.guidedStep.step, 'ask_new_value');

  const corrApply = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: '3 litre' }) },
    token
  );
  assert.equal(corrApply.json.status, 'executed');
  assert.equal(corrApply.json.intent, 'CORRECT_TRANSACTION');

  // 23h. Yesterday filtered undo (no yesterday entries -> honest error without touching today's rows!)
  const yestUndo = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Kal jo entry kari thi usko cancel kar do.' }) },
    token
  );
  assert.equal(yestUndo.json.status, 'error');
  assert.equal(yestUndo.json.intent, 'UNDO_LAST_ACTION');

  // Undo previous delivery ("Undo the previous delivery.") -> reverses most recent delivery cleanly
  const ledgerBeforePrevDelUndo = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  const prevDelUndo = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Undo the previous delivery.' }) },
    token
  );
  assert.equal(prevDelUndo.json.status, 'executed');
  assert.equal(prevDelUndo.json.intent, 'UNDO_LAST_ACTION');
  const ledgerAfterPrevDelUndo = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  assert.ok(ledgerAfterPrevDelUndo.json.balance.outstanding < ledgerBeforePrevDelUndo.json.balance.outstanding);
  assert.ok(ledgerAfterPrevDelUndo.json.balance.outstanding > ledgerBeforeWordDel.json.balance.outstanding);

  // 23i. Language-aware TTS voice selection & speech normalization checks
  const mockVoices = [
    { name: 'Google US English', lang: 'en-US', voiceURI: 'en-us', localService: false, default: false },
    { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'hi-in', localService: false, default: false },
    { name: 'Google ગુજરાતી', lang: 'gu-IN', voiceURI: 'gu-in', localService: false, default: false },
    { name: 'Microsoft Neerja', lang: 'en-IN', voiceURI: 'en-in', localService: false, default: false },
  ] as unknown as SpeechSynthesisVoice[];
  assert.equal(selectBestVoice(mockVoices, 'hi', 'auto', 'रमेशभाई को 2 लीटर').voice?.lang, 'hi-IN');
  assert.equal(selectBestVoice(mockVoices, 'gu', 'auto', 'રમેશને ૨ લીટર').voice?.lang, 'gu-IN');
  assert.equal(selectBestVoice(mockVoices, 'en', 'auto', 'Done! Added ₹500').voice?.lang, 'en-IN');
  // Never fall back to en-US for Devanagari/Gujarati
  assert.equal(
    selectBestVoice([mockVoices[0]], 'hi', 'auto', 'हो गया! ₹500 दर्ज हो गया').supported,
    false
  );
  assert.equal(normalizeTextForSpeech('Done! Rameshbhai (CUST-1001) paid ₹500/litre', 'hi'), 'Done! Rameshbhai paid 500 rupaye prati litre');

  // 23j. Section H natural conversational & multi-turn context fallback tests
  await req('/api/chat/reset', { method: 'POST' }, token);

  const aadmiEmp = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ek naya aadmi join hua hai, Vikram naam hai.' }) },
    token
  );
  assert.equal(aadmiEmp.json.status, 'needs_clarification');
  assert.equal(aadmiEmp.json.intent, 'GUIDED_CREATE_EMPLOYEE');
  assert.ok(aadmiEmp.json.reply.includes('Vikram'));
  await req('/api/commands', { method: 'POST', body: JSON.stringify({ rawText: 'Cancel' }) }, token);

  const multiTurnToday = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Aaj Ramesh ko do litre Amul Gold diya.' }) },
    token
  );
  assert.equal(multiTurnToday.json.status, 'executed');
  assert.equal(multiTurnToday.json.intent, 'RECORD_DELIVERY');
  assert.equal(multiTurnToday.json.data.customerId, 'cust-ramesh-patel');
  assert.equal(multiTurnToday.json.data.transaction.quantity, 2);

  // Contextual pronoun payment ("Ene 500 rupiya aapi didha.") -> uses Ramesh Patel from session context
  const gujPronounPay = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Ene 500 rupiya aapi didha.' }) },
    token
  );
  assert.equal(gujPronounPay.json.status, 'executed');
  assert.equal(gujPronounPay.json.intent, 'RECORD_PAYMENT');
  assert.equal(gujPronounPay.json.data.customerId, 'cust-ramesh-patel');
  assert.equal(gujPronounPay.json.data.payment.amount, 500);

  // Contextual follow-up carrying forward customer + lastProductName ("Amul Gold") + yesterday date
  const multiTurnYesterday = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Aur kal ek litre diya tha.' }) },
    token
  );
  assert.equal(multiTurnYesterday.json.status, 'executed');
  assert.equal(multiTurnYesterday.json.intent, 'RECORD_DELIVERY');
  assert.equal(multiTurnYesterday.json.data.customerId, 'cust-ramesh-patel');
  assert.equal(multiTurnYesterday.json.data.transaction.quantity, 1);
  assert.equal(multiTurnYesterday.json.data.transaction.productName, 'Amul Gold');
  const yestIso = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
  const parsoIso = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  assert.equal(multiTurnYesterday.json.data.transaction.txDate, yestIso);
  const yestTxId = multiTurnYesterday.json.data.transaction.id as string;

  // Date-only correction ("Kal wali entry galat thi, use correct karo." -> "Nahi, kal nahi, parso.")
  const corrYestAsk = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Kal wali entry galat thi, use correct karo.' }) },
    token
  );
  assert.equal(corrYestAsk.json.status, 'needs_clarification');
  assert.equal(corrYestAsk.json.intent, 'CORRECT_TRANSACTION');
  assert.equal(corrYestAsk.json.guidedStep?.step, 'ask_new_value');

  const corrParsoApply = await req(
    '/api/commands',
    { method: 'POST', body: JSON.stringify({ rawText: 'Nahi, kal nahi, parso.' }) },
    token
  );
  assert.equal(corrParsoApply.json.status, 'executed');
  assert.equal(corrParsoApply.json.intent, 'CORRECT_TRANSACTION');

  const ledgerAfterParso = await req('/api/customers/cust-ramesh-patel/ledger', {}, token);
  const correctedTx = ledgerAfterParso.json.transactions.find((tx: { id: string }) => tx.id === yestTxId);
  assert.ok(correctedTx);
  assert.equal(correctedTx.tx_date, parsoIso);

  server.close();
  await closeDatabase();

  // Scenario 12: Persistence of customers, employees, payroll, chat history, expenses, audit logs, corrections, optional contacts & generated bills across DB close & reopen
  const app2 = await createApiApp();
  const server2 = await new Promise<import('node:http').Server>((resolve) => {
    const s = app2.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address2 = server2.address();
  const port2 = typeof address2 === 'object' && address2 ? address2.port : 3998;
  const base2 = `http://127.0.0.1:${port2}`;
  const demo2 = await fetch(`${base2}/api/auth/demo`, { method: 'POST' }).then((r) => r.json());
  const hdr2 = { Authorization: `Bearer ${demo2.token}` };

  const custs2 = await fetch(`${base2}/api/customers`, { headers: hdr2 }).then((r) => r.json());
  assert.ok(custs2.customers.some((c: { full_name: string }) => c.full_name === 'Sureshbhai Patel'));
  assert.ok(custs2.customers.some((c: { full_name: string }) => c.full_name === 'Suresh Patel'));

  const emps2 = await fetch(`${base2}/api/employees`, { headers: hdr2 }).then((r) => r.json());
  const dinesh2 = emps2.employees.find((e: { full_name: string }) => e.full_name === 'Dinesh Patel');
  assert.ok(dinesh2);
  assert.equal(dinesh2.salary_rate, 15000);

  const chatAfterOpen = await fetch(`${base2}/api/chat/messages`, { headers: hdr2 }).then((r) => r.json());
  assert.ok(chatAfterOpen.messages.length >= 10);

  const expAfterOpen = await fetch(`${base2}/api/expenses`, { headers: hdr2 }).then((r) => r.json());
  assert.ok(expAfterOpen.expenses.some((ex: { amount: number }) => ex.amount === 350));

  const audit2 = await fetch(`${base2}/api/audit-logs/${auditIdDel}`, { headers: hdr2 }).then((r) => r.json());
  assert.equal(audit2.entry.original_command, 'Rameshbhai ko 2 litre Amul Gold de do.');
  assert.equal(audit2.entry.dispute_resolved, true);
  assert.ok(audit2.corrections.length >= 1);

  const contacts2 = await fetch(`${base2}/api/contacts/customer/${sureshId}`, { headers: hdr2 }).then((r) => r.json());
  assert.equal(contacts2.contacts.length, 1);
  assert.equal(contacts2.contacts[0].email, 'suresh@example.com');

  const bills2 = await fetch(`${base2}/api/customers/cust-ramesh-patel/bills`, { headers: hdr2 }).then((r) => r.json());
  assert.ok(bills2.bills.length >= 2);

  const peopleHist2 = await fetch(`${base2}/api/history/people`, { headers: hdr2 }).then((r) => r.json());
  const arif2 = peopleHist2.employees.find((e: { id: string }) => e.id === arifId);
  assert.ok(arif2);
  assert.equal(arif2.full_name, 'Arif');
  assert.equal(arif2.is_active, false);

  const arifHist2 = await fetch(`${base2}/api/history/person/employee/${arifId}`, { headers: hdr2 }).then((r) => r.json());
  assert.ok(arifHist2.timeline.length >= 2);

  server2.close();
  await closeDatabase();

  // Leave clean seeded DB for app preview
  fs.rmSync(testDataDir, { recursive: true, force: true });
  console.log('ALL 22 LEGACY + 12 CONVERSATIONAL + PRIORITY 7 E2E WORKFLOWS VERIFIED SUCCESSFULLY');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
