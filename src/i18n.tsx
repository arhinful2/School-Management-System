import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { AppLanguage } from './types';
import { api } from './api';
import {
  LANGUAGE_REGIONS,
  WORLD_LANGUAGES,
  WORLD_LANGUAGE_MAP,
  getWorldLanguageMeta,
  type LanguageRegion,
  type WorldLanguageOption,
} from './worldLanguages';
import {
  LANGUAGE_FALLBACK_CHAIN,
  WORLD_DICTIONARIES,
  type TranslationDictionary,
} from './worldDictionaries';

export type LanguageOption = WorldLanguageOption;
export type { LanguageRegion, TranslationDictionary };

export const SUPPORTED_LANGUAGES: LanguageOption[] = WORLD_LANGUAGES;
export const LANGUAGE_LABEL_MAP: Record<string, LanguageOption> = WORLD_LANGUAGE_MAP;
export { LANGUAGE_REGIONS, getWorldLanguageMeta };

export const EN_DICT: TranslationDictionary = {
  // Common UI
  'ui.back': 'Back',
  'ui.home': 'Home',
  'ui.refresh': 'Refresh',
  'ui.printReport': 'Print / PDF Report',
  'ui.takeAttendance': 'Take Attendance',
  'ui.overview': 'Overview',
  'ui.signOut': 'Sign Out',
  'ui.searchPlaceholder': 'Search students, faculty, or courses by name or ID...',
  'ui.theme': 'Theme',
  'ui.cream': 'Cream',
  'ui.light': 'Light',
  'ui.dark': 'Dark',
  'ui.language': 'Language',
  'ui.saveAndClose': 'Save & Close',
  'ui.close': 'Close',
  'ui.done': 'Done',
  'ui.customize': 'Customize',
  'ui.dismiss': 'Dismiss',
  'ui.newFeature': 'New feature',
  'ui.design': 'Design',
  'ui.aiFeatures': 'AI Features',
  'ui.restoringSession': 'Restoring workspace session...',
  'ui.moduleUnavailableTitle': 'Module Not Linked or Unavailable',
  'ui.moduleUnavailableDesc':
    'The requested feature is either disabled in School Governance Settings or not available for your current role.',
  'ui.returnHome': 'Return to Home Portal',
  'ui.all': 'All',

  // Sidebar Groups
  'group.MAIN': 'MAIN',
  'group.STUDENTS & ADMISSIONS': 'STUDENTS & ADMISSIONS',
  'group.FEES': 'FEES',
  'group.ACADEMICS': 'ACADEMICS',
  'group.FINANCE': 'FINANCE',
  'group.STAFF / PAYROLL': 'STAFF / PAYROLL',
  'group.CAMPUS OPERATIONS': 'CAMPUS OPERATIONS',
  'group.STUDENT & PORTAL SERVICES': 'STUDENT & PORTAL SERVICES',
  'group.COMMUNICATION & DOCS': 'COMMUNICATION & DOCS',
  'group.ADMIN & ACCOUNT': 'ADMIN & ACCOUNT',

  // Breadcrumb Groups
  'bgroup.Main': 'Main',
  'bgroup.Students': 'Students',
  'bgroup.Academics': 'Academics',
  'bgroup.Fees & Finance': 'Fees & Finance',
  'bgroup.Staff & Payroll': 'Staff & Payroll',
  'bgroup.Campus Operations': 'Campus Operations',
  'bgroup.Communication': 'Communication',
  'bgroup.Administration': 'Administration',
  'bgroup.Account': 'Account',
  'bgroup.Portal Services': 'Portal Services',

  // Nav Labels (Sidebar) + Section Titles & Subtitles
  'nav.home.short': 'Home Portal',
  'nav.home.title': 'Home Portal',
  'nav.home.subtitle': 'Institutional directory of student services, academic modules, and operations',

  'nav.overview.short': 'Dashboard',
  'nav.overview.title': 'Dashboard',
  'nav.overview.subtitle': 'School-wide operations, attendance completion, alerts, and tuition collection',

  'nav.ai_assistant.short': 'AI Campus Assistant',
  'nav.ai_assistant.title': 'AI Campus Assistant',
  'nav.ai_assistant.subtitle': 'Multi-turn Gemini copilot for lesson planning, study tutoring, circular drafting, and campus guidance',

  'nav.analytics.short': 'Reports & Analytics',
  'nav.analytics.title': 'Reports & Analytics',
  'nav.analytics.subtitle': 'Term enrollment distribution, attendance KPIs, and fee collection metrics with CSV/PDF export',

  'nav.enquiries.short': 'Admission Enquiry',
  'nav.enquiries.title': 'Admission Enquiry',
  'nav.enquiries.subtitle': 'Prospective family inquiries and direct conversion into student admissions',

  'nav.students.short': 'All Students & QR IDs',
  'nav.students.title': 'Students & QR IDs',
  'nav.students.subtitle': 'Student enrollment roster, QR ID badges, archived records, and terminal reports',

  'nav.new_admission.short': 'New Admission',
  'nav.new_admission.title': 'New Admission',
  'nav.new_admission.subtitle': 'Structured admission registration with guardian, contact, transport fee, and portal setup',

  'nav.passed_out.short': 'Passed Out Archive',
  'nav.passed_out.title': 'Passed Out Archive',
  'nav.passed_out.subtitle': 'Graduated alumni and archived student records with full academic history preserved',

  'nav.promotion.short': 'Promotion',
  'nav.promotion.title': 'Class Promotion',
  'nav.promotion.subtitle': 'Batch-promote students across active Ghana educational levels and sections',

  'nav.session_report.short': 'Session Report',
  'nav.session_report.title': 'Session Report',
  'nav.session_report.subtitle': 'Class-by-class academic session enrollment, fee collection, and attendance summary',

  'nav.fee_structure.short': 'Fee Structure',
  'nav.fee_structure.title': 'Fee Structure',
  'nav.fee_structure.subtitle': 'Standard termly and annual tuition schedules by active Ghana class level',

  'nav.fees.short': 'Fee Collection',
  'nav.fees.title': 'Fee Collection',
  'nav.fees.subtitle': 'Student tuition invoicing, payment collection, void/archive control, and balances',

  'nav.quick_fee.short': 'Quick Fee Collect',
  'nav.quick_fee.title': 'Quick Fee Collect',
  'nav.quick_fee.subtitle': 'Fast cashier counter fee collection by Student ID scan with instant GH₵ PDF receipt',

  'nav.whatsapp_reminder.short': 'WhatsApp Reminder',
  'nav.whatsapp_reminder.title': 'WhatsApp Fee Reminder',
  'nav.whatsapp_reminder.subtitle': 'Send and log structured WhatsApp guardian reminders for pending and overdue invoices',

  'nav.fee_deletion_log.short': 'Fee Deletion Log',
  'nav.fee_deletion_log.title': 'Fee Deletion Audit Log',
  'nav.fee_deletion_log.subtitle': 'Immutable register of voided tuition invoices, reasons, and approving staff',

  'nav.classes.short': 'Classes & Levels',
  'nav.classes.title': 'Classes & Levels',
  'nav.classes.subtitle': 'Configure Creche through JHS levels, active classes, sections, and class teachers safely',

  'nav.attendance.short': 'Attendance & QR',
  'nav.attendance.title': 'Attendance & QR',
  'nav.attendance.subtitle': 'Daily subject roll-call register and camera QR ID attendance scanning',

  'nav.attendance_report.short': 'Attendance Report',
  'nav.attendance_report.title': 'Attendance Report',
  'nav.attendance_report.subtitle': 'Date-range attendance percentage report across classes and individual students',

  'nav.exam_schedule.short': 'Exams Schedule',
  'nav.exam_schedule.title': 'Examinations Schedule',
  'nav.exam_schedule.subtitle': 'End-of-term examination timetable, exam rooms, and assigned invigilators',

  'nav.marks_entry.short': 'Marks Entry (30/70)',
  'nav.marks_entry.title': 'Marks Entry (30/70)',
  'nav.marks_entry.subtitle': 'Record 30% class assessment and 70% exam scores with automatic grading & PDF export',

  'nav.class_results.short': 'Class Result',
  'nav.class_results.title': 'Class Result Broadsheet',
  'nav.class_results.subtitle': 'Ranked class broadsheet (1, 1, 3 tie ranking) with CSV and bulk class PDF report cards',

  'nav.terminal_report.short': 'Terminal Reports',
  'nav.terminal_report.title': 'Terminal Report Sheet',
  'nav.terminal_report.subtitle': 'Automated 30/70 student report card with positions, attendance, remarks, and print/PDF',

  'nav.courses.short': 'Subjects',
  'nav.courses.title': 'Subjects',
  'nav.courses.subtitle': 'Curriculum subjects, teacher assignments, room schedules, and class rosters',

  'nav.class_subject_map.short': 'Class-Subject Map',
  'nav.class_subject_map.title': 'Class-Subject Map',
  'nav.class_subject_map.subtitle': 'Map core and elective subjects cleanly to each class level and assigned subject teacher',

  'nav.timetable.short': 'Timetable',
  'nav.timetable.title': 'Timetable',
  'nav.timetable.subtitle': 'Weekly period schedule organized by active school class and room',

  'nav.homework.short': 'Homework',
  'nav.homework.title': 'Homework & Assignments',
  'nav.homework.subtitle': 'Assign classwork, accept student submissions, and grade with teacher feedback',

  'nav.expenses.short': 'Expenses',
  'nav.expenses.title': 'Expenses',
  'nav.expenses.subtitle': 'School operating vouchers, utilities, supplies, and vendor disbursements',

  'nav.income_expense.short': 'Income vs Expense',
  'nav.income_expense.title': 'Income vs Expense',
  'nav.income_expense.subtitle': 'Consolidated fee income, operating expenses, payroll outflows, and net balance',

  'nav.staff.short': 'Staff & Worker Profiles',
  'nav.staff.title': 'Staff & Worker Profiles',
  'nav.staff.subtitle': 'Teaching and non-teaching worker profiles, photos, assignments, QR IDs, and payroll records',

  'nav.staff_attendance.short': 'Staff Attendance',
  'nav.staff_attendance.title': 'Staff & Worker Attendance',
  'nav.staff_attendance.subtitle': 'Daily clock-in/out sign register, QR ID check-in, and attendance reports for teaching and non-teaching staff',

  'nav.payroll.short': 'Salary Management',
  'nav.payroll.title': 'Salary Management',
  'nav.payroll.subtitle': 'Monthly staff payroll generation, allowances, deductions, and disbursement',

  'nav.salary_report.short': 'Salary Report',
  'nav.salary_report.title': 'Salary Report',
  'nav.salary_report.subtitle': 'Monthly salary breakdown across Teaching and Non-Teaching staff with CSV export',

  'nav.library.short': 'Library',
  'nav.library.title': 'Library Management',
  'nav.library.subtitle': 'School book catalog, ISBN tracking, student book loans, and return check-in',

  'nav.transport.short': 'Transport',
  'nav.transport.title': 'Transport Routes',
  'nav.transport.subtitle': 'School bus routes, driver contacts, termly transport fees, and student assignments',

  'nav.campus_map.short': 'Campus & Bus Map',
  'nav.campus_map.title': 'Campus & Bus Route Map',
  'nav.campus_map.subtitle': 'Interactive Google Maps locator for campus landmarks, bus stops, and transit route planning',

  'nav.hostel.short': 'Hostel / Boarding',
  'nav.hostel.title': 'Hostel & Boarding',
  'nav.hostel.subtitle': 'Dormitory blocks, bed capacities, and student boarding allocations',

  'nav.inventory.short': 'Inventory',
  'nav.inventory.title': 'Inventory & Stores',
  'nav.inventory.subtitle': 'Campus supplies, textbook stock quantities, and low-stock monitoring',

  'nav.health_clinic.short': 'UHS e-Health Clinic',
  'nav.health_clinic.title': 'UHS e-Health Services',
  'nav.health_clinic.subtitle': 'Student online health appointment system (SOHAS), infirmary screening, and allergy alerts',

  'nav.status_checker.short': 'Status Checker',
  'nav.status_checker.title': 'Academic Status Checker',
  'nav.status_checker.subtitle': 'Live enrollment standing, attendance summary, tuition balance, and matriculation clearance',

  'nav.transcript_requests.short': 'Transcript Requests',
  'nav.transcript_requests.title': 'Transcript & Certificate Requests',
  'nav.transcript_requests.subtitle': 'Request official transcripts, attestations, and track registrar issuance progress',

  'nav.assess_staff.short': 'Assess Lecturer',
  'nav.assess_staff.title': 'Assess Lecturer / Staff',
  'nav.assess_staff.subtitle': 'Confidential teaching effectiveness, punctuality, and subject mastery evaluation',

  'nav.matriculation_oath.short': 'Matriculation Oath',
  'nav.matriculation_oath.title': 'Matriculation Oath',
  'nav.matriculation_oath.subtitle': 'Official institutional pledge affirming academic integrity and student conduct standards',

  'nav.students_guide.short': "Students' Guide",
  'nav.students_guide.title': "Students' Guide & Handbook",
  'nav.students_guide.subtitle': 'Academic regulations, 30/70 grading rubric, attendance rules, and campus code of conduct',

  'nav.report_schedules.short': 'Report Scheduling',
  'nav.report_schedules.title': 'Automated Report Scheduling',
  'nav.report_schedules.subtitle': 'Configure recurring weekly and end-of-term PDF/CSV executive digests for leadership',

  'nav.announcements.short': 'Notices',
  'nav.announcements.title': 'Notices & Announcements',
  'nav.announcements.subtitle': 'Official school notices, PTA circulars, and campus-wide announcements',

  'nav.notifications_log.short': 'SMS & Email Log',
  'nav.notifications_log.title': 'SMS & Email Log',
  'nav.notifications_log.subtitle': 'Dispatch and audit SMS/Email alerts to parents, staff, and classes',

  'nav.documents.short': 'Documents',
  'nav.documents.title': 'Document Management',
  'nav.documents.subtitle': 'Validated policy circulars, forms, and school files with authenticated download',

  'nav.id_cards.short': 'ID Card Studio',
  'nav.id_cards.title': 'Live ID Card Designer Studio',
  'nav.id_cards.subtitle': 'Live preview, layout & color customization, PNG download, and bulk A4 printing for students & all staff',

  'nav.governance.short': 'Admin Settings & RBAC',
  'nav.governance.title': 'Admin Settings & RBAC',
  'nav.governance.subtitle': 'Manage Ghana levels, 26 modules, custom roles, per-user overrides, audit logs, and backups',

  'nav.settings.short': 'School Settings',
  'nav.settings.title': 'School Settings',
  'nav.settings.subtitle': 'Tenant school branding, Cloudflare R2 storage, Gmail SMTP verification, and reopening schedule',

  'nav.user_profile.short': 'My Profile & Password',
  'nav.user_profile.title': 'My Profile & Security',
  'nav.user_profile.subtitle': 'Account role details, language preferences, encryption status, and profile photo management',

  // User Profile & Preferences
  'profile.preferencesTitle': 'User Preferences & Language',
  'profile.preferencesSubtitle': 'Switch between English and Ghana local dialects, workspace theme, and home layout density.',
  'profile.interfaceLanguage': 'Interface Language / Local Dialect',
  'profile.languageHelp': 'Dictionary-powered interface translation persists to your user account across sessions.',
  'profile.languageSaved': 'Language preference updated across the workspace.',
  'profile.surfaceTheme': 'Workspace Surface Theme',
  'profile.themeDefault': 'Cream',
  'profile.themeLight': 'Clean White',
  'profile.themeDark': 'Dark Mode',
  'profile.homeDensity': 'Home Portal Card Layout',
  'profile.layoutStandard': 'Standard (4 Cols)',
  'profile.layoutSpacious': 'Spacious (3 Cols)',
  'profile.layoutCompact': 'Compact Grid',
  'profile.changePhoto': 'Change Photo',
  'profile.uploadingPhoto': 'Uploading...',
  'profile.verified': 'Verified',
  'profile.fullName': 'Full Name',
  'profile.emailAddress': 'Email Address',
  'profile.assignedRole': 'Assigned Role',
  'profile.schoolTenant': 'School Name',
  'profile.dataProtection': 'Data Protection & Private School Ownership',
  'profile.payloadEncryption': 'Payload Encryption',
  'profile.rowLevelScope': 'Dedicated Database Scope',
  'profile.linkedWards': 'Linked Student Wards',
  'profile.changePasswordTitle': 'Change Account Password',
  'profile.currentPassword': 'Current Password *',
  'profile.newPassword': 'New Password (min 6 chars) *',
  'profile.confirmPassword': 'Confirm New Password *',
  'profile.updatePassword': 'Update Password',
  'profile.updating': 'Updating...',
  'profile.photoUpdatedMsg': 'Profile photo updated across header, sidebar, and directory.',

  // Home Portal View
  'home.addQuickActions': 'Add Quick Actions',
  'home.optimizeHomeLayout': 'Optimize Home Layout',
  'home.automateReportScheduling': 'Automate report scheduling',
  'home.addAiCapabilities': 'Add AI capabilities & campus chat',
  'home.addQrScanner': 'Add QR scanner',
  'home.quickActionsLabel': 'Quick Actions:',
  'home.directoryHeading': 'Campus Services & System Directory',
  'home.searchServices': 'Search services (e.g. Health, Map, Fees)...',
  'home.cat.all': 'All Services',
  'home.cat.student': 'Students & Admissions',
  'home.cat.academic': 'Academics & Exams',
  'home.cat.finance': 'Fees & Finance',
  'home.cat.campus': 'Campus & Maps',
  'home.cat.admin': 'Administration',
  'home.moduleNotLinked': 'Module Not Linked',
  'home.manageModules': 'Manage Modules',
  'home.openGovernance': 'Open Module Governance',
  'home.fallbackSubtitle': 'Home Portal Navigation Fallback',
  'home.customizePinnedTitle': 'Customize Pinned Quick Actions',
  'home.customizePinnedSubtitle': 'Select services to pin at the top of your Home Portal.',
  'home.optimizeLayoutTitle': 'Optimize Home Layout & Appearance',
  'home.optimizeLayoutSubtitle': 'Changes are saved to your personal profile preferences.',
  'home.cardGridDensity': 'Card Grid Density',
  'home.workspaceTheme': 'Workspace Surface Theme',
  'home.disabledNote': '(Module not currently linked or disabled.)',
  'analytics.exportGlobalCsv': 'Global CSV Export',

  // Home Portal Feature Cards
  'home.card.ai_campus_assistant.title': 'AI Campus Assistant',
  'home.card.ai_campus_assistant.desc': 'Multi-turn Gemini chatbot for lesson planning, study tutoring, circular drafting, and campus insights.',
  'home.card.campus_map.title': 'Campus & Bus Route Map',
  'home.card.campus_map.desc': 'Interactive Google Maps locator for campus landmarks, pickup stops, and school bus transit routes.',
  'home.card.status_checker.title': 'Status Checker',
  'home.card.status_checker.desc': 'Discover your academic standing, enrollment validity, and fee clearance for the current academic year.',
  'home.card.course_registration.title': 'Course Registration',
  'home.card.course_registration.desc': 'Register for semester and elective courses with our curriculum subjects and class assignment module.',
  'home.card.matriculation_oath.title': 'Matriculation Oath',
  'home.card.matriculation_oath.desc': 'The official oath taken by students upon enrollment, affirming their commitment to uphold institutional values and integrity.',
  'home.card.registration_slip.title': 'Registration Slip',
  'home.card.registration_slip.desc': 'A summary of enrollment details and official QR ID cards for students and faculty to view and download.',
  'home.card.hostel_accommodation.title': 'Hostel Accommodation',
  'home.card.hostel_accommodation.desc': 'Search, select, and book student boarding residence in just a few steps with room allocation oversight.',
  'home.card.check_results.title': 'Check Results',
  'home.card.check_results.desc': 'Check Results module displays class broadsheets, 30/70 SBA trails, and term grade reports for students.',
  'home.card.assess_lecturer.title': 'Assess Lecturer',
  'home.card.assess_lecturer.desc': 'Provide feedback and ratings on lecturers and teachers to improve teaching quality and curriculum delivery.',
  'home.card.bill_payments.title': 'Bill and Payments',
  'home.card.bill_payments.desc': 'Manage tuition payments, view bills, inspect fee structures, and download official receipts conveniently.',
  'home.card.option_change.title': 'Option Change',
  'home.card.option_change.desc': 'Module for promoting students across active Ghana educational levels and modifying academic class sections.',
  'home.card.virtual_classroom.title': 'Virtual Classroom',
  'home.card.virtual_classroom.desc': 'Class timetable scheduling, period allocations, homework assignments, and teacher lecture rooms.',
  'home.card.graduation.title': 'Graduation',
  'home.card.graduation.desc': 'Graduation module helps students track and fulfill graduation requirements and view passed-out placement records.',
  'home.card.transcript_request.title': 'Transcript Request',
  'home.card.transcript_request.desc': 'Transcript request module allows students and staff to request official verified academic transcripts and letters.',
  'home.card.alumni_details.title': 'Alumni Details',
  'home.card.alumni_details.desc': 'Provide information on alumni such as their bio, SHS placement history, and institutional achievements.',
  'home.card.students_guide.title': "Students' Guide",
  'home.card.students_guide.desc': 'Document outlining rules, academic standards, campus safety protocols, and expectations for student behaviour.',
  'home.card.uhs_ehealth.title': 'UHS e-Health Services',
  'home.card.uhs_ehealth.desc': 'A unified system for online health appointments, mandatory health screening, and infirmary clinical logs.',
  'home.card.lectures_timetable.title': 'Lectures Timetable',
  'home.card.lectures_timetable.desc': 'View and manage class schedules in a structured format to stay organized and prepared every day.',
  'home.card.transport_services.title': 'Transport & Fleet',
  'home.card.transport_services.desc': 'Bus transit routes, pickup locations, driver contacts, and termly school transport assignments.',
  'home.card.inventory_supplies.title': 'Inventory & Supplies',
  'home.card.inventory_supplies.desc': 'Textbook stocks, science lab reagents, stationery replenishment, and campus store inventory.',
  'home.card.reports_analytics.title': 'Reports & Analytics Hub',
  'home.card.reports_analytics.desc': 'Enterprise intelligence workspace with 27-module exploration, period-over-period trends, and school census.',
  'home.card.new_admission.title': 'New Admission Register',
  'home.card.new_admission.desc': 'Formal student admission registration with guardian details, emergency contacts, and class placement.',
  'home.card.report_scheduling.title': 'Automated Report Scheduling',
  'home.card.report_scheduling.desc': 'Schedule recurring PDF and CSV analytics deliveries for attendance, student census, and fee collection.',
  'home.card.classes_levels.title': 'Classes & Ghana Levels',
  'home.card.classes_levels.desc': 'Configure active Creche, Nursery, Kindergarten, Primary, and JHS classes with assigned class teachers.',
  'home.card.school_settings.title': 'School Settings & Branding',
  'home.card.school_settings.desc': 'Custom crest emblem, authorized signatures, academic terms, and institution identity configuration.',
  'home.card.quick_fee_collect.title': 'Quick Fee POS Counter',
  'home.card.quick_fee_collect.desc': 'Instant counter fee collection with immediate GH₵ PDF receipt generation and live ledger balance updates.',
  'home.card.qr_scanner.title': 'QR ID Attendance Scanner',
  'home.card.qr_scanner.desc': 'Open the camera QR ID scanner to verify student badges and record real-time roll-call attendance.',

  // Overview KPIs & Charts
  'overview.totalStudents': 'Active Students',
  'overview.todayAttendance': "Today's Attendance",
  'overview.honorRoll': 'Honor Roll Marks',
  'overview.feeCollection': 'Fee Collection Rate',
  'overview.printSummary': 'Print Executive Summary',
  'overview.studentEnrollment': 'Student Enrollment',
  'overview.teacherRatios': 'Teacher-Student Ratios',
  'overview.attendanceTrends': 'Attendance Trends',
  'overview.feePerformance': 'Fee Collection Performance',
  'overview.barChart': 'Bar Chart',
  'overview.lineChart': 'Line Chart',
  'overview.pieChart': 'Pie Chart',
  'overview.printBtn': 'Print Report',
  'overview.alertsTitle': 'Notifications & Academic Alerts',
  'overview.alertsSubtitle': 'Upcoming enrollment deadlines, fee payment due dates, and recent grade postings',
  'overview.allAlerts': 'All Alerts',
  'overview.enrollment': 'Enrollment',
  'overview.payments': 'Payments',
  'overview.grades': 'Grades',
  'overview.addDeadline': 'Add Deadline',
};

