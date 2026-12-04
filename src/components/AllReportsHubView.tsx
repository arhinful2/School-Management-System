import React, { useMemo, useState } from 'react';
import {
  Archive,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import { actionProgressBus } from '../context/ActionProgressContext';
import { usePrintReport } from '../context/PrintReportContext';
import type { AuthUser, DataImportCategory, DataImportResult, School } from '../types';
import { downloadCsv, formatCurrency } from '../utils/format';
import {
  downloadAllReportsExecutivePdf,
  downloadGenericTablePdf,
  downloadStudentVoiceReportPdf,
} from '../utils/schoolPdf';
import { Modal } from './Modal';
import type { NavSection } from './Sidebar';

type HubActionType =
  | 'class_fee_summary'
  | 'income_vs_expense'
  | 'fees_collected'
  | 'daywise_collection'
  | 'fee_defaulters'
  | 'session_students'
  | 'expense_report'
  | 'all_students'
  | 'admission_enquiries'
  | 'archived_students'
  | 'fee_structure'
  | 'attendance_report'
  | 'exam_schedule'
  | 'class_results'
  | 'staff_directory'
  | 'staff_attendance'
  | 'payroll_summary'
  | 'all_executive_pdf'
  | 'student_voice_pdf'
  | 'library_transport_inventory'
  | 'export_students_excel_csv'
  | 'export_fees_csv'
  | 'open_import_studio'
  | 'export_backup_json'
  | 'open_backup_center'
  | 'open_transcripts';

interface HubReportTile {
  id: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  targetSection?: NavSection;
  exportType: HubActionType;
  actionMode?: 'export' | 'import' | 'navigate';
}

interface ImportCategorySpec {
  id: DataImportCategory;
  label: string;
  description: string;
  requiredColumns: string[];
  optionalColumns: string[];
  sampleCsv: string;
}

const IMPORT_SPECS: ImportCategorySpec[] = [
  {
    id: 'students',
    label: 'Students & Admissions',
    description: 'Create new students or update existing records matched by Student Code.',
    requiredColumns: ['first_name', 'last_name', 'grade_level'],
    optionalColumns: ['student_code', 'section', 'gender', 'date_of_birth', 'email', 'phone', 'guardian_name', 'guardian_phone', 'address'],
    sampleCsv:
      'student_code,first_name,last_name,grade_level,section,gender,guardian_name,guardian_phone,phone\nADM-26-2001,Kofi,Boateng,Basic 4,A,Male,Mr. Emmanuel Boateng,0244123456,0244123456\nADM-26-2002,Abena,Osei,Basic 5,B,Female,Mrs. Beatrice Osei,0208765432,0208765432',
  },
  {
    id: 'payments',
    label: 'Fee Payments & Invoices',
    description: 'Import tuition fee invoices and receipts by Student Code or Invoice Number.',
    requiredColumns: ['student_code', 'amount'],
    optionalColumns: ['invoice_number', 'description', 'due_date', 'status', 'payment_method', 'term'],
    sampleCsv:
      'student_code,invoice_number,description,amount,due_date,status,payment_method\nADM-26-1001,INV-IMP-201,Term 2 Tuition Fee,850,2026-04-30,Paid,MTN Mobile Money\nADM-26-1002,INV-IMP-202,Term 2 Tuition Fee,850,2026-05-15,Pending,Cash',
  },
  {
    id: 'staff',
    label: 'Teaching & Non-Teaching Staff',
    description: 'Import teachers, accountants, bursars, drivers, security & support personnel.',
    requiredColumns: ['first_name', 'last_name'],
    optionalColumns: ['employee_code', 'email', 'department', 'designation', 'staff_type', 'phone', 'base_salary'],
    sampleCsv:
      'employee_code,first_name,last_name,department,designation,staff_type,phone,base_salary,email\nFAC-301,Kwabena,Asare,Mathematics,Senior Teacher,Teaching Staff,0243112233,3200,k.asare@school.edu\nSTF-302,Grace,Amponsah,Finance,Bursar,Non-Teaching Staff,0243998877,2800,g.amponsah@school.edu',
  },
  {
    id: 'courses',
    label: 'Subjects & Curriculum',
    description: 'Add or update school subjects by Course Code or Title.',
    requiredColumns: ['title'],
    optionalColumns: ['course_code', 'grade_level', 'department', 'room', 'schedule', 'capacity'],
    sampleCsv:
      'course_code,title,grade_level,department,room,schedule,capacity\nMTH-B4,Mathematics,Basic 4,STEM,Room 4A,Mon/Wed 08:00,40\nICT-B5,Computing & ICT,Basic 5,Technology,ICT Lab,Tue/Thu 10:00,40',
  },
  {
    id: 'grades',
    label: '30/70 Marks & Exam Scores',
    description: 'Bulk upload 30% class score and 70% exam score by Student Code & Subject.',
    requiredColumns: ['student_code', 'course_code', 'class_score', 'exam_score'],
    optionalColumns: ['term', 'assessment_name'],
    sampleCsv:
      'student_code,course_code,term,assessment_name,class_score,exam_score\nADM-26-1001,MTH-B4,Term 2,End of Term Exam,27,64\nADM-26-1002,MTH-B4,Term 2,End of Term Exam,24,58',
  },
  {
    id: 'expenses',
    label: 'Operating Expenses',
    description: 'Import expense vouchers cleanly into the Finance ledger.',
    requiredColumns: ['category', 'amount', 'description'],
    optionalColumns: ['voucher_no', 'expense_date', 'paid_to'],
    sampleCsv:
      'voucher_no,expense_date,category,paid_to,description,amount\nVCH-501,2026-04-02,Utilities,ECG Prepaid,Main campus electricity refill,620\nVCH-502,2026-04-03,Teaching Aids,Kingdom Books,Whiteboard markers & chalk,240',
  },
  {
    id: 'library',
    label: 'Library Book Catalog',
    description: 'Import textbook and library inventory items cleanly.',
    requiredColumns: ['title', 'author'],
    optionalColumns: ['isbn', 'category', 'total_copies', 'available_copies', 'shelf_location'],
    sampleCsv:
      'isbn,title,author,category,total_copies,available_copies,shelf_location\n978-9964-101,Integrated Science Basic 4,J. Mensah,Science,25,25,Shelf B2\n978-9964-102,Creative English Grammar,A. Arthur,Languages,18,18,Shelf A1',
  },
  {
    id: 'enquiries',
    label: 'Admission Enquiries',
    description: 'Import prospective family admission enquiries for follow-up.',
    requiredColumns: ['student_name', 'target_grade'],
    optionalColumns: ['guardian_name', 'phone', 'email', 'notes', 'status'],
    sampleCsv:
      'student_name,target_grade,guardian_name,phone,email,status,notes\nYaw Addo,Basic 2,Mrs. Akosua Addo,0244778899,akosua@example.com,New,Visited campus with parents',
  },
];

function parseCsvOrTsvText(raw: string): Array<Record<string, string>> {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];

  // JSON array support
  if (cleaned.startsWith('[') || cleaned.startsWith('{')) {
    const parsed = JSON.parse(cleaned);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.rows) ? parsed.rows : [parsed];
    return list.map((item: Record<string, unknown>) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(item || {})) {
        out[k] = v === null || v === undefined ? '' : String(v).trim();
      }
      return out;
    });
  }

  // Auto-detect delimiter (tab vs comma vs semicolon)
  const firstLine = cleaned.split(/\r?\n/)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      row.push(field.trim());
      field = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        matrix.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    matrix.push(row);
  }

  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h, idx) => h || `col_${idx + 1}`);
  return matrix.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? '').trim();
    });
    return obj;
  });
}

