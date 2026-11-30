export type LanguageCode = 'en' | 'hi' | 'gu';
export type ReplyScript = 'latin' | 'devanagari';

export interface LanguagePack {
  code: LanguageCode;
  label: string;
  speechLocale: string;
  lexicalCues: RegExp[];
  replies: {
    customerCreated: (name: string, code: string) => string;
    aliasAdded: (alias: string, name: string) => string;
    deliveryRecorded: (name: string, qty: number, unit: string, product: string, amount: number) => string;
    paymentRecorded: (name: string, amount: number, balance: number) => string;
    customerBalance: (name: string, deliveries: number, payments: number, outstanding: number) => string;
    askWhichCustomerBalance: () => string;
    monthlyBillSummary: (name: string, monthLabel: string, deliveries: number, payments: number, closing: number) => string;
    statementGenerated: (name: string, billNo: string, deliveries: number, payments: number, outstanding: number) => string;
    attendanceMarked: (name: string, statusLabel: string) => string;
    attendanceSummary: (name: string, month: string, full: number, half: number, paidLeave: number, unpaidLeave: number, holiday: number) => string;
    holidayAllMarked: (date: string) => string;
    employeeAdded: (name: string, code: string) => string;
    employeeSalaryConfigured: (name: string, salaryType: string, amount: number) => string;
    employeeLedgerAdded: (name: string, typeLabel: string, amount: number) => string;
    salaryBreakdownSummary: (name: string, month: string, earned: number, deductions: number, paid: number, netPayable: number) => string;
    productCreated: (name: string, price: number, unit: string) => string;
    productUpdated: (name: string, price: number, unit: string) => string;
    expenseRecorded: (desc: string, amount: number, category: string) => string;
    contactSaved: (name: string, phone: string) => string;
    customerUpdated: (name: string) => string;
    employeeUpdated: (name: string) => string;
    reportSummary: (period: string, deliveries: number, payments: number, expenses: number, outstanding: number) => string;
    searchSummary: (query: string, custCount: number, empCount: number, txCount: number) => string;
    deactivated: (kind: string, name: string) => string;
    ambiguousPerson: (query: string) => string;
    personNotFound: (kind: string, query: string) => string;
    productNotFound: (query: string) => string;
    confirmDeactivate: (kind: string, name: string, code: string) => string;
    confirmSalary: (name: string, amount: number, breakdownNote: string) => string;
    unknownCommand: () => string;
    cancelledAction: () => string;
    nothingToCancel: () => string;
    undoExecuted: (summary: string) => string;
    undoUnavailable: () => string;
    undoClarify: () => string;
    // Guided Registration Prompts
    askCustomerName: () => string;
    askCustomerMobile: (name: string) => string;
    askCustomerAddress: (name: string) => string;
    askCustomerBalance: (name: string) => string;
    askCustomerNotes: (name: string) => string;
    customerAlreadyExists: (name: string, code: string) => string;
    askEmployeeName: () => string;
    askEmployeeMobile: (name: string) => string;
    askEmployeeSalaryType: (name: string) => string;
    askEmployeeSalaryAmount: (name: string, salaryType: string) => string;
    askEmployeeJoiningDate: (name: string) => string;
    employeeAlreadyExists: (name: string, code: string) => string;
    invalidNumberPrompt: () => string;
    guidedCancelled: () => string;
    joiningDateUpdated: (name: string, date: string) => string;
    askNewEmployeeWithJoiningDate: (name: string, date: string) => string;
    customerFullHistory: (
      name: string,
      deliveries: number,
      payments: number,
      outstanding: number,
      txCount: number,
      recentSummary: string
    ) => string;
    undoNotFoundForFilter: (filterLabel: string) => string;
    undoClarifyMultiple: () => string;
    askCorrectionTarget: () => string;
    askCorrectionValue: (entrySummary: string) => string;
    correctionApplied: (summary: string) => string;
    correctionNoTarget: () => string;
  };
}

