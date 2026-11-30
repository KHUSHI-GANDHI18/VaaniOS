export type UILanguage = 'en' | 'hi';

export interface TranslationDictionary {
  app: {
    brandSubtitle: string;
    startingWorkspace: string;
    connectionError: string;
    unableToStart: string;
    retry: string;
    refresh: string;
    businessOperations: string;
    isolatedLedgerMemory: string;
    selectBusiness: string;
    businessFallback: string;
    offlineBanner: string;
    failedLoadData: string;
  };
  nav: {
    dashboard: string;
    customers: string;
    employees: string;
    assistant: string;
    settings: string;
  };
  language: {
    label: string;
    english: string;
    hindi: string;
    hint: string;
  };
  pwa: {
    installApp: string;
    installShort: string;
    installGuideTitle: string;
    iosStep1: string;
    iosStep2: string;
    iosStep3: string;
    androidStep1: string;
    androidStep2: string;
    androidStep3: string;
    androidTip: string;
    gotIt: string;
  };
  dashboard: {
    activeCustomers: string;
    totalProfiles: string;
    activeStaff: string;
    markedToday: string;
    todaysDeliveries: string;
    collectedToday: string;
    totalOutstanding: string;
    acrossLedgers: string;
    recentActivity: string;
    viewLedgers: string;
    noTransactions: string;
    paymentReceived: string;
    outstandingDues: string;
    businessMemoryLink: string;
    noCustomersYet: string;
    todaysStaffStatus: string;
    quickVoiceHint: string;
  };
  assistant: {
    vaaniName: string;
    activationGreeting: string;
    title: string;
    subtitle: string;
    speechLangLabel: string;
    speechHi: string;
    speechGu: string;
    speechEn: string;
    autoModeOn: string;
    autoModeOff: string;
    autoModeTitle: string;
    placeholder: string;
    micUnavailable: string;
    micListening: string;
    micButton: string;
    tapMicPrompt: string;
    listeningGreeting: string;
    listeningSubtext: string;
    keyboardReadyGreeting: string;
    keyboardReadySubtext: string;
    stopListening: string;
    send: string;
    processing: string;
    examplesHeading: string;
    confirmAction: string;
    cancel: string;
    actionCancelled: string;
    failedCommand: string;
    wakeToggleLabel: string;
    wakeActiveLabel: string;
    wakeForegroundNote: string;
    wakeUnsupportedNote: string;
    wakeTriggeredGreeting: string;
    permDeniedTitle: string;
    permDeniedBody: string;
    permRetryBtn: string;
    noAudioRecordedNote: string;
    aiActiveLabel: string;
    aiFallbackLabel: string;
    reviewBeforeSendLabel: string;
    lowConfidenceWarning: string;
    reviewTranscriptBanner: string;
    sendNowBtn: string;
    clearTranscriptBtn: string;
    recordAudioBtn: string;
    stopTranscribeBtn: string;
    transcribingLabel: string;
    recordingAudioSubtext: string;
    detectedLangLabel: string;
    examples: Array<{ label: string; cmd: string }>;
  };
  customers: {
    tabCustomers: string;
    tabProducts: string;
    newCustomer: string;
    createTitle: string;
    fullNamePlaceholder: string;
    preferredNamePlaceholder: string;
    phonePlaceholder: string;
    addressPlaceholder: string;
    saveCustomerBtn: string;
    searchPlaceholder: string;
    noMatchingCustomers: string;
    inactiveTag: string;
    dueLabel: string;
    settledLabel: string;
    selectPrompt: string;
    loadingLedger: string;
    activeStatus: string;
    deactivatedStatus: string;
    preferredPrefix: string;
    editBtn: string;
    deactivateBtn: string;
    reactivateBtn: string;
    saveBtn: string;
    cancelBtn: string;
    totalBilled: string;
    totalPaid: string;
    outstanding: string;
    logDeliveryTitle: string;
    addDeliveryBtn: string;
    recordPaymentTitle: string;
    paymentAmountPlaceholder: string;
    savePaymentBtn: string;
    monthlyBillTitle: string;
    calculateBillBtn: string;
    openingLabel: string;
    monthDeliveriesLabel: string;
    monthPaidLabel: string;
    closingDueLabel: string;
    ledgerHistoryTitle: string;
    entriesUnit: string;
    emptyLedger: string;
    paymentEntryTitle: string;
    addProductTitle: string;
    productNamePlaceholder: string;
    productPricePlaceholder: string;
    saveProductBtn: string;
    unitLabel: string;
    editRateBtn: string;
    emptyProducts: string;
    notesPlaceholder: string;
    openingBalancePlaceholder: string;
    adjustmentEntryTitle: string;
    units: Record<'litre' | 'pack' | 'kg' | 'piece' | 'bottle', string>;
    months: string[];
    // Feedback & confirmation
    addedCustomer: (name: string, code: string) => string;
    updatedCustomer: string;
    deactivatedCustomer: (name: string) => string;
    reactivatedCustomer: (name: string) => string;
    confirmDeactivateTitle: string;
    confirmDeactivateBody: (name: string) => string;
    deliverySaved: string;
    paymentSaved: string;
    productSaved: string;
    productUpdated: string;
    undoneMessage: string;
  };
  employees: {
    title: string;
    subtitle: string;
    addEmployeeBtn: string;
    searchPlaceholder: string;
    noMatchingEmployees: string;
    fullNamePlaceholder: string;
    rolePlaceholder: string;
    salaryPlaceholder: string;
    phonePlaceholder: string;
    addBtn: string;
    perMonth: string;
    inactiveTag: string;
    selectPrompt: string;
    activeStatus: string;
    deactivatedStatus: string;
    deactivateBtn: string;
    reactivateBtn: string;
    attendanceTitle: string;
    advancesDeductionsTitle: string;
    salaryPaidTitle: string;
    netPayableTitle: string;
    monthlyBaseSalaryTitle: string;
    saveBtn: string;
    recordEntryTitle: string;
    amountPlaceholder: string;
    notesPlaceholder: string;
    saveEntryBtn: string;
    attendanceLogTitle: string;
    noAttendanceYet: string;
    salaryHistoryTitle: string;
    noSalaryEntriesYet: string;
    statuses: Record<'full_day' | 'half_day' | 'paid_leave' | 'unpaid_leave' | 'leave' | 'holiday' | 'weekly_off' | 'unmarked', string>;
    entryTypes: Record<'advance' | 'deduction' | 'salary_paid' | 'bonus', string>;
    salaryTypes: Record<'monthly' | 'daily' | 'hourly', string>;
    payrollRulesTitle: string;
    salaryTypeLabel: string;
    salaryRateLabel: string;
    joiningDateLabel: string;
    weeklyOffDayLabel: string;
    paidLeaveAllowanceLabel: string;
    halfDayFactorLabel: string;
    workingDaysLabel: string;
    payrollBreakdownTitle: string;
    earnedSalaryLabel: string;
    leaveDeductionLabel: string;
    halfDayDeductionLabel: string;
    reviewBeforePayHint: string;
    attendanceSaved: (label: string) => string;
    addedEmployee: (name: string, code: string) => string;
    entrySaved: (label: string) => string;
    salaryUpdated: string;
    deactivatedEmployee: (name: string) => string;
    reactivatedEmployee: (name: string) => string;
    confirmDeactivateTitle: string;
    confirmDeactivateBody: (name: string) => string;
    undoneMessage: string;
  };
  memory: {
    title: string;
    subtitlePrefix: string;
    subtitleSuffix: string;
    searchPlaceholder: string;
    customersHeading: string;
    employeesHeading: string;
    emptySection: string;
    preferredPrefix: string;
    inactiveTag: string;
    removeAliasTitle: string;
    addAliasPlaceholder: string;
    addBtn: string;
    confirmRemoveAliasTitle: string;
    confirmRemoveAliasBody: (alias: string, name: string) => string;
    aliasAdded: (alias: string) => string;
    aliasRemoved: (alias: string) => string;
  };
  settings: {
    title: string;
    subtitle: string;
    languageSectionTitle: string;
    languageSectionDesc: string;
    businessSectionTitle: string;
    businessSectionDesc: string;
    accountSectionTitle: string;
    signedInAs: string;
    businessesTab: string;
    signInTab: string;
    newAccountTab: string;
    isolatedData: string;
    createBusinessTitle: string;
    businessNamePlaceholder: string;
    addBusinessBtn: string;
    businessTypes: Record<'dairy' | 'grocery' | 'retail', string>;
    emailPlaceholder: string;
    passwordPlaceholder: string;
    signInBtn: string;
    useDemoBtn: string;
    ownerNamePlaceholder: string;
    firstBizPlaceholder: string;
    emailAddressPlaceholder: string;
    minPasswordPlaceholder: string;
    createAccountBtn: string;
    appSectionTitle: string;
    appSectionDesc: string;
    onlineLabel: string;
    offlineLabel: string;
    businessSwitched: string;
    businessCreated: string;
    signedInSuccess: string;
  };
  common: {
    undo: string;
    confirm: string;
    cancel: string;
    close: string;
    loading: string;
    errorGeneric: string;
  };
  history: {
    tabAssistant: string;
    tabHistory: string;
    inspectAudit: string;
    title: string;
    subtitle: string;
    privacyNotice: string;
    searchPlaceholder: string;
    dateFromLabel: string;
    dateToLabel: string;
    allCustomers: string;
    allEmployees: string;
    allActions: string;
    allStatuses: string;
    disputedOnly: string;
    clearFilters: string;
    emptyHistory: string;
    originalCommand: string;
    interpretedAction: string;
    savedResult: string;
    transactionRef: string;
    beforeAfterTitle: string;
    beforeLabel: string;
    afterLabel: string;
    sideBySideTitle: string;
    commandPanelTitle: string;
    savedRecordPanelTitle: string;
    noLinkedRecord: string;
    correctionsTimelineTitle: string;
    noCorrections: string;
    correctedBy: string;
    reasonLabel: string;
    flagDisputeBtn: string;
    disputeReasonPlaceholder: string;
    submitDisputeBtn: string;
    resolveDisputeBtn: string;
    resolutionNotePlaceholder: string;
    disputedTag: string;
    resolvedTag: string;
    statuses: Record<'executed' | 'needs_clarification' | 'needs_confirmation' | 'error', string>;
    sources: Record<'voice' | 'manual' | 'correction' | 'billing', string>;
    disputeSaved: string;
    viewByPerson: string;
    viewAllCommands: string;
    customersGroup: string;
    employeesGroup: string;
    personSearchPlaceholder: string;
    actionsCountLabel: string;
    lastActivityLabel: string;
    backToPeople: string;
    emptyPersonTimeline: string;
    inactiveLabel: string;
    staffRoleLabel: string;
    todayStatusLabel: string;
    salaryRateLabel: string;
    disputedCountLabel: string;
    noRecentActivity: string;
  };
  contacts: {
    sectionTitle: string;
    optionalHint: string;
    emptyContacts: string;
    addContactBtn: string;
    contactNamePlaceholder: string;
    countryCodeLabel: string;
    mobilePlaceholder: string;
    emailPlaceholder: string;
    contactTypeLabel: string;
    verificationLabel: string;
    primaryLabel: string;
    setPrimary: string;
    revealContact: string;
    hideContact: string;
    saveContactBtn: string;
    removeContactBtn: string;
    contactSaved: string;
    contactRemoved: string;
    types: Record<'primary' | 'billing' | 'family' | 'alternate' | 'emergency', string>;
    verifications: Record<'unverified' | 'pending' | 'verified', string>;
  };
  bills: {
    monthlyTab: string;
    customRangeTab: string;
    startDateLabel: string;
    endDateLabel: string;
    generateStatementBtn: string;
    savedStatementsTitle: string;
    reviewShareBtn: string;
    modalTitle: string;
    billNumberLabel: string;
    businessLabel: string;
    customerLabel: string;
    billingPeriodLabel: string;
    generatedDateLabel: string;
    previousBalanceLabel: string;
    deliveriesTotalLabel: string;
    paymentsReceivedLabel: string;
    currentOutstandingLabel: string;
    dateCol: string;
    itemCol: string;
    qtyCol: string;
    rateCol: string;
    amountCol: string;
    paymentRowLabel: string;
    noItemsInPeriod: string;
    approvalCheckbox: string;
    approvalRequiredHint: string;
    downloadPdfBtn: string;
    printBtn: string;
    copyMessageBtn: string;
    copiedMessage: string;
    nativeShareBtn: string;
    whatsappShareBtn: string;
    smsShareBtn: string;
    noMobileShareHint: string;
  };
  corrections: {
    correctBtn: string;
    modalTitle: string;
    immutableNotice: string;
    quantityLabel: string;
    unitPriceLabel: string;
    amountLabel: string;
    dateLabel: string;
    entryTypeLabel: string;
    notesLabel: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    saveCorrectionBtn: string;
    correctionSaved: string;
  };
  privacy: {
    sectionTitle: string;
    sectionDesc: string;
    points: string[];
  };
  chat: {
    welcomeGreeting: string;
    welcomeSubtext: string;
    speakingLabel: string;
    stopSpeakingBtn: string;
    ttsOn: string;
    ttsOff: string;
    skipBtn: string;
    cancelFlowBtn: string;
    youLabel: string;
    reviewStatementBtn: string;
    payrollPreviewTitle: string;
    netPayableLabel: string;
    activeSetupBanner: string;
    replayBtn: string;
    customerHistoryTitle: string;
  };
  onboarding: {
    splashTagline: string;
    welcomeTitle: string;
    welcomeDesc: string;
    chooseLangTitle: string;
    getStartedBtn: string;
    demoQuickBtn: string;
    signInTitle: string;
    registerTitle: string;
    businessSetupTitle: string;
    enterWorkspaceBtn: string;
    backBtn: string;
  };
  expenses: {
    title: string;
    addBtn: string;
    descPlaceholder: string;
    amountPlaceholder: string;
    emptyExpenses: string;
    todayExpenses: string;
    monthlyReportTitle: string;
    netCashflowLabel: string;
    savedMessage: string;
    categories: Record<'general' | 'supplies' | 'transport' | 'rent' | 'utilities', string>;
  };
  tts: {
    sectionTitle: string;
    sectionDesc: string;
    voiceSettingsBtn: string;
    voiceLabel: string;
    autoVoiceOption: string;
    aiVoiceGroupLabel: string;
    deviceVoiceGroupLabel: string;
    speedLabel: string;
    testVoiceBtn: string;
    samplePhrase: string;
    fallbackNotice: string;
    noVoicesFound: string;
  };
}