const TW_DICT: Partial<TranslationDictionary> = {
  // Common UI
  'ui.back': 'San Akyi',
  'ui.home': 'Fie',
  'ui.refresh': 'Foforɔ',
  'ui.printReport': 'Tintim / PDF Amanneɛbɔ',
  'ui.takeAttendance': 'Hyɛ Daa Ba Nsɛm',
  'ui.overview': 'Mfitiaseɛ',
  'ui.signOut': 'Firi Mu',
  'ui.searchPlaceholder': 'Hwehwɛ asuafoɔ, akyerɛkyerɛfoɔ anaa adesua...',
  'ui.theme': 'Ahosuo',
  'ui.cream': 'Kriim',
  'ui.light': 'Hann',
  'ui.dark': 'Sum',
  'ui.language': 'Kasa',
  'ui.saveAndClose': 'Sie na To Mu',
  'ui.close': 'To Mu',
  'ui.done': 'Wie',
  'ui.customize': 'Siesie',
  'ui.dismiss': 'Yi Firi Hɔ',
  'ui.newFeature': 'Adeɛ Foforɔ',
  'ui.design': 'Nhyehyɛeɛ',
  'ui.aiFeatures': 'AI Nnoɔma',
  'ui.restoringSession': 'Yɛresiesie wo dwumadie mu...',
  'ui.moduleUnavailableTitle': 'Dwumadie Yi Nni Hɔ Seesei',
  'ui.moduleUnavailableDesc': 'Wɔadum dwumadie yi wɔ Sukuu Nhyehyɛeɛ mu anaa wo dibea nni ho kwan.',
  'ui.returnHome': 'San Kɔ Fie',
  'ui.all': 'Nyinaa',

  // Sidebar Groups
  'group.MAIN': 'TITIRI',
  'group.STUDENTS & ADMISSIONS': 'ASUAFOƆ NE ADESUA GYEE',
  'group.FEES': 'SUKUU SIKA',
  'group.ACADEMICS': 'ADESUA MU NSƐM',
  'group.FINANCE': 'SIKASEM',
  'group.STAFF / PAYROLL': 'ADWUMAFOƆ NE AKATUA',
  'group.CAMPUS OPERATIONS': 'SUKUU MU DWUMADIE',
  'group.STUDENT & PORTAL SERVICES': 'ASUAFOƆ NHYEHYƐEƐ',
  'group.COMMUNICATION & DOCS': 'NKRA NE NKRATAA',
  'group.ADMIN & ACCOUNT': 'MPANYINFOƆ NE AKAWNT',

  'bgroup.Main': 'Titiri',
  'bgroup.Students': 'Asuafoɔ',
  'bgroup.Academics': 'Adesua',
  'bgroup.Fees & Finance': 'Sukuu Sika',
  'bgroup.Staff & Payroll': 'Adwumafoɔ ne Akatua',
  'bgroup.Campus Operations': 'Sukuu Mu Dwumadie',
  'bgroup.Communication': 'Nkra ne Nkrataa',
  'bgroup.Administration': 'Mpanyinfoɔ Nhyehyɛeɛ',
  'bgroup.Account': 'Me Akawnt',
  'bgroup.Portal Services': 'Sukuu Dwumadie',

  // Nav Labels & Section Titles
  'nav.home.short': 'Fie Dwumadibea',
  'nav.home.title': 'Fie Dwumadibea',
  'nav.home.subtitle': 'Asuafoɔ dwumadie, adesua, ne sukuu nhyehyɛeɛ nyinaa',

  'nav.overview.short': 'Dashbɔɔd',
  'nav.overview.title': 'Sukuu Dashbɔɔd',
  'nav.overview.subtitle': 'Sukuu mu dwumadie, daa ba kyerɛw, nkaebɔ, ne sukuu sika gyeɛ',

  'nav.ai_assistant.short': 'AI Sukuu Boafoɔ',
  'nav.ai_assistant.title': 'AI Sukuu Boafoɔ',
  'nav.ai_assistant.subtitle': 'AI boafoɔ ma adesua nhyehyɛeɛ, nkyerɛkyerɛ, ne nkrataa twerɛ',

  'nav.analytics.short': 'Amanneɛbɔ ne Nhwehwɛmu',
  'nav.analytics.title': 'Amanneɛbɔ ne Nhwehwɛmu',
  'nav.analytics.subtitle': 'Asuafoɔ dodoɔ, daa ba, ne sika gyeɛ ho nhwehwɛmu ne PDF/CSV',

  'nav.enquiries.short': 'Adesua Bisa',
  'nav.enquiries.title': 'Adesua Bisa Nsɛm',
  'nav.enquiries.subtitle': 'Awofoɔ a wɔrebisa sukuu ho asɛm ne asuafoɔ foforɔ gyeɛ',

  'nav.students.short': 'Asuafoɔ Nyinaa ne QR ID',
  'nav.students.title': 'Asuafoɔ ne QR ID',
  'nav.students.subtitle': 'Asuafoɔ din, QR ID nkrataa, ne tɛɛm amanneɛbɔ',

  'nav.new_admission.short': 'Osuani Foforɔ Gyeɛ',
  'nav.new_admission.title': 'Osuani Foforɔ Gyeɛ',
  'nav.new_admission.subtitle': 'Kyerɛw osuani foforɔ din, ɔhwɛfoɔ nsɛm, ne klas a ɔkɔ mu',

  'nav.passed_out.short': 'Asuafoɔ Dada',
  'nav.passed_out.title': 'Asuafoɔ a Wɔawie',
  'nav.passed_out.subtitle': 'Asuafoɔ a wɔawie sukuu no abakɔsɛm ne wɔn nkrataa',

  'nav.promotion.short': 'Klas Nyaa',
  'nav.promotion.title': 'Klas Mu Kɔ Anim',
  'nav.promotion.subtitle': 'Ma asuafoɔ nyinaa nkɔ klas foforɔ mu wɔ Ghana nhyehyɛeɛ so',

  'nav.session_report.short': 'Bereso Amanneɛbɔ',
  'nav.session_report.title': 'Bereso Amanneɛbɔ',
  'nav.session_report.subtitle': 'Klas biara asuafoɔ dodoɔ, sika tua, ne daa ba ho nsɛm',

  'nav.fee_structure.short': 'Sukuu Sika Nhyehyɛeɛ',
  'nav.fee_structure.title': 'Sukuu Sika Nhyehyɛeɛ',
  'nav.fee_structure.subtitle': 'Sukuu sika dodoɔ a klas biara tua wɔ tɛɛm anaa afe biara mu',

  'nav.fees.short': 'Sukuu Sika Gyeɛ',
  'nav.fees.title': 'Sukuu Sika Gyeɛ',
  'nav.fees.subtitle': 'Asuafoɔ sika nkrataa, sika gyeɛ, ne aka a ɛda so',

  'nav.quick_fee.short': 'Sika Gyeɛ Ntɛm',
  'nav.quick_fee.title': 'Sika Gyeɛ Ntɛm (POS)',
  'nav.quick_fee.subtitle': 'Gye sukuu sika ntɛm na tintim GH₵ risiit PDF prɛko pɛ',

  'nav.whatsapp_reminder.short': 'WhatsApp Nkaebɔ',
  'nav.whatsapp_reminder.title': 'WhatsApp Sika Nkaebɔ',
  'nav.whatsapp_reminder.subtitle': 'Soma WhatsApp nkra kɔma awofoɔ wɔ sukuu sika a aka ho',

  'nav.fee_deletion_log.short': 'Sika Pepa Kyerɛw',
  'nav.fee_deletion_log.title': 'Sika Nkrataa Pepa Nhwehwɛmu',
  'nav.fee_deletion_log.subtitle': 'Sika nkrataa a wɔatwa mu ne deɛ nti a wɔtwaa mu',

  'nav.classes.short': 'Klas ne Gyinapɛn',
  'nav.classes.title': 'Klas ne Gyinapɛn',
  'nav.classes.subtitle': 'Siesie Creche kɔsi JHS klas ahodoɔ ne klas akyerɛkyerɛfoɔ',

  'nav.attendance.short': 'Daa Ba ne QR',
  'nav.attendance.title': 'Daa Ba Kyerɛw ne QR',
  'nav.attendance.subtitle': 'Kyerɛw asuafoɔ a wɔaba sukuu da biara ne QR scan',

  'nav.attendance_report.short': 'Daa Ba Amanneɛbɔ',
  'nav.attendance_report.title': 'Daa Ba Amanneɛbɔ',
  'nav.attendance_report.subtitle': 'Hwɛ sɛnea asuafoɔ ba sukuu wɔ nna pɔtee bi mu',

  'nav.exam_schedule.short': 'Sɔhwɛ Bereso',
  'nav.exam_schedule.title': 'Sɔhwɛ Nhyehyɛeɛ',
  'nav.exam_schedule.subtitle': 'Tɛɛm awieeɛ sɔhwɛ bereso, adan, ne ahwɛfoɔ',

  'nav.marks_entry.short': 'Nkontabuo (30/70)',
  'nav.marks_entry.title': 'Nkontabuo Kyerɛw (30/70)',
  'nav.marks_entry.subtitle': 'Kyerɛw klas adwuma 30% ne sɔhwɛ 70% nkonta wɔ Ghana nhyehyɛeɛ so',

  'nav.class_results.short': 'Klas Nkonta',
  'nav.class_results.title': 'Klas Nkonta Nyinaa',
  'nav.class_results.subtitle': 'Klas mu gyinapɛn ne nkonta krataa PDF tintim',

  'nav.terminal_report.short': 'Tɛɛm Rɛpɔɔt',
  'nav.terminal_report.title': 'Tɛɛm Rɛpɔɔt Krataa',
  'nav.terminal_report.subtitle': 'Osuani biara tɛɛm rɛpɔɔt, ne gyinapɛn, ne adwene',

  'nav.courses.short': 'Adesuadeɛ',
  'nav.courses.title': 'Adesuadeɛ',
  'nav.courses.subtitle': 'Sukuu adesuadeɛ, akyerɛkyerɛfoɔ, ne adesua adan',

  'nav.class_subject_map.short': 'Klas-Adesua Nkyekyɛmu',
  'nav.class_subject_map.title': 'Klas ne Adesuadeɛ Nkyekyɛmu',
  'nav.class_subject_map.subtitle': 'Fa adesuadeɛ ne akyerɛkyerɛfoɔ bata klas biara ho',

  'nav.timetable.short': 'Adesua Bereso',
  'nav.timetable.title': 'Adesua Bereso (Timetable)',
  'nav.timetable.subtitle': 'Nnawɔtwe biara adesua nhyehyɛeɛ ma klas biara',

  'nav.homework.short': 'Fie Adwuma',
  'nav.homework.title': 'Fie Adwuma ne Nsɔhwɛ',
  'nav.homework.subtitle': 'Ma asuafoɔ fie adwuma na gye wɔn mmuaeɛ',

  'nav.expenses.short': 'Sika Sɛeɛ',
  'nav.expenses.title': 'Sukuu Sika Sɛeɛ',
  'nav.expenses.subtitle': 'Anyinam ahoɔden, nnoɔma tɔ, ne sukuu mu ka ahodoɔ',

  'nav.income_expense.short': 'Sika Ba ne Sika Sɛeɛ',
  'nav.income_expense.title': 'Sika Ba ne Sika Sɛeɛ',
  'nav.income_expense.subtitle': 'Sukuu sika a aba mu ne deɛ wɔasɛe ne nkaeɛ',

  'nav.staff.short': 'Adwumafoɔ Nsɛm',
  'nav.staff.title': 'Akyerɛkyerɛfoɔ ne Adwumafoɔ',
  'nav.staff.subtitle': 'Adwumafoɔ din, mfonini, QR ID, ne wɔn dwumadie',

  'nav.payroll.short': 'Akatua Nhyehyɛeɛ',
  'nav.payroll.title': 'Akatua Nhyehyɛeɛ',
  'nav.payroll.subtitle': 'Bosome biara adwumafoɔ akatua siesie ne tua',

  'nav.salary_report.short': 'Akatua Amanneɛbɔ',
  'nav.salary_report.title': 'Akatua Amanneɛbɔ',
  'nav.salary_report.subtitle': 'Akyerɛkyerɛfoɔ ne adwumafoɔ akatua ho amanneɛbɔ',

  'nav.library.short': 'Nwomakorabea',
  'nav.library.title': 'Nwomakorabea (Library)',
  'nav.library.subtitle': 'Sukuu nwoma din, nwoma fɛm, ne nwoma san ba',

  'nav.transport.short': 'Sukuu Bɔɔs',
  'nav.transport.title': 'Sukuu Bɔɔs Akwantuo',
  'nav.transport.subtitle': 'Sukuu bɔɔs akwan, afirikafoɔ nɔma, ne asuafoɔ tena',

  'nav.campus_map.short': 'Sukuu ne Bɔɔs Mmap',
  'nav.campus_map.title': 'Sukuu ne Bɔɔs Mmap',
  'nav.campus_map.subtitle': 'Google Maps a ɛkyerɛ sukuu mmeaeɛ ne bɔɔs gyinabea',

  'nav.hostel.short': 'Asuafoɔ Tenabea',
  'nav.hostel.title': 'Asuafoɔ Tenabea (Hostel)',
  'nav.hostel.subtitle': 'Dan mu nhyehyɛeɛ, mpa dodoɔ, ne asuafoɔ kyɛ',

  'nav.inventory.short': 'Nnoɔma Korabea',
  'nav.inventory.title': 'Nnoɔma Korabea',
  'nav.inventory.subtitle': 'Nwoma, tɔk, ne sukuu nnoɔma a ɛwɔ hɔ dodoɔ',

  'nav.health_clinic.short': 'UHS Ayaresabea',
  'nav.health_clinic.title': 'UHS Akwahosan Dwumadie',
  'nav.health_clinic.subtitle': 'Sukuu ayaresabea nhyehyɛeɛ ne apɔmuden hwɛ',

  'nav.status_checker.short': 'Gyinapɛn Hwɛbea',
  'nav.status_checker.title': 'Adesua Gyinapɛn Hwɛbea',
  'nav.status_checker.subtitle': 'Hwɛ wo din wɔ sukuu mu, daa ba, ne sika tua',

  'nav.transcript_requests.short': 'Nkrataa Bisa',
  'nav.transcript_requests.title': 'Transcript ne Adansekrataa Bisa',
  'nav.transcript_requests.subtitle': 'Bisa aban adansekrataa ne transcript na di akyi',

  'nav.assess_staff.short': 'Susu Ɔkyerɛkyerɛni',
  'nav.assess_staff.title': 'Susu Ɔkyerɛkyerɛni Dwumadie',
  'nav.assess_staff.subtitle': 'Kyere wo adwene wɔ nkyerɛkyerɛ ne berɛ so ba ho',

  'nav.matriculation_oath.short': 'Ntamka Krataa',
  'nav.matriculation_oath.title': 'Sukuu Ntamka Krataa',
  'nav.matriculation_oath.subtitle': 'Asuafoɔ foforɔ ntamka wɔ suban pa ne adesua ho',

  'nav.students_guide.short': 'Asuafoɔ Akwankyerɛ',
  'nav.students_guide.title': 'Asuafoɔ Akwankyerɛ Nwoma',
  'nav.students_guide.subtitle': 'Sukuu mmara, 30/70 nkontabuo, ne suban ho nhyehyɛeɛ',

  'nav.report_schedules.short': 'Amanneɛbɔ Bereso',
  'nav.report_schedules.title': 'Amanneɛbɔ Bereso Nhyehyɛeɛ',
  'nav.report_schedules.subtitle': 'Hyehyɛ nnawɔtwe ne tɛɛm awieeɛ amanneɛbɔ ma mpanyinfoɔ',

  'nav.announcements.short': 'Nkaebɔ',
  'nav.announcements.title': 'Nkaebɔ ne Akrataa',
  'nav.announcements.subtitle': 'Sukuu nkaebɔ, PTA nhyiamu, ne amanneɛbɔ',

  'nav.notifications_log.short': 'SMS ne Email',
  'nav.notifications_log.title': 'SMS ne Email Nkra',
  'nav.notifications_log.subtitle': 'Soma nkra kɔma awofoɔ ne adwumafoɔ wɔ fon ne email so',

  'nav.documents.short': 'Nkrataa Siebea',
  'nav.documents.title': 'Nkrataa Siebea',
  'nav.documents.subtitle': 'Sukuu mmara nkrataa ne amanneɛbɔ a wobɛtumi atwe',

  'nav.id_cards.short': 'ID Kaad Studio',
  'nav.id_cards.title': 'ID Kaad Siesiebea',
  'nav.id_cards.subtitle': 'Yɛ asuafoɔ ne adwumafoɔ ID kaad na tintim wɔ A4 so',

  'nav.governance.short': 'Mpanyinfoɔ Nhyehyɛeɛ',
  'nav.governance.title': 'Mpanyinfoɔ Nhyehyɛeɛ ne RBAC',
  'nav.governance.subtitle': 'Hwɛ Ghana klas, dwumadie 26, tumi nkyekyɛmu, ne kyerɛw',

  'nav.settings.short': 'Sukuu Nhyehyɛeɛ',
  'nav.settings.title': 'Sukuu Nhyehyɛeɛ',
  'nav.settings.subtitle': 'Sukuu ahyɛnsodeɛ, nsaano twerɛ, R2, ne sukuu bue da',

  'nav.user_profile.short': 'Me Ho Nsɛm ne Kasa',
  'nav.user_profile.title': 'Me Ho Nsɛm, Kasa ne Ahobanbɔ',
  'nav.user_profile.subtitle': 'Wo dibea, kasa nsesaeɛ, ahobanbɔ, ne wo mfonini siesie',

  // User Profile & Preferences
  'profile.preferencesTitle': 'Dwumadie Nhyehyɛeɛ ne Kasa',
  'profile.preferencesSubtitle': 'Yi Brɔfo kasa anaa Ghana man mu kasa, ahosuo, ne fie dwumadibea nhyehyɛeɛ.',
  'profile.interfaceLanguage': 'Kasa a Wopɛ (English / Man Mu Kasa)',
  'profile.languageHelp': 'Kasa nsesaeɛ yi sie wɔ wo akawnt mu daa sɛ wobue sukuu dwumadie no a.',
  'profile.languageSaved': 'Wɔasesa kasa no wɔ dwumadie nyinaa mu.',
  'profile.surfaceTheme': 'Anim Ahosuo',
  'profile.themeDefault': 'Kriim (Fɛfɛ)',
  'profile.themeLight': 'Fitaa Kronn',
  'profile.themeDark': 'Esum Mu',
  'profile.homeDensity': 'Fie Nkrataa Nkyekyɛmu',
  'profile.layoutStandard': 'Kwan Pa (4)',
  'profile.layoutSpacious': 'Trɛtrɛ (3)',
  'profile.layoutCompact': 'Kakraa',
  'profile.changePhoto': 'Sesa Mfonini',
  'profile.uploadingPhoto': 'Ɛrekɔ...',
  'profile.verified': 'Wɔagye Atom',
  'profile.fullName': 'Din Nyinaa',
  'profile.emailAddress': 'Email Adrɛs',
  'profile.assignedRole': 'Wo Dibea',
  'profile.schoolTenant': 'Wo Sukuu',
  'profile.dataProtection': 'Nsɛm Ahobanbɔ ne Sukuu Nkyekyɛmu',
  'profile.payloadEncryption': 'Nsɛm Sie Ahobanbɔ',
  'profile.rowLevelScope': 'Sukuu Baako Nkyekyɛmu',
  'profile.linkedWards': 'Mma a Wɔwɔ Wo Ase',
  'profile.changePasswordTitle': 'Sesa Wo Paswɛd',
  'profile.currentPassword': 'Seesei Paswɛd *',
  'profile.newPassword': 'Paswɛd Foforɔ (bɛyɛ nkyerɛwdeɛ 6) *',
  'profile.confirmPassword': 'Si Paswɛd Foforɔ So Dua *',
  'profile.updatePassword': 'Sesa Paswɛd',
  'profile.updating': 'Ɛresesa...',
  'profile.photoUpdatedMsg': 'Wo mfonini foforɔ no ayɛ adwuma wɔ baabiara.',

  // Home Portal View
  'home.addQuickActions': 'Fa Dwumadie Ntɛm Ka Ho',
  'home.optimizeHomeLayout': 'Siesie Fie Nhyehyɛeɛ',
  'home.automateReportScheduling': 'Hyehyɛ amanneɛbɔ bereso',
  'home.addAiCapabilities': 'Fa AI boafoɔ di dwuma',
  'home.addQrScanner': 'Fa QR skana di dwuma',
  'home.quickActionsLabel': 'Dwumadie Ntɛm:',
  'home.directoryHeading': 'Sukuu Dwumadie ne Nhyehyɛeɛ Nyinaa',
  'home.searchServices': 'Hwehwɛ dwumadie (e.g. Ayaresabea, Mmap, Sika)...',
  'home.cat.all': 'Nyinaa',
  'home.cat.student': 'Asuafoɔ ne Adesua Gyeɛ',
  'home.cat.academic': 'Adesua ne Sɔhwɛ',
  'home.cat.finance': 'Sukuu Sika',
  'home.cat.campus': 'Sukuu ne Mmap',
  'home.cat.admin': 'Mpanyinfoɔ',
  'home.moduleNotLinked': 'Dwumadie Yi Nni Hɔ',
  'home.manageModules': 'Hwɛ Dwumadie So',
  'home.openGovernance': 'Bue Dwumadie Nhyehyɛeɛ',
  'home.fallbackSubtitle': 'Fie Dwumadibea Nkaebɔ',
  'home.customizePinnedTitle': 'Yi Dwumadie Ntɛm a Wopɛ',
  'home.customizePinnedSubtitle': 'Yi dwumadie a ɛbɛpue wɔ Fie Dwumadibea atifi.',
  'home.optimizeLayoutTitle': 'Siesie Fie Nhyehyɛeɛ, Ahosuo ne Kasa',
  'home.optimizeLayoutSubtitle': 'Nsesaeɛ nyinaa sie wɔ wo akawnt mu.',
  'home.cardGridDensity': 'Nkrataa Kɛseɛ Nhyehyɛeɛ',
  'home.workspaceTheme': 'Anim Ahosuo',
  'home.disabledNote': '(Dwumadie yi nni hɔ anaa wɔadum no.)',
  'analytics.exportGlobalCsv': 'Twe CSV Nyinaa',

  'home.card.ai_campus_assistant.title': 'AI Sukuu Boafoɔ',
  'home.card.campus_map.title': 'Sukuu ne Bɔɔs Mmap',
  'home.card.status_checker.title': 'Gyinapɛn Hwɛbea',
  'home.card.course_registration.title': 'Adesuadeɛ Kyerɛw',
  'home.card.matriculation_oath.title': 'Ntamka Krataa',
  'home.card.registration_slip.title': 'Adansekrataa ne QR ID',
  'home.card.hostel_accommodation.title': 'Asuafoɔ Tenabea',
  'home.card.check_results.title': 'Hwɛ Sɔhwɛ Nkonta',
  'home.card.assess_lecturer.title': 'Susu Ɔkyerɛkyerɛni',
  'home.card.bill_payments.title': 'Sukuu Sika ne Tua',
  'home.card.option_change.title': 'Klas Nsesaeɛ',
  'home.card.virtual_classroom.title': 'Adesua Dan ne Fie Adwuma',
  'home.card.graduation.title': 'Adesua Awieeɛ',
  'home.card.transcript_request.title': 'Transcript Bisa',
  'home.card.alumni_details.title': 'Asuafoɔ Dada Nsɛm',
  'home.card.students_guide.title': 'Asuafoɔ Akwankyerɛ',
  'home.card.uhs_ehealth.title': 'UHS Akwahosan Dwumadie',
  'home.card.lectures_timetable.title': 'Adesua Bereso',
  'home.card.transport_services.title': 'Sukuu Bɔɔs',
  'home.card.inventory_supplies.title': 'Nnoɔma Korabea',
  'home.card.reports_analytics.title': 'Amanneɛbɔ ne Nhwehwɛmu',
  'home.card.new_admission.title': 'Osuani Foforɔ Gyeɛ',
  'home.card.report_scheduling.title': 'Amanneɛbɔ Bereso',
  'home.card.classes_levels.title': 'Klas ne Ghana Gyinapɛn',
  'home.card.school_settings.title': 'Sukuu Nhyehyɛeɛ',
  'home.card.quick_fee_collect.title': 'Sika Gyeɛ Ntɛm (POS)',
  'home.card.qr_scanner.title': 'QR ID Daa Ba Skana',
  'home.card.qr_scanner.desc': 'Bue kamɛra QR ID skana de kyerɛw asuafoɔ daa ba ntɛm.',

  'overview.totalStudents': 'Asuafoɔ a Wɔwɔ Hɔ',
  'overview.todayAttendance': 'Ɛnnɛ Daa Ba',
  'overview.honorRoll': 'Animuonyam Nkonta',
  'overview.feeCollection': 'Sika Gyeɛ Gyinapɛn',
  'overview.printSummary': 'Tintim Amanneɛbɔ',
  'overview.studentEnrollment': 'Asuafoɔ Dodoɔ',
  'overview.teacherRatios': 'Akyerɛkyerɛfoɔ ne Asuafoɔ Nkyekyɛmu',
  'overview.attendanceTrends': 'Daa Ba Nsɛm Nsakraeɛ',
  'overview.feePerformance': 'Sukuu Sika Gyeɛ Nkɔsoɔ',
  'overview.barChart': 'Baa Kyat',
  'overview.lineChart': 'Lain Kyat',
  'overview.pieChart': 'Pai Kyat',
  'overview.printBtn': 'Tintim Amanneɛbɔ',
  'overview.alertsTitle': 'Nkaebɔ ne Adesua Berɛ Nhyehyɛeɛ',
  'overview.alertsSubtitle': 'Adesua gyeɛ berɛ, sukuu sika tua nna, ne nkonta foforɔ',
  'overview.allAlerts': 'Nkaebɔ Nyinaa',
  'overview.enrollment': 'Adesua Gyeɛ',
  'overview.payments': 'Sika Tua',
  'overview.grades': 'Nkonta',
  'overview.addDeadline': 'Fa Berɛ Foforɔ Ka Ho',
};