export const LANGUAGE_PACKS: Record<LanguageCode, LanguagePack> = {
  en: {
    code: 'en',
    label: 'English',
    speechLocale: 'en-IN',
    lexicalCues: [/\b(create|add|give|received|mark|show|bill|balance|salary|advance|holiday|deactivate|today|for|from|set|search|generate|statement|expense|staff|customer|report|edit|update|save|undo|cancel|delete|remove)\b/i],
    replies: {
      customerCreated: (name, code) => `Done! Added customer ${name} (${code}). Ready for deliveries and payments.`,
      aliasAdded: (alias, name) => `Done! Saved alias "${alias}" for ${name}.`,
      deliveryRecorded: (name, qty, unit, product, amount) =>
        `Done! Recorded ${qty} ${unit} ${product} for ${name} (₹${amount}).`,
      paymentRecorded: (name, amount, balance) =>
        `Done! Recorded ₹${amount} payment from ${name}. Outstanding balance: ₹${balance}.`,
      customerBalance: (name, deliveries, payments, outstanding) =>
        `${name}'s total outstanding is ₹${outstanding} (Billed ₹${deliveries}, Paid ₹${payments}).`,
      askWhichCustomerBalance: () => `Which customer's balance would you like to check?`,
      monthlyBillSummary: (name, monthLabel, deliveries, payments, closing) =>
        `${name} (${monthLabel}): Deliveries ₹${deliveries}, Paid ₹${payments}, Closing due ₹${closing}.`,
      statementGenerated: (name, billNo, deliveries, payments, outstanding) =>
        `Statement ${billNo} is ready for ${name}. Deliveries: ₹${deliveries}, Paid: ₹${payments}, Due: ₹${outstanding}.`,
      attendanceMarked: (name, statusLabel) => `Done! Marked ${name} as ${statusLabel} today.`,
      attendanceSummary: (name, month, full, half, paidLeave, unpaidLeave, holiday) =>
        `${name} (${month} attendance): ${full} full day, ${half} half day, ${paidLeave} paid leave, ${unpaidLeave} unpaid leave, ${holiday} holiday.`,
      holidayAllMarked: (date) => `Done! Marked ${date} as a holiday for all active staff.`,
      employeeAdded: (name, code) => `Done! Added staff ${name} (${code}).`,
      employeeSalaryConfigured: (name, salaryType, amount) =>
        `Done! Updated ${name}'s ${salaryType} salary to ₹${amount}.`,
      employeeLedgerAdded: (name, typeLabel, amount) => `Done! Recorded ₹${amount} ${typeLabel} for ${name}.`,
      salaryBreakdownSummary: (name, month, earned, deductions, paid, netPayable) =>
        `${name} (${month} payroll): Earned ₹${earned}, Advances & deductions ₹${deductions}, Paid ₹${paid}, Net payable ₹${netPayable}.`,
      productCreated: (name, price, unit) => `Done! Added product ${name} at ₹${price}/${unit}.`,
      productUpdated: (name, price, unit) => `Done! Updated ${name} rate to ₹${price}/${unit}.`,
      expenseRecorded: (desc, amount, category) => `Done! Recorded ₹${amount} expense for ${desc} (${category}).`,
      contactSaved: (name, phone) => `Done! Saved mobile number ${phone} for ${name}.`,
      customerUpdated: (name) => `Done! Updated customer profile for ${name}.`,
      employeeUpdated: (name) => `Done! Updated staff profile for ${name}.`,
      reportSummary: (period, deliveries, payments, expenses, outstanding) =>
        `${period === 'today' ? "Today's" : 'Monthly'} report: Deliveries ₹${deliveries}, Collections ₹${payments}, Expenses ₹${expenses}, Total outstanding ₹${outstanding}.`,
      searchSummary: (query, custCount, empCount, txCount) =>
        `Found ${custCount} customers, ${empCount} staff, and ${txCount} entries for "${query}".`,
      deactivated: (kind, name) => `Done! Removed ${name} from active ${kind}s. All past history stays safe.`,
      ambiguousPerson: (query) => `I found more than one "${query}". Which one did you mean?`,
      personNotFound: (kind, query) => `Couldn't find ${kind} "${query}" in this business.`,
      productNotFound: (query) => `Product "${query}" wasn't found in this business.`,
      confirmDeactivate: (kind, name, code) =>
        `Deactivate ${kind} ${name} (${code})? Past records and history will stay preserved.`,
      confirmSalary: (name, amount, breakdownNote) =>
        `Confirm paying ₹${amount} salary to ${name}? Breakdown: ${breakdownNote}`,
      unknownCommand: () =>
        `I didn't catch that. Try "Add new staff name Arif", "Rameshbhai ko 2 litre Amul Gold de dena", or "Undo last transaction".`,
      cancelledAction: () => `Cancelled. No incomplete record was saved.`,
      nothingToCancel: () => `There's nothing pending to cancel right now.`,
      undoExecuted: (summary) => `Done! Reversed ${summary}. Original audit history is preserved.`,
      undoUnavailable: () => `There is no recent reversible transaction to undo.`,
      undoClarify: () => `Which recent action would you like to undo?`,
      askCustomerName: () => `Sure! What's the new customer's full name?`,
      askCustomerMobile: (name) =>
        `Adding customer ${name}. What's their mobile number? (You can also say "skip")`,
      askCustomerAddress: (name) => `Got it. What's ${name}'s address or delivery route? (Or say "skip")`,
      askCustomerBalance: (name) => `Any opening balance for ${name}? Enter ₹ amount or say "skip".`,
      askCustomerNotes: (name) => `Any notes for ${name}? (Or say "skip" to save)`,
      customerAlreadyExists: (name, code) => `${name} (${code}) is already registered as a customer.`,
      askEmployeeName: () => `Sure! What's the new staff member's full name?`,
      askEmployeeMobile: (name) =>
        `Adding ${name} to staff. What's their mobile number? (Or say "skip")`,
      askEmployeeSalaryType: (name) => `Got it! Is ${name}'s salary monthly, daily, or hourly?`,
      askEmployeeSalaryAmount: (name, salaryType) => `What is ${name}'s ${salaryType} salary amount in ₹?`,
      askEmployeeJoiningDate: (name) => `What's ${name}'s joining date (YYYY-MM-DD)? Say "today" or "skip" for today.`,
      employeeAlreadyExists: (name, code) => `${name} (${code}) is already in your staff list.`,
      invalidNumberPrompt: () => `Please share a valid number (for example: 15000), or say "cancel".`,
      guidedCancelled: () => `Cancelled. No incomplete record was saved.`,
      joiningDateUpdated: (name, date) => `Done! Updated ${name}'s joining date to ${date}.`,
      askNewEmployeeWithJoiningDate: (name, date) =>
        `${name} isn't in your staff list yet. Adding ${name} (joining ${date}) — what's their mobile number? (Or say "skip")`,
      customerFullHistory: (name, deliveries, payments, outstanding, txCount, recentSummary) =>
        `${name} complete history: ${txCount} entries, Total deliveries ₹${deliveries}, Paid ₹${payments}, Outstanding ₹${outstanding}.${recentSummary ? ` Recent: ${recentSummary}` : ''}`,
      undoNotFoundForFilter: (filterLabel) =>
        `No reversible entry found matching "${filterLabel}". No records were changed.`,
      undoClarifyMultiple: () => `I found multiple matching entries. Which one should I cancel?`,
      askCorrectionTarget: () => `Which recent entry would you like to correct?`,
      askCorrectionValue: (entrySummary) =>
        `Got it — updating "${entrySummary}". What should the corrected amount (or quantity) be?`,
      correctionApplied: (summary) => `Done! ${summary}. Original audit record stays preserved.`,
      correctionNoTarget: () => `There are no recent entries to correct right now.`,
    },
  },
  hi: {
    code: 'hi',
    label: 'Hindi (Hinglish)',
    speechLocale: 'hi-IN',
    lexicalCues: [
      /\b(naya|nayi|khata|banao|banaye|de\s*do|de\s*dena|de\s*diya|de\s*diye|kar\s*do|karo|laga\s*do|aaj|chutti|par\s*hain|hai|hain|hisaab|hisab|batao|dikhao|rupaye|rupee|rupaiye|diya|liya|ka|ki|ko|ke|mein|se|jodo|likho|kharch|pichla|hata\s*do|galat|rehne\s*do|nahi|unka|unki|abhi)\b/i,
    ],
    replies: {
      customerCreated: (name, code) => `Done! ${name} (${code}) customer list mein add ho gaye.`,
      aliasAdded: (alias, name) => `Done! ${name} ke liye "${alias}" naam save kar diya.`,
      deliveryRecorded: (name, qty, unit, product, amount) =>
        `Done! ${name} ko ${qty} ${unit} ${product} (₹${amount}) add kar diya.`,
      paymentRecorded: (name, amount, balance) =>
        `Done! ${name} se ₹${amount} jama kar liye. Baki balance: ₹${balance}.`,
      customerBalance: (name, deliveries, payments, outstanding) =>
        `${name} ka total baki ₹${outstanding} hai (Total bill ₹${deliveries}, Jama ₹${payments}).`,
      askWhichCustomerBalance: () => `Kaunse customer ka balance batana hai?`,
      monthlyBillSummary: (name, monthLabel, deliveries, payments, closing) =>
        `${name} (${monthLabel}): Total maal ₹${deliveries}, Jama ₹${payments}, Baki ₹${closing}.`,
      statementGenerated: (name, billNo, deliveries, payments, outstanding) =>
        `${name} ka statement ${billNo} ready hai. Total ₹${deliveries}, Jama ₹${payments}, Baki ₹${outstanding}.`,
      attendanceMarked: (name, statusLabel) => `Done! ${name} ki aaj "${statusLabel}" laga di.`,
      attendanceSummary: (name, month, full, half, paidLeave, unpaidLeave, holiday) =>
        `${name} (${month} haziri): ${full} full day, ${half} half day, ${paidLeave} paid leave, ${unpaidLeave} unpaid leave, ${holiday} holiday.`,
      holidayAllMarked: (date) => `Done! Sabhi staff ke liye ${date} ki chutti mark kar di.`,
      employeeAdded: (name, code) => `Done! ${name} (${code}) staff mein add ho gaye.`,
      employeeSalaryConfigured: (name, salaryType, amount) =>
        `Done! ${name} ki ${salaryType} salary ₹${amount} set kar di.`,
      employeeLedgerAdded: (name, typeLabel, amount) => `Done! ${name} ke khate mein ₹${amount} ${typeLabel} add kar diya.`,
      salaryBreakdownSummary: (name, month, earned, deductions, paid, netPayable) =>
        `${name} (${month} salary): Earned ₹${earned}, Advance/katoti ₹${deductions}, Paid ₹${paid}, Net baki ₹${netPayable}.`,
      productCreated: (name, price, unit) => `Done! Naya product ${name} ₹${price}/${unit} par add kar diya.`,
      productUpdated: (name, price, unit) => `Done! ${name} ka rate ₹${price}/${unit} kar diya.`,
      expenseRecorded: (desc, amount, category) => `Done! ${desc} ka ₹${amount} kharch (${category}) likh diya.`,
      contactSaved: (name, phone) => `Done! ${name} ka mobile number ${phone} save kar diya.`,
      customerUpdated: (name) => `Done! ${name} ki details update ho gayi.`,
      employeeUpdated: (name) => `Done! ${name} ki staff details update ho gayi.`,
      reportSummary: (period, deliveries, payments, expenses, outstanding) =>
        `${period === 'today' ? 'Aaj ki' : 'Is mahine ki'} report: Delivery ₹${deliveries}, Jama ₹${payments}, Kharch ₹${expenses}, Total baki ₹${outstanding}.`,
      searchSummary: (query, custCount, empCount, txCount) =>
        `"${query}" ke liye ${custCount} customer, ${empCount} staff aur ${txCount} entries mili.`,
      deactivated: (kind, name) => `Done! ${name} ko active ${kind} list se hata diya. Purana hisaab aur history safe hai.`,
      ambiguousPerson: (query) => `"${query}" naam se ek se zyada log hain. Kaunse wale?`,
      personNotFound: (kind, query) => `${kind === 'customer' ? 'Customer' : 'Staff'} "${query}" is business mein nahi mila.`,
      productNotFound: (query) => `"${query}" product is business mein nahi mila.`,
      confirmDeactivate: (kind, name, code) =>
        `Kya ${name} (${code}) ko ${kind === 'customer' ? 'customer' : 'staff'} list se deactivate karna hai? Purana record safe rahega.`,
      confirmSalary: (name, amount, breakdownNote) =>
        `Kya ${name} ko ₹${amount} salary payment save karein? Hisaab: ${breakdownNote}`,
      unknownCommand: () =>
        `Samajh nahi aaya. Jaise bolein: "Naya staff add karo Arif", "Dinesh ki half day laga do", ya "Undo last transaction".`,
      cancelledAction: () => `Cancel kar diya. Koi adhura record save nahi hua.`,
      nothingToCancel: () => `Abhi cancel karne ke liye koi pending kaam nahi hai.`,
      undoExecuted: (summary) => `Done! ${summary} reverse kar diya. Purana audit record safe hai.`,
      undoUnavailable: () => `Reverse karne ke liye abhi koi recent transaction nahi hai.`,
      undoClarify: () => `Kaunsa recent entry reverse karna hai?`,
      askCustomerName: () => `Bilkul! Naye customer ka poora naam batao.`,
      askCustomerMobile: (name) =>
        `Done! ${name} ke liye customer setup shuru kiya. Unka mobile number batao? (Skip karne ke liye "skip" bolo)`,
      askCustomerAddress: (name) => `Theek hai! ${name} ka address ya route kya hai? (Ya "skip" bolo)`,
      askCustomerBalance: (name) => `${name} ka koi purana baki balance hai? Amount batao ya "skip" bolo.`,
      askCustomerNotes: (name) => `${name} ke liye koi note add karna hai? (Save karne ke liye "skip" bolo)`,
      customerAlreadyExists: (name, code) => `${name} (${code}) pehle se customer list mein hain.`,
      askEmployeeName: () => `Bilkul! Naye staff ka poora naam batao.`,
      askEmployeeMobile: (name) =>
        `Done! ${name} ko staff mein add kar rahe hain. Unka mobile number batao? (Skip karne ke liye "skip" bolo)`,
      askEmployeeSalaryType: (name) => `Okay! ${name} ki salary monthly hogi, daily, ya hourly?`,
      askEmployeeSalaryAmount: (name, salaryType) => `${name} ki ${salaryType} salary kitne rupaye hogi?`,
      askEmployeeJoiningDate: (name) => `${name} ki joining date kya hai (YYYY-MM-DD)? Aaj ke liye "today" ya "skip" bolo.`,
      employeeAlreadyExists: (name, code) => `${name} (${code}) pehle se staff list mein hain.`,
      invalidNumberPrompt: () => `Please sahi number likho (jaise 15000), ya "cancel" bolo.`,
      guidedCancelled: () => `Cancel kar diya. Koi adhura record save nahi hua.`,
      joiningDateUpdated: (name, date) => `Done! ${name} ki joining date ${date} save kar di.`,
      askNewEmployeeWithJoiningDate: (name, date) =>
        `${name} abhi staff list mein nahi hain. ${name} ko add karte hain (joining ${date}) — unka mobile number batao? (Ya "skip" bolo)`,
      customerFullHistory: (name, deliveries, payments, outstanding, txCount, recentSummary) =>
        `${name} ka pura hisaab: ${txCount} entries, Total maal ₹${deliveries}, Jama ₹${payments}, Baki ₹${outstanding}.${recentSummary ? ` Haal ki entries: ${recentSummary}` : ''}`,
      undoNotFoundForFilter: (filterLabel) =>
        `"${filterLabel}" ke liye koi cancel karne layak entry nahi mili. Koi record nahi badla.`,
      undoClarifyMultiple: () => `Ek se zyada matching entries mili hain. Kaunsi cancel karni hai?`,
      askCorrectionTarget: () => `Kaunsi entry mein sudhar (correction) karna hai?`,
      askCorrectionValue: (entrySummary) =>
        `Theek hai — "${entrySummary}" ko sudhar rahe hain. Sahi amount (ya quantity) kitni honi chahiye?`,
      correctionApplied: (summary) => `Done! ${summary}. Purana audit record safe hai.`,
      correctionNoTarget: () => `Abhi sudhar karne ke liye koi recent entry nahi hai.`,
    },
  },
  gu: {
    code: 'gu',
    label: 'Gujarati (Gujlish)',
    speechLocale: 'gu-IN',
    lexicalCues: [
      /\b(navo|navi|grahak|banavo|aapo|aapjo|aapya|aapi|didha|didhu|che|chhe|chho|ketlu|ketla|rupiya|hisab|batavo|raje|no|ni|nu|ma|mathi|aaje|kharch|umero|kari\s*do|pela|emno|emnu|thai|aa|nathi)\b/i,
    ],
    replies: {
      customerCreated: (name, code) => `Done! Navo customer ${name} (${code}) add thai gayo chhe.`,
      aliasAdded: (alias, name) => `Done! ${name} mate "${alias}" naam save kari didhu.`,
      deliveryRecorded: (name, qty, unit, product, amount) =>
        `Done! ${name} ne ${qty} ${unit} ${product} (₹${amount}) add kari didhu chhe.`,
      paymentRecorded: (name, amount, balance) =>
        `Done! ${name} na ₹${amount} jama thai gaya chhe. Baki balance: ₹${balance}.`,
      customerBalance: (name, deliveries, payments, outstanding) =>
        `${name} nu total outstanding ₹${outstanding} chhe (Total bill ₹${deliveries}, Jama ₹${payments}).`,
      askWhichCustomerBalance: () => `Kya customer nu balance jovanu chhe? Niche mathi select karo.`,
      monthlyBillSummary: (name, monthLabel, deliveries, payments, closing) =>
        `${name} (${monthLabel}): Kul kharid ₹${deliveries}, Jama ₹${payments}, Baki ₹${closing}.`,
      statementGenerated: (name, billNo, deliveries, payments, outstanding) =>
        `${name} nu statement ${billNo} taiyar chhe. Kul ₹${deliveries}, Jama ₹${payments}, Baki ₹${outstanding}.`,
      attendanceMarked: (name, statusLabel) => `Done! ${name} ni aaje "${statusLabel}" mark thai gayi chhe.`,
      attendanceSummary: (name, month, full, half, paidLeave, unpaidLeave, holiday) =>
        `${name} (${month} hazari): ${full} full day, ${half} half day, ${paidLeave} paid leave, ${unpaidLeave} unpaid leave, ${holiday} holiday.`,
      holidayAllMarked: (date) => `Done! Badha staff mate ${date} ni raja mark thai gayi chhe.`,
      employeeAdded: (name, code) => `Done! ${name} (${code}) staff ma add thai gaya chhe.`,
      employeeSalaryConfigured: (name, salaryType, amount) =>
        `Done! ${name} no ${salaryType} pagar ₹${amount} set thai gayo chhe.`,
      employeeLedgerAdded: (name, typeLabel, amount) => `Done! ${name} na khata ma ₹${amount} ${typeLabel} add kari didhu.`,
      salaryBreakdownSummary: (name, month, earned, deductions, paid, netPayable) =>
        `${name} (${month} pagar): Earned ₹${earned}, Advance/kapayel ₹${deductions}, Chukavel ₹${paid}, Baki ₹${netPayable}.`,
      productCreated: (name, price, unit) => `Done! Navi item ${name} ₹${price}/${unit} add thai gayi chhe.`,
      productUpdated: (name, price, unit) => `Done! ${name} no bhav ₹${price}/${unit} save thai gayo chhe.`,
      expenseRecorded: (desc, amount, category) => `Done! ${desc} mate ₹${amount} kharch (${category}) nondhai gayo chhe.`,
      contactSaved: (name, phone) => `Done! ${name} no mobile number ${phone} save thai gayo chhe.`,
      customerUpdated: (name) => `Done! ${name} ni details update thai gayi chhe.`,
      employeeUpdated: (name) => `Done! ${name} ni staff details update thai gayi chhe.`,
      reportSummary: (period, deliveries, payments, expenses, outstanding) =>
        `${period === 'today' ? 'Aaj no' : 'Mahina no'} report: Delivery ₹${deliveries}, Jama ₹${payments}, Kharch ₹${expenses}, Kul baki ₹${outstanding}.`,
      searchSummary: (query, custCount, empCount, txCount) =>
        `"${query}" mate ${custCount} customer, ${empCount} staff ane ${txCount} entries mali.`,
      deactivated: (kind, name) => `Done! ${name} ne active ${kind} list mathi remove karya. Junu hisab safe chhe.`,
      ambiguousPerson: (query) => `"${query}" naam thi ek karta vadhare loko chhe. Kya vyakti ni vaat chhe?`,
      personNotFound: (kind, query) => `${kind === 'customer' ? 'Customer' : 'Staff'} "${query}" aa dhandha ma malyu nathi.`,
      productNotFound: (query) => `Product "${query}" aa dhandha ma malyu nathi.`,
      confirmDeactivate: (kind, name, code) =>
        `Shu ${name} (${code}) ne ${kind === 'customer' ? 'customer' : 'staff'} list mathi remove karva chhe? Junu record safe raheshe.`,
      confirmSalary: (name, amount, breakdownNote) =>
        `Shu ${name} ne ₹${amount} pagar jama karvo chhe? Hisab: ${breakdownNote}`,
      unknownCommand: () =>
        `Samjayu nahi. Evu bolo: "Arif ne staff ma add kari do", "Rameshbhai e 500 rupiya aapi didha", ke "Pela customer nu balance batavo".`,
      cancelledAction: () => `Cancel kari didhu. Koi adhuro record save thayo nathi.`,
      nothingToCancel: () => `Haal cancel karva jevu koi pending kaam nathi.`,
      undoExecuted: (summary) => `Done! ${summary} reverse kari didhu. Junu audit record safe chhe.`,
      undoUnavailable: () => `Reverse karva mate haal koi recent transaction nathi.`,
      undoClarify: () => `Kyu recent transaction reverse karvu chhe?`,
      askCustomerName: () => `Chokkas! Nava customer nu puru naam kaho.`,
      askCustomerMobile: (name) =>
        `Done! ${name} mate setup sharu chhe. Emno mobile number aapo? (Na hoy to "skip" kaho)`,
      askCustomerAddress: (name) => `Baraabar! ${name} nu address ke route shu chhe? (Athva "skip" kaho)`,
      askCustomerBalance: (name) => `${name} nu koi junu baki balance chhe? Rakam kaho ke "skip" kaho.`,
      askCustomerNotes: (name) => `${name} mate koi note lakhvi chhe? (Save karva "skip" kaho)`,
      customerAlreadyExists: (name, code) => `${name} (${code}) pehle thi customer list ma chhe.`,
      askEmployeeName: () => `Chokkas! Nava staff nu puru naam kaho.`,
      askEmployeeMobile: (name) =>
        `Done! ${name} add thai gaya. Emno mobile number aapo? (Na hoy to "skip" kaho)`,
      askEmployeeSalaryType: (name) => `Baraabar! ${name} no pagar monthly chhe, daily, ke hourly?`,
      askEmployeeSalaryAmount: (name, salaryType) => `${name} no ${salaryType} pagar ketla rupiya chhe?`,
      askEmployeeJoiningDate: (name) => `${name} ni joining date shu chhe (YYYY-MM-DD)? Aaje mate "today" ya "skip" kaho.`,
      employeeAlreadyExists: (name, code) => `${name} (${code}) pehle thi staff list ma chhe.`,
      invalidNumberPrompt: () => `Kripya sacho number lakho (jem ke 15000), athva "cancel" kaho.`,
      guidedCancelled: () => `Cancel kari didhu. Koi adhuro record save thayo nathi.`,
      joiningDateUpdated: (name, date) => `Done! ${name} ni joining date ${date} save thai gayi chhe.`,
      askNewEmployeeWithJoiningDate: (name, date) =>
        `${name} haju staff list ma nathi. ${name} ne add kariye chhiye (joining ${date}) — emno mobile number kaho? (Athva "skip" kaho)`,
      customerFullHistory: (name, deliveries, payments, outstanding, txCount, recentSummary) =>
        `${name} no puro hisab: ${txCount} entries, Kul maal ₹${deliveries}, Jama ₹${payments}, Baki ₹${outstanding}.${recentSummary ? ` Taja entries: ${recentSummary}` : ''}`,
      undoNotFoundForFilter: (filterLabel) =>
        `"${filterLabel}" mate koi cancel thay tevi entry mali nathi. Koi record badlayo nathi.`,
      undoClarifyMultiple: () => `Ek karta vadhare matching entries mali chhe. Kai entry cancel karvi chhe?`,
      askCorrectionTarget: () => `Kai entry ma sudharo karvo chhe?`,
      askCorrectionValue: (entrySummary) =>
        `Baraabar — "${entrySummary}" sudhariye chhiye. Sacho amount (ke quantity) ketlo mukvo chhe?`,
      correctionApplied: (summary) => `Done! ${summary}. Junu audit record safe chhe.`,
      correctionNoTarget: () => `Sudharva mate haal koi recent entry nathi.`,
    },
  },
};