export const TRANSLATIONS: Record<UILanguage, TranslationDictionary> = {
  en: {
    app: {
      brandSubtitle: 'Voice Business Operations',
      startingWorkspace: 'Starting voice business workspace…',
      connectionError: 'Connection Error',
      unableToStart: 'Unable to start demo workspace.',
      retry: 'Retry',
      refresh: 'Refresh',
      businessOperations: 'operations',
      isolatedLedgerMemory: 'Isolated ledger & memory',
      selectBusiness: 'Select Business',
      businessFallback: 'Business',
      offlineBanner: 'Offline — Cached view active. Reconnect to save new records.',
      failedLoadData: 'Failed to load business data',
    },
    nav: {
      dashboard: 'Dashboard',
      customers: 'Customers',
      employees: 'Employees',
      assistant: 'Assistant',
      settings: 'Settings',
    },
    language: {
      label: 'App Language',
      english: 'English',
      hindi: 'हिंदी',
      hint: 'Switch interface language anytime without affecting your voice commands or business records.',
    },
    pwa: {
      installApp: 'Install App',
      installShort: 'Install',
      installGuideTitle: 'Install VaaniOS on Phone',
      iosStep1: '1. Tap the Share button in Safari.',
      iosStep2: '2. Scroll down and tap Add to Home Screen.',
      iosStep3: '3. Tap Add to launch VaaniOS fullscreen.',
      androidStep1: '1. Open this site in Chrome on Android.',
      androidStep2: '2. Tap the browser menu (⋮) in the top-right corner.',
      androidStep3: '3. Tap Install app or Add to Home screen.',
      androidTip: 'Tip: Over local Wi-Fi, use Chrome menu → Install app or adb reverse port forwarding for one-tap install.',
      gotIt: 'Got it',
    },
    dashboard: {
      activeCustomers: 'Active Customers',
      totalProfiles: 'total profiles',
      activeStaff: 'Active Staff',
      markedToday: 'marked today',
      todaysDeliveries: "Today's Deliveries",
      collectedToday: 'collected today',
      totalOutstanding: 'Total Outstanding',
      acrossLedgers: 'Across customer ledgers',
      recentActivity: 'Recent Activity',
      viewLedgers: 'View ledgers',
      noTransactions: 'No transactions recorded yet for this business.',
      paymentReceived: 'Payment received',
      outstandingDues: 'Outstanding Dues',
      businessMemoryLink: 'Aliases & Memory',
      noCustomersYet: 'No customers yet.',
      todaysStaffStatus: "Today's Staff Status",
      quickVoiceHint: 'Quick voice command',
    },
    assistant: {
      vaaniName: 'Vaani',
      activationGreeting: 'Hey Vaani',
      title: 'Vaani — Voice Assistant',
      subtitle: 'Tap the mic to speak, or use Android keyboard voice typing / Wispr Flow · Hindi, English & Hinglish',
      speechLangLabel: 'Speech recognition language',
      speechHi: 'Hindi (hi-IN)',
      speechGu: 'Gujarati (gu-IN)',
      speechEn: 'English (en-IN)',
      autoModeOn: 'Auto Mode: On',
      autoModeOff: 'Auto Mode: Off',
      autoModeTitle: 'Auto Mode executes routine commands immediately and asks before sensitive actions',
      placeholder: 'Speak or dictate in Hindi, English, or Hinglish: "Rameshbhai ko 2 litre Amul Gold de do" or "Give 1 litre Amul Taaza to Meena"',
      micUnavailable: 'Browser speech recognition is unavailable here. Use your Android keyboard mic or Wispr Flow directly in the focused box below.',
      micListening: 'Stop Listening',
      micButton: 'Tap to Speak',
      tapMicPrompt: 'Tap microphone to speak or focus voice keyboard',
      listeningGreeting: "I'm listening",
      listeningSubtext: 'Speak naturally in Hindi, English, or Gujarati…',
      keyboardReadyGreeting: 'Input focused — ready for voice typing',
      keyboardReadySubtext: 'Tap your Android keyboard mic or Wispr Flow, then tap Send.',
      stopListening: 'Stop Listening',
      send: 'Send',
      processing: 'Processing…',
      examplesHeading: 'Tap to test Hindi, English & Hinglish commands',
      confirmAction: 'Confirm Action',
      cancel: 'Cancel',
      actionCancelled: 'Action cancelled.',
      failedCommand: 'Failed to execute command',
      wakeToggleLabel: 'Hey Vaani (Experimental)',
      wakeActiveLabel: 'Listening for "Hey Vaani"',
      wakeForegroundNote: 'Experimental foreground-only detection while this screen stays open. Does not run in the background; no audio is recorded or uploaded.',
      wakeUnsupportedNote: 'Experimental "Hey Vaani" wake phrase requires browser speech recognition support. Tap the microphone button anytime to speak or dictate.',
      wakeTriggeredGreeting: 'Hey Vaani heard — I’m listening',
      permDeniedTitle: 'Microphone access is blocked',
      permDeniedBody: 'Enable microphone permission in browser/Android site settings to use live voice capture, or dictate right away with your Android keyboard mic / Wispr Flow.',
      permRetryBtn: 'Retry Mic',
      noAudioRecordedNote: 'Live speech stays in your browser; only your text command is saved.',
      aiActiveLabel: 'Gemini AI Active',
      aiFallbackLabel: 'Offline / Deterministic Fallback',
      reviewBeforeSendLabel: 'Review before send',
      lowConfidenceWarning: 'Speech recognition confidence was low — please review or edit before sending.',
      reviewTranscriptBanner: 'Transcript captured — review or edit below, then tap Send.',
      sendNowBtn: 'Send Now',
      clearTranscriptBtn: 'Clear',
      recordAudioBtn: 'AI Audio Mic',
      stopTranscribeBtn: 'Stop & Transcribe',
      transcribingLabel: 'Transcribing Hindi / Gujarati / English audio…',
      recordingAudioSubtext: 'Recording voice clip — tap Stop & Transcribe when done.',
      detectedLangLabel: 'Detected',
      examples: [
        { label: 'Hinglish Delivery', cmd: 'Rameshbhai ko 2 litre Amul Gold de do.' },
        { label: 'Hindi Unicode', cmd: 'रमेशभाई को 2 लीटर अमूल गोल्ड दे दो।' },
        { label: 'English Delivery', cmd: 'Give 1 litre Amul Taaza to Meena.' },
        { label: 'Payment (HI)', cmd: 'Rameshbhai ne 500 rupaye de diye.' },
        { label: 'Monthly Bill', cmd: 'Rameshbhai ka November ka hisaab batao.' },
        { label: 'New Customer', cmd: 'Naya customer khata banao Sureshbhai Patel.' },
        { label: 'Staff Leave', cmd: 'Ramu kaka aaj chutti par hain.' },
        { label: 'Half Day', cmd: 'Dinesh ki half day mark kar do.' },
        { label: 'Advance', cmd: 'Dinesh ko 2000 advance diya.' },
        { label: 'Ambiguity Test', cmd: 'Kiran ko 1 litre Amul Gold de do.' },
      ],
    },
    customers: {
      tabCustomers: 'Customers',
      tabProducts: 'Products & Rates',
      newCustomer: 'New Customer',
      createTitle: 'Create Customer Khata',
      fullNamePlaceholder: 'Full name (e.g. Sureshbhai Patel)',
      preferredNamePlaceholder: 'Preferred name',
      phonePlaceholder: 'Phone',
      addressPlaceholder: 'Address / Route',
      saveCustomerBtn: 'Save Customer & Empty Ledger',
      searchPlaceholder: 'Search customer, alias, or CUST ID…',
      noMatchingCustomers: 'No matching customers found.',
      inactiveTag: 'Inactive',
      dueLabel: 'Due',
      settledLabel: 'Settled',
      selectPrompt: 'Select a customer to view deliveries, payments, historical rates, and monthly billing.',
      loadingLedger: 'Loading customer ledger…',
      activeStatus: 'Active',
      deactivatedStatus: 'Deactivated',
      preferredPrefix: 'Preferred',
      editBtn: 'Edit',
      deactivateBtn: 'Deactivate',
      reactivateBtn: 'Reactivate',
      saveBtn: 'Save',
      cancelBtn: 'Cancel',
      totalBilled: 'Total Billed',
      totalPaid: 'Total Paid',
      outstanding: 'Outstanding',
      logDeliveryTitle: 'Log Delivery',
      addDeliveryBtn: 'Add Delivery',
      recordPaymentTitle: 'Record Payment',
      paymentAmountPlaceholder: 'Amount received (₹)',
      savePaymentBtn: 'Save Payment',
      monthlyBillTitle: 'Monthly Bill Cycle Calculation',
      calculateBillBtn: 'Calculate Bill',
      openingLabel: 'Opening',
      monthDeliveriesLabel: 'Month Deliveries',
      monthPaidLabel: 'Month Paid',
      closingDueLabel: 'Closing Due',
      ledgerHistoryTitle: 'Ledger History',
      entriesUnit: 'entries',
      emptyLedger: 'Empty ledger. Deliveries and payments will appear here.',
      paymentEntryTitle: 'Payment Received',
      addProductTitle: 'Add Dairy / Store Product',
      productNamePlaceholder: 'Product name (e.g. Amul Gold)',
      productPricePlaceholder: 'Price (₹)',
      saveProductBtn: 'Save Product',
      unitLabel: 'Unit',
      editRateBtn: 'Edit Rate',
      emptyProducts: 'No products added yet. Add your first product to start recording deliveries.',
      notesPlaceholder: 'Notes (optional)',
      openingBalancePlaceholder: 'Starting balance ₹ (0 default)',
      adjustmentEntryTitle: 'Opening / Adjustment',
      units: {
        litre: 'litre',
        pack: 'pack',
        kg: 'kg',
        piece: 'piece',
        bottle: 'bottle',
      },
      months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      addedCustomer: (name, code) => `Added ${name} (${code}) with an empty ledger.`,
      updatedCustomer: 'Customer details updated.',
      deactivatedCustomer: (name) => `${name} deactivated. History preserved.`,
      reactivatedCustomer: (name) => `${name} reactivated.`,
      confirmDeactivateTitle: 'Deactivate Customer?',
      confirmDeactivateBody: (name) =>
        `Deactivate ${name}? All past deliveries, payments, and monthly bills will remain preserved.`,
      deliverySaved: 'Delivery saved to ledger.',
      paymentSaved: 'Payment recorded in ledger.',
      productSaved: 'Product saved. Existing transactions retain their original rates.',
      productUpdated: 'Product rate updated for future deliveries. Past transactions remain unchanged.',
      undoneMessage: 'Action undone and database updated.',
    },
    employees: {
      title: 'Staff Attendance & Payroll',
      subtitle: 'Search staff, mark daily shifts, and track advances, deductions, and salary history',
      addEmployeeBtn: 'Add Employee',
      searchPlaceholder: 'Search employee, role, alias, or EMP ID…',
      noMatchingEmployees: 'No matching employees found.',
      fullNamePlaceholder: 'Full name',
      rolePlaceholder: 'Role',
      salaryPlaceholder: 'Monthly Salary (₹)',
      phonePlaceholder: 'Phone',
      addBtn: 'Add',
      perMonth: '/mo',
      inactiveTag: 'Inactive',
      selectPrompt: 'Select an employee to view attendance, advances, and salary calculation.',
      activeStatus: 'Active',
      deactivatedStatus: 'Deactivated',
      deactivateBtn: 'Deactivate',
      reactivateBtn: 'Reactivate',
      attendanceTitle: 'Attendance',
      advancesDeductionsTitle: 'Advances & Ded.',
      salaryPaidTitle: 'Salary Paid',
      netPayableTitle: 'Net Payable',
      monthlyBaseSalaryTitle: 'Monthly Base Salary (₹)',
      saveBtn: 'Save',
      recordEntryTitle: 'Record Advance / Payout',
      amountPlaceholder: '₹ Amount',
      notesPlaceholder: 'Notes (optional)',
      saveEntryBtn: 'Save Payroll Entry',
      attendanceLogTitle: 'Attendance Log',
      noAttendanceYet: 'No attendance records yet.',
      salaryHistoryTitle: 'Advances & Salary History',
      noSalaryEntriesYet: 'No payment entries yet.',
      statuses: {
        full_day: 'Full Day',
        half_day: 'Half Day',
        paid_leave: 'Paid Leave',
        unpaid_leave: 'Unpaid Leave',
        leave: 'Leave',
        holiday: 'Holiday',
        weekly_off: 'Weekly Off',
        unmarked: 'Not Marked',
      },
      entryTypes: {
        advance: 'Advance',
        deduction: 'Deduction',
        salary_paid: 'Pay Salary',
        bonus: 'Bonus',
      },
      salaryTypes: {
        monthly: 'Monthly',
        daily: 'Daily',
        hourly: 'Hourly',
      },
      payrollRulesTitle: 'Configurable Payroll Rules',
      salaryTypeLabel: 'Salary Type',
      salaryRateLabel: 'Salary Rate (₹)',
      joiningDateLabel: 'Joining Date',
      weeklyOffDayLabel: 'Weekly Off Day',
      paidLeaveAllowanceLabel: 'Paid Leave / mo',
      halfDayFactorLabel: 'Half-Day Credit',
      workingDaysLabel: 'Working Days / mo',
      payrollBreakdownTitle: 'Explicit Salary Calculation Breakdown',
      earnedSalaryLabel: 'Earned Salary',
      leaveDeductionLabel: 'Unpaid Leave Ded.',
      halfDayDeductionLabel: 'Half-Day Ded.',
      reviewBeforePayHint: 'Review the breakdown above before recording a salary payment.',
      attendanceSaved: (label) => `Attendance saved: ${label}.`,
      addedEmployee: (name, code) => `Added employee ${name} (${code}).`,
      entrySaved: (label) => `Recorded ${label} entry.`,
      salaryUpdated: 'Payroll rules and salary rate updated.',
      deactivatedEmployee: (name) => `${name} deactivated. History preserved.`,
      reactivatedEmployee: (name) => `${name} reactivated.`,
      confirmDeactivateTitle: 'Deactivate Employee?',
      confirmDeactivateBody: (name) =>
        `Deactivate ${name}? Their attendance and salary payment history will remain safe.`,
      undoneMessage: 'Action undone and database updated.',
    },
    memory: {
      title: 'Business Memory & Voice Aliases',
      subtitlePrefix: 'Isolated to',
      subtitleSuffix: 'Permanent IDs and approved voice aliases',
      searchPlaceholder: 'Search name, alias, or permanent ID…',
      customersHeading: 'Customers',
      employeesHeading: 'Staff & Employees',
      emptySection: 'No matching identities in this business.',
      preferredPrefix: 'Preferred',
      inactiveTag: 'Inactive',
      removeAliasTitle: 'Remove alias',
      addAliasPlaceholder: 'Add approved voice alias (e.g. Rameshbhai)',
      addBtn: 'Add',
      confirmRemoveAliasTitle: 'Remove Approved Alias?',
      confirmRemoveAliasBody: (alias, name) =>
        `Remove voice alias "${alias}" from ${name}? You can undo this right away.`,
      aliasAdded: (alias) => `Saved approved alias "${alias}".`,
      aliasRemoved: (alias) => `Removed alias "${alias}".`,
    },
    settings: {
      title: 'Settings & Business Profile',
      subtitle: 'Manage app language, isolated businesses, owner account, and voice memory aliases',
      languageSectionTitle: 'Interface Language',
      languageSectionDesc: 'Updates all menus, dashboards, forms, and notifications immediately without altering any records.',
      businessSectionTitle: 'Businesses & Multi-Store Isolation',
      businessSectionDesc: 'Switch between your businesses or create a new isolated ledger.',
      accountSectionTitle: 'Owner Account',
      signedInAs: 'Signed in as',
      businessesTab: 'Businesses',
      signInTab: 'Sign In',
      newAccountTab: 'New Account',
      isolatedData: 'Isolated Data',
      createBusinessTitle: 'Create New Isolated Business',
      businessNamePlaceholder: 'Business name',
      addBusinessBtn: 'Add Business',
      businessTypes: {
        dairy: 'Dairy',
        grocery: 'Grocery',
        retail: 'Retail',
      },
      emailPlaceholder: 'Email (demo: owner@vaanios.local)',
      passwordPlaceholder: 'Password (demo: demo1234)',
      signInBtn: 'Sign In',
      useDemoBtn: 'Use Demo Mode',
      ownerNamePlaceholder: 'Owner full name',
      firstBizPlaceholder: 'First business name (e.g. Anand Dairy)',
      emailAddressPlaceholder: 'Email address',
      minPasswordPlaceholder: 'Password (min 6 characters)',
      createAccountBtn: 'Create Owner Account',
      appSectionTitle: 'Install & Connectivity',
      appSectionDesc: 'Install VaaniOS to your Android or iPhone home screen for full-screen daily operations.',
      onlineLabel: 'Connected to database',
      offlineLabel: 'Offline mode active',
      businessSwitched: 'Switched active business.',
      businessCreated: 'Created and switched to new isolated business.',
      signedInSuccess: 'Account signed in.',
    },
    common: {
      undo: 'Undo',
      confirm: 'Confirm',
      cancel: 'Cancel',
      close: 'Close',
      loading: 'Loading…',
      errorGeneric: 'Something went wrong. Please try again.',
    },
    history: {
      tabAssistant: 'Voice Assistant',
      tabHistory: 'Voice History & Audit',
      inspectAudit: 'Inspect Audit',
      title: 'Voice Command History & Audit Trail',
      subtitle: 'Immutable log of every command, interpreted action, database operation, and correction',
      privacyNotice:
        'Transcribed command text and business operation records are retained per business. Audio files are not recorded or stored.',
      searchPlaceholder: 'Search command, customer, employee, or record ID…',
      dateFromLabel: 'From',
      dateToLabel: 'To',
      allCustomers: 'All Customers',
      allEmployees: 'All Employees',
      allActions: 'All Actions',
      allStatuses: 'All Statuses',
      disputedOnly: 'Disputed Only',
      clearFilters: 'Clear',
      emptyHistory: 'No matching audit records in this business.',
      originalCommand: 'Original Command',
      interpretedAction: 'Interpreted Action',
      savedResult: 'Saved Result',
      transactionRef: 'Reference',
      beforeAfterTitle: 'Values Before & After',
      beforeLabel: 'Before',
      afterLabel: 'After',
      sideBySideTitle: 'Original Command vs Saved Transaction',
      commandPanelTitle: 'Original Voice / Text Command',
      savedRecordPanelTitle: 'Current Saved Record & Operation',
      noLinkedRecord: 'No active row linked (clarification, error, or undone entry).',
      correctionsTimelineTitle: 'Correction History (Original Preserved)',
      noCorrections: 'No corrections recorded for this entry.',
      correctedBy: 'Corrected by',
      reasonLabel: 'Reason',
      flagDisputeBtn: 'Flag as Disputed',
      disputeReasonPlaceholder: 'Why is this entry disputed?',
      submitDisputeBtn: 'Save Dispute Flag',
      resolveDisputeBtn: 'Mark Resolved',
      resolutionNotePlaceholder: 'Resolution note (optional)',
      disputedTag: 'Disputed',
      resolvedTag: 'Dispute Resolved',
      statuses: {
        executed: 'Executed',
        needs_clarification: 'Needs Clarification',
        needs_confirmation: 'Needs Confirmation',
        error: 'Failed / Cancelled',
      },
      sources: {
        voice: 'Voice',
        manual: 'Manual',
        correction: 'Correction',
        billing: 'Billing',
      },
      disputeSaved: 'Dispute review status updated.',
      viewByPerson: 'By Person',
      viewAllCommands: 'All Commands Log',
      customersGroup: 'Customers',
      employeesGroup: 'Employees & Staff',
      personSearchPlaceholder: 'Search customer or employee by name or ID…',
      actionsCountLabel: 'actions',
      lastActivityLabel: 'Latest',
      backToPeople: 'All People',
      emptyPersonTimeline: 'No recorded commands or transactions for this person yet.',
      inactiveLabel: 'Inactive',
      staffRoleLabel: 'Role',
      todayStatusLabel: "Today's Shift",
      salaryRateLabel: 'Salary',
      disputedCountLabel: 'Disputed',
      noRecentActivity: 'No actions recorded yet',
    },
    contacts: {
      sectionTitle: 'Optional Contact Details',
      optionalHint: 'Optional — add only verified or owner-provided contacts. Never auto-filled.',
      emptyContacts: 'No contact details added yet.',
      addContactBtn: 'Add Contact',
      contactNamePlaceholder: 'Contact name',
      countryCodeLabel: 'Code',
      mobilePlaceholder: 'Mobile number (optional)',
      emailPlaceholder: 'Email address (optional)',
      contactTypeLabel: 'Type',
      verificationLabel: 'Status',
      primaryLabel: 'Primary',
      setPrimary: 'Make Primary',
      revealContact: 'Reveal',
      hideContact: 'Mask',
      saveContactBtn: 'Save Contact',
      removeContactBtn: 'Remove',
      contactSaved: 'Optional contact saved.',
      contactRemoved: 'Contact removed.',
      types: {
        primary: 'Primary',
        billing: 'Billing',
        family: 'Family',
        alternate: 'Alternate',
        emergency: 'Emergency',
      },
      verifications: {
        unverified: 'Unverified',
        pending: 'Pending',
        verified: 'Verified',
      },
    },
    bills: {
      monthlyTab: 'Monthly Cycle',
      customRangeTab: 'Custom Statement',
      startDateLabel: 'From Date',
      endDateLabel: 'To Date',
      generateStatementBtn: 'Generate & Review Bill',
      savedStatementsTitle: 'Generated Bills & Statements',
      reviewShareBtn: 'Review / Share',
      modalTitle: 'Review Bill Before Sharing',
      billNumberLabel: 'Bill No.',
      businessLabel: 'Business',
      customerLabel: 'Customer',
      billingPeriodLabel: 'Billing Period',
      generatedDateLabel: 'Generated On',
      previousBalanceLabel: 'Previous Balance',
      deliveriesTotalLabel: 'Period Deliveries',
      paymentsReceivedLabel: 'Payments Received',
      currentOutstandingLabel: 'Current Outstanding',
      dateCol: 'Date',
      itemCol: 'Item / Description',
      qtyCol: 'Qty',
      rateCol: 'Rate',
      amountCol: 'Amount',
      paymentRowLabel: 'Payment Received',
      noItemsInPeriod: 'No transactions in this period.',
      approvalCheckbox: 'I have reviewed all items and balances and approve sharing this bill.',
      approvalRequiredHint: 'Review the bill above and check approval to unlock PDF, Copy, or Share options.',
      downloadPdfBtn: 'Download PDF',
      printBtn: 'Print / PDF',
      copyMessageBtn: 'Copy Bill Message',
      copiedMessage: 'Bill summary copied to clipboard.',
      nativeShareBtn: 'Share (Device Menu)',
      whatsappShareBtn: 'WhatsApp',
      smsShareBtn: 'SMS',
      noMobileShareHint: 'Add an optional mobile number on this customer to enable direct WhatsApp or SMS links.',
    },
    corrections: {
      correctBtn: 'Correct',
      modalTitle: 'Correct Entry (Preserves Audit Trail)',
      immutableNotice: 'The original audit record is never overwritten. Your correction and reason are logged permanently.',
      quantityLabel: 'Quantity',
      unitPriceLabel: 'Unit Rate (₹)',
      amountLabel: 'Amount (₹)',
      dateLabel: 'Date',
      entryTypeLabel: 'Entry Type',
      notesLabel: 'Notes',
      reasonLabel: 'Correction Reason (Required)',
      reasonPlaceholder: 'e.g. Customer took 1.5L instead of 2L',
      saveCorrectionBtn: 'Save Correction',
      correctionSaved: 'Correction recorded with full audit history.',
    },
    privacy: {
      sectionTitle: 'Privacy, Access Control & Audit Policy',
      sectionDesc: 'How VaaniOS isolates business records and protects sensitive details.',
      points: [
        'All ledgers, audit logs, optional contacts, and bills are strictly scoped to the authenticated active business.',
        'Mobile numbers and emails are masked by default in list views and never exposed in public URLs.',
        'Deactivating a customer or employee preserves all transactions and voice audit records.',
        'Voice history stores transcribed command text only — no background audio is recorded or stored.',
      ],
    },
    chat: {
      welcomeGreeting: 'Namaste! I am Vaani, your voice business assistant.',
      welcomeSubtext: 'Ask me to add customers or staff, log deliveries, mark attendance, record expenses, or generate bills.',
      speakingLabel: 'Vaani is speaking…',
      stopSpeakingBtn: 'Stop Speaking',
      ttsOn: 'Voice Reply: On',
      ttsOff: 'Voice Reply: Off',
      skipBtn: 'Skip',
      cancelFlowBtn: 'Cancel Setup',
      youLabel: 'You',
      reviewStatementBtn: 'Review & Share Statement',
      payrollPreviewTitle: 'Payroll Breakdown',
      netPayableLabel: 'Net Payable',
      activeSetupBanner: 'Guided setup active — reply below or tap Skip / Cancel.',
      replayBtn: 'Replay',
      customerHistoryTitle: 'Customer Ledger Summary',
    },
    onboarding: {
      splashTagline: 'Voice-First Business Operations',
      welcomeTitle: 'Run Your Shop by Voice',
      welcomeDesc: 'Manage customer khatas, daily deliveries, staff attendance, payroll, and monthly bills in Hindi, English, Hinglish, or Gujarati.',
      chooseLangTitle: 'Choose Interface Language',
      getStartedBtn: 'Continue to Sign In',
      demoQuickBtn: 'Try Demo Workspace (1-Tap)',
      signInTitle: 'Owner Sign In',
      registerTitle: 'Create Business Account',
      businessSetupTitle: 'Confirm Your Active Business',
      enterWorkspaceBtn: 'Open Vaani Chat',
      backBtn: 'Back',
    },
    expenses: {
      title: 'Business Expenses & Reports',
      addBtn: 'Add Expense',
      descPlaceholder: 'Expense description (e.g. Ice blocks, fuel)',
      amountPlaceholder: 'Amount (₹)',
      emptyExpenses: 'No expenses recorded yet.',
      todayExpenses: "Today's Expenses",
      monthlyReportTitle: 'This Month Summary',
      netCashflowLabel: 'Net Cashflow',
      savedMessage: 'Business expense saved.',
      categories: {
        general: 'General',
        supplies: 'Supplies',
        transport: 'Transport',
        rent: 'Rent',
        utilities: 'Utilities',
      },
    },
    tts: {
      sectionTitle: 'Vaani Voice & Accent (TTS)',
      sectionDesc: 'Uses natural Gemini free-tier neural audio when available, with automatic fallback to your device voice.',
      voiceSettingsBtn: 'Voice & Speed',
      voiceLabel: 'Preferred Voice',
      autoVoiceOption: 'Auto (Vaani AI Kore + Device Fallback)',
      aiVoiceGroupLabel: 'Vaani AI Neural Voices (Hindi / Gujarati / English)',
      deviceVoiceGroupLabel: 'Device / Browser Voices',
      speedLabel: 'Speaking Speed',
      testVoiceBtn: 'Test Voice',
      samplePhrase: 'Namaste! Rameshbhai ko 2 litre Amul Gold add kar diya.',
      fallbackNotice: 'Using device speech or text fallback for this reply.',
      noVoicesFound: 'AI Voice Engine is ready when server key is active; no local device voices detected.',
    },
  },
  hi: {
    app: {
      brandSubtitle: 'वॉइस बिज़नेस ऑपरेशंस',
      startingWorkspace: 'वाणीओएस कार्यक्षेत्र शुरू हो रहा है…',
      connectionError: 'कनेक्शन त्रुटि',
      unableToStart: 'डेमो कार्यक्षेत्र शुरू नहीं हो सका।',
      retry: 'पुनः प्रयास करें',
      refresh: 'रिफ्रेश',
      businessOperations: 'संचालन',
      isolatedLedgerMemory: 'पृथक खाता-बही और पहचान स्मृति',
      selectBusiness: 'व्यवसाय चुनें',
      businessFallback: 'व्यवसाय',
      offlineBanner: 'ऑफ़लाइन — सहेजा गया डेटा दिख रहा है। नए रिकॉर्ड सहेजने के लिए इंटरनेट से जुड़ें।',
      failedLoadData: 'व्यवसाय का डेटा लोड नहीं हो सका',
    },
    nav: {
      dashboard: 'डैशबोर्ड',
      customers: 'ग्राहक',
      employees: 'कर्मचारी',
      assistant: 'सहायक',
      settings: 'सेटिंग्स',
    },
    language: {
      label: 'ऐप भाषा',
      english: 'English',
      hindi: 'हिंदी',
      hint: 'बिना डेटा बदले या रिफ्रेश किए ऐप की भाषा तुरंत बदलें। वॉइस कमांड हिंदी, अंग्रेज़ी व हिंग्लिश सभी समझते हैं।',
    },
    pwa: {
      installApp: 'ऐप इंस्टॉल करें',
      installShort: 'इंस्टॉल',
      installGuideTitle: 'फ़ोन पर वाणीओएस इंस्टॉल करें',
      iosStep1: '1. सफ़ारी में शेयर (Share) बटन दबाएं।',
      iosStep2: '2. नीचे स्क्रॉल करें और "Add to Home Screen" चुनें।',
      iosStep3: '3. फ़ुल-स्क्रीन चलाने के लिए "Add" दबाएं।',
      androidStep1: '1. एंड्रॉइड पर क्रोम ब्राउज़र में यह साइट खोलें।',
      androidStep2: '2. ऊपर दाईं ओर मेनू (⋮) पर टैप करें।',
      androidStep3: '3. "Install app" या "Add to Home screen" चुनें।',
      androidTip: 'सुझाव: लोकल वाई-फ़ाई पर एक-टैप इंस्टॉल के लिए क्रोम मेनू → Install app या USB पोर्ट फ़ॉरवर्डिंग का उपयोग करें।',
      gotIt: 'समझ गया',
    },
    dashboard: {
      activeCustomers: 'सक्रिय ग्राहक',
      totalProfiles: 'कुल प्रोफ़ाइल',
      activeStaff: 'सक्रिय कर्मचारी',
      markedToday: 'आज की हाज़िरी',
      todaysDeliveries: 'आज की डिलीवरी',
      collectedToday: 'आज प्राप्त भुगतान',
      totalOutstanding: 'कुल बकाया राशि',
      acrossLedgers: 'सभी ग्राहक खातों का योग',
      recentActivity: 'हाल की गतिविधियाँ',
      viewLedgers: 'खाते देखें',
      noTransactions: 'इस व्यवसाय में अभी तक कोई लेन-देन दर्ज नहीं है।',
      paymentReceived: 'भुगतान प्राप्त',
      outstandingDues: 'बकाया खाते',
      businessMemoryLink: 'उपनाम व स्मृति',
      noCustomersYet: 'अभी कोई ग्राहक नहीं है।',
      todaysStaffStatus: 'आज के कर्मचारियों की स्थिति',
      quickVoiceHint: 'त्वरित वॉइस कमांड',
    },
    assistant: {
      vaaniName: 'वाणी',
      activationGreeting: 'Hey Vaani',
      title: 'वाणी — वॉइस सहायक',
      subtitle: 'बोलने के लिए माइक दबाएं, या एंड्रॉइड वॉइस कीबोर्ड / विस्पर फ़्लो का उपयोग करें · हिंदी, अंग्रेज़ी और हिंग्लिश',
      speechLangLabel: 'बोलने की भाषा चुनें',
      speechHi: 'हिंदी (hi-IN)',
      speechGu: 'गुजराती (gu-IN)',
      speechEn: 'अंग्रेज़ी (en-IN)',
      autoModeOn: 'ऑटो मोड: चालू',
      autoModeOff: 'ऑटो मोड: बंद',
      autoModeTitle: 'ऑटो मोड सामान्य कमांड तुरंत पूरा करता है और संवेदनशील काम से पहले पुष्टि पूछता है',
      placeholder: 'हिंदी, अंग्रेज़ी या हिंग्लिश में बोलें या लिखें: "रमेशभाई को 2 लीटर अमूल गोल्ड दे दो" या "Give 1 litre Amul Taaza to Meena"',
      micUnavailable: 'इस ब्राउज़र में लाइव माइक उपलब्ध नहीं है। नीचे फ़ोकस किए गए बॉक्स में सीधे एंड्रॉइड कीबोर्ड माइक या विस्पर फ़्लो से बोलकर लिखें।',
      micListening: 'सुनना बंद करें',
      micButton: 'बोलने के लिए दबाएं',
      tapMicPrompt: 'बोलने के लिए माइक दबाएं या कीबोर्ड से बोलकर लिखें',
      listeningGreeting: 'मैं सुन रही हूँ',
      listeningSubtext: 'हिंदी, अंग्रेज़ी या गुजराती में सामान्य रूप से बोलें…',
      keyboardReadyGreeting: 'बॉक्स तैयार है — कीबोर्ड से बोलकर लिखें',
      keyboardReadySubtext: 'एंड्रॉइड कीबोर्ड माइक या विस्पर फ़्लो से बोलें, फिर भेजें दबाएं।',
      stopListening: 'सुनना बंद करें',
      send: 'भेजें',
      processing: 'प्रक्रिया जारी…',
      examplesHeading: 'हिंदी, अंग्रेज़ी और हिंग्लिश कमांड परखने के लिए टैप करें',
      confirmAction: 'पुष्टि करें',
      cancel: 'रद्द करें',
      actionCancelled: 'कार्य रद्द किया गया।',
      failedCommand: 'कमांड पूरा नहीं हो सका',
      wakeToggleLabel: 'Hey Vaani (प्रयोगात्मक)',
      wakeActiveLabel: '"Hey Vaani" की प्रतीक्षा में',
      wakeForegroundNote: 'यह प्रयोगात्मक सुविधा केवल स्क्रीन खुले रहने पर काम करती है। बैकग्राउंड में नहीं चलती; कोई ऑडियो रिकॉर्ड या अपलोड नहीं होता।',
      wakeUnsupportedNote: 'प्रयोगात्मक "Hey Vaani" के लिए ब्राउज़र स्पीच सपोर्ट आवश्यक है। आप कभी भी माइक बटन दबाकर बोल सकते हैं।',
      wakeTriggeredGreeting: 'Hey Vaani सुना गया — मैं सुन रही हूँ',
      permDeniedTitle: 'माइक की अनुमति बंद है',
      permDeniedBody: 'लाइव वॉइस के लिए ब्राउज़र/एंड्रॉइड सेटिंग में माइक अनुमति चालू करें, या सीधे एंड्रॉइड कीबोर्ड माइक / विस्पर फ़्लो से बोलकर लिखें।',
      permRetryBtn: 'माइक पुनः आज़माएं',
      noAudioRecordedNote: 'आवाज़ केवल आपके ब्राउज़र में रहती है; केवल टेक्स्ट कमांड सहेजा जाता है।',
      aiActiveLabel: 'जेमिनी AI सक्रिय',
      aiFallbackLabel: 'लोकल नियम फ़ॉलबैक',
      reviewBeforeSendLabel: 'भेजने से पहले जांचें',
      lowConfidenceWarning: 'आवाज़ स्पष्ट नहीं समझी गई — कृपया भेजने से पहले टेक्स्ट जांचें या सुधारें।',
      reviewTranscriptBanner: 'आवाज़ टेक्स्ट में बदल गई — नीचे जांचें और भेजें दबाएं।',
      sendNowBtn: 'अभी भेजें',
      clearTranscriptBtn: 'साफ़ करें',
      recordAudioBtn: 'AI ऑडियो माइक',
      stopTranscribeBtn: 'रोकें व लिखें',
      transcribingLabel: 'हिंदी / गुजराती / अंग्रेज़ी आवाज़ समझी जा रही है…',
      recordingAudioSubtext: 'आवाज़ रिकॉर्ड हो रही है — बोलकर "रोकें व लिखें" दबाएं।',
      detectedLangLabel: 'पहचानी भाषा',
      examples: [
        { label: 'हिंदी (यूनिकोड)', cmd: 'रमेशभाई को 2 लीटर अमूल गोल्ड दे दो।' },
        { label: 'हिंग्लिश डिलीवरी', cmd: 'Rameshbhai ko 2 litre Amul Gold de do.' },
        { label: 'अंग्रेज़ी डिलीवरी', cmd: 'Give 1 litre Amul Taaza to Meena.' },
        { label: 'भुगतान (हिंदी)', cmd: 'रमेशभाई ने 500 रुपये दे दिए।' },
        { label: 'मासिक हिसाब', cmd: 'रमेशभाई का नवंबर का हिसाब बताओ।' },
        { label: 'नया ग्राहक', cmd: 'नया कस्टमर खाता बनाओ सुरेशभाई पटेल।' },
        { label: 'छुट्टी दर्ज', cmd: 'रामू काका आज छुट्टी पर हैं।' },
        { label: 'हाफ डे', cmd: 'दिनेश की हाफ डे मार्क कर दो।' },
        { label: 'एडवांस', cmd: 'दिनेश को 2000 एडवांस दिया।' },
        { label: 'नाम स्पष्टीकरण', cmd: 'Kiran ko 1 litre Amul Gold de do.' },
      ],
    },
    customers: {
      tabCustomers: 'ग्राहक',
      tabProducts: 'उत्पाद और दरें',
      newCustomer: 'नया ग्राहक',
      createTitle: 'नया ग्राहक खाता बनाएं',
      fullNamePlaceholder: 'पूरा नाम (जैसे सुरेशभाई पटेल)',
      preferredNamePlaceholder: 'प्रचलित नाम',
      phonePlaceholder: 'फ़ोन नंबर',
      addressPlaceholder: 'पता / रूट',
      saveCustomerBtn: 'ग्राहक और खाली खाता सहेजें',
      searchPlaceholder: 'ग्राहक, उपनाम या CUST आईडी खोजें…',
      noMatchingCustomers: 'कोई मिलता-जुलता ग्राहक नहीं मिला।',
      inactiveTag: 'निष्क्रिय',
      dueLabel: 'बकाया',
      settledLabel: 'चुकाया',
      selectPrompt: 'डिलीवरी, भुगतान, पुरानी दरें और मासिक बिल देखने के लिए कोई ग्राहक चुनें।',
      loadingLedger: 'ग्राहक खाता लोड हो रहा है…',
      activeStatus: 'सक्रिय',
      deactivatedStatus: 'निष्क्रिय',
      preferredPrefix: 'प्रचलित नाम',
      editBtn: 'संपादित करें',
      deactivateBtn: 'निष्क्रिय करें',
      reactivateBtn: 'पुनः सक्रिय करें',
      saveBtn: 'सहेजें',
      cancelBtn: 'रद्द करें',
      totalBilled: 'कुल बिल',
      totalPaid: 'कुल जमा',
      outstanding: 'बकाया राशि',
      logDeliveryTitle: 'डिलीवरी दर्ज करें',
      addDeliveryBtn: 'डिलीवरी जोड़ें',
      recordPaymentTitle: 'भुगतान दर्ज करें',
      paymentAmountPlaceholder: 'प्राप्त राशि (₹)',
      savePaymentBtn: 'भुगतान सहेजें',
      monthlyBillTitle: 'मासिक बिल चक्र गणना',
      calculateBillBtn: 'बिल निकालें',
      openingLabel: 'प्रारंभिक शेष',
      monthDeliveriesLabel: 'माह की डिलीवरी',
      monthPaidLabel: 'माह का भुगतान',
      closingDueLabel: 'अंतिम बकाया',
      ledgerHistoryTitle: 'खाता इतिहास',
      entriesUnit: 'प्रविष्टियाँ',
      emptyLedger: 'खाता खाली है। डिलीवरी और भुगतान यहाँ दिखाई देंगे।',
      paymentEntryTitle: 'भुगतान प्राप्त',
      addProductTitle: 'नया डेयरी / स्टोर उत्पाद जोड़ें',
      productNamePlaceholder: 'उत्पाद का नाम (जैसे अमूल गोल्ड)',
      productPricePlaceholder: 'कीमत (₹)',
      saveProductBtn: 'उत्पाद सहेजें',
      unitLabel: 'इकाई',
      editRateBtn: 'दर बदलें',
      emptyProducts: 'अभी कोई उत्पाद नहीं है। डिलीवरी दर्ज करने के लिए पहला उत्पाद जोड़ें।',
      notesPlaceholder: 'टिप्पणी (वैकल्पिक)',
      openingBalancePlaceholder: 'प्रारंभिक बकाया ₹ (डिफ़ॉल्ट 0)',
      adjustmentEntryTitle: 'प्रारंभिक / समायोजन शेष',
      units: {
        litre: 'लीटर',
        pack: 'पैक',
        kg: 'किग्रा',
        piece: 'नग',
        bottle: 'बोतल',
      },
      months: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
      addedCustomer: (name, code) => `${name} (${code}) खाली खाते के साथ जोड़े गए।`,
      updatedCustomer: 'ग्राहक विवरण अपडेट किया गया।',
      deactivatedCustomer: (name) => `${name} निष्क्रिय किए गए। पुराना खाता सुरक्षित है।`,
      reactivatedCustomer: (name) => `${name} पुनः सक्रिय किए गए।`,
      confirmDeactivateTitle: 'ग्राहक को निष्क्रिय करें?',
      confirmDeactivateBody: (name) =>
        `क्या आप ${name} को निष्क्रिय करना चाहते हैं? सभी पुरानी डिलीवरी, भुगतान और बिल सुरक्षित रहेंगे।`,
      deliverySaved: 'डिलीवरी खाते में सहेजी गई।',
      paymentSaved: 'भुगतान खाते में दर्ज किया गया।',
      productSaved: 'उत्पाद सहेजा गया। पुराने लेन-देन की दरें अपरिवर्तित रहेंगी।',
      productUpdated: 'नई दर भविष्य की डिलीवरी के लिए सहेजी गई। पुराने बिल नहीं बदलेंगे।',
      undoneMessage: 'कार्य वापस लिया गया और डेटाबेस अपडेट हुआ।',
    },
    employees: {
      title: 'कर्मचारी उपस्थिति और वेतन',
      subtitle: 'कर्मचारी खोजें, दैनिक हाज़िरी लगाएं और एडवांस, कटौती व वेतन इतिहास देखें',
      addEmployeeBtn: 'नया कर्मचारी',
      searchPlaceholder: 'कर्मचारी, पद, उपनाम या EMP आईडी खोजें…',
      noMatchingEmployees: 'कोई कर्मचारी नहीं मिला।',
      fullNamePlaceholder: 'पूरा नाम',
      rolePlaceholder: 'पद / कार्य',
      salaryPlaceholder: 'मासिक वेतन (₹)',
      phonePlaceholder: 'फ़ोन नंबर',
      addBtn: 'जोड़ें',
      perMonth: '/माह',
      inactiveTag: 'निष्क्रिय',
      selectPrompt: 'उपस्थिति, एडवांस और वेतन गणना देखने के लिए कर्मचारी चुनें।',
      activeStatus: 'सक्रिय',
      deactivatedStatus: 'निष्क्रिय',
      deactivateBtn: 'निष्क्रिय करें',
      reactivateBtn: 'पुनः सक्रिय करें',
      attendanceTitle: 'उपस्थिति',
      advancesDeductionsTitle: 'एडवांस व कटौती',
      salaryPaidTitle: 'दिया गया वेतन',
      netPayableTitle: 'देय वेतन',
      monthlyBaseSalaryTitle: 'मासिक मूल वेतन (₹)',
      saveBtn: 'सहेजें',
      recordEntryTitle: 'एडवांस / भुगतान दर्ज करें',
      amountPlaceholder: '₹ राशि',
      notesPlaceholder: 'टिप्पणी (वैकल्पिक)',
      saveEntryBtn: 'वेतन प्रविष्टि सहेजें',
      attendanceLogTitle: 'उपस्थिति लॉग',
      noAttendanceYet: 'अभी तक कोई उपस्थिति दर्ज नहीं है।',
      salaryHistoryTitle: 'एडवांस और वेतन इतिहास',
      noSalaryEntriesYet: 'अभी तक कोई भुगतान प्रविष्टि नहीं है।',
      statuses: {
        full_day: 'पूरा दिन',
        half_day: 'आधा दिन',
        paid_leave: 'पेड लीव',
        unpaid_leave: 'अनपेड लीव',
        leave: 'छुट्टी',
        holiday: 'अवकाश',
        weekly_off: 'साप्ताहिक अवकाश',
        unmarked: 'दर्ज नहीं',
      },
      entryTypes: {
        advance: 'एडवांस',
        deduction: 'कटौती',
        salary_paid: 'वेतन भुगतान',
        bonus: 'बोनस',
      },
      salaryTypes: {
        monthly: 'मासिक',
        daily: 'दैनिक',
        hourly: 'प्रति घंटा',
      },
      payrollRulesTitle: 'वेतन नियम सेटिंग्स',
      salaryTypeLabel: 'वेतन प्रकार',
      salaryRateLabel: 'वेतन दर (₹)',
      joiningDateLabel: 'जॉइनिंग तिथि',
      weeklyOffDayLabel: 'साप्ताहिक छुट्टी दिन',
      paidLeaveAllowanceLabel: 'पेड लीव / माह',
      halfDayFactorLabel: 'हाफ-डे गुणक',
      workingDaysLabel: 'कार्य दिवस / माह',
      payrollBreakdownTitle: 'विस्तृत वेतन गणना विवरण',
      earnedSalaryLabel: 'अर्जित वेतन',
      leaveDeductionLabel: 'अनपेड छुट्टी कटौती',
      halfDayDeductionLabel: 'हाफ-डे कटौती',
      reviewBeforePayHint: 'वेतन भुगतान दर्ज करने से पहले ऊपर दी गई गणना जांच लें।',
      attendanceSaved: (label) => `उपस्थिति सहेजी गई: ${label}।`,
      addedEmployee: (name, code) => `कर्मचारी ${name} (${code}) जोड़े गए।`,
      entrySaved: (label) => `${label} प्रविष्टि सहेजी गई।`,
      salaryUpdated: 'वेतन नियम और दर अपडेट की गई।',
      deactivatedEmployee: (name) => `${name} निष्क्रिय किए गए। इतिहास सुरक्षित है।`,
      reactivatedEmployee: (name) => `${name} पुनः सक्रिय किए गए।`,
      confirmDeactivateTitle: 'कर्मचारी को निष्क्रिय करें?',
      confirmDeactivateBody: (name) =>
        `क्या आप ${name} को निष्क्रिय करना चाहते हैं? उनकी उपस्थिति और वेतन इतिहास सुरक्षित रहेगा।`,
      undoneMessage: 'कार्य वापस लिया गया और डेटाबेस अपडेट हुआ।',
    },
    memory: {
      title: 'व्यवसाय स्मृति और वॉइस उपनाम',
      subtitlePrefix: 'पृथक व्यवसाय:',
      subtitleSuffix: 'स्थायी आईडी और स्वीकृत वॉइस उपनाम',
      searchPlaceholder: 'नाम, उपनाम या स्थायी आईडी खोजें…',
      customersHeading: 'ग्राहक पहचान',
      employeesHeading: 'कर्मचारी पहचान',
      emptySection: 'इस व्यवसाय में कोई मिलती पहचान नहीं मिली।',
      preferredPrefix: 'प्रचलित नाम',
      inactiveTag: 'निष्क्रिय',
      removeAliasTitle: 'उपनाम हटाएं',
      addAliasPlaceholder: 'नया उपनाम जोड़ें (जैसे रमेशभाई)',
      addBtn: 'जोड़ें',
      confirmRemoveAliasTitle: 'उपनाम हटाएं?',
      confirmRemoveAliasBody: (alias, name) =>
        `क्या आप ${name} से उपनाम "${alias}" हटाना चाहते हैं? आप इसे तुरंत वापस भी ला सकते हैं।`,
      aliasAdded: (alias) => `उपनाम "${alias}" सहेजा गया।`,
      aliasRemoved: (alias) => `उपनाम "${alias}" हटाया गया।`,
    },
    settings: {
      title: 'सेटिंग्स और व्यवसाय प्रोफ़ाइल',
      subtitle: 'ऐप भाषा, पृथक व्यवसाय, स्वामी खाता और वॉइस पहचान उपनाम प्रबंधित करें',
      languageSectionTitle: 'इंटरफ़ेस भाषा',
      languageSectionDesc: 'बिना कोई रिकॉर्ड बदले पूरे ऐप के मेनू, डैशबोर्ड, फ़ॉर्म और संदेश तुरंत बदलता है।',
      businessSectionTitle: 'व्यवसाय और मल्टी-स्टोर पृथक्करण',
      businessSectionDesc: 'अपने व्यवसायों के बीच स्विच करें या नया पृथक खाता बनाएं।',
      accountSectionTitle: 'स्वामी खाता',
      signedInAs: 'लॉग-इन उपयोगकर्ता',
      businessesTab: 'व्यवसाय',
      signInTab: 'साइन इन',
      newAccountTab: 'नया खाता',
      isolatedData: 'पृथक डेटा',
      createBusinessTitle: 'नया पृथक व्यवसाय जोड़ें',
      businessNamePlaceholder: 'व्यवसाय का नाम',
      addBusinessBtn: 'व्यवसाय जोड़ें',
      businessTypes: {
        dairy: 'डेयरी',
        grocery: 'किराना',
        retail: 'रिटेल',
      },
      emailPlaceholder: 'ईमेल (डेमो: owner@vaanios.local)',
      passwordPlaceholder: 'पासवर्ड (डेमो: demo1234)',
      signInBtn: 'साइन इन करें',
      useDemoBtn: 'डेमो मोड खोलें',
      ownerNamePlaceholder: 'स्वामी का पूरा नाम',
      firstBizPlaceholder: 'पहले व्यवसाय का नाम (जैसे आनंद डेयरी)',
      emailAddressPlaceholder: 'ईमेल पता',
      minPasswordPlaceholder: 'पासवर्ड (कम से कम 6 अक्षर)',
      createAccountBtn: 'नया खाता बनाएं',
      appSectionTitle: 'ऐप इंस्टॉलेशन और नेटवर्क',
      appSectionDesc: 'रोज़मर्रा के उपयोग के लिए एंड्रॉइड या आईफ़ोन होम स्क्रीन पर वाणीओएस इंस्टॉल करें।',
      onlineLabel: 'डेटाबेस से जुड़ा हुआ है',
      offlineLabel: 'ऑफ़लाइन मोड सक्रिय है',
      businessSwitched: 'सक्रिय व्यवसाय बदल दिया गया।',
      businessCreated: 'नया पृथक व्यवसाय बनाया गया।',
      signedInSuccess: 'खाते में सफलतापूर्वक लॉग-इन हुआ।',
    },
    common: {
      undo: 'वापस लें (Undo)',
      confirm: 'पुष्टि करें',
      cancel: 'रद्द करें',
      close: 'बंद करें',
      loading: 'लोड हो रहा है…',
      errorGeneric: 'कुछ गड़बड़ हुई। कृपया पुनः प्रयास करें।',
    },
    history: {
      tabAssistant: 'वॉइस सहायक',
      tabHistory: 'वॉइस इतिहास व ऑडिट',
      inspectAudit: 'ऑडिट देखें',
      title: 'वॉइस कमांड इतिहास और ऑडिट ट्रेल',
      subtitle: 'हर कमांड, समझे गए कार्य, डेटाबेस बदलाव और सुधार का स्थायी रिकॉर्ड',
      privacyNotice:
        'केवल टाइप या ट्रांसक्राइब किया गया कमांड टेक्स्ट और व्यवसाय रिकॉर्ड सहेजा जाता है। कोई ऑडियो फ़ाइल रिकॉर्ड या संग्रहीत नहीं की जाती।',
      searchPlaceholder: 'कमांड, ग्राहक, कर्मचारी या रिकॉर्ड आईडी खोजें…',
      dateFromLabel: 'से',
      dateToLabel: 'तक',
      allCustomers: 'सभी ग्राहक',
      allEmployees: 'सभी कर्मचारी',
      allActions: 'सभी कार्य',
      allStatuses: 'सभी स्थितियाँ',
      disputedOnly: 'केवल विवादित',
      clearFilters: 'साफ़ करें',
      emptyHistory: 'इस व्यवसाय में कोई मिलता-जुलता ऑडिट रिकॉर्ड नहीं मिला।',
      originalCommand: 'मूल कमांड',
      interpretedAction: 'समझा गया कार्य',
      savedResult: 'सहेजा गया परिणाम',
      transactionRef: 'संदर्भ आईडी',
      beforeAfterTitle: 'पहले और बाद का मान',
      beforeLabel: 'पहले',
      afterLabel: 'बाद में',
      sideBySideTitle: 'मूल कमांड बनाम सहेजा गया लेन-देन',
      commandPanelTitle: 'मूल वॉइस / टेक्स्ट कमांड',
      savedRecordPanelTitle: 'सहेजा गया डेटाबेस रिकॉर्ड',
      noLinkedRecord: 'कोई सक्रिय पंक्ति जुड़ी नहीं है (स्पष्टीकरण, त्रुटि या वापस लिया गया कार्य)।',
      correctionsTimelineTitle: 'सुधार इतिहास (मूल रिकॉर्ड सुरक्षित)',
      noCorrections: 'इस प्रविष्टि में कोई सुधार दर्ज नहीं है।',
      correctedBy: 'सुधारकर्ता',
      reasonLabel: 'कारण',
      flagDisputeBtn: 'विवादित चिह्नित करें',
      disputeReasonPlaceholder: 'यह प्रविष्टि विवादित क्यों है?',
      submitDisputeBtn: 'विवाद दर्ज करें',
      resolveDisputeBtn: 'विवाद सुलझाएं',
      resolutionNotePlaceholder: 'समाधान टिप्पणी (वैकल्पिक)',
      disputedTag: 'विवादित',
      resolvedTag: 'विवाद सुलझा',
      statuses: {
        executed: 'पूर्ण',
        needs_clarification: 'स्पष्टीकरण आवश्यक',
        needs_confirmation: 'पुष्टि आवश्यक',
        error: 'विफल / रद्द',
      },
      sources: {
        voice: 'वॉइस',
        manual: 'मैन्युअल',
        correction: 'सुधार',
        billing: 'बिलिंग',
      },
      disputeSaved: 'विवाद समीक्षा स्थिति अपडेट की गई।',
      viewByPerson: 'व्यक्ति अनुसार',
      viewAllCommands: 'सभी कमांड लॉग',
      customersGroup: 'ग्राहक',
      employeesGroup: 'कर्मचारी व स्टाफ',
      personSearchPlaceholder: 'नाम या आईडी से ग्राहक या कर्मचारी खोजें…',
      actionsCountLabel: 'कार्य',
      lastActivityLabel: 'अंतिम',
      backToPeople: 'सभी लोग',
      emptyPersonTimeline: 'इस व्यक्ति के लिए अभी तक कोई कमांड या लेन-देन दर्ज नहीं है।',
      inactiveLabel: 'निष्क्रिय',
      staffRoleLabel: 'पद',
      todayStatusLabel: 'आज की शिफ़्ट',
      salaryRateLabel: 'वेतन',
      disputedCountLabel: 'विवादित',
      noRecentActivity: 'अभी कोई गतिविधि नहीं',
    },
    contacts: {
      sectionTitle: 'वैकल्पिक संपर्क विवरण',
      optionalHint: 'पूरी तरह वैकल्पिक — केवल स्वयं दर्ज किए गए संपर्क जोड़ें। कोई नंबर अपने आप नहीं भरा जाता।',
      emptyContacts: 'अभी कोई संपर्क विवरण नहीं जोड़ा गया है।',
      addContactBtn: 'संपर्क जोड़ें',
      contactNamePlaceholder: 'संपर्क नाम',
      countryCodeLabel: 'कोड',
      mobilePlaceholder: 'मोबाइल नंबर (वैकल्पिक)',
      emailPlaceholder: 'ईमेल पता (वैकल्पिक)',
      contactTypeLabel: 'प्रकार',
      verificationLabel: 'सत्यापन',
      primaryLabel: 'मुख्य',
      setPrimary: 'मुख्य बनाएं',
      revealContact: 'दिखाएं',
      hideContact: 'छुपाएं',
      saveContactBtn: 'संपर्क सहेजें',
      removeContactBtn: 'हटाएं',
      contactSaved: 'वैकल्पिक संपर्क सहेजा गया।',
      contactRemoved: 'संपर्क हटाया गया।',
      types: {
        primary: 'मुख्य',
        billing: 'बिलिंग',
        family: 'परिवार',
        alternate: 'वैकल्पिक',
        emergency: 'आपातकालीन',
      },
      verifications: {
        unverified: 'असत्यापित',
        pending: 'लंबित',
        verified: 'सत्यापित',
      },
    },
    bills: {
      monthlyTab: 'मासिक चक्र',
      customRangeTab: 'कस्टम अवधि विवरण',
      startDateLabel: 'प्रारंभ तिथि',
      endDateLabel: 'अंतिम तिथि',
      generateStatementBtn: 'बिल बनाएं और जांचें',
      savedStatementsTitle: 'तैयार किए गए बिल और स्टेटमेंट',
      reviewShareBtn: 'देखें / शेयर करें',
      modalTitle: 'शेयर करने से पहले बिल जांचें',
      billNumberLabel: 'बिल संख्या',
      businessLabel: 'व्यवसाय',
      customerLabel: 'ग्राहक',
      billingPeriodLabel: 'बिल अवधि',
      generatedDateLabel: 'निर्माण तिथि',
      previousBalanceLabel: 'पिछला बकाया',
      deliveriesTotalLabel: 'अवधि की डिलीवरी',
      paymentsReceivedLabel: 'प्राप्त भुगतान',
      currentOutstandingLabel: 'वर्तमान कुल बकाया',
      dateCol: 'तिथि',
      itemCol: 'वस्तु / विवरण',
      qtyCol: 'मात्रा',
      rateCol: 'दर',
      amountCol: 'राशि',
      paymentRowLabel: 'भुगतान प्राप्त',
      noItemsInPeriod: 'इस अवधि में कोई लेन-देन नहीं है।',
      approvalCheckbox: 'मैंने सभी वस्तुएँ और बकाया राशि जांच ली है और इस बिल को शेयर करने की अनुमति देता हूँ।',
      approvalRequiredHint: 'PDF, कॉपी या शेयर विकल्प खोलने के लिए ऊपर बिल जांचें और अनुमति पर टिक करें।',
      downloadPdfBtn: 'PDF डाउनलोड',
      printBtn: 'प्रिंट / PDF',
      copyMessageBtn: 'संदेश कॉपी करें',
      copiedMessage: 'बिल संदेश क्लिपबोर्ड पर कॉपी हो गया।',
      nativeShareBtn: 'शेयर (फ़ोन मेनू)',
      whatsappShareBtn: 'व्हाट्सएप',
      smsShareBtn: 'SMS',
      noMobileShareHint: 'सीधे व्हाट्सएप या SMS भेजने के लिए इस ग्राहक का वैकल्पिक मोबाइल नंबर जोड़ें।',
    },
    corrections: {
      correctBtn: 'सुधारें',
      modalTitle: 'प्रविष्टि सुधारें (ऑडिट इतिहास सुरक्षित रहेगा)',
      immutableNotice: 'पुराना ऑडिट रिकॉर्ड कभी नहीं मिटाया जाता। आपका सुधार और कारण स्थायी रूप से दर्ज होता है।',
      quantityLabel: 'मात्रा',
      unitPriceLabel: 'इकाई दर (₹)',
      amountLabel: 'राशि (₹)',
      dateLabel: 'तिथि',
      entryTypeLabel: 'प्रविष्टि प्रकार',
      notesLabel: 'टिप्पणी',
      reasonLabel: 'सुधार का कारण (अनिवार्य)',
      reasonPlaceholder: 'जैसे ग्राहक ने 2 लीटर की जगह 1.5 लीटर लिया',
      saveCorrectionBtn: 'सुधार सहेजें',
      correctionSaved: 'पूर्ण ऑडिट इतिहास के साथ सुधार सहेजा गया।',
    },
    privacy: {
      sectionTitle: 'गोपनीयता, एक्सेस नियंत्रण और ऑडिट नीति',
      sectionDesc: 'वाणीओएस आपके व्यवसाय डेटा को कैसे सुरक्षित और पृथक रखता है।',
      points: [
        'सभी खाते, ऑडिट लॉग, वैकल्पिक संपर्क और बिल केवल प्रमाणित सक्रिय व्यवसाय तक सीमित हैं।',
        'सूचियों में मोबाइल नंबर और ईमेल डिफ़ॉल्ट रूप से छुपाए जाते हैं और सार्वजनिक लिंक में नहीं दिखते।',
        'किसी ग्राहक या कर्मचारी को निष्क्रिय करने पर भी सभी पुराने लेन-देन और वॉइस ऑडिट सुरक्षित रहते हैं।',
        'वॉइस इतिहास केवल कमांड टेक्स्ट सहेजता है — कोई पृष्ठभूमि ऑडियो रिकॉर्ड नहीं किया जाता।',
      ],
    },
    chat: {
      welcomeGreeting: 'नमस्ते! मैं वाणी हूँ, आपकी वॉइस बिज़नेस सहायक।',
      welcomeSubtext: 'ग्राहक या कर्मचारी जोड़ने, डिलीवरी दर्ज करने, हाज़िरी लगाने, खर्च लिखने या बिल बनाने के लिए बोलें या लिखें।',
      speakingLabel: 'वाणी बोल रही है…',
      stopSpeakingBtn: 'बोलना बंद करें',
      ttsOn: 'आवाज़ उत्तर: चालू',
      ttsOff: 'आवाज़ उत्तर: बंद',
      skipBtn: 'छोड़ें (Skip)',
      cancelFlowBtn: 'सेटअप रद्द करें',
      youLabel: 'आप',
      reviewStatementBtn: 'बिल देखें और शेयर करें',
      payrollPreviewTitle: 'वेतन विवरण',
      netPayableLabel: 'देय वेतन',
      activeSetupBanner: 'मार्गदर्शित सेटअप जारी है — नीचे जवाब दें या छोड़ें / रद्द करें दबाएं।',
      replayBtn: 'दोबारा सुनें',
      customerHistoryTitle: 'ग्राहक खाता सारांश',
    },
    onboarding: {
      splashTagline: 'वॉइस-फर्स्ट बिज़नेस संचालन',
      welcomeTitle: 'अपनी दुकान आवाज़ से चलाएं',
      welcomeDesc: 'हिंदी, अंग्रेज़ी, हिंग्लिश या गुजराती में ग्राहक खाते, दैनिक डिलीवरी, कर्मचारी उपस्थिति, वेतन और मासिक बिल संभालें।',
      chooseLangTitle: 'ऐप की भाषा चुनें',
      getStartedBtn: 'साइन इन पर जाएं',
      demoQuickBtn: 'डेमो कार्यक्षेत्र खोलें (1-टैप)',
      signInTitle: 'स्वामी साइन इन',
      registerTitle: 'नया व्यवसाय खाता बनाएं',
      businessSetupTitle: 'सक्रिय व्यवसाय की पुष्टि करें',
      enterWorkspaceBtn: 'वाणी चैट खोलें',
      backBtn: 'वापस',
    },
    expenses: {
      title: 'व्यापार खर्च और रिपोर्ट',
      addBtn: 'खर्च जोड़ें',
      descPlaceholder: 'खर्च विवरण (जैसे बर्फ, पेट्रोल)',
      amountPlaceholder: 'राशि (₹)',
      emptyExpenses: 'अभी तक कोई खर्च दर्ज नहीं है।',
      todayExpenses: 'आज का खर्च',
      monthlyReportTitle: 'इस माह का सारांश',
      netCashflowLabel: 'शुद्ध नकदी प्रवाह',
      savedMessage: 'व्यापार खर्च सहेजा गया।',
      categories: {
        general: 'सामान्य',
        supplies: 'सामग्री',
        transport: 'परिवहन',
        rent: 'किराया',
        utilities: 'बिजली-पानी',
      },
    },
    tts: {
      sectionTitle: 'वाणी की आवाज़ और गति (TTS)',
      sectionDesc: 'उपलब्ध होने पर स्वाभाविक जेमिनी AI आवाज़ का उपयोग होता है, अन्यथा डिवाइस आवाज़ पर फ़ॉलबैक होता है।',
      voiceSettingsBtn: 'आवाज़ व गति',
      voiceLabel: 'पसंदीदा आवाज़',
      autoVoiceOption: 'ऑटो (वाणी AI Kore + डिवाइस फ़ॉलबैक)',
      aiVoiceGroupLabel: 'वाणी AI स्वाभाविक आवाज़ें (हिंदी / गुजराती / अंग्रेज़ी)',
      deviceVoiceGroupLabel: 'डिवाइस / ब्राउज़र आवाज़ें',
      speedLabel: 'बोलने की गति',
      testVoiceBtn: 'आवाज़ जांचें',
      samplePhrase: 'नमस्ते! रमेशभाई को 2 लीटर अमूल गोल्ड दर्ज कर दिया गया।',
      fallbackNotice: 'इस उत्तर के लिए डिवाइस आवाज़ या टेक्स्ट फ़ॉलबैक उपयोग हो रहा है।',
      noVoicesFound: 'सर्वर कुंजी सक्रिय होने पर AI आवाज़ उपलब्ध रहेगी; डिवाइस पर स्थानीय आवाज़ें नहीं मिलीं।',
    },
  },
};