const GA_DICT: Partial<TranslationDictionary> = {
  // Common UI
  'ui.back': 'Kuu Sɛɛ',
  'ui.home': 'Shia',
  'ui.refresh': 'Fee Ehee',
  'ui.printReport': 'Printi / PDF Amaniɛbɔ',
  'ui.takeAttendance': 'Ŋmaa Gbi Nitsumɔ',
  'ui.overview': 'Shishijee',
  'ui.signOut': 'Jee Mli',
  'ui.searchPlaceholder': 'Taomɔ nikaselɔi, tsɔɔlɔi loo nikasemɔ...',
  'ui.theme': 'Su',
  'ui.cream': 'Kriim',
  'ui.light': 'La',
  'ui.dark': 'Duŋ',
  'ui.language': 'Wiemɔ',
  'ui.saveAndClose': 'Kɛto ni Oŋa',
  'ui.close': 'Ŋa',
  'ui.done': 'Agbe Naa',
  'ui.customize': 'Saa',
  'ui.dismiss': 'Jiemɔ',
  'ui.newFeature': 'Nɔ Hee',
  'ui.design': 'Gbɛjianɔtoo',
  'ui.aiFeatures': 'AI Nitsumɔi',
  'ui.restoringSession': 'Miito oshishijee lɛ he gbɛjianɔ...',
  'ui.moduleUnavailableTitle': 'Nitsumɔ Nɛɛ Bɛ Jɛmɛ',
  'ui.moduleUnavailableDesc': 'Agbe nitsumɔ nɛɛ yɛ Skul Gbɛjianɔtoo mli loo ogbɛnaa bɛ he gbɛ.',
  'ui.returnHome': 'Kuu Sɛɛ Kɛya Shia',
  'ui.all': 'Fɛɛ',

  // Sidebar Groups
  'group.MAIN': 'TITIRI',
  'group.STUDENTS & ADMISSIONS': 'NIKASELƆI NI HEE KƐBAA',
  'group.FEES': 'SKUL SHIKA',
  'group.ACADEMICS': 'NIKASEMƆ SAJI',
  'group.FINANCE': 'SHIKA HELƐ',
  'group.STAFF / PAYROLL': 'NITSULƆI NI NYƆMƆWOO',
  'group.CAMPUS OPERATIONS': 'SKUL MLI NITSUMƆI',
  'group.STUDENT & PORTAL SERVICES': 'NIKASELƆI SƐRVES',
  'group.COMMUNICATION & DOCS': 'SHɛɛ NI WOJI',
  'group.ADMIN & ACCOUNT': 'NƆKWƐLƆI NI AKAUNT',

  'bgroup.Main': 'Titiri',
  'bgroup.Students': 'Nikaselɔi',
  'bgroup.Academics': 'Nikasemɔ',
  'bgroup.Fees & Finance': 'Skul Shika',
  'bgroup.Staff & Payroll': 'Nitsulɔi ni Nyɔmɔwoo',
  'bgroup.Campus Operations': 'Skul Mli Nitsumɔi',
  'bgroup.Communication': 'Shɛɛ ni Woji',
  'bgroup.Administration': 'Nɔkwɛmɔ',
  'bgroup.Account': 'Mi Akaunt',
  'bgroup.Portal Services': 'Portal Nitsumɔi',

  'nav.home.short': 'Shia Portal',
  'nav.home.title': 'Shia Portal',
  'nav.home.subtitle': 'Nikaselɔi asɛrves, nikasemɔ, ni skul nitsumɔi fɛɛ gbɛjianɔtoo',

  'nav.overview.short': 'Dashbɔɔd',
  'nav.overview.title': 'Skul Dashbɔɔd',
  'nav.overview.subtitle': 'Skul mli nitsumɔi, gbi fɛɛ gbi baa, saji, ni shika hemɔ',

  'nav.ai_assistant.short': 'AI Skul Yelikɛbualɔ',
  'nav.ai_assistant.title': 'AI Skul Yelikɛbualɔ',
  'nav.ai_assistant.subtitle': 'AI yelikɛbualɔ kɛha nikasemɔ gbɛjianɔtoo, woji aŋmaa, ni skul saji',

  'nav.analytics.short': 'Amaniɛbɔ ni Pɛimɔ',
  'nav.analytics.title': 'Amaniɛbɔ ni Pɛimɔ',
  'nav.analytics.subtitle': 'Nikaselɔi ayibɔ, gbi fɛɛ gbi baa, ni shika hemɔ PDF/CSV',

  'nav.enquiries.short': 'Skul Biɛmɔ',
  'nav.enquiries.title': 'Skul Biɛmɔ Saji',
  'nav.enquiries.subtitle': 'Fɔlɔi ni biɔ skul he saji ni nikaselɔi heei ahemɔ',

  'nav.students.short': 'Nikaselɔi Fɛɛ ni QR ID',
  'nav.students.title': 'Nikaselɔi ni QR ID',
  'nav.students.subtitle': 'Nikaselɔi agbɛi, QR ID woji, ni tɛɛm amaniɛbɔ',

  'nav.new_admission.short': 'Nikaselɔ Hee Hemɔ',
  'nav.new_admission.title': 'Nikaselɔ Hee Hemɔ',
  'nav.new_admission.subtitle': 'Ŋmaa nikaselɔ hee gbɛi, fɔlɔi asaji, ni klas ni eyaa mli',

  'nav.passed_out.short': 'Mɛi ni Egbe Naa',
  'nav.passed_out.title': 'Mɛi ni Egbe Skul Naa',
  'nav.passed_out.subtitle': 'Nikaselɔi momo ni egbe naa lɛ ahe yinɔsane',

  'nav.promotion.short': 'Klas Yaa Hiɛ',
  'nav.promotion.title': 'Klas Mli Yaa Hiɛ',
  'nav.promotion.subtitle': 'Ha nikaselɔi aya klas hee mli yɛ Ghana skul gbɛjianɔtoo naa',

  'nav.session_report.short': 'Bereso Amaniɛbɔ',
  'nav.session_report.title': 'Bereso Amaniɛbɔ',
  'nav.session_report.subtitle': 'Klas fɛɛ klas nikaselɔi ayibɔ, shika woo, ni baa amaniɛbɔ',

  'nav.fee_structure.short': 'Skul Shika Gbɛjianɔ',
  'nav.fee_structure.title': 'Skul Shika Gbɛjianɔ',
  'nav.fee_structure.subtitle': 'Shika ni klas fɛɛ klas woɔ yɛ tɛɛm loo afi mli',

  'nav.fees.short': 'Skul Shika Hemɔ',
  'nav.fees.title': 'Skul Shika Hemɔ',
  'nav.fees.subtitle': 'Nikaselɔi ashika woji, nyɔmɔwoo, ni shika ni eshwɛ',

  'nav.quick_fee.short': 'Shika Hemɔ Oya',
  'nav.quick_fee.title': 'Shika Hemɔ Oya (POS)',
  'nav.quick_fee.subtitle': 'He skul shika oya ni ofee GH₵ PDF risiit amrɔ nɔŋŋ',

  'nav.whatsapp_reminder.short': 'WhatsApp Kaimɔ',
  'nav.whatsapp_reminder.title': 'WhatsApp Shika Kaimɔ',
  'nav.whatsapp_reminder.subtitle': 'Maje WhatsApp shɛɛ kɛha fɔlɔi yɛ skul shika ni eshwɛ he',

  'nav.fee_deletion_log.short': 'Shika Jiemɔ Wolo',
  'nav.fee_deletion_log.title': 'Shika Woji Ajimɔ Pɛimɔ',
  'nav.fee_deletion_log.subtitle': 'Shika woji ni aku sɛɛ ajie ni nɔ hewɔ',

  'nav.classes.short': 'Klas ni Gbɛhei',
  'nav.classes.title': 'Klas ni Gbɛhei',
  'nav.classes.subtitle': 'Too Creche kɛyashi JHS klas srɔtoi ni klas tsɔɔlɔi ahe gbɛjianɔ',

  'nav.attendance.short': 'Gbi Baa ni QR',
  'nav.attendance.title': 'Gbi Baa ni QR Scan',
  'nav.attendance.subtitle': 'Ŋmaa nikaselɔi ni ba skul ŋmɛnɛ kɛ QR skan',

  'nav.attendance_report.short': 'Gbi Baa Amaniɛbɔ',
  'nav.attendance_report.title': 'Gbi Baa Amaniɛbɔ',
  'nav.attendance_report.subtitle': 'Kwɛmɔ bɔ ni nikaselɔi baa skul yɛ gbii komɛi amli',

  'nav.exam_schedule.short': 'Kaa Be Gbɛjianɔ',
  'nav.exam_schedule.title': 'Kaa Be Gbɛjianɔtoo',
  'nav.exam_schedule.subtitle': 'Tɛɛm naagbee kaa bei, tsũi, ni nɔkwɛlɔi',

  'nav.marks_entry.short': 'Nɔmba Ŋmaa (30/70)',
  'nav.marks_entry.title': 'Nɔmba Ŋmaa (30/70)',
  'nav.marks_entry.subtitle': 'Ŋmaa klas nitsumɔ 30% ni kaa 70% nɔmba',

  'nav.class_results.short': 'Klas Nɔmba Fɛɛ',
  'nav.class_results.title': 'Klas Nɔmba Amaniɛbɔ',
  'nav.class_results.subtitle': 'Klas gbɛhei ni PDF rɛpɔɔt woji kɛha nikaselɔi fɛɛ',

  'nav.terminal_report.short': 'Tɛɛm Rɛpɔɔt',
  'nav.terminal_report.title': 'Tɛɛm Rɛpɔɔt Wolo',
  'nav.terminal_report.subtitle': 'Nikaselɔ fɛɛ nikaselɔ tɛɛm rɛpɔɔt, gbɛhe, ni tsɔɔlɔ wiemɔ',

  'nav.courses.short': 'Nikasemɔi',
  'nav.courses.title': 'Nikasemɔi (Subjects)',
  'nav.courses.subtitle': 'Skul nikasemɔi, tsɔɔlɔi, ni nikasemɔ tsũi',

  'nav.class_subject_map.short': 'Klas-Nikasemɔ Toi',
  'nav.class_subject_map.title': 'Klas ni Nikasemɔ Gbɛjianɔtoo',
  'nav.class_subject_map.subtitle': 'Ha klas fɛɛ klas aná lɛ diɛŋtsɛ enikasemɔi ni tsɔɔlɔi',

  'nav.timetable.short': 'Nikasemɔ Be',
  'nav.timetable.title': 'Nikasemɔ Be (Timetable)',
  'nav.timetable.subtitle': 'Otsi fɛɛ otsi nikasemɔ be kɛha klas fɛɛ klas',

  'nav.homework.short': 'Shia Nitsumɔ',
  'nav.homework.title': 'Shia Nitsumɔi',
  'nav.homework.subtitle': 'Ha shia nitsumɔi ni ohe hetooi kɛjɛ nikaselɔi adɛŋ',

  'nav.expenses.short': 'Shika Fitemɔ',
  'nav.expenses.title': 'Skul Shika Fitemɔ',
  'nav.expenses.subtitle': 'La, nu, nibii heei, ni skul mli nyɔmɔwoo',

  'nav.income_expense.short': 'Shika Baa ni Fitemɔ',
  'nav.income_expense.title': 'Shika Baa ni Shika Fitemɔ',
  'nav.income_expense.subtitle': 'Shika ni eba mli, nɔ ni afite, ni nɔ ni eshwɛ',

  'nav.staff.short': 'Nitsulɔi Ahe Saji',
  'nav.staff.title': 'Tsɔɔlɔi ni Nitsulɔi',
  'nav.staff.subtitle': 'Nitsulɔi agbɛi, mfonirii, QR ID, ni nitsumɔi',

  'nav.payroll.short': 'Nyɔmɔwoo Gbɛjianɔ',
  'nav.payroll.title': 'Nyɔmɔwoo Gbɛjianɔ',
  'nav.payroll.subtitle': 'Nyɔɔŋ fɛɛ nyɔɔŋ nitsulɔi anyɔmɔwoo siesiemɔ',

  'nav.salary_report.short': 'Nyɔmɔwoo Amaniɛbɔ',
  'nav.salary_report.title': 'Nyɔmɔwoo Amaniɛbɔ',
  'nav.salary_report.subtitle': 'Tsɔɔlɔi ni nitsulɔi anyɔmɔwoo he amaniɛbɔ',

  'nav.library.short': 'Woji Atoohe',
  'nav.library.title': 'Woji Atoohe (Library)',
  'nav.library.subtitle': 'Skul woji agbɛi, woji faa, ni kuu sɛɛ baa',

  'nav.transport.short': 'Skul Bɔɔs',
  'nav.transport.title': 'Skul Bɔɔs Gbɛi',
  'nav.transport.subtitle': 'Bɔɔs gbɛi, drɛbafoi anɔma, ni nikaselɔi ataa',

  'nav.campus_map.short': 'Skul ni Bɔɔs Map',
  'nav.campus_map.title': 'Skul ni Bɔɔs Gbɛ Map',
  'nav.campus_map.subtitle': 'Google Maps ni tsɔɔ skul hei ni bɔɔs shishijee hei',

  'nav.hostel.short': 'Nikaselɔi Ashia',
  'nav.hostel.title': 'Nikaselɔi Ashia (Hostel)',
  'nav.hostel.subtitle': 'Tsũi mli gbɛjianɔtoo, saatsei, ni nikaselɔi',

  'nav.inventory.short': 'Nibii Atoohe',
  'nav.inventory.title': 'Nibii Atoohe (Inventory)',
  'nav.inventory.subtitle': 'Woji, tɔk, ni skul nibii ayibɔ kwɛmɔ',

  'nav.health_clinic.short': 'UHS Helatsamɔhe',
  'nav.health_clinic.title': 'UHS Gbɔmɔtsoŋ Hewalɛ',
  'nav.health_clinic.subtitle': 'Skul helatsamɔhe gbɛjianɔtoo ni tsofafeemɔ',

  'nav.status_checker.short': 'Gbɛhe Kwɛmɔhe',
  'nav.status_checker.title': 'Nikasemɔ Gbɛhe Kwɛmɔhe',
  'nav.status_checker.subtitle': 'Kwɛmɔ ogbɛi yɛ skul mli, gbi baa, ni shika woo',

  'nav.transcript_requests.short': 'Transcript Biɛmɔ',
  'nav.transcript_requests.title': 'Transcript ni Woji Biɛmɔ',
  'nav.transcript_requests.subtitle': 'Bi skul odaseyeli wolo ni transcript',

  'nav.assess_staff.short': 'Pɛi Tsɔɔlɔ Mli',
  'nav.assess_staff.title': 'Pɛi Tsɔɔlɔ Nitsumɔ Mli',
  'nav.assess_staff.subtitle': 'Ha ojwɛŋmɔ yɛ nitsɔɔmɔ kpakpa ni be mli baa he',

  'nav.matriculation_oath.short': 'Kitakamɔ Wolo',
  'nav.matriculation_oath.title': 'Skul Kitakamɔ Wolo',
  'nav.matriculation_oath.subtitle': 'Nikaselɔi akitakamɔ yɛ jeŋba kpakpa ni nikasemɔ he',

  'nav.students_guide.short': 'Nikaselɔi Gbɛtsɔɔmɔ',
  'nav.students_guide.title': 'Nikaselɔi Gbɛtsɔɔmɔ Wolo',
  'nav.students_guide.subtitle': 'Skul mlai, 30/70 nɔmba, ni jeŋba kpakpa gbɛtsɔɔmɔ',

  'nav.report_schedules.short': 'Amaniɛbɔ Be',
  'nav.report_schedules.title': 'Amaniɛbɔ Be Gbɛjianɔ',
  'nav.report_schedules.subtitle': 'Too otsi ni tɛɛm naagbee amaniɛbɔ be kɛha nɔkwɛlɔi',

  'nav.announcements.short': 'Adafitswaa',
  'nav.announcements.title': 'Adafitswaa ni Shɛɛ',
  'nav.announcements.subtitle': 'Skul adafitswaa, PTA kpeei, ni shɛɛ heei',

  'nav.notifications_log.short': 'SMS ni Email',
  'nav.notifications_log.title': 'SMS ni Email Shɛɛ',
  'nav.notifications_log.subtitle': 'Maje shɛɛ kɛha fɔlɔi ni nitsulɔi yɛ foŋ ni email nɔ',

  'nav.documents.short': 'Woji Atoohe',
  'nav.documents.title': 'Woji Atoohe (Documents)',
  'nav.documents.subtitle': 'Skul mlai woji ni amaniɛbɔ ni obaanyɛ odawnlood',

  'nav.id_cards.short': 'ID Kaad Studio',
  'nav.id_cards.title': 'ID Kaad Siesiemɔhe',
  'nav.id_cards.subtitle': 'Fee nikaselɔi ni nitsulɔi a-ID kaad ni oprinti',

  'nav.governance.short': 'Nɔkwɛlɔi Gbɛjianɔ',
  'nav.governance.title': 'Nɔkwɛlɔi Gbɛjianɔtoo ni RBAC',
  'nav.governance.subtitle': 'Kwɛmɔ Ghana klas, nitsumɔi 26, hegbɛi, ni woji anɔ',

  'nav.settings.short': 'Skul Gbɛjianɔtoo',
  'nav.settings.title': 'Skul Gbɛjianɔtoo',
  'nav.settings.subtitle': 'Skul okadi, niŋmaa, R2, ni skul gbelemɔ gbi',

  'nav.user_profile.short': 'Mi He Saji ni Wiemɔ',
  'nav.user_profile.title': 'Mi He Saji, Wiemɔ ni Shweshweeshwe',
  'nav.user_profile.subtitle': 'Ogbɛhe, wiemɔ tsakemɔ, shweshweeshwe, ni omfoniri siesiemɔ',

  // Profile Preferences
  'profile.preferencesTitle': 'Ohe Gbɛjianɔtoo ni Wiemɔ',
  'profile.preferencesSubtitle': 'Halamɔ Blɔfo loo Ghana maŋ wiemɔi, su, ni shia nitsumɔi agbɛjianɔtoo.',
  'profile.interfaceLanguage': 'Wiemɔ ni Osumɔɔ (English / Maŋ Wiemɔ)',
  'profile.languageHelp': 'Wiemɔ tsakemɔ nɛɛ hiɔ o-akaunt lɛ mli daa kɛ́ obaa skul nitsumɔhe lɛ.',
  'profile.languageSaved': 'Atsake wiemɔ lɛ yɛ skul nitsumɔhe lɛ fɛɛ mli.',
  'profile.surfaceTheme': 'Hiɛ Su Gbɛjianɔ',
  'profile.themeDefault': 'Kriim',
  'profile.themeLight': 'Yɛŋ Krɔŋŋ',
  'profile.themeDark': 'Duŋ Mli',
  'profile.homeDensity': 'Shia Woji Agbɛjianɔ',
  'profile.layoutStandard': 'Kpakpa (4)',
  'profile.layoutSpacious': 'Lɛɛ (3)',
  'profile.layoutCompact': 'Bibioo',
  'profile.changePhoto': 'Tsake Mfoniri',
  'profile.uploadingPhoto': 'Miitsu...',
  'profile.verified': 'Ama Nɔ Mi',
  'profile.fullName': 'Gbɛi Fɛɛ',
  'profile.emailAddress': 'Email Adrɛs',
  'profile.assignedRole': 'Ogbɛhe',
  'profile.schoolTenant': 'Oskul',
  'profile.dataProtection': 'Saji Ahe Buu ni Skul Nɔkwɛmɔ',
  'profile.payloadEncryption': 'Saji Ahe Buu',
  'profile.rowLevelScope': 'Skul Kome Nɔkwɛmɔ',
  'profile.linkedWards': 'Bii ni Yɔɔ Oshishi',
  'profile.changePasswordTitle': 'Tsake Paswɛd',
  'profile.currentPassword': 'Amrɔ Paswɛd *',
  'profile.newPassword': 'Paswɛd Hee (niŋmaa 6 kɛyaa) *',
  'profile.confirmPassword': 'Ma Paswɛd Hee Nɔ Mi *',
  'profile.updatePassword': 'Tsake Paswɛd',
  'profile.updating': 'Miitsake...',
  'profile.photoUpdatedMsg': 'Atsake omfoniri lɛ yɛ he fɛɛ he.',

  // Home Portal
  'home.addQuickActions': 'Kɛ Nitsumɔ Oya Fata He',
  'home.optimizeHomeLayout': 'Siesie Shia Gbɛjianɔtoo',
  'home.automateReportScheduling': 'Too amaniɛbɔ be gbɛjianɔ',
  'home.addAiCapabilities': 'Kɛ AI yelikɛbualɔ tsu nii',
  'home.addQrScanner': 'Kɛ QR skana fata he',
  'home.quickActionsLabel': 'Nitsumɔ Oya:',
  'home.directoryHeading': 'Skul Sɛrves ni Nitsumɔi Fɛɛ',
  'home.searchServices': 'Taomɔ sɛrves (e.g. Helatsamɔhe, Map, Shika)...',
  'home.cat.all': 'Fɛɛ',
  'home.cat.student': 'Nikaselɔi ni Hemɔ',
  'home.cat.academic': 'Nikasemɔ ni Kaa',
  'home.cat.finance': 'Skul Shika',
  'home.cat.campus': 'Skul ni Map',
  'home.cat.admin': 'Nɔkwɛmɔ',
  'home.moduleNotLinked': 'Nitsumɔ Nɛɛ Bɛ Jɛmɛ',
  'home.manageModules': 'Kwɛmɔ Nitsumɔi Anɔ',
  'home.openGovernance': 'Gbele Nitsumɔ Gbɛjianɔtoo',
  'home.fallbackSubtitle': 'Shia Portal Adafitswaa',
  'home.customizePinnedTitle': 'Halamɔ Nitsumɔ Oya',
  'home.customizePinnedSubtitle': 'Halamɔ nitsumɔi ni baaje kpo yɛ o-Shia Portal yiteŋ.',
  'home.optimizeLayoutTitle': 'Siesie Shia Gbɛjianɔtoo, Su ni Wiemɔ',
  'home.optimizeLayoutSubtitle': 'Tsakemɔi fɛɛ baaŋma yɛ o-akaunt lɛ mli.',
  'home.cardGridDensity': 'Woji Adalɛ Gbɛjianɔ',
  'home.workspaceTheme': 'Hiɛ Su Gbɛjianɔ',
  'home.disabledNote': '(Nitsumɔ nɛɛ bɛ jɛmɛ loo agbe lɛ.)',
  'analytics.exportGlobalCsv': 'Dawnlood CSV Fɛɛ',

  'home.card.ai_campus_assistant.title': 'AI Skul Yelikɛbualɔ',
  'home.card.campus_map.title': 'Skul ni Bɔɔs Map',
  'home.card.status_checker.title': 'Gbɛhe Kwɛmɔhe',
  'home.card.course_registration.title': 'Nikasemɔ Ŋmaa',
  'home.card.matriculation_oath.title': 'Kitakamɔ Wolo',
  'home.card.registration_slip.title': 'Odaseyeli Wolo ni QR ID',
  'home.card.hostel_accommodation.title': 'Nikaselɔi Ashia',
  'home.card.check_results.title': 'Kwɛmɔ Kaa Nɔmba',
  'home.card.assess_lecturer.title': 'Pɛi Tsɔɔlɔ Mli',
  'home.card.bill_payments.title': 'Skul Shika ni Woo',
  'home.card.option_change.title': 'Klas Tsakemɔ',
  'home.card.virtual_classroom.title': 'Nikasemɔ Tsu ni Shia Nitsumɔ',
  'home.card.graduation.title': 'Nikasemɔ Naagbee',
  'home.card.transcript_request.title': 'Transcript Biɛmɔ',
  'home.card.alumni_details.title': 'Nikaselɔi Momo Saji',
  'home.card.students_guide.title': 'Nikaselɔi Gbɛtsɔɔmɔ',
  'home.card.uhs_ehealth.title': 'UHS Hewalɛ Sɛrves',
  'home.card.lectures_timetable.title': 'Nikasemɔ Be',
  'home.card.transport_services.title': 'Skul Bɔɔs',
  'home.card.inventory_supplies.title': 'Nibii Atoohe',
  'home.card.reports_analytics.title': 'Amaniɛbɔ ni Pɛimɔ',
  'home.card.new_admission.title': 'Nikaselɔ Hee Hemɔ',
  'home.card.report_scheduling.title': 'Amaniɛbɔ Be Gbɛjianɔ',
  'home.card.classes_levels.title': 'Klas ni Ghana Gbɛhei',
  'home.card.school_settings.title': 'Skul Gbɛjianɔtoo',
  'home.card.quick_fee_collect.title': 'Shika Hemɔ Oya (POS)',
  'home.card.qr_scanner.title': 'QR ID Gbi Baa Skana',
  'home.card.qr_scanner.desc': 'Gbele kamɛra QR ID skana kɛha nikaselɔi agbi baa ŋmaa.',

  'overview.totalStudents': 'Nikaselɔi ni Yɔɔ',
  'overview.todayAttendance': 'Ŋmɛnɛ Gbi Baa',
  'overview.honorRoll': 'Hiɛnyam Nɔmba',
  'overview.feeCollection': 'Shika Hemɔ Gbɛhe',
  'overview.printSummary': 'Printi Amaniɛbɔ',
  'overview.studentEnrollment': 'Nikaselɔi Ayibɔ',
  'overview.teacherRatios': 'Tsɔɔlɔi ni Nikaselɔi Gbɛjianɔ',
  'overview.attendanceTrends': 'Gbi Baa Gbɛjianɔ',
  'overview.feePerformance': 'Shika Hemɔ Hiɛyaa',
  'overview.barChart': 'Baa Tsart',
  'overview.lineChart': 'Lain Tsart',
  'overview.pieChart': 'Pai Tsart',
  'overview.printBtn': 'Printi Amaniɛbɔ',
  'overview.alertsTitle': 'Adafitswaa ni Nikasemɔ Kaimɔ',
  'overview.alertsSubtitle': 'Hemɔ be naagbee, skul shika woo bei, ni kaa nɔmbai heei',
  'overview.allAlerts': 'Adafitswaa Fɛɛ',
  'overview.enrollment': 'Hemɔ',
  'overview.payments': 'Nyɔmɔwoo',
  'overview.grades': 'Nɔmbai',
  'overview.addDeadline': 'Kɛ Be Naagbee Fata He',
};