export const HINDI_DEVANAGARI_REPLIES: LanguagePack['replies'] = {
  customerCreated: (name, code) => `हो गया! ग्राहक ${name} (${code}) जुड़ गए हैं।`,
  aliasAdded: (alias, name) => `हो गया! ${name} के लिए "${alias}" नाम सहेजा गया।`,
  deliveryRecorded: (name, qty, unit, product, amount) =>
    `हो गया! ${name} को ${qty} ${unit} ${product} (₹${amount}) दर्ज कर दिया गया।`,
  paymentRecorded: (name, amount, balance) =>
    `हो गया! ${name} से ₹${amount} जमा हो गए। बकाया राशि: ₹${balance}।`,
  customerBalance: (name, deliveries, payments, outstanding) =>
    `${name} का कुल बकाया ₹${outstanding} है (कुल बिल ₹${deliveries}, जमा ₹${payments})।`,
  askWhichCustomerBalance: () => `किस ग्राहक का बैलेंस देखना है? नीचे से चुनें।`,
  monthlyBillSummary: (name, monthLabel, deliveries, payments, closing) =>
    `${name} (${monthLabel}): कुल बिल ₹${deliveries}, जमा ₹${payments}, बकाया ₹${closing}।`,
  statementGenerated: (name, billNo, deliveries, payments, outstanding) =>
    `${name} का स्टेटमेंट ${billNo} तैयार है। कुल ₹${deliveries}, जमा ₹${payments}, बकाया ₹${outstanding}।`,
  attendanceMarked: (name, statusLabel) => `हो गया! ${name} की आज "${statusLabel}" लग गई।`,
  attendanceSummary: (name, month, full, half, paidLeave, unpaidLeave, holiday) =>
    `${name} (${month} उपस्थिति): ${full} पूरा दिन, ${half} हाफ डे, ${paidLeave} पेड लीव, ${unpaidLeave} अनपेड लीव, ${holiday} अवकाश।`,
  holidayAllMarked: (date) => `हो गया! सभी कर्मचारियों के लिए ${date} का अवकाश दर्ज किया गया।`,
  employeeAdded: (name, code) => `हो गया! ${name} (${code}) स्टाफ में जुड़ गए।`,
  employeeSalaryConfigured: (name, salaryType, amount) =>
    `हो गया! ${name} का ${salaryType} वेतन ₹${amount} तय कर दिया गया।`,
  employeeLedgerAdded: (name, typeLabel, amount) => `हो गया! ${name} के खाते में ₹${amount} ${typeLabel} दर्ज हो गया।`,
  salaryBreakdownSummary: (name, month, earned, deductions, paid, netPayable) =>
    `${name} (${month} वेतन): अर्जित ₹${earned}, एडवांस/कटौती ₹${deductions}, भुगतान ₹${paid}, देय ₹${netPayable}।`,
  productCreated: (name, price, unit) => `हो गया! नया उत्पाद ${name} ₹${price}/${unit} पर जोड़ा गया।`,
  productUpdated: (name, price, unit) => `हो गया! ${name} की दर ₹${price}/${unit} सहेजी गई।`,
  expenseRecorded: (desc, amount, category) => `हो गया! ${desc} के लिए ₹${amount} खर्च (${category}) दर्ज किया गया।`,
  contactSaved: (name, phone) => `हो गया! ${name} का मोबाइल नंबर ${phone} सहेजा गया।`,
  customerUpdated: (name) => `हो गया! ${name} का विवरण अपडेट हो गया।`,
  employeeUpdated: (name) => `हो गया! ${name} का स्टाफ विवरण अपडेट हो गया।`,
  reportSummary: (period, deliveries, payments, expenses, outstanding) =>
    `${period === 'today' ? 'आज की' : 'मासिक'} रिपोर्ट: डिलीवरी ₹${deliveries}, जमा ₹${payments}, खर्च ₹${expenses}, कुल बकाया ₹${outstanding}।`,
  searchSummary: (query, custCount, empCount, txCount) =>
    `"${query}" के लिए ${custCount} ग्राहक, ${empCount} कर्मचारी, ${txCount} प्रविष्टियाँ मिलीं।`,
  deactivated: (kind, name) => `हो गया! ${name} को सक्रिय ${kind === 'customer' ? 'ग्राहक' : 'स्टाफ'} सूची से हटाया गया। पुराना रिकॉर्ड सुरक्षित है।`,
  ambiguousPerson: (query) => `"${query}" नाम से एक से अधिक व्यक्ति मिले। किन्हें चुनें?`,
  personNotFound: (kind, query) => `${kind === 'customer' ? 'ग्राहक' : 'कर्मचारी'} "${query}" नहीं मिला।`,
  productNotFound: (query) => `उत्पाद "${query}" इस व्यवसाय में नहीं मिला।`,
  confirmDeactivate: (kind, name, code) =>
    `क्या ${name} (${code}) को ${kind === 'customer' ? 'ग्राहक' : 'स्टाफ'} सूची से हटाना है? पुराना हिसाब सुरक्षित रहेगा।`,
  confirmSalary: (name, amount, breakdownNote) =>
    `क्या ${name} को ₹${amount} वेतन भुगतान दर्ज करें? गणना: ${breakdownNote}`,
  unknownCommand: () => `समझ नहीं आया। उदाहरण: "नया स्टाफ जोड़ो आरिफ" या "रमेशभाई को 2 लीटर अमूल गोल्ड दे दो"।`,
  cancelledAction: () => `रद्द कर दिया गया। कोई अधूरा रिकॉर्ड सहेजा नहीं गया।`,
  nothingToCancel: () => `अभी रद्द करने के लिए कोई लंबित कार्य नहीं है।`,
  undoExecuted: (summary) => `हो गया! ${summary} रिवर्स कर दिया गया। मूल ऑडिट रिकॉर्ड सुरक्षित है।`,
  undoUnavailable: () => `रिवर्स करने के लिए कोई हालिया लेन-देन उपलब्ध नहीं है।`,
  undoClarify: () => `कौनसी हालिया प्रविष्टि रिवर्स करनी है?`,
  askCustomerName: () => `जी! नए ग्राहक का पूरा नाम बताएं।`,
  askCustomerMobile: (name) => `${name} को जोड़ रहे हैं। उनका मोबाइल नंबर बताएं? (या "skip" बोलें)`,
  askCustomerAddress: (name) => `ठीक है! ${name} का पता या रूट क्या है? (या "skip" बोलें)`,
  askCustomerBalance: (name) => `क्या ${name} का कोई शुरुआती बकाया है? राशि बताएं या "skip" बोलें।`,
  askCustomerNotes: (name) => `${name} के लिए कोई टिप्पणी जोड़नी है? (सहेजने के लिए "skip" बोलें)`,
  customerAlreadyExists: (name, code) => `ग्राहक ${name} (${code}) पहले से मौजूद हैं।`,
  askEmployeeName: () => `जी! नए कर्मचारी का पूरा नाम बताएं।`,
  askEmployeeMobile: (name) => `${name} को स्टाफ में जोड़ रहे हैं। उनका मोबाइल नंबर बताएं? (या "skip" बोलें)`,
  askEmployeeSalaryType: (name) => `ठीक है! ${name} का वेतन monthly, daily, या hourly होगा?`,
  askEmployeeSalaryAmount: (name, salaryType) => `${name} का ${salaryType} वेतन कितने रुपये रहेगा?`,
  askEmployeeJoiningDate: (name) => `${name} की जॉइनिंग तिथि क्या है (YYYY-MM-DD)? आज के लिए "today" या "skip" बोलें।`,
  employeeAlreadyExists: (name, code) => `कर्मचारी ${name} (${code}) पहले से मौजूद हैं।`,
  invalidNumberPrompt: () => `कृपया सही संख्या लिखें (जैसे 15000), या "cancel" बोलें।`,
  guidedCancelled: () => `रद्द कर दिया गया। कोई अधूरा रिकॉर्ड सहेजा नहीं गया।`,
  joiningDateUpdated: (name, date) => `हो गया! ${name} की जॉइनिंग तिथि ${date} सहेजी गई।`,
  askNewEmployeeWithJoiningDate: (name, date) =>
    `${name} अभी स्टाफ सूची में नहीं हैं। ${name} को जोड़ रहे हैं (जॉइनिंग ${date}) — उनका मोबाइल नंबर बताएं? (या "skip" बोलें)`,
  customerFullHistory: (name, deliveries, payments, outstanding, txCount, recentSummary) =>
    `${name} का पूरा हिसाब: ${txCount} प्रविष्टियाँ, कुल डिलीवरी ₹${deliveries}, जमा ₹${payments}, बकाया ₹${outstanding}।${recentSummary ? ` हाल की प्रविष्टियाँ: ${recentSummary}` : ''}`,
  undoNotFoundForFilter: (filterLabel) =>
    `"${filterLabel}" के लिए कोई रिवर्स करने योग्य प्रविष्टि नहीं मिली। कोई रिकॉर्ड नहीं बदला गया।`,
  undoClarifyMultiple: () => `एक से अधिक प्रविष्टियाँ मिली हैं। कौनसी रद्द करनी है?`,
  askCorrectionTarget: () => `किस प्रविष्टि में सुधार करना है?`,
  askCorrectionValue: (entrySummary) =>
    `ठीक है — "${entrySummary}" में सुधार कर रहे हैं। सही राशि (या मात्रा) क्या होनी चाहिए?`,
  correctionApplied: (summary) => `हो गया! ${summary}। मूल ऑडिट रिकॉर्ड सुरक्षित है।`,
  correctionNoTarget: () => `सुधार करने के लिए अभी कोई हालिया प्रविष्टि नहीं है।`,
};