export function AllReportsHubView({
  school,
  activeClassNames,
  allowedSections,
  onNavigate,
  onOpenBackupCenter,
}: {
  school: School;
  currentUser: AuthUser;
  activeClassNames: string[];
  allowedSections: Set<NavSection>;
  onNavigate: (section: NavSection) => void;
  onOpenBackupCenter?: () => void;
}) {
  const { openPrintReport } = usePrintReport();
  const [term, setTerm] = useState(school.current_term || 'Term 2');
  const [classFilter, setClassFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Clean Data Import Studio State
  const [importOpen, setImportOpen] = useState(false);
  const [importCategory, setImportCategory] = useState<DataImportCategory>('students');
  const [importRawText, setImportRawText] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [scanningDocument, setScanningDocument] = useState(false);
  const [visionScanSummary, setVisionScanSummary] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<DataImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const selectedImportSpec = useMemo(
    () => IMPORT_SPECS.find((s) => s.id === importCategory) || IMPORT_SPECS[0],
    [importCategory]
  );

  const parsedImportPreview = useMemo(() => {
    if (!importRawText.trim()) return { rows: [] as Array<Record<string, string>>, headers: [] as string[], error: null as string | null };
    try {
      const rows = parseCsvOrTsvText(importRawText);
      const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
      return { rows, headers, error: rows.length === 0 ? 'Need at least a header row and 1 data row.' : null };
    } catch (err: unknown) {
      return {
        rows: [],
        headers: [],
        error: err instanceof Error ? err.message : 'Unable to parse spreadsheet/JSON content cleanly.',
      };
    }
  }, [importRawText]);

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const quickExecutiveTiles: HubReportTile[] = [
    {
      id: 'class_fee_summary',
      label: 'Class-wise Fee Summary',
      subtitle: 'Tuition billed, collected & arrears by class',
      icon: BarChart3,
      accentClass: 'bg-sky-50 text-sky-700 border-sky-200',
      targetSection: 'fees',
      exportType: 'class_fee_summary',
    },
    {
      id: 'income_vs_expense',
      label: 'Income vs Expense',
      subtitle: 'Net cashflow, tuition inflow & operating spend',
      icon: TrendingUp,
      accentClass: 'bg-amber-50 text-amber-700 border-amber-200',
      targetSection: 'income_expense',
      exportType: 'income_vs_expense',
    },
    {
      id: 'fees_collected',
      label: 'Fees Collected',
      subtitle: 'Official paid invoice & receipt ledger',
      icon: CheckCircle2,
      accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      targetSection: 'fees',
      exportType: 'fees_collected',
    },
    {
      id: 'daywise_collection',
      label: 'Day-wise Collection',
      subtitle: 'Daily cash & mobile money intake breakdown',
      icon: CalendarClock,
      accentClass: 'bg-rose-50 text-rose-700 border-rose-200',
      targetSection: 'fees',
      exportType: 'daywise_collection',
    },
    {
      id: 'fee_defaulters',
      label: 'Fee Defaulters',
      subtitle: 'Pending & overdue balances for follow-up',
      icon: ShieldAlert,
      accentClass: 'bg-red-50 text-red-700 border-red-200',
      targetSection: 'fees',
      exportType: 'fee_defaulters',
    },
    {
      id: 'session_students',
      label: 'Session-wise Students',
      subtitle: `${term} active enrollment, attendance & balance`,
      icon: GraduationCap,
      accentClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      targetSection: 'session_report',
      exportType: 'session_students',
    },
    {
      id: 'expense_report',
      label: 'Expense Report',
      subtitle: 'Voucher-by-voucher operational spending log',
      icon: Receipt,
      accentClass: 'bg-orange-50 text-orange-700 border-orange-200',
      targetSection: 'expenses',
      exportType: 'expense_report',
    },
    {
      id: 'all_students',
      label: 'All Students',
      subtitle: 'Complete active student register with contacts',
      icon: Users,
      accentClass: 'bg-blue-50 text-blue-700 border-blue-200',
      targetSection: 'students',
      exportType: 'all_students',
    },
  ];

  const categories: Array<{
    id: string;
    title: string;
    wrapperClass: string;
    headerClass: string;
    icon: React.ComponentType<{ className?: string }>;
    items: HubReportTile[];
  }> = [
    {
      id: 'student_management',
      title: 'Student Management',
      wrapperClass: 'border-emerald-200 dark:border-emerald-900/60',
      headerClass: 'bg-emerald-50/95 border-emerald-200 text-emerald-950',
      icon: Users,
      items: [
        {
          id: 'sm_enquiry',
          label: 'Admission Enquiry',
          subtitle: 'Prospective applicant pipeline & status',
          icon: UserPlus,
          accentClass: 'bg-sky-50 text-sky-700 border-sky-200',
          targetSection: 'enquiries',
          exportType: 'admission_enquiries',
        },
        {
          id: 'sm_new_adm',
          label: 'New Admission',
          subtitle: 'Current active intake & student codes',
          icon: FileCheck2,
          accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          targetSection: 'new_admission',
          exportType: 'all_students',
        },
        {
          id: 'sm_all',
          label: 'All Students',
          subtitle: 'Filterable class-by-class roll with guardian contacts',
          icon: Users,
          accentClass: 'bg-blue-50 text-blue-700 border-blue-200',
          targetSection: 'students',
          exportType: 'all_students',
        },
        {
          id: 'sm_archive',
          label: 'Passed Out Archive',
          subtitle: 'Graduated & archived learner records',
          icon: Archive,
          accentClass: 'bg-amber-50 text-amber-700 border-amber-200',
          targetSection: 'passed_out',
          exportType: 'archived_students',
        },
      ],
    },
    {
      id: 'fee_accounts',
      title: 'Fee & Accounts',
      wrapperClass: 'border-fuchsia-200 dark:border-fuchsia-900/60',
      headerClass: 'bg-fuchsia-50/95 border-fuchsia-200 text-fuchsia-950',
      icon: Wallet,
      items: [
        {
          id: 'fa_structure',
          label: 'Fee Structure',
          subtitle: 'Approved tuition levies per educational level',
          icon: Layers,
          accentClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          targetSection: 'fee_structure',
          exportType: 'fee_structure',
        },
        {
          id: 'fa_collection',
          label: 'Fee Collection',
          subtitle: 'All cleared & receipted student payments',
          icon: Receipt,
          accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          targetSection: 'fees',
          exportType: 'fees_collected',
        },
        {
          id: 'fa_dues',
          label: 'Dues Fee Collect',
          subtitle: 'Unsettled student invoices awaiting payment',
          icon: CheckCircle2,
          accentClass: 'bg-teal-50 text-teal-700 border-teal-200',
          targetSection: 'quick_fee',
          exportType: 'fee_defaulters',
        },
        {
          id: 'fa_whatsapp',
          label: 'WhatsApp Reminder',
          subtitle: 'Send & export guardian balance alerts',
          icon: MessageCircle,
          accentClass: 'bg-green-50 text-green-700 border-green-200',
          targetSection: 'whatsapp_reminder',
          exportType: 'fee_defaulters',
        },
        {
          id: 'fa_outstanding',
          label: 'Fee Outstanding',
          subtitle: 'Class-wise unpaid fee arrears summary',
          icon: ShieldAlert,
          accentClass: 'bg-rose-50 text-rose-700 border-rose-200',
          targetSection: 'fees',
          exportType: 'class_fee_summary',
        },
      ],
    },
    {
      id: 'attendance_exams',
      title: 'Attendance & Exams',
      wrapperClass: 'border-amber-200 dark:border-amber-900/60',
      headerClass: 'bg-amber-50/95 border-amber-200 text-amber-950',
      icon: ClipboardCheck,
      items: [
        {
          id: 'ae_attendance',
          label: 'Attendance',
          subtitle: 'Daily roll call & QR ID check-in register',
          icon: UserCheck,
          accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          targetSection: 'attendance',
          exportType: 'attendance_report',
        },
        {
          id: 'ae_att_report',
          label: 'Attendance Report',
          subtitle: '30-day Present, Late, Absent & Excused totals',
          icon: ClipboardCheck,
          accentClass: 'bg-sky-50 text-sky-700 border-sky-200',
          targetSection: 'attendance_report',
          exportType: 'attendance_report',
        },
        {
          id: 'ae_exams',
          label: 'Exams & Seating',
          subtitle: 'Exam timetable & hall seating plans',
          icon: FileText,
          accentClass: 'bg-amber-50 text-amber-700 border-amber-200',
          targetSection: 'exam_schedule',
          exportType: 'exam_schedule',
        },
        {
          id: 'ae_marks',
          label: 'Marks Entry (30/70)',
          subtitle: 'Enter class & exam scores and review broadsheet',
          icon: Award,
          accentClass: 'bg-rose-50 text-rose-700 border-rose-200',
          targetSection: 'marks_entry',
          exportType: 'class_results',
        },
        {
          id: 'ae_results',
          label: 'Class Result',
          subtitle: 'Ranked broadsheet (1, 1, 3 competition order)',
          icon: Award,
          accentClass: 'bg-purple-50 text-purple-700 border-purple-200',
          targetSection: 'class_results',
          exportType: 'class_results',
        },
        {
          id: 'ae_exam_sched',
          label: 'Class-Wise Exam Schedule',
          subtitle: 'Timetabled exam dates, rooms & invigilators',
          icon: CalendarClock,
          accentClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          targetSection: 'exam_schedule',
          exportType: 'exam_schedule',
        },
      ],
    },
    {
      id: 'data_export_import',
      title: 'Data Export & Import',
      wrapperClass: 'border-cyan-200 dark:border-cyan-900/60',
      headerClass: 'bg-cyan-50/95 border-cyan-200 text-cyan-950',
      icon: Upload,
      items: [
        {
          id: 'dei_students',
          label: 'Export Students (Excel)',
          subtitle: 'Download clean Excel-compatible CSV student roster',
          icon: FileSpreadsheet,
          accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          targetSection: 'students',
          exportType: 'export_students_excel_csv',
          actionMode: 'export',
        },
        {
          id: 'dei_fees',
          label: 'Export Fees CSV',
          subtitle: 'Download full fee invoices & receipt status ledger',
          icon: FileSpreadsheet,
          accentClass: 'bg-teal-50 text-teal-700 border-teal-200',
          targetSection: 'fees',
          exportType: 'export_fees_csv',
          actionMode: 'export',
        },
        {
          id: 'dei_expenses',
          label: 'Expense Report',
          subtitle: 'Download expenditure vouchers as PDF or CSV',
          icon: Receipt,
          accentClass: 'bg-orange-50 text-orange-700 border-orange-200',
          targetSection: 'expenses',
          exportType: 'expense_report',
        },
        {
          id: 'dei_import',
          label: 'Import Data',
          subtitle: 'Cleanly upload Students, Fees, Staff, Marks or Library CSV/JSON',
          icon: Upload,
          accentClass: 'bg-blue-50 text-blue-700 border-blue-200',
          exportType: 'open_import_studio',
          actionMode: 'import',
        },
      ],
    },
    {
      id: 'others',
      title: 'Others',
      wrapperClass: 'border-rose-200 dark:border-rose-900/60',
      headerClass: 'bg-rose-50/95 border-rose-200 text-rose-950',
      icon: Settings,
      items: [
        {
          id: 'ot_staff',
          label: 'Staff Management',
          subtitle: 'Teaching & non-teaching worker profiles directory',
          icon: Users,
          accentClass: 'bg-blue-50 text-blue-700 border-blue-200',
          targetSection: 'staff',
          exportType: 'staff_directory',
        },
        {
          id: 'ot_staff_att',
          label: 'Staff Attendance',
          subtitle: 'Daily sign-in logs, late arrivals & work hours',
          icon: UserCheck,
          accentClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          targetSection: 'staff_attendance',
          exportType: 'staff_attendance',
        },
        {
          id: 'ot_payroll',
          label: 'Salary Report',
          subtitle: 'Net pay, overtime, allowances & deductions',
          icon: Wallet,
          accentClass: 'bg-amber-50 text-amber-700 border-amber-200',
          targetSection: 'salary_report',
          exportType: 'payroll_summary',
        },
        {
          id: 'ot_transcripts',
          label: 'Official Transcripts',
          subtitle: 'Multi-term verified student & alumni transcripts',
          icon: GraduationCap,
          accentClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
          targetSection: 'transcript_requests',
          exportType: 'open_transcripts',
          actionMode: 'navigate',
        },
        {
          id: 'ot_backup',
          label: 'Backup & Restore',
          subtitle: 'Automatic backups, recovery key & email snapshots',
          icon: DatabaseBackup,
          accentClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          targetSection: 'governance',
          exportType: 'open_backup_center',
          actionMode: 'navigate',
        },
        {
          id: 'ot_voice',
          label: 'Student Voice & Safety',
          subtitle: 'Anonymous safeguarding reports & Lost & Found PDF',
          icon: ShieldAlert,
          accentClass: 'bg-rose-50 text-rose-700 border-rose-200',
          targetSection: 'student_voice',
          exportType: 'student_voice_pdf',
        },
        {
          id: 'ot_ops',
          label: 'Library, Bus & Stores',
          subtitle: 'Active loans, transport routes & inventory stock',
          icon: BookOpen,
          accentClass: 'bg-slate-100 text-slate-700 border-slate-300',
          targetSection: 'inventory',
          exportType: 'library_transport_inventory',
        },
        {
          id: 'ot_exec_pack',
          label: 'Executive School PDF',
          subtitle: 'All-in-one census, academic marks & finance pack',
          icon: FileText,
          accentClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
          targetSection: 'analytics',
          exportType: 'all_executive_pdf',
        },
      ],
    },
  ];

  async function runExport(tile: HubReportTile, format: 'pdf' | 'csv') {
    if (tile.exportType === 'open_import_studio') {
      setImportResult(null);
      setImportError(null);
      setImportOpen(true);
      return;
    }
    if (tile.exportType === 'open_backup_center') {
      if (onOpenBackupCenter) {
        onOpenBackupCenter();
      } else {
        onNavigate('governance');
      }
      return;
    }
    if (tile.exportType === 'open_transcripts') {
      onNavigate('transcript_requests');
      return;
    }

    setBusyId(`${tile.id}:${format}`);
    setNotice(null);
    const schoolSlug = (school.slug || 'school').replace(/[^a-z0-9_-]/gi, '_');
    const progId = actionProgressBus.start(`Generating ${tile.label}...`, `${format.toUpperCase()} export`);

    try {
      switch (tile.exportType) {
        case 'export_students_excel_csv': {
          const list = await api.getStudents({ grade: classFilter !== 'All' ? classFilter : undefined });
          const columns = ['Student Code', 'First Name', 'Last Name', 'Class', 'Section', 'Gender', 'Guardian', 'Phone', 'Attendance %', 'Balance (GHS)', 'Status'];
          const rows = list.map((s) => [
            s.student_code,
            s.first_name,
            s.last_name,
            s.grade_level,
            s.section || 'A',
            s.gender || '—',
            s.guardian_name || '—',
            s.guardian_phone || s.phone || '—',
            Number(s.attendance_rate ?? 100).toFixed(1),
            Number(s.outstanding_balance ?? 0).toFixed(2),
            s.status,
          ]);
          downloadCsv(`${schoolSlug}_students_excel.csv`, columns, rows);
          actionProgressBus.succeed(progId, 'Students spreadsheet exported', `${list.length} records saved as Excel CSV.`);
          setNotice({ type: 'success', text: `Exported ${list.length} student records to Excel-ready CSV.` });
          return;
        }

        case 'export_fees_csv': {
          const list = await api.getInvoices();
          const filtered = classFilter === 'All' ? list : list.filter((i) => i.grade_level === classFilter);
          const columns = ['Invoice #', 'Student Code', 'Student Name', 'Class', 'Description', 'Amount (GHS)', 'Due Date', 'Paid Date', 'Status'];
          const rows = filtered.map((inv) => [
            inv.invoice_number,
            inv.student_code,
            inv.student_name,
            inv.grade_level || '—',
            inv.description,
            Number(inv.amount).toFixed(2),
            inv.due_date,
            inv.paid_at ? inv.paid_at.slice(0, 10) : '',
            inv.status,
          ]);
          downloadCsv(`${schoolSlug}_fees_ledger.csv`, columns, rows);
          actionProgressBus.succeed(progId, 'Fees CSV exported', `${filtered.length} invoices downloaded.`);
          setNotice({ type: 'success', text: `Exported ${filtered.length} tuition invoices to CSV.` });
          return;
        }

        case 'export_backup_json': {
          const data = await api.exportBackup();
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${schoolSlug}_full_backup_${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(url);
          actionProgressBus.succeed(progId, 'Backup downloaded', 'Tenant snapshot saved.');
          setNotice({ type: 'success', text: 'Full JSON backup file exported.' });
          return;
        }

        case 'all_executive_pdf': {
          const [overview, analytics, globalExport, students, classes, invoices] = await Promise.all([
            api.getOverview(),
            api.getAnalyticsSummary(),
            api.getGlobalAnalyticsExport(),
            api.getStudents(),
            api.getClasses(),
            api.getInvoices(),
          ]);
          await downloadAllReportsExecutivePdf({
            school,
            overview,
            analytics,
            globalExport,
            students,
            classes,
            invoices,
          });
          actionProgressBus.succeed(progId, 'Executive PDF ready', `${school.name} executive pack downloaded.`);
          setNotice({ type: 'success', text: 'All-in-One Executive School Report PDF downloaded.' });
          return;
        }

        case 'all_students':
        case 'archived_students': {
          const archived = tile.exportType === 'archived_students';
          const list = await api.getStudents({ archived, grade: classFilter !== 'All' ? classFilter : undefined });
          const columns = ['Student Code', 'Full Name', 'Class', 'Gender', 'Guardian', 'Phone', 'Attendance %', 'Balance (GHS)', 'Status'];
          const rows = list.map((s) => [
            s.student_code,
            `${s.first_name} ${s.last_name}`,
            `${s.grade_level} ${s.section || ''}`.trim(),
            s.gender || '—',
            s.guardian_name || '—',
            s.guardian_phone || s.phone || '—',
            `${Number(s.attendance_rate ?? 100).toFixed(1)}%`,
            Number(s.outstanding_balance ?? 0).toFixed(2),
            s.status,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_${tile.exportType}.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: archived ? 'Passed Out & Archived Students Register' : 'All Students Official Register',
              subtitle: `Filter: Class = ${classFilter} · ${list.length} records`,
              refCode: archived ? 'ARCH-STU' : 'ALL-STU',
              columns,
              rows,
              rightAlignedCols: [6, 7],
              summaryPairs: [
                { label: 'Total Records', value: String(list.length) },
                {
                  label: 'Total Fee Arrears',
                  value: formatCurrency(list.reduce((sum, s) => sum + Number(s.outstanding_balance || 0), 0)),
                },
              ],
              filename: `${schoolSlug}_${tile.exportType}.pdf`,
              landscape: true,
              signatoryCategory: 'academic_reports',
            });
          }
          break;
        }

        case 'class_fee_summary': {
          const [students, invoices] = await Promise.all([api.getStudents(), api.getInvoices()]);
          const classMap = new Map<string, { count: number; billed: number; paid: number; pending: number }>();
          for (const st of students) {
            const g = st.grade_level || 'Unassigned';
            const entry = classMap.get(g) || { count: 0, billed: 0, paid: 0, pending: 0 };
            entry.count += 1;
            classMap.set(g, entry);
          }
          for (const inv of invoices.filter((i) => i.status !== 'Voided')) {
            const g = inv.grade_level || 'Unassigned';
            const entry = classMap.get(g) || { count: 0, billed: 0, paid: 0, pending: 0 };
            entry.billed += Number(inv.amount || 0);
            if (inv.status === 'Paid') entry.paid += Number(inv.amount || 0);
            else entry.pending += Number(inv.amount || 0);
            classMap.set(g, entry);
          }
          const summaryRows = Array.from(classMap.entries())
            .filter(([g]) => classFilter === 'All' || g === classFilter)
            .sort((a, b) => a[0].localeCompare(b[0]));
          const columns = ['Class / Grade', 'Students', 'Total Billed (GHS)', 'Collected (GHS)', 'Outstanding (GHS)', 'Collection %'];
          const rows = summaryRows.map(([g, d]) => [
            g,
            d.count,
            d.billed.toFixed(2),
            d.paid.toFixed(2),
            d.pending.toFixed(2),
            d.billed > 0 ? `${((d.paid / d.billed) * 100).toFixed(1)}%` : '0.0%',
          ]);
          const totBilled = summaryRows.reduce((s, [, d]) => s + d.billed, 0);
          const totPaid = summaryRows.reduce((s, [, d]) => s + d.paid, 0);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_class_fee_summary.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Class-Wise Fee Collection & Arrears Summary',
              subtitle: `Term: ${term} · Class Filter: ${classFilter}`,
              refCode: 'FEE-CLASS',
              columns,
              rows,
              rightAlignedCols: [1, 2, 3, 4, 5],
              summaryPairs: [
                { label: 'Total Billed', value: formatCurrency(totBilled) },
                { label: 'Total Collected', value: formatCurrency(totPaid) },
                { label: 'Outstanding', value: formatCurrency(Math.max(0, totBilled - totPaid)) },
              ],
              filename: `${schoolSlug}_class_fee_summary.pdf`,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'fees_collected':
        case 'fee_defaulters': {
          const isPaid = tile.exportType === 'fees_collected';
          const allInvoices = await api.getInvoices();
          const filtered = allInvoices.filter((inv) => {
            if (classFilter !== 'All' && inv.grade_level !== classFilter) return false;
            return isPaid ? inv.status === 'Paid' : inv.status === 'Pending' || inv.status === 'Overdue';
          });
          const columns = ['Invoice #', 'Student ID', 'Student Name', 'Class', 'Description', 'Amount (GHS)', 'Due / Paid Date', 'Status'];
          const rows = filtered.map((inv) => [
            inv.invoice_number,
            inv.student_code,
            inv.student_name,
            inv.grade_level || '—',
            inv.description,
            Number(inv.amount).toFixed(2),
            (isPaid ? inv.paid_at || inv.due_date : inv.due_date).slice(0, 10),
            inv.status,
          ]);
          const sumAmt = filtered.reduce((s, i) => s + Number(i.amount || 0), 0);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_${tile.exportType}.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: isPaid ? 'Fees Collected Official Receipt Register' : 'Fee Defaulters & Arrears Follow-Up Report',
              subtitle: `Class: ${classFilter} · ${filtered.length} invoices`,
              refCode: isPaid ? 'FEE-PAID' : 'FEE-DUE',
              columns,
              rows,
              rightAlignedCols: [5],
              summaryPairs: [
                { label: 'Matching Invoices', value: String(filtered.length) },
                { label: isPaid ? 'Total Collected' : 'Total Outstanding', value: formatCurrency(sumAmt) },
              ],
              filename: `${schoolSlug}_${tile.exportType}.pdf`,
              landscape: true,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'daywise_collection': {
          const paid = await api.getInvoices('Paid');
          const dayMap = new Map<string, { count: number; total: number }>();
          for (const inv of paid) {
            if (classFilter !== 'All' && inv.grade_level !== classFilter) continue;
            const d = (inv.paid_at || inv.due_date || 'Unknown').slice(0, 10);
            const cur = dayMap.get(d) || { count: 0, total: 0 };
            cur.count += 1;
            cur.total += Number(inv.amount || 0);
            dayMap.set(d, cur);
          }
          const entries = Array.from(dayMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));
          const columns = ['Collection Date', 'Cleared Receipts', 'Total Amount Collected (GHS)'];
          const rows = entries.map(([d, v]) => [d, v.count, v.total.toFixed(2)]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_daywise_collection.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Day-Wise Fee Collection Summary',
              subtitle: `Grouped daily receipt inflow (${entries.length} collection days)`,
              refCode: 'FEE-DAY',
              columns,
              rows,
              rightAlignedCols: [1, 2],
              summaryPairs: [
                { label: 'Total Days', value: String(entries.length) },
                { label: 'Total Collected', value: formatCurrency(entries.reduce((s, [, v]) => s + v.total, 0)) },
              ],
              filename: `${schoolSlug}_daywise_collection.pdf`,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'income_vs_expense': {
          const [summary, invoices, expenses] = await Promise.all([
            api.getFinanceSummary(),
            api.getInvoices('Paid'),
            api.getExpenses(),
          ]);
          const columns = ['Entry Type', 'Reference', 'Category / Description', 'Date', 'Amount (GHS)'];
          const rows = [
            ...invoices.slice(0, 60).map((i) => ['INCOME (+)', i.invoice_number, `${i.student_name} — ${i.description}`, (i.paid_at || i.due_date).slice(0, 10), Number(i.amount).toFixed(2)]),
            ...expenses.slice(0, 60).map((e) => ['EXPENSE (-)', e.voucher_no, `${e.category}: ${e.description}`, e.expense_date, Number(e.amount).toFixed(2)]),
          ];
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_income_vs_expense.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'School Income vs Expense Financial Statement',
              subtitle: `${term} Cashflow & Expenditure Reconciliation`,
              refCode: 'FIN-PL',
              columns,
              rows,
              rightAlignedCols: [4],
              summaryPairs: [
                { label: 'Fee Income Collected', value: formatCurrency(summary.totalIncome) },
                { label: 'Operating Expenses', value: formatCurrency(summary.totalOperatingExpenses + summary.totalPayrollPaid) },
                { label: 'Net Cash Position', value: formatCurrency(summary.netBalance) },
              ],
              filename: `${schoolSlug}_income_vs_expense.pdf`,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'expense_report': {
          const expenses = await api.getExpenses();
          const columns = ['Voucher #', 'Date', 'Category', 'Paid To', 'Description', 'Amount (GHS)'];
          const rows = expenses.map((e) => [e.voucher_no, e.expense_date, e.category, e.paid_to || '—', e.description, Number(e.amount).toFixed(2)]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_expense_report.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Operational Expense & Voucher Register',
              subtitle: `${expenses.length} recorded vouchers`,
              refCode: 'EXP-LOG',
              columns,
              rows,
              rightAlignedCols: [5],
              summaryPairs: [
                { label: 'Voucher Count', value: String(expenses.length) },
                { label: 'Total Spend', value: formatCurrency(expenses.reduce((s, e) => s + Number(e.amount || 0), 0)) },
              ],
              filename: `${schoolSlug}_expense_report.pdf`,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'fee_structure': {
          const list = await api.getFeeStructures();
          const filtered = classFilter === 'All' ? list : list.filter((f) => f.grade_level === classFilter);
          const columns = ['Class / Grade Level', 'Fee Item / Description', 'Frequency', 'Approved Amount (GHS)'];
          const rows = filtered.map((f) => [f.grade_level, f.fee_name, f.frequency, Number(f.amount).toFixed(2)]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_fee_structure.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Approved School Fee Structure Schedule',
              subtitle: `${school.academic_year || ''} · ${term}`,
              refCode: 'FEE-SCHED',
              columns,
              rows,
              rightAlignedCols: [3],
              filename: `${schoolSlug}_fee_structure.pdf`,
              signatoryCategory: 'fee_receipt',
            });
          }
          break;
        }

        case 'session_students': {
          const sessionRep = await api.getSessionReport(term);
          const filtered = classFilter === 'All'
            ? sessionRep.classes
            : sessionRep.classes.filter((c) => c.class_name === classFilter);
          const columns = ['Class / Grade', 'Enrolled', 'Attendance %', 'Fees Billed (GHS)', 'Collected (GHS)', 'Outstanding (GHS)'];
          const rows = filtered.map((c) => [
            c.class_name,
            c.active_students,
            `${Number(c.attendance_rate).toFixed(1)}%`,
            Number(c.total_billed).toFixed(2),
            Number(c.total_collected).toFixed(2),
            Number(c.outstanding_balance).toFixed(2),
          ]);
          const sessionRate =
            sessionRep.totals.total_billed > 0
              ? ((sessionRep.totals.total_collected / sessionRep.totals.total_billed) * 100).toFixed(1)
              : '0.0';
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_session_students.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Session-Wise Student Census & Financial Summary',
              subtitle: `${sessionRep.academic_year} · ${sessionRep.term}`,
              refCode: 'SESS-RPT',
              columns,
              rows,
              rightAlignedCols: [1, 2, 3, 4, 5],
              summaryPairs: [
                { label: 'Active Students', value: String(sessionRep.totals.active_students) },
                { label: 'Session Collection Rate', value: `${sessionRate}%` },
              ],
              filename: `${schoolSlug}_session_students.pdf`,
              signatoryCategory: 'academic_reports',
            });
          }
          break;
        }

        case 'admission_enquiries': {
          const list = await api.getEnquiries();
          const columns = ['Enquiry #', 'Applicant', 'Target Class', 'Guardian', 'Phone', 'Stage', 'Date'];
          const rows = list.map((q) => [q.enquiry_no, q.student_name, q.target_grade, q.guardian_name, q.phone, q.status, q.created_at.slice(0, 10)]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_admission_enquiries.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Admission Enquiries & Applicant Pipeline',
              subtitle: `${list.length} total enquiries`,
              refCode: 'ADM-ENQ',
              columns,
              rows,
              filename: `${schoolSlug}_admission_enquiries.pdf`,
              signatoryCategory: 'academic_reports',
            });
          }
          break;
        }

        case 'attendance_report': {
          const rowsData = await api.getAttendanceReport({ grade_level: classFilter });
          const columns = ['Student ID', 'Student Name', 'Class', 'Present', 'Late', 'Absent', 'Excused', 'Rate %'];
          const rows = rowsData.map((r) => [
            r.student_code,
            r.student_name,
            `${r.grade_level} ${r.section || ''}`.trim(),
            r.present,
            r.late,
            r.absent,
            r.excused,
            `${Number(r.attendance_rate).toFixed(1)}%`,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_attendance_report.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: '30-Day Student Attendance Register Summary',
              subtitle: `Class Filter: ${classFilter} · ${rowsData.length} students`,
              refCode: 'ATT-30D',
              columns,
              rows,
              rightAlignedCols: [3, 4, 5, 6, 7],
              filename: `${schoolSlug}_attendance_report.pdf`,
              signatoryCategory: 'academic_reports',
            });
          }
          break;
        }

        case 'exam_schedule': {
          const list = await api.getExamSchedules({ term, class_name: classFilter });
          const columns = ['Date', 'Time', 'Class', 'Subject / Exam', 'Room / Hall', 'Invigilator'];
          const rows = list.map((ex) => [
            ex.exam_date,
            `${ex.start_time} - ${ex.end_time}`,
            ex.class_name,
            ex.course_title || ex.exam_name,
            ex.room,
            ex.invigilator || '—',
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_exam_schedule.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Class-Wise Examination Timetable & Venue Schedule',
              subtitle: `${term} · Class: ${classFilter}`,
              refCode: 'EXM-SCHED',
              columns,
              rows,
              filename: `${schoolSlug}_exam_schedule.pdf`,
              signatoryCategory: 'exam_proctor',
            });
          }
          break;
        }

        case 'class_results': {
          const targetClass = classFilter !== 'All' ? classFilter : activeClassNames[0] || 'Basic 4';
          const res = await api.getClassResults(targetClass, term);
          const columns = ['Pos', 'Student ID', 'Student Name', 'Total Marks', 'Average %', 'Remark'];
          const rows = res.rows.map((r) => [
            r.position,
            r.student_code,
            r.student_name,
            Number(r.total_marks).toFixed(1),
            `${Number(r.average_score).toFixed(1)}%`,
            r.overall_remark,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_${targetClass}_results.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: `Class Broadsheet & Results Summary — ${targetClass}`,
              subtitle: `${term} · ${res.ranking_policy}`,
              refCode: 'RES-BRD',
              columns,
              rows,
              rightAlignedCols: [3, 4],
              filename: `${schoolSlug}_${targetClass}_results.pdf`,
              signatoryCategory: 'academic_reports',
            });
          }
          break;
        }

        case 'staff_directory': {
          const staff = await api.getTeachers();
          const columns = ['Staff Code', 'Full Name', 'Staff Type', 'Department', 'Designation', 'Phone', 'Base Salary (GHS)', 'Status'];
          const rows = staff.map((t) => [
            t.employee_code,
            `${t.first_name} ${t.last_name}`.trim(),
            t.staff_type || 'Teaching Staff',
            t.department,
            t.designation,
            t.phone,
            Number(t.base_salary || 0).toFixed(2),
            t.status,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_staff_directory.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Official Staff & Faculty Directory',
              subtitle: `${staff.length} staff records`,
              refCode: 'HR-STAFF',
              columns,
              rows,
              rightAlignedCols: [6],
              filename: `${schoolSlug}_staff_directory.pdf`,
              landscape: true,
              signatoryCategory: 'payroll_payslip',
            });
          }
          break;
        }

        case 'staff_attendance': {
          const att = await api.getStaffAttendanceReport();
          const columns = ['Staff Code', 'Full Name', 'Type', 'Present', 'Late', 'Absent', 'On Leave', 'Rate %'];
          const rows = att.map((r) => [
            r.employee_code,
            r.staff_name,
            r.staff_type,
            r.present,
            r.late,
            r.absent,
            r.on_leave,
            `${Number(r.attendance_rate).toFixed(1)}%`,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_staff_attendance.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Staff & Worker Attendance Summary Report',
              subtitle: `${att.length} personnel tracked`,
              refCode: 'HR-ATT',
              columns,
              rows,
              rightAlignedCols: [3, 4, 5, 6, 7],
              filename: `${schoolSlug}_staff_attendance.pdf`,
              signatoryCategory: 'payroll_payslip',
            });
          }
          break;
        }

        case 'payroll_summary': {
          const month = new Date().toISOString().slice(0, 7);
          const list = await api.getPayroll(month);
          const columns = ['Staff Code', 'Name', 'Department', 'Pay Month', 'Basic (GHS)', 'Allowances', 'Deductions', 'Net Pay (GHS)', 'Status'];
          const rows = list.map((p) => [
            p.employee_code,
            p.staff_name,
            p.department,
            p.pay_month,
            Number(p.basic_salary).toFixed(2),
            Number(p.allowances).toFixed(2),
            Number(p.deductions).toFixed(2),
            Number(p.net_pay).toFixed(2),
            p.status,
          ]);
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_payroll_${month}.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: `Staff Salary & Payroll Register — ${month}`,
              subtitle: `${list.length} payroll records`,
              refCode: `PAY-${month}`,
              columns,
              rows,
              rightAlignedCols: [4, 5, 6, 7],
              summaryPairs: [
                { label: 'Payroll Staff Count', value: String(list.length) },
                { label: 'Total Net Payroll', value: formatCurrency(list.reduce((s, p) => s + Number(p.net_pay || 0), 0)) },
              ],
              filename: `${schoolSlug}_payroll_${month}.pdf`,
              landscape: true,
              signatoryCategory: 'payroll_payslip',
            });
          }
          break;
        }

        case 'student_voice_pdf': {
          const voice = await api.getStudentVoiceReports();
          if (format === 'csv') {
            const cols = ['Ticket', 'Category', 'Urgency', 'Title', 'Status', 'Location', 'Date', 'Action Taken'];
            const rows = voice.map((v) => [v.ticket_code, v.category, v.urgency, v.title, v.status, v.location || '', v.incident_date || '', v.action_taken || '']);
            downloadCsv(`${schoolSlug}_student_voice.csv`, cols, rows);
          } else {
            await downloadStudentVoiceReportPdf(school, voice);
          }
          break;
        }

        case 'library_transport_inventory': {
          const [loans, routes, inventory] = await Promise.all([
            api.getLibraryLoans().catch(() => []),
            api.getTransportRoutes().catch(() => []),
            api.getInventoryItems().catch(() => []),
          ]);
          const columns = ['Module', 'Item / Route / Book', 'Holder / Vehicle / Location', 'Metric / Qty', 'Status'];
          const rows = [
            ...loans.slice(0, 30).map((l) => ['Library Loan', l.book_title || 'Book', l.student_name || 'Student', `Due ${l.due_date}`, l.status]),
            ...routes.map((r) => ['Transport Route', r.route_name, `${r.vehicle_no} (${r.driver_name})`, `${r.assigned_count ?? 0}/${r.capacity} riders`, `GHS ${r.term_fee}`]),
            ...inventory.map((it) => ['Store Inventory', `${it.item_code} · ${it.name}`, it.location, `${it.quantity} ${it.unit}`, it.quantity <= it.reorder_level ? 'Low Stock' : 'In Stock']),
          ];
          if (format === 'csv') {
            downloadCsv(`${schoolSlug}_campus_operations.csv`, columns, rows);
          } else {
            await downloadGenericTablePdf(school, {
              title: 'Campus Operations Report (Library, Transport & Inventory)',
              subtitle: `Active loans: ${loans.length} · Routes: ${routes.length} · Stock items: ${inventory.length}`,
              refCode: 'OPS-ALL',
              columns,
              rows,
              filename: `${schoolSlug}_campus_operations.pdf`,
              signatoryCategory: 'campus_ops',
            });
          }
          break;
        }
      }

      actionProgressBus.succeed(progId, `${tile.label} exported`, `${format.toUpperCase()} document downloaded.`);
      setNotice({
        type: 'success',
        text: `${tile.label} exported as ${format.toUpperCase()} with ${school.name} official letterhead.`,
      });
    } catch (err: unknown) {
      actionProgressBus.fail(
        progId,
        'Export failed',
        err instanceof Error ? err.message : `Unable to export ${tile.label}.`
      );
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : `Unable to generate ${tile.label}. Check module activation & permissions.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function handleDownloadImportTemplate(spec: ImportCategorySpec) {
    const blob = new Blob([spec.sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(school.slug || 'school').replace(/[^a-z0-9_-]/gi, '_')}_${spec.id}_template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportResult(null);
    setImportFileName(file.name);
    setVisionScanSummary(null);
    try {
      if (file.size > 15 * 1024 * 1024) {
        throw new Error('Choose a file smaller than 15 MB.');
      }

      const extension = file.name.split('.').pop()?.toLowerCase();
      const mimeType =
        extension === 'pdf' ? 'application/pdf' :
        extension === 'png' || file.type === 'image/png' ? 'image/png' :
        ['jpg', 'jpeg'].includes(extension || '') || file.type === 'image/jpeg' ? 'image/jpeg' : '';

      if (mimeType) {
        setScanningDocument(true);
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Unable to read selected document.'));
          reader.onerror = () => reject(new Error('Unable to read selected document.'));
          reader.readAsDataURL(file);
        });
        const result = await api.scanImportDocument({
          fileData: dataUrl,
          mimeType,
          fileName: file.name,
          categoryHint: importCategory,
        });
        setImportCategory(result.detectedCategory);
        setImportRawText(JSON.stringify(result.rows, null, 2));
        setVisionScanSummary(`${result.summary} ${result.rows.length} row(s) extracted · ${Math.round(result.confidenceScore)}% AI confidence. Review the preview before importing.`);
        return;
      }

      if (!['csv', 'tsv', 'txt', 'json'].includes(extension || '')) {
        throw new Error('Choose a CSV, TSV, JSON, PDF, PNG, or JPEG file.');
      }
      setImportRawText(await file.text());
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Unable to read or scan the selected file.');
    } finally {
      setScanningDocument(false);
      e.target.value = '';
    }
  }

  async function handleRunCleanImport() {
    if (parsedImportPreview.rows.length === 0) {
      setImportError(parsedImportPreview.error || 'Upload or paste valid CSV, TSV, or JSON rows first.');
      return;
    }
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    try {
      const res = await api.importCleanData({
        category: importCategory,
        rows: parsedImportPreview.rows,
      });
      setImportResult(res);
      setNotice({ type: 'success', text: res.summary });
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Unable to import records cleanly.');
    } finally {
      setImporting(false);
    }
  }

  const query = searchQuery.trim().toLowerCase();
  const filteredQuick = useMemo(
    () =>
      quickExecutiveTiles.filter(
        (t) => !query || t.label.toLowerCase().includes(query) || t.subtitle.toLowerCase().includes(query)
      ),
    [query, term]
  );

  return (
    <div className="space-y-6">
      {/* Top Hub Controls & Quick Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            All-In-One Feature Launcher, Reports &amp; Clean Data Hub
          </div>
          <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">
            All Reports &amp; Data Center — {school.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Access every school feature, export clean Excel/CSV &amp; letterhead PDFs, or bulk import normalized data by category.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter features or reports..."
              className="pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg w-44"
            />
          </div>

          <select
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="Term 1">Term 1</option>
            <option value="Term 2">Term 2</option>
            <option value="Term 3">Term 3</option>
          </select>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            <option value="All">All Classes</option>
            {activeClassNames.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setImportResult(null);
              setImportError(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-cyan-900 bg-cyan-50 border border-cyan-300 hover:bg-cyan-100 rounded-lg whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Data</span>
          </button>

          <button
            type="button"
            onClick={() =>
              openPrintReport({
                title: 'All Reports Hub — Institutional Directory & Status',
                subtitle: `${school.name} · ${term} · Class Filter: ${classFilter}`,
                schoolName: school.name,
                schoolDistrict: school.district,
                schoolMotto: school.motto,
                schoolAddress: school.address,
                schoolPhone: school.phone,
                schoolEmail: school.email,
                schoolLogoUrl: school.crest_url || school.logo_url,
                headSignatureUrl: school.head_teacher_signature_url,
                academicYear: school.academic_year,
                term,
                category: 'All Reports Hub',
                table: {
                  title: 'Available Branded School Reports',
                  columns: ['Report Category', 'Report Title', 'Scope'],
                  rows: [...quickExecutiveTiles, ...categories.flatMap((c) => c.items)].map((r) => [
                    'School Report',
                    r.label,
                    r.subtitle,
                  ]),
                },
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() =>
              runExport(
                {
                  id: 'exec_top',
                  label: 'All-in-One Executive PDF',
                  subtitle: '',
                  icon: FileText,
                  accentClass: '',
                  exportType: 'all_executive_pdf',
                },
                'pdf'
              )
            }
            disabled={busyId === 'exec_top:pdf'}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg whitespace-nowrap shrink-0 shadow-sm disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busyId === 'exec_top:pdf' ? 'Building PDF...' : 'Executive PDF'}</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold underline shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Top 8 Quick Tiles Grid (Screenshot 1 Top Block) */}
      <div className="bg-sky-50/40 dark:bg-slate-900 border-2 border-sky-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-sky-900 dark:text-slate-300">
            Quick Executive Reports &amp; Registers
          </h3>
          <span className="text-[11px] text-slate-500 font-mono">{filteredQuick.length} tiles</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {filteredQuick.map((tile) => {
            const Icon = tile.icon;
            const canOpenSection = !tile.targetSection || allowedSections.has(tile.targetSection);
            return (
              <div
                key={tile.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 hover:border-[#047857] hover:shadow-xs transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${tile.accentClass}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                      {tile.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {tile.subtitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-700/70">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === `${tile.id}:pdf` || !canOpenSection}
                      onClick={() => runExport(tile, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-md whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <FileText className="w-3 h-3" />
                      <span>{busyId === `${tile.id}:pdf` ? '...' : 'PDF'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `${tile.id}:csv` || !canOpenSection}
                      onClick={() => runExport(tile, 'csv')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 rounded-md whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      <span>CSV</span>
                    </button>
                  </div>

                  {tile.targetSection && allowedSections.has(tile.targetSection) && (
                    <button
                      type="button"
                      onClick={() => onNavigate(tile.targetSection!)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Collapsible Color-Coded Categories matching Screenshot 1 */}
      <div className="space-y-4">
        {categories.map((cat) => {
          const CatIcon = cat.icon;
          const isCollapsed = Boolean(collapsedGroups[cat.id]);
          const visibleItems = cat.items.filter(
            (item) =>
              !query ||
              item.label.toLowerCase().includes(query) ||
              item.subtitle.toLowerCase().includes(query) ||
              cat.title.toLowerCase().includes(query)
          );
          if (visibleItems.length === 0) return null;

          return (
            <div
              key={cat.id}
              className={`bg-white dark:bg-slate-900 border-2 rounded-xl overflow-hidden shadow-sm ${cat.wrapperClass}`}
            >
              <div className={`px-4 py-2.5 border-b flex items-center justify-between ${cat.headerClass}`}>
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm tracking-tight">
                  <CatIcon className="w-4 h-4 shrink-0" />
                  <span>{cat.title}</span>
                  <span className="text-[11px] font-mono opacity-75 font-medium">({visibleItems.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroup(cat.id)}
                  aria-label={isCollapsed ? `Expand ${cat.title}` : `Collapse ${cat.title}`}
                  className="w-7 h-7 rounded-md bg-white/80 hover:bg-white border border-black/10 flex items-center justify-center text-slate-800 transition-colors"
                >
                  {isCollapsed ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                </button>
              </div>

              {!isCollapsed && (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const enabled = !item.targetSection || allowedSections.has(item.targetSection);

                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                          enabled
                            ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#047857] hover:shadow-xs'
                            : 'border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${item.accentClass}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          {enabled ? (
                            item.actionMode === 'import' ? (
                              <button
                                type="button"
                                onClick={() => runExport(item, 'csv')}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-cyan-700 hover:bg-cyan-800 rounded-md whitespace-nowrap"
                              >
                                <Upload className="w-3.5 h-3.5" />
                                <span>Open Import Studio</span>
                              </button>
                            ) : item.actionMode === 'export' ? (
                              <button
                                type="button"
                                disabled={busyId === `${item.id}:csv`}
                                onClick={() => runExport(item, 'csv')}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap disabled:opacity-40"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{busyId === `${item.id}:csv` ? 'Exporting...' : 'Download Excel CSV'}</span>
                              </button>
                            ) : item.actionMode === 'navigate' ? (
                              <button
                                type="button"
                                onClick={() => runExport(item, 'pdf')}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Open Module</span>
                              </button>
                            ) : (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyId === `${item.id}:pdf`}
                                    onClick={() => runExport(item, 'pdf')}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded whitespace-nowrap shrink-0 disabled:opacity-40"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>{busyId === `${item.id}:pdf` ? '...' : 'PDF'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === `${item.id}:csv`}
                                    onClick={() => runExport(item, 'csv')}
                                    className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 rounded whitespace-nowrap shrink-0"
                                  >
                                    CSV
                                  </button>
                                </div>
                                {item.targetSection && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigate(item.targetSection!)}
                                    className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:text-emerald-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <span>View</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )
                          ) : (
                            <span className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                              <Settings className="w-3 h-3" />
                              <span>Disabled for School Type / Role</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* CLEAN DATA IMPORT STUDIO MODAL */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Clean Data Import Studio"
        subtitle="Select the exact record type being imported, validate headers & preview normalized rows before saving"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-5">
          {/* Step 1: Select Import Data Category */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              1. Select Data Category *
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {IMPORT_SPECS.map((spec) => {
                const active = importCategory === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => {
                      setImportCategory(spec.id);
                      setImportResult(null);
                      setImportError(null);
                    }}
                    className={`p-2.5 text-left rounded-lg border transition-colors ${
                      active
                        ? 'bg-emerald-50 border-[#047857] text-[#062e23] font-semibold shadow-2xs'
                        : 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold truncate">{spec.label}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                      Req: {spec.requiredColumns.join(', ')}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Accepted Columns & Sample CSV Template */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900">{selectedImportSpec.description}</p>
              <p className="text-[11px] text-slate-600 font-mono">
                Required: <span className="text-[#047857] font-semibold">{selectedImportSpec.requiredColumns.join(', ')}</span> ·
                Optional: {selectedImportSpec.optionalColumns.join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setImportRawText(selectedImportSpec.sampleCsv)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
              >
                Load Sample Data
              </button>
              <button
                type="button"
                onClick={() => handleDownloadImportTemplate(selectedImportSpec)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV Template</span>
              </button>
            </div>
          </div>

          {/* Step 3: Upload File or Paste Rows */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                2. Upload Data File or Scan a Document with AI Vision
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{scanningDocument ? 'AI Vision scanning…' : importFileName ? `Selected: ${importFileName}` : 'Choose Data File / PDF'}</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.json,.pdf,.png,.jpg,.jpeg,text/csv,application/json,application/pdf,image/png,image/jpeg"
                  onChange={handleImportFileUpload}
                  className="hidden"
                  disabled={scanningDocument || importing}
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              AI Vision scans PDF, PNG, or JPEG documents (max 15 MB) and extracts a reviewable preview. Records are not saved until you confirm the import.
            </p>
            {visionScanSummary && (
              <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg">
                {visionScanSummary}
              </div>
            )}
            <textarea
              rows={5}
              value={importRawText}
              onChange={(e) => {
                setImportRawText(e.target.value);
                setImportResult(null);
                setVisionScanSummary(null);
              }}
              placeholder={`Paste CSV, Excel tab-separated rows, or JSON array here...\nExample:\n${selectedImportSpec.sampleCsv}`}
              className="w-full p-3 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>

          {/* Step 4: Live Normalized Preview */}
          {parsedImportPreview.rows.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Normalized Preview ({parsedImportPreview.rows.length} row(s) detected)
                </span>
                <span className="text-[11px] font-mono text-slate-500">
                  Showing first {Math.min(5, parsedImportPreview.rows.length)} rows
                </span>
              </div>
              <div className="overflow-x-auto max-h-48">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-slate-500 font-semibold">
                      {parsedImportPreview.headers.slice(0, 8).map((h) => (
                        <th key={h} className="py-2 px-3 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedImportPreview.rows.slice(0, 5).map((r, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        {parsedImportPreview.headers.slice(0, 8).map((h) => (
                          <td key={h} className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                            {r[h] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
              {importError}
            </div>
          )}

          {importResult && (
            <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#047857]" />
                <span>{importResult.summary}</span>
              </div>
              <div className="font-mono text-[11px] text-emerald-800">
                Inserted: {importResult.insertedCount} · Updated: {importResult.updatedCount} · Skipped: {importResult.skippedCount}
              </div>
              {importResult.warnings.length > 0 && (
                <ul className="list-disc pl-5 text-[11px] text-amber-800 space-y-0.5 pt-1">
                  {importResult.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Close
            </button>
            <button
              type="button"
              disabled={importing || scanningDocument || parsedImportPreview.rows.length === 0}
              onClick={handleRunCleanImport}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {importing
                  ? 'Importing Cleanly...'
                  : `Import ${parsedImportPreview.rows.length || 0} ${selectedImportSpec.label} Record(s)`}
              </span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