const EE_DICT: Partial<TranslationDictionary> = {
  // Common UI
  'ui.back': 'Trɔ Megbe',
  'ui.home': 'Aƒe',
  'ui.refresh': 'Wɔe Yeye',
  'ui.printReport': 'Ta / PDF Nyatakaka',
  'ui.takeAttendance': 'Ŋlɔ Gbeƒãɖeɖe',
  'ui.overview': 'Gɔmedzedze',
  'ui.signOut': 'Do Go',
  'ui.searchPlaceholder': 'Di nusrɔ̃lawo, nufialawo alo nusɔsrɔ̃...',
  'ui.theme': 'Amadede',
  'ui.cream': 'Kriim',
  'ui.light': 'Kekeli',
  'ui.dark': 'Viviti',
  'ui.language': 'Gbe',
  'ui.saveAndClose': 'Dzrae eye Nàtu',
  'ui.close': 'Tu',
  'ui.done': 'Vɔ',
  'ui.customize': 'Trɔ Asi Le Eŋu',
  'ui.dismiss': 'Ðe Eɖa',
  'ui.newFeature': 'Nu Yeye',
  'ui.design': 'Ðoɖo',
  'ui.aiFeatures': 'AI Dɔwɔnuwo',
  'ui.restoringSession': 'Míele wò dɔwɔƒea dzram ɖo...',
  'ui.moduleUnavailableTitle': 'Dɔwɔnu Sia Meli O',
  'ui.moduleUnavailableDesc': 'Wotsi dɔwɔnu sia le Suku Ðoɖowo me alo wò ɖoƒe meɖe mɔ nɛ o.',
  'ui.returnHome': 'Trɔ Yi Aƒe Portal',
  'ui.all': 'Katã',

  // Sidebar Groups
  'group.MAIN': 'VEVIETƆWO',
  'group.STUDENTS & ADMISSIONS': 'NUSRƆ̃LAWO KPLE XƆXƆ',
  'group.FEES': 'SUKU GA',
  'group.ACADEMICS': 'NUSƆSRƆ̃ NYAWO',
  'group.FINANCE': 'GA NYAWO',
  'group.STAFF / PAYROLL': 'DƆWƆLAWO KPLE FEXEXE',
  'group.CAMPUS OPERATIONS': 'SUKU ME DƆWƆWƆWO',
  'group.STUDENT & PORTAL SERVICES': 'NUSRƆ̃LAWO ƑE DƆWƆƒE',
  'group.COMMUNICATION & DOCS': 'GANYAWO KPLE AGBALẼWO',
  'group.ADMIN & ACCOUNT': 'DZIKPƆLAWO KPLE AKAWNT',

  'bgroup.Main': 'Vevietɔwo',
  'bgroup.Students': 'Nusrɔ̃lawo',
  'bgroup.Academics': 'Nusɔsrɔ̃',
  'bgroup.Fees & Finance': 'Suku Ga',
  'bgroup.Staff & Payroll': 'Dɔwɔlawo kple Fexexe',
  'bgroup.Campus Operations': 'Suku Me Dɔwɔwɔwo',
  'bgroup.Communication': 'Ganyawo kple Agbalẽwo',
  'bgroup.Administration': 'Dzikpɔkpɔ',
  'bgroup.Account': 'Nye Akawnt',
  'bgroup.Portal Services': 'Portal Dɔwɔwɔwo',

  'nav.home.short': 'Aƒe Portal',
  'nav.home.title': 'Aƒe Portal',
  'nav.home.subtitle': 'Nusrɔ̃lawo ƒe dɔwɔwɔwo, nusɔsrɔ̃, kple suku ɖoɖowo katã',

  'nav.overview.short': 'Dashbɔd',
  'nav.overview.title': 'Suku Dashbɔd',
  'nav.overview.subtitle': 'Suku me dɔwɔwɔwo, gbe sia gbe vava, gbeƒãɖeɖe, kple ga xɔxɔ',

  'nav.ai_assistant.short': 'AI Suku Kpeɖeŋutɔ',
  'nav.ai_assistant.title': 'AI Suku Kpeɖeŋutɔ',
  'nav.ai_assistant.subtitle': 'AI kpeɖeŋutɔ na nusɔsrɔ̃ ɖoɖo, agbalẽŋɔŋlɔ, kple suku mɔfiafia',

  'nav.analytics.short': 'Nyatakaka kple Numekuku',
  'nav.analytics.title': 'Nyatakaka kple Numekuku',
  'nav.analytics.subtitle': 'Nusrɔ̃lawo ƒe xexlẽme, gbe sia gbe vava, kple ga xɔxɔ PDF/CSV',

  'nav.enquiries.short': 'Suku Biabia',
  'nav.enquiries.title': 'Suku Biabia Nyawo',
  'nav.enquiries.subtitle': 'Dzilawo ƒe biabiawo kple nusrɔ̃la yeyewo xɔxɔ',

  'nav.students.short': 'Nusrɔ̃lawo Katã kple QR ID',
  'nav.students.title': 'Nusrɔ̃lawo kple QR ID',
  'nav.students.subtitle': 'Nusrɔ̃lawo ƒe ŋkɔwo, QR ID agbalẽviwo, kple tɛɛm nyatakaka',

  'nav.new_admission.short': 'Nusrɔ̃la Yeye Xɔxɔ',
  'nav.new_admission.title': 'Nusrɔ̃la Yeye Xɔxɔ',
  'nav.new_admission.subtitle': 'Ŋlɔ nusrɔ̃la yeye ŋkɔ, dzilawo ƒe nyawo, kple klas si wòyi',

  'nav.passed_out.short': 'Nusrɔ̃la Xoxowo',
  'nav.passed_out.title': 'Nusrɔ̃la Siwo Wu Suku Nu',
  'nav.passed_out.subtitle': 'Nusrɔ̃la siwo wu suku nu la ƒe ŋutinya kple agbalẽwo',

  'nav.promotion.short': 'Klas Yiyi Ŋgɔ',
  'nav.promotion.title': 'Klas Me Yiyi Ŋgɔ',
  'nav.promotion.subtitle': 'Na nusrɔ̃lawo nayi klas yeye me le Ghana ɖoɖo nu',

  'nav.session_report.short': 'Ɣeyiɣi Nyatakaka',
  'nav.session_report.title': 'Ɣeyiɣi Nyatakaka',
  'nav.session_report.subtitle': 'Klas sia klas nusrɔ̃lawo ƒe xexlẽme, ga xɔxɔ, kple vava',

  'nav.fee_structure.short': 'Suku Ga Ðoɖo',
  'nav.fee_structure.title': 'Suku Ga Ðoɖo',
  'nav.fee_structure.subtitle': 'Ga si klas sia klas xea le tɛɛm alo ƒe sia ƒe me',

  'nav.fees.short': 'Suku Ga Xɔxɔ',
  'nav.fees.title': 'Suku Ga Xɔxɔ',
  'nav.fees.subtitle': 'Nusrɔ̃lawo ƒe ga agbalẽwo, fexexe, kple ga si susɔ',

  'nav.quick_fee.short': 'Ga Xɔxɔ Kaba',
  'nav.quick_fee.title': 'Ga Xɔxɔ Kaba (POS)',
  'nav.quick_fee.subtitle': 'Xɔ suku ga kaba eye nàta GH₵ PDF risiit enumake',

  'nav.whatsapp_reminder.short': 'WhatsApp Ŋkuɖodzinya',
  'nav.whatsapp_reminder.title': 'WhatsApp Suku Ga Ŋkuɖodzinya',
  'nav.whatsapp_reminder.subtitle': 'Ðo WhatsApp gbedeasi ɖe dzilawo tso suku ga si susɔ ŋu',

  'nav.fee_deletion_log.short': 'Ga Tutu Agbalẽ',
  'nav.fee_deletion_log.title': 'Ga Agbalẽ Tutu Numekuku',
  'nav.fee_deletion_log.subtitle': 'Ga agbalẽ siwo wotutu kple susu si ta wotutu wo',

  'nav.classes.short': 'Klas kple Ðoƒewo',
  'nav.classes.title': 'Klas kple Ðoƒewo',
  'nav.classes.subtitle': 'Ðo Creche va ɖo JHS klaswo kple klas nufialawo',

  'nav.attendance.short': 'Gbe Sia Gbe Vava kple QR',
  'nav.attendance.title': 'Gbe Sia Gbe Vava kple QR',
  'nav.attendance.subtitle': 'Ŋlɔ nusrɔ̃la siwo va suku egbe kple QR skan',

  'nav.attendance_report.short': 'Vava Nyatakaka',
  'nav.attendance_report.title': 'Vava Nyatakaka',
  'nav.attendance_report.subtitle': 'Kpɔ ale si nusrɔ̃lawo vaa sukui le ŋkeke aɖewo me',

  'nav.exam_schedule.short': 'Dodokpɔ Ðoɖo',
  'nav.exam_schedule.title': 'Dodokpɔwo Ƒe Ðoɖo',
  'nav.exam_schedule.subtitle': 'Tɛɛm nuwuwu dodokpɔ ɣeyiɣi, xɔwo, kple dzikpɔlawo',

  'nav.marks_entry.short': 'Xexlẽme Ŋɔŋlɔ (30/70)',
  'nav.marks_entry.title': 'Xexlẽme Ŋɔŋlɔ (30/70)',
  'nav.marks_entry.subtitle': 'Ŋlɔ klas dɔwɔwɔ 30% kple dodokpɔ 70% xexlẽme',

  'nav.class_results.short': 'Klas Emetsonuwɔwɔ',
  'nav.class_results.title': 'Klas Emetsonuwɔwɔ Katã',
  'nav.class_results.subtitle': 'Klas ɖoƒewo kple PDF rɛpɔɔt agbalẽwo na nusrɔ̃lawo',

  'nav.terminal_report.short': 'Tɛɛm Rɛpɔɔt',
  'nav.terminal_report.title': 'Tɛɛm Rɛpɔɔt Agbalẽ',
  'nav.terminal_report.subtitle': 'Nusrɔ̃la ɖe sia ɖe ƒe tɛɛm rɛpɔɔt, ɖoƒe, kple nyawo',

  'nav.courses.short': 'Nusɔsrɔ̃wo',
  'nav.courses.title': 'Nusɔsrɔ̃wo (Subjects)',
  'nav.courses.subtitle': 'Suku nusɔsrɔ̃wo, nufialawo, kple nusɔsrɔ̃ xɔwo',

  'nav.class_subject_map.short': 'Klas-Nusɔsrɔ̃ Ðoɖo',
  'nav.class_subject_map.title': 'Klas kple Nusɔsrɔ̃ Ðoɖo',
  'nav.class_subject_map.subtitle': 'Tsɔ nusɔsrɔ̃wo kple nufialawo de klas sia klas me',

  'nav.timetable.short': 'Nusɔsrɔ̃ Ɣeyiɣi',
  'nav.timetable.title': 'Nusɔsrɔ̃ Ɣeyiɣi (Timetable)',
  'nav.timetable.subtitle': 'Kwasiɖa sia kwasiɖa nusɔsrɔ̃ ɖoɖo na klas sia klas',

  'nav.homework.short': 'Aƒe Me Dɔwɔwɔ',
  'nav.homework.title': 'Aƒe Me Dɔwɔwɔwo',
  'nav.homework.subtitle': 'Na aƒe me dɔwɔwɔwo eye nàxɔ ŋuɖoɖowo tso nusrɔ̃lawo gbɔ',

  'nav.expenses.short': 'Ga Zazã',
  'nav.expenses.title': 'Suku Ga Zazã',
  'nav.expenses.subtitle': 'Elektrik, tsi, nu ƒleƒle, kple suku me gazazãwo',

  'nav.income_expense.short': 'Ga Vava kple Zazã',
  'nav.income_expense.title': 'Ga Vava kple Ga Zazã',
  'nav.income_expense.subtitle': 'Ga si va eme, esi wozã, kple esi susɔ',

  'nav.staff.short': 'Dɔwɔlawo Ƒe Nyawo',
  'nav.staff.title': 'Nufialawo kple Dɔwɔlawo',
  'nav.staff.subtitle': 'Dɔwɔlawo ƒe ŋkɔwo, fotowo, QR ID, kple dɔwɔwɔ',

  'nav.payroll.short': 'Fexexe Ðoɖo',
  'nav.payroll.title': 'Fexexe Ðoɖo (Payroll)',
  'nav.payroll.subtitle': 'Ɣleti sia ɣleti dɔwɔlawo ƒe fetu dzadzraɖo kple xexe',

  'nav.salary_report.short': 'Fetu Nyatakaka',
  'nav.salary_report.title': 'Fetu Nyatakaka',
  'nav.salary_report.subtitle': 'Nufialawo kple dɔwɔlawo ƒe fetu nyatakaka',

  'nav.library.short': 'Agbalẽdzraɖoƒe',
  'nav.library.title': 'Agbalẽdzraɖoƒe (Library)',
  'nav.library.subtitle': 'Suku agbalẽwo ƒe ŋkɔ, agbalẽ dodro, kple trɔgbɔ',

  'nav.transport.short': 'Suku Bɔs',
  'nav.transport.title': 'Suku Bɔs Mɔwo',
  'nav.transport.subtitle': 'Bɔs mɔwo, kulawo ƒe xexlẽdzesi, kple nusrɔ̃lawo',

  'nav.campus_map.short': 'Suku kple Bɔs Map',
  'nav.campus_map.title': 'Suku kple Bɔs Mɔ Map',
  'nav.campus_map.subtitle': 'Google Maps si fia suku teƒewo kple bɔs tɔƒewo',

  'nav.hostel.short': 'Nusrɔ̃lawo Ƒe Dzeƒe',
  'nav.hostel.title': 'Nusrɔ̃lawo Ƒe Dzeƒe (Hostel)',
  'nav.hostel.subtitle': 'Xɔwo ƒe ɖoɖo, abatiwo, kple nusrɔ̃lawo mama',

  'nav.inventory.short': 'Nudzraɖoƒe',
  'nav.inventory.title': 'Nudzraɖoƒe (Inventory)',
  'nav.inventory.subtitle': 'Agbalẽwo, chɔk, kple suku nuwo ƒe xexlẽme',

  'nav.health_clinic.short': 'UHS Kɔdzi',
  'nav.health_clinic.title': 'UHS Lãmesẽ Dɔwɔƒe',
  'nav.health_clinic.subtitle': 'Suku kɔdzi ɖoɖowɔwɔ kple dɔyɔyɔ',

  'nav.status_checker.short': 'Ðoƒe Kpɔƒe',
  'nav.status_checker.title': 'Nusɔsrɔ̃ Ðoƒe Kpɔƒe',
  'nav.status_checker.subtitle': 'Kpɔ wò ŋkɔ le suku me, gbe vava, kple ga xexe',

  'nav.transcript_requests.short': 'Transcript Biabia',
  'nav.transcript_requests.title': 'Transcript kple Ðasegbalẽ Biabia',
  'nav.transcript_requests.subtitle': 'Bia suku ɖasegbalẽ kple transcript',

  'nav.assess_staff.short': 'Dzro Nufiala Me',
  'nav.assess_staff.title': 'Dzro Nufiala Ƒe Dɔwɔwɔ Me',
  'nav.assess_staff.subtitle': 'Gblɔ wò susu tso nufiafia nyui kple ɣeyiɣi dzɔdzɔe ŋu',

  'nav.matriculation_oath.short': 'Atamkaka Agbalẽ',
  'nav.matriculation_oath.title': 'Suku Atamkaka Agbalẽ',
  'nav.matriculation_oath.subtitle': 'Nusrɔ̃la yeyewo ƒe atamkaka tso agbenyuinɔnɔ kple nusɔsrɔ̃ ŋu',

  'nav.students_guide.short': 'Nusrɔ̃lawo Mɔfiafia',
  'nav.students_guide.title': 'Nusrɔ̃lawo Mɔfiafia Agbalẽ',
  'nav.students_guide.subtitle': 'Suku sewo, 30/70 xexlẽme, kple agbenyuinɔnɔ ɖoɖo',

  'nav.report_schedules.short': 'Nyatakaka Ɣeyiɣi',
  'nav.report_schedules.title': 'Nyatakaka Ɣeyiɣi Ðoɖo',
  'nav.report_schedules.subtitle': 'Ðo kwasiɖa kple tɛɛm nuwuwu nyatakaka na dzikpɔlawo',

  'nav.announcements.short': 'Gbeƒãɖeɖe',
  'nav.announcements.title': 'Gbeƒãɖeɖe kple Gbedeasi',
  'nav.announcements.subtitle': 'Suku gbeƒãɖeɖewo, PTA takpekpewo, kple nya yeyewo',

  'nav.notifications_log.short': 'SMS kple Email',
  'nav.notifications_log.title': 'SMS kple Email Gbedeasi',
  'nav.notifications_log.subtitle': 'Ðo gbedeasi ɖe dzilawo kple dɔwɔlawo le fon kple email dzi',

  'nav.documents.short': 'Agbalẽdzraɖoƒe',
  'nav.documents.title': 'Agbalẽwo Dzikpɔƒe',
  'nav.documents.subtitle': 'Suku se agbalẽwo kple nyatakaka siwo nàte ŋu adawnlood',

  'nav.id_cards.short': 'ID Kad Studio',
  'nav.id_cards.title': 'ID Kad Wɔƒe',
  'nav.id_cards.subtitle': 'Wɔ nusrɔ̃lawo kple dɔwɔlawo ƒe ID kad eye nàtae',

  'nav.governance.short': 'Dzikpɔlawo Ðoɖo',
  'nav.governance.title': 'Dzikpɔlawo Ðoɖo kple RBAC',
  'nav.governance.subtitle': 'Kpɔ Ghana klaswo, dɔwɔnu 26, ŋusẽ mama, kple agbalẽwo dzi',

  'nav.settings.short': 'Suku Ðoɖowo',
  'nav.settings.title': 'Suku Ðoɖowo',
  'nav.settings.subtitle': 'Suku dzesi, asidedeagbalẽme, R2, kple suku ʋuʋu ŋkeke',

  'nav.user_profile.short': 'Nye Nyawo kple Gbe',
  'nav.user_profile.title': 'Nye Nyawo, Gbe kple Dedienɔnɔ',
  'nav.user_profile.subtitle': 'Wò ɖoƒe, gbe trɔtrɔ, dedienɔnɔ, kple foto ɖɔɖɔɖo',

  // Profile Preferences
  'profile.preferencesTitle': 'Wò Ðoɖowo kple Gbe',
  'profile.preferencesSubtitle': 'Tia Eŋlisigbe alo Ghana me gbewo, amadede, kple aƒe portal nɔnɔme.',
  'profile.interfaceLanguage': 'Gbe Si Nèdi (English / Miaƒe Gbe)',
  'profile.languageHelp': 'Gbe trɔtrɔ sia nɔa wò akawnt me ɣesiaɣi si nèʋu suku dɔwɔƒea.',
  'profile.languageSaved': 'Wotrɔ gbea le suku dɔwɔƒea katã me.',
  'profile.surfaceTheme': 'Ŋgɔgbe Amadede',
  'profile.themeDefault': 'Kriim',
  'profile.themeLight': 'Ɣi Kɔkɔe',
  'profile.themeDark': 'Viviti Me',
  'profile.homeDensity': 'Aƒe Agbalẽviwo Ðoɖo',
  'profile.layoutStandard': 'Ðoɖo Nyui (4)',
  'profile.layoutSpacious': 'Lolo (3)',
  'profile.layoutCompact': 'Sue',
  'profile.changePhoto': 'Trɔ Foto',
  'profile.uploadingPhoto': 'Ele yiyim...',
  'profile.verified': 'Wokpɔe Dze Si',
  'profile.fullName': 'Ŋkɔ Blibo',
  'profile.emailAddress': 'Email Adrɛs',
  'profile.assignedRole': 'Wò Ðoƒe',
  'profile.schoolTenant': 'Wò Suku',
  'profile.dataProtection': 'Nyawo Takpɔkpɔ kple Suku Mama',
  'profile.payloadEncryption': 'Nyawo Dedienɔnɔ',
  'profile.rowLevelScope': 'Suku Ðeka Takpɔkpɔ',
  'profile.linkedWards': 'Vi Siwo Le Wò Te',
  'profile.changePasswordTitle': 'Trɔ Paswɛd',
  'profile.currentPassword': 'Fifia Paswɛd *',
  'profile.newPassword': 'Paswɛd Yeye (ŋɔŋlɔdzesi 6 alo esi wu) *',
  'profile.confirmPassword': 'Ðo Kpe Paswɛd Yeye Dzi *',
  'profile.updatePassword': 'Trɔ Paswɛd',
  'profile.updating': 'Ele trɔtrɔm...',
  'profile.photoUpdatedMsg': 'Wotrɔ wò foto le teƒe sia teƒe.',

  // Home Portal
  'home.addQuickActions': 'Tsɔ Dɔwɔnu Kaba Kpe Eŋu',
  'home.optimizeHomeLayout': 'Ðɔ Aƒe Ðoɖo Ðo',
  'home.automateReportScheduling': 'Ðo nyatakaka ɣeyiɣi',
  'home.addAiCapabilities': 'Zã AI kpeɖeŋutɔ',
  'home.addQrScanner': 'Tsɔ QR skana kpe eŋu',
  'home.quickActionsLabel': 'Dɔwɔnu Kaba:',
  'home.directoryHeading': 'Suku Dɔwɔƒewo kple Ðoɖowo Katã',
  'home.searchServices': 'Di dɔwɔƒe (e.g. Kɔdzi, Map, Ga)...',
  'home.cat.all': 'Katã',
  'home.cat.student': 'Nusrɔ̃lawo kple Xɔxɔ',
  'home.cat.academic': 'Nusɔsrɔ̃ kple Dodokpɔ',
  'home.cat.finance': 'Suku Ga',
  'home.cat.campus': 'Suku kple Map',
  'home.cat.admin': 'Dzikpɔkpɔ',
  'home.moduleNotLinked': 'Dɔwɔnu Sia Meli O',
  'home.manageModules': 'Kpɔ Dɔwɔnuwo Dzi',
  'home.openGovernance': 'Ʋu Dɔwɔnu Ðoɖowo',
  'home.fallbackSubtitle': 'Aƒe Portal Nyatakaka',
  'home.customizePinnedTitle': 'Tia Dɔwɔnu Kaba Siwo Nèdi',
  'home.customizePinnedSubtitle': 'Tia dɔwɔnu siwo adze le wò Aƒe Portal tame.',
  'home.optimizeLayoutTitle': 'Ðɔ Aƒe Ðoɖo, Amadede kple Gbe Ðo',
  'home.optimizeLayoutSubtitle': 'Wodzraa trɔtrɔwo katã ɖo ɖe wò akawnt me.',
  'home.cardGridDensity': 'Agbalẽviwo Ƒe Lolome',
  'home.workspaceTheme': 'Ŋgɔgbe Amadede',
  'home.disabledNote': '(Dɔwɔnu sia meli o alo wotsii.)',
  'analytics.exportGlobalCsv': 'Dawnlood CSV Katã',

  'home.card.ai_campus_assistant.title': 'AI Suku Kpeɖeŋutɔ',
  'home.card.campus_map.title': 'Suku kple Bɔs Map',
  'home.card.status_checker.title': 'Ðoƒe Kpɔƒe',
  'home.card.course_registration.title': 'Nusɔsrɔ̃ Ŋɔŋlɔ',
  'home.card.matriculation_oath.title': 'Atamkaka Agbalẽ',
  'home.card.registration_slip.title': 'Ðasegbalẽ kple QR ID',
  'home.card.hostel_accommodation.title': 'Nusrɔ̃lawo Dzeƒe',
  'home.card.check_results.title': 'Kpɔ Dodokpɔ Emetsonuwɔwɔ',
  'home.card.assess_lecturer.title': 'Dzro Nufiala Me',
  'home.card.bill_payments.title': 'Suku Ga kple Fexexe',
  'home.card.option_change.title': 'Klas Trɔtrɔ',
  'home.card.virtual_classroom.title': 'Nusɔsrɔ̃xɔ kple Aƒe Dɔwɔwɔ',
  'home.card.graduation.title': 'Nusɔsrɔ̃ Nuwuwu',
  'home.card.transcript_request.title': 'Transcript Biabia',
  'home.card.alumni_details.title': 'Nusrɔ̃la Xoxowo Nyawo',
  'home.card.students_guide.title': 'Nusrɔ̃lawo Mɔfiafia',
  'home.card.uhs_ehealth.title': 'UHS Lãmesẽ Dɔwɔƒe',
  'home.card.lectures_timetable.title': 'Nusɔsrɔ̃ Ɣeyiɣi',
  'home.card.transport_services.title': 'Suku Bɔs',
  'home.card.inventory_supplies.title': 'Nudzraɖoƒe',
  'home.card.reports_analytics.title': 'Nyatakaka kple Numekuku',
  'home.card.new_admission.title': 'Nusrɔ̃la Yeye Xɔxɔ',
  'home.card.report_scheduling.title': 'Nyatakaka Ɣeyiɣi',
  'home.card.classes_levels.title': 'Klas kple Ghana Ðoƒewo',
  'home.card.school_settings.title': 'Suku Ðoɖowo',
  'home.card.quick_fee_collect.title': 'Ga Xɔxɔ Kaba (POS)',
  'home.card.qr_scanner.title': 'QR ID Vava Skana',
  'home.card.qr_scanner.desc': 'Ʋu kamera QR ID skana be nàŋlɔ nusrɔ̃lawo ƒe gbe sia gbe vava kaba.',

  'overview.totalStudents': 'Nusrɔ̃la Siwo Li',
  'overview.todayAttendance': 'Egbe Vava',
  'overview.honorRoll': 'Bubudede Xexlẽme',
  'overview.feeCollection': 'Ga Xɔxɔ Ðoƒe',
  'overview.printSummary': 'Ta Nyatakaka',
  'overview.studentEnrollment': 'Nusrɔ̃lawo Ƒe Xexlẽme',
  'overview.teacherRatios': 'Nufialawo kple Nusrɔ̃lawo Ðoƒe',
  'overview.attendanceTrends': 'Gbe Sia Gbe Vava Ƒe Yiyi',
  'overview.feePerformance': 'Suku Ga Xɔxɔ Ƒe Dɔwɔwɔ',
  'overview.barChart': 'Bar Tsart',
  'overview.lineChart': 'Lain Tsart',
  'overview.pieChart': 'Pai Tsart',
  'overview.printBtn': 'Ta Nyatakaka',
  'overview.alertsTitle': 'Gbeƒãɖeɖe kple Nusɔsrɔ̃ Ŋkuɖodzinyawo',
  'overview.alertsSubtitle': 'Xɔxɔ ɣeyiɣiwo, ga xexe ŋkekewo, kple dodokpɔ nyatakaka yeyewo',
  'overview.allAlerts': 'Gbeƒãɖeɖe Katã',
  'overview.enrollment': 'Xɔxɔ',
  'overview.payments': 'Fexexe',
  'overview.grades': 'Dzidzenuwo',
  'overview.addDeadline': 'Tsɔ Ɣeyiɣi Kpee',
};