export function normalizeDigits(text: string): string {
  const devanagari = '०१२३४५६७८९';
  const gujarati = '૦૧૨૩૪૫૬૭૮૯';
  return text
    .replace(/[०-९]/g, (d) => String(devanagari.indexOf(d)))
    .replace(/[૦-૯]/g, (d) => String(gujarati.indexOf(d)));
}

const GU_STRONG_RE =
  /\b(navo|navi|grahak|banavo|aapo|aapjo|aapya|aapi|didha|didhu|che|chhe|chho|ketlu|ketla|ketlo|rupiya|hisab|batavo|raje|no|ni|nu|ma|mathi|aaje|kharch|umero|kari\s*do|pela|emno|emnu|thai|aa\s+command|nathi|sathe|nakho|mukho|lakhjo|lakho|hati|hato|aapvano)\b/gi;
const GU_ERGATIVE_RE = /\b[a-z]+\s+e\s+\d/gi;

const HI_STRONG_RE =
  /\b(naya|nayi|khata|banao|banaye|de\s*do|de\s*dena|de\s*diya|de\s*diye|dena|deni|kar\s*do|laga\s*do|aaj|kal|chutti|par\s*hain|hai|hain|hua|hisaab|pura|poora|batao|dikhao|rupaye|rupee|rupaiye|diya|liya|ka|ki|ko|ke|mein|se|jodo|likho|kharch|pichla|hata\s*do|galat|dala|tha|thi|usko|kari|rehne\s*do|nahi|unka|unki|abhi|nikalo|bana\s*do|kitni|kitna)\b/gi;
const HI_SHARED_KARO_RE = /\b(karo|ne|naam)\b/gi;

export function detectLanguage(text: string): LanguageCode {
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';

  const guMatches = (text.match(GU_STRONG_RE)?.length ?? 0) * 2 + (text.match(GU_ERGATIVE_RE)?.length ?? 0) * 2;
  const hiStrongMatches = (text.match(HI_STRONG_RE)?.length ?? 0) * 2;
  const sharedMatches = (text.match(HI_SHARED_KARO_RE)?.length ?? 0) * 0.5;

  const guScore = guMatches;
  const hiScore = hiStrongMatches + sharedMatches;

  if (guScore > hiScore && guScore >= 2) return 'gu';
  if (hiScore >= 1.5 || (hiStrongMatches > 0 && hiStrongMatches >= guScore)) return 'hi';
  if (guScore > 0) return 'gu';
  if (hiScore > 0) return 'hi';
  return 'en';
}

export function detectReplyScript(text: string): ReplyScript {
  return /[\u0900-\u097F]/.test(text) ? 'devanagari' : 'latin';
}

export function getLanguagePack(code: LanguageCode, script: ReplyScript = 'latin'): LanguagePack {
  const base = LANGUAGE_PACKS[code] ?? LANGUAGE_PACKS.en;
  if (code === 'hi' && script === 'devanagari') {
    return { ...base, replies: HINDI_DEVANAGARI_REPLIES };
  }
  return base;
}