export const TRANSLATIONS: Record<string, Partial<TranslationDictionary>> = {
  ...WORLD_DICTIONARIES,
  en: EN_DICT,
  tw: TW_DICT,
  gaa: GA_DICT,
  ee: EE_DICT,
};

export function hasDedicatedTranslationPack(code: string): boolean {
  const mapped = LANGUAGE_FALLBACK_CHAIN[code] || (code.includes('-') ? code.split('-')[0] : code);
  return Boolean(TRANSLATIONS[code] || TRANSLATIONS[mapped]);
}

const MEMORY_DYNAMIC_PACKS: Record<string, Record<string, string>> = {};

function readCachedPackFromStorage(lang: string): Record<string, string> {
  if (MEMORY_DYNAMIC_PACKS[lang]) return MEMORY_DYNAMIC_PACKS[lang];
  try {
    const raw = localStorage.getItem(`sirbus_i18n_v3_${lang}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === 'object') {
        MEMORY_DYNAMIC_PACKS[lang] = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage parse error
  }
  return {};
}

function writeCachedPackToStorage(lang: string, pack: Record<string, string>) {
  if (Object.keys(pack).length === 0) return;
  MEMORY_DYNAMIC_PACKS[lang] = pack;
  try {
    localStorage.setItem(`sirbus_i18n_v3_${lang}`, JSON.stringify(pack));
  } catch {
    // Ignore storage quota error
  }
}

const CLIENT_TRANSLATE_ALIASES: Record<string, string> = {
  zh: 'zh-CN',
  'zh-TW': 'zh-TW',
  tw: 'ak',
  fat: 'ak',
  'es-419': 'es',
  'pt-BR': 'pt',
  'fr-CA': 'fr',
  prs: 'fa',
  nb: 'no',
  nn: 'no',
  fil: 'tl',
  he: 'iw',
  jv: 'jw',
  bh: 'bho',
};

async function browserDirectTranslateMissing(
  lang: string,
  entries: Array<[string, string]>
): Promise<Record<string, string>> {
  const tl = CLIENT_TRANSLATE_ALIASES[lang] || lang;
  const out: Record<string, string> = {};
  const chunkSize = 85;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    const normalized = chunk.map(([, v]) => v.replace(/[\r\n]+/g, ' ').trim());
    try {
      const res = await fetch(
        `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(tl)}&dt=t`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `q=${encodeURIComponent(normalized.join('\n'))}`,
        }
      );
      if (!res.ok) break;
      const json = (await res.json()) as unknown;
      if (!Array.isArray(json) || !Array.isArray(json[0])) break;
      const joined = (json[0] as Array<[string]>)
        .map((part) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
        .join('');
      const lines = joined.split(/\r?\n/).map((line) => line.trim());
      if (lines.length === chunk.length) {
        chunk.forEach(([k], idx) => {
          if (lines[idx]) out[k] = lines[idx];
        });
      }
    } catch {
      break;
    }
  }
  return out;
}

export function useDynamicLanguagePack(language: AppLanguage, enabled = true) {
  const [packByLang, setPackByLang] = useState<Record<string, Record<string, string>>>(() => {
    const cached = readCachedPackFromStorage(language);
    return Object.keys(cached).length > 0 ? { [language]: cached } : {};
  });
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const inflightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || !language || language === 'en' || language === 'en-GB') {
      return;
    }

    const staticDict = TRANSLATIONS[language] || {};
    const cached = readCachedPackFromStorage(language);
    if (Object.keys(cached).length > 0 && !packByLang[language]) {
      setPackByLang((prev) => ({ ...prev, [language]: cached }));
    }

    const missingEntries: Record<string, string> = {};
    for (const [k, v] of Object.entries(EN_DICT)) {
      if (staticDict[k] === undefined && cached[k] === undefined) {
        missingEntries[k] = v;
      }
    }

    if (Object.keys(missingEntries).length === 0) {
      return;
    }

    if (inflightRef.current.has(language)) {
      return;
    }

    inflightRef.current.add(language);
    setTranslatingLang(language);
    let cancelled = false;

    (async () => {
      try {
        const res = await api.translateUiPack(language, missingEntries).catch(() => ({
          language,
          translations: {} as Record<string, string>,
          cachedCount: 0,
          translatedCount: 0,
        }));

        const serverPack = { ...(res?.translations || {}) };
        let merged = {
          ...readCachedPackFromStorage(language),
          ...serverPack,
        };

        // If server IP hit rate limit on any keys, try direct browser translation from user IP
        const stillMissing = Object.entries(missingEntries).filter(([k]) => !merged[k]);
        if (stillMissing.length > 0) {
          const browserExtra = await browserDirectTranslateMissing(language, stillMissing);
          if (Object.keys(browserExtra).length > 0) {
            merged = { ...merged, ...browserExtra };
            api.saveUiPack(language, browserExtra).catch(() => {});
          }
        }

        if (Object.keys(merged).length > 0) {
          writeCachedPackToStorage(language, merged);
          if (!cancelled) {
            setPackByLang((prev) => ({ ...prev, [language]: merged }));
          }
        }
      } finally {
        inflightRef.current.delete(language);
        if (!cancelled) {
          setTranslatingLang((curr) => (curr === language ? null : curr));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [language, enabled]);

  const currentDynamicPack = packByLang[language] || readCachedPackFromStorage(language);
  const isTranslating = translatingLang === language;

  return {
    dynamicPack: currentDynamicPack,
    isTranslating,
  };
}

export function translateText(
  language: AppLanguage,
  key: string,
  fallback?: string,
  dynamicPack?: Record<string, string>
): string {
  if (language === 'en' || language === 'en-GB') {
    if (EN_DICT[key] !== undefined) return EN_DICT[key];
    return fallback ?? key;
  }
  const dict = TRANSLATIONS[language];
  if (dict && dict[key] !== undefined) {
    return dict[key] as string;
  }
  const livePack = dynamicPack || MEMORY_DYNAMIC_PACKS[language];
  if (livePack && livePack[key] !== undefined) {
    return livePack[key];
  }
  const chained = LANGUAGE_FALLBACK_CHAIN[language] || (language.includes('-') ? language.split('-')[0] : '');
  if (chained && TRANSLATIONS[chained]?.[key] !== undefined) {
    return TRANSLATIONS[chained]![key] as string;
  }
  if (EN_DICT[key] !== undefined) {
    return EN_DICT[key];
  }
  return fallback ?? key;
}

interface I18nContextValue {
  language: AppLanguage;
  currentLanguageMeta: LanguageOption;
  isTranslating: boolean;
  setLanguage: (lang: AppLanguage) => void;
  t: (key: string, fallback?: string) => string;
  tGroup: (group: string) => string;
  tNavLabel: (section: string, fallback: string) => string;
  tSectionMeta: (section: string, fallback: { group: string; title: string; subtitle: string }) => {
    group: string;
    title: string;
    subtitle: string;
  };
  languages: LanguageOption[];
  regions: LanguageRegion[];
  hasDedicatedPack: (code: string) => boolean;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  currentLanguageMeta: getWorldLanguageMeta('en'),
  isTranslating: false,
  setLanguage: () => {},
  t: (key, fallback) => translateText('en', key, fallback),
  tGroup: (group) => translateText('en', `group.${group}`, group),
  tNavLabel: (section, fallback) => translateText('en', `nav.${section}.short`, fallback),
  tSectionMeta: (section, fallback) => ({
    group: translateText('en', `bgroup.${fallback.group}`, fallback.group),
    title: translateText('en', `nav.${section}.title`, fallback.title),
    subtitle: translateText('en', `nav.${section}.subtitle`, fallback.subtitle),
  }),
  languages: SUPPORTED_LANGUAGES,
  regions: LANGUAGE_REGIONS,
  hasDedicatedPack: hasDedicatedTranslationPack,
});

export function LanguageProvider({
  language,
  onChangeLanguage,
  dynamicPack,
  isTranslating = false,
  children,
}: {
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  dynamicPack?: Record<string, string>;
  isTranslating?: boolean;
  children: React.ReactNode;
}) {
  const currentLanguageMeta = useMemo(() => getWorldLanguageMeta(language), [language]);

  const t = useCallback(
    (key: string, fallback?: string) => translateText(language, key, fallback, dynamicPack),
    [language, dynamicPack]
  );

  const tGroup = useCallback(
    (group: string) => translateText(language, `group.${group}`, group, dynamicPack),
    [language, dynamicPack]
  );

  const tNavLabel = useCallback(
    (section: string, fallback: string) => translateText(language, `nav.${section}.short`, fallback, dynamicPack),
    [language, dynamicPack]
  );

  const tSectionMeta = useCallback(
    (section: string, fallback: { group: string; title: string; subtitle: string }) => ({
      group: translateText(language, `bgroup.${fallback.group}`, fallback.group, dynamicPack),
      title: translateText(language, `nav.${section}.title`, fallback.title, dynamicPack),
      subtitle: translateText(language, `nav.${section}.subtitle`, fallback.subtitle, dynamicPack),
    }),
    [language, dynamicPack]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      currentLanguageMeta,
      isTranslating,
      setLanguage: onChangeLanguage,
      t,
      tGroup,
      tNavLabel,
      tSectionMeta,
      languages: SUPPORTED_LANGUAGES,
      regions: LANGUAGE_REGIONS,
      hasDedicatedPack: hasDedicatedTranslationPack,
    }),
    [language, currentLanguageMeta, isTranslating, onChangeLanguage, t, tGroup, tNavLabel, tSectionMeta]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation() {
  return useContext(I18nContext);
}
