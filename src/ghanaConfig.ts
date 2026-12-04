export type EducationLevelKey =
  | 'creche'
  | 'daycare'
  | 'nursery'
  | 'kindergarten'
  | 'primary'
  | 'jhs';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'print';

export const PERMISSION_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'print',
];

export type ModuleKey =
  | 'student_management'
  | 'admissions_enrolment'
  | 'parent_guardian'
  | 'staff_management'
  | 'teacher_management'
  | 'class_department'
  | 'attendance'
  | 'academic_management'
  | 'subject_management'
  | 'examination_assessment'
  | 'results_reports'
  | 'fees_financial'
  | 'payments_receipts'
  | 'expenses_accounting'
  | 'payroll'
  | 'timetable'
  | 'homework_assignments'
  | 'library'
  | 'transport'
  | 'hostel'
  | 'inventory'
  | 'communication_announcements'
  | 'sms_email_notifications'
  | 'document_management'
  | 'reports_analytics'
  | 'school_settings';

export type ModulePermissions = Record<PermissionAction, boolean>;
export type PermissionMatrix = Record<ModuleKey, ModulePermissions>;

export interface EducationLevelDefinition {
  key: EducationLevelKey;
  label: string;
  shortLabel: string;
  description: string;
  classes: string[];
  starterSubjects: Array<{ codePrefix: string; title: string; department: string }>;
}

export const GHANA_EDUCATION_LEVELS: EducationLevelDefinition[] = [
  {
    key: 'creche',
    label: 'Creche',
    shortLabel: 'Creche',
    description: 'Early infant care, sensory stimulation, and developmental milestones (0–2 yrs).',
    classes: ['Creche'],
    starterSubjects: [
      { codePrefix: 'CRC-SEN', title: 'Sensory & Motor Play', department: 'Early Childhood' },
      { codePrefix: 'CRC-RHY', title: 'Early Songs & Rhymes', department: 'Early Childhood' },
    ],
  },
  {
    key: 'daycare',
    label: 'Daycare',
    shortLabel: 'Daycare',
    description: 'Toddler socialization, nutrition routines, and guided play (2–3 yrs).',
    classes: ['Daycare'],
    starterSubjects: [
      { codePrefix: 'DAY-SOC', title: 'Socialization & Care', department: 'Early Childhood' },
      { codePrefix: 'DAY-STR', title: 'Picture Story Time', department: 'Early Childhood' },
    ],
  },
  {
    key: 'nursery',
    label: 'Nursery (Nursery 1 – 2)',
    shortLabel: 'Nursery',
    description: 'Pre-literacy phonics, pre-numeracy counting, and creative expression (3–4 yrs).',
    classes: ['Nursery 1', 'Nursery 2'],
    starterSubjects: [
      { codePrefix: 'NUR-LIT', title: 'Pre-Literacy & Phonics', department: 'Early Childhood' },
      { codePrefix: 'NUR-NUM', title: 'Pre-Numeracy & Shapes', department: 'Mathematics' },
      { codePrefix: 'NUR-ART', title: 'Creative Colouring & Play', department: 'Creative Arts' },
    ],
  },
  {
    key: 'kindergarten',
    label: 'Kindergarten (KG 1 – KG 2)',
    shortLabel: 'KG 1–2',
    description: 'NaCCA Kindergarten curriculum preparing learners for Primary Basic 1 (4–6 yrs).',
    classes: ['KG 1', 'KG 2'],
    starterSubjects: [
      { codePrefix: 'KG-LIT', title: 'Language & Literacy', department: 'Languages' },
      { codePrefix: 'KG-NUM', title: 'Numeracy', department: 'Mathematics' },
      { codePrefix: 'KG-OWP', title: 'Our World & Our People', department: 'Humanities' },
      { codePrefix: 'KG-ART', title: 'Creative Arts', department: 'Creative Arts' },
    ],
  },
  {
    key: 'primary',
    label: 'Primary School (Basic 1 – Basic 6)',
    shortLabel: 'Basic 1–6',
    description: 'Ghana NaCCA Primary curriculum from Basic 1 through Basic 6.',
    classes: ['Basic 1', 'Basic 2', 'Basic 3', 'Basic 4', 'Basic 5', 'Basic 6'],
    starterSubjects: [
      { codePrefix: 'PRI-ENG', title: 'English Language', department: 'Languages' },
      { codePrefix: 'PRI-MTH', title: 'Mathematics', department: 'Mathematics' },
      { codePrefix: 'PRI-SCI', title: 'Integrated Science', department: 'Sciences' },
      { codePrefix: 'PRI-CMP', title: 'Computing', department: 'Computing' },
      { codePrefix: 'PRI-OWP', title: 'Our World & Our People', department: 'Humanities' },
      { codePrefix: 'PRI-RME', title: 'Religious & Moral Education', department: 'Humanities' },
      { codePrefix: 'PRI-GHL', title: 'Ghanaian Language', department: 'Languages' },
      { codePrefix: 'PRI-ART', title: 'Creative Arts', department: 'Creative Arts' },
    ],
  },
  {
    key: 'jhs',
    label: 'Junior High School (JHS 1 – JHS 3)',
    shortLabel: 'JHS 1–3',
    description: 'BECE preparatory curriculum for JHS 1, JHS 2, and JHS 3.',
    classes: ['JHS 1', 'JHS 2', 'JHS 3'],
    starterSubjects: [
      { codePrefix: 'JHS-ENG', title: 'English Language', department: 'Languages' },
      { codePrefix: 'JHS-MTH', title: 'Mathematics', department: 'Mathematics' },
      { codePrefix: 'JHS-SCI', title: 'Integrated Science', department: 'Sciences' },
      { codePrefix: 'JHS-SOC', title: 'Social Studies', department: 'Humanities' },
      { codePrefix: 'JHS-CMP', title: 'Computing', department: 'Computing' },
      { codePrefix: 'JHS-CTD', title: 'Career Technology', department: 'Vocational' },
      { codePrefix: 'JHS-CAD', title: 'Creative Arts & Design', department: 'Creative Arts' },
      { codePrefix: 'JHS-RME', title: 'Religious & Moral Education', department: 'Humanities' },
      { codePrefix: 'JHS-GHL', title: 'Ghanaian Language', department: 'Languages' },
      { codePrefix: 'JHS-FRN', title: 'French', department: 'Languages' },
    ],
  },
];

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  category: 'Students' | 'Academics' | 'Finance' | 'Staff' | 'Campus' | 'Operations' | 'Governance';
  description: string;
  dependsOn: ModuleKey[];
  defaultEnabled: boolean;
}

export const SYSTEM_MODULES: ModuleDefinition[] = [
  {
    key: 'student_management',
    label: 'Student Management',
    category: 'Students',
    description: 'Student roster, QR ID cards, academic dossiers, and class promotion.',
    dependsOn: ['class_department'],
    defaultEnabled: true,
  },
  {
    key: 'admissions_enrolment',
    label: 'Admissions & Enrolment',
    category: 'Students',
    description: 'Prospective admission enquiries, intake pipeline, and new admissions.',
    dependsOn: ['student_management', 'class_department'],
    defaultEnabled: true,
  },
  {
    key: 'parent_guardian',
    label: 'Parent & Guardian Management',
    category: 'Students',
    description: 'Guardian directory and multi-child parent portal linkage.',
    dependsOn: ['student_management'],
    defaultEnabled: true,
  },
  {
    key: 'staff_management',
    label: 'Staff Management',
    category: 'Staff',
    description: 'Teaching and non-teaching staff directory and employment records.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'teacher_management',
    label: 'Teacher Management',
    category: 'Staff',
    description: 'Subject teacher allocations, class teacher assignments, and teaching load.',
    dependsOn: ['staff_management'],
    defaultEnabled: true,
  },
  {
    key: 'class_department',
    label: 'Class & Department Management',
    category: 'Academics',
    description: 'Ghana level-aware classes, sections, capacities, and academic departments.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'attendance',
    label: 'Attendance Management',
    category: 'Academics',
    description: 'Daily roll-call registers and camera QR ID badge attendance scanning.',
    dependsOn: ['student_management', 'subject_management'],
    defaultEnabled: true,
  },
  {
    key: 'academic_management',
    label: 'Academic Management',
    category: 'Academics',
    description: 'Academic years, terms, reopening dates, and institutional deadlines.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'subject_management',
    label: 'Subject Management',
    category: 'Academics',
    description: 'Level-specific curriculum subjects and student course enrollments.',
    dependsOn: ['academic_management', 'class_department'],
    defaultEnabled: true,
  },
  {
    key: 'examination_assessment',
    label: 'Examination & Assessment Management',
    category: 'Academics',
    description: '30% Class Score and 70% Exam Score mark entry and assessment records.',
    dependsOn: ['academic_management', 'subject_management', 'student_management'],
    defaultEnabled: true,
  },
  {
    key: 'results_reports',
    label: 'Results & Report Cards',
    category: 'Academics',
    description: 'Automated Terminal Report Sheets with class ranking, remarks, and PDF/print.',
    dependsOn: ['examination_assessment'],
    defaultEnabled: true,
  },
  {
    key: 'fees_financial',
    label: 'Fees & Financial Management',
    category: 'Finance',
    description: 'Class-level fee structures, tuition billing schedules, and fee ledger.',
    dependsOn: ['student_management', 'class_department'],
    defaultEnabled: true,
  },
  {
    key: 'payments_receipts',
    label: 'Payments & Receipts',
    category: 'Finance',
    description: 'Fee payment recording, official receipts, and invoice settlement.',
    dependsOn: ['fees_financial'],
    defaultEnabled: true,
  },
  {
    key: 'expenses_accounting',
    label: 'Expenses & Accounting',
    category: 'Finance',
    description: 'School expense vouchers and Income vs Expense cash-flow ledger.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'payroll',
    label: 'Payroll',
    category: 'Staff',
    description: 'Monthly salary generation, allowances, deductions, and disbursement.',
    dependsOn: ['staff_management'],
    defaultEnabled: true,
  },
  {
    key: 'timetable',
    label: 'Timetable Management',
    category: 'Academics',
    description: 'Weekly class periods, room schedules, and teacher timetable assignments.',
    dependsOn: ['class_department', 'subject_management'],
    defaultEnabled: true,
  },
  {
    key: 'homework_assignments',
    label: 'Homework & Assignments',
    category: 'Academics',
    description: 'Class homework publishing, student submissions, and teacher grading.',
    dependsOn: ['subject_management', 'student_management'],
    defaultEnabled: true,
  },
  {
    key: 'library',
    label: 'Library Management',
    category: 'Campus',
    description: 'Book catalog, ISBN tracking, student lending, and returns.',
    dependsOn: ['student_management'],
    defaultEnabled: true,
  },
  {
    key: 'transport',
    label: 'Transport Management',
    category: 'Campus',
    description: 'School bus routes, drivers, fees, and student transport allocations.',
    dependsOn: ['student_management'],
    defaultEnabled: true,
  },
  {
    key: 'hostel',
    label: 'Hostel Management',
    category: 'Campus',
    description: 'Dormitory blocks, rooms, bed capacities, and boarding student allocations.',
    dependsOn: ['student_management'],
    defaultEnabled: false,
  },
  {
    key: 'inventory',
    label: 'Inventory Management',
    category: 'Campus',
    description: 'School assets, textbooks, lab equipment, and reorder tracking.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'communication_announcements',
    label: 'Communication & Announcements',
    category: 'Operations',
    description: 'School-wide notice board and role-targeted announcements.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'sms_email_notifications',
    label: 'SMS & Email Notifications',
    category: 'Operations',
    description: 'Outbound parent/staff SMS and email dispatch log and fee reminders.',
    dependsOn: ['communication_announcements'],
    defaultEnabled: true,
  },
  {
    key: 'document_management',
    label: 'Document Management',
    category: 'Operations',
    description: 'Validated school circulars, syllabi, policy files, and student records.',
    dependsOn: [],
    defaultEnabled: true,
  },
  {
    key: 'reports_analytics',
    label: 'Reports & Analytics',
    category: 'Operations',
    description: 'Cross-module enrollment, attendance, academic, and financial exports.',
    dependsOn: ['student_management'],
    defaultEnabled: true,
  },
  {
    key: 'school_settings',
    label: 'School Settings & Configuration',
    category: 'Governance',
    description: 'Educational levels, module toggles, RBAC roles, user overrides, audit logs, and backups.',
    dependsOn: [],
    defaultEnabled: true,
  },
];

export const ALL_MODULE_KEYS: ModuleKey[] = SYSTEM_MODULES.map((m) => m.key);

export function createEmptyPermissions(): PermissionMatrix {
  const matrix = {} as PermissionMatrix;
  for (const mod of SYSTEM_MODULES) {
    matrix[mod.key] = {
      view: false,
      create: false,
      edit: false,
      delete: false,
      approve: false,
      export: false,
      print: false,
    };
  }
  return matrix;
}

export function createFullPermissions(): PermissionMatrix {
  const matrix = {} as PermissionMatrix;
  for (const mod of SYSTEM_MODULES) {
    matrix[mod.key] = {
      view: true,
      create: true,
      edit: true,
      delete: true,
      approve: true,
      export: true,
      print: true,
    };
  }
  return matrix;
}

function applyModuleGrants(
  matrix: PermissionMatrix,
  modules: ModuleKey[],
  actions: Partial<ModulePermissions>
) {
  for (const key of modules) {
    matrix[key] = { ...matrix[key], ...actions };
  }
}

export interface BuiltInRoleTemplate {
  slug: string;
  baseType: 'admin' | 'staff' | 'student' | 'parent';
  staffType: string;
  name: string;
  description: string;
  buildPermissions: () => PermissionMatrix;
}

export const BUILT_IN_ROLES: BuiltInRoleTemplate[] = [
  {
    slug: 'admin',
    baseType: 'admin',
    staffType: 'Administration',
    name: 'School Administrator',
    description: 'Full institutional governance, module configuration, RBAC, audit logs, and backups.',
    buildPermissions: () => createFullPermissions(),
  },
  {
    slug: 'headteacher',
    baseType: 'staff',
    staffType: 'Administration',
    name: 'Headteacher / Principal',
    description: 'Oversees academics, admissions, staff, results approval, and institutional reports.',
    buildPermissions: () => {
      const m = createFullPermissions();
      // Headteacher can do nearly everything except deleting audit/system configuration
      m.school_settings = {
        view: true,
        create: false,
        edit: true,
        delete: false,
        approve: true,
        export: true,
        print: true,
      };
      return m;
    },
  },
  {
    slug: 'teacher',
    baseType: 'staff',
    staffType: 'Teaching',
    name: 'Teacher',
    description: 'Manages attendance, 30/70 marks entry, report remarks, homework, and timetable without payroll/finance.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'class_department', 'academic_management', 'subject_management', 'timetable', 'communication_announcements', 'document_management'], {
        view: true,
        print: true,
      });
      applyModuleGrants(m, ['attendance', 'examination_assessment', 'homework_assignments'], {
        view: true,
        create: true,
        edit: true,
        export: true,
        print: true,
      });
      applyModuleGrants(m, ['results_reports'], {
        view: true,
        edit: true,
        export: true,
        print: true,
      });
      return m;
    },
  },
  {
    slug: 'accountant',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'Accountant',
    description: 'Manages fee structures, payments, expenses, payroll, and financial analytics without exam marks.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'parent_guardian', 'staff_management', 'class_department'], {
        view: true,
      });
      applyModuleGrants(m, ['fees_financial', 'payments_receipts', 'expenses_accounting', 'payroll', 'reports_analytics'], {
        view: true,
        create: true,
        edit: true,
        approve: true,
        export: true,
        print: true,
      });
      applyModuleGrants(m, ['communication_announcements', 'sms_email_notifications', 'document_management'], {
        view: true,
        create: true,
      });
      return m;
    },
  },
  {
    slug: 'bursar',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'Bursar',
    description: 'Handles student fee collection, receipts, fee reminders, and expense vouchers.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'parent_guardian', 'class_department'], {
        view: true,
      });
      applyModuleGrants(m, ['fees_financial', 'payments_receipts', 'expenses_accounting'], {
        view: true,
        create: true,
        edit: true,
        export: true,
        print: true,
      });
      applyModuleGrants(m, ['reports_analytics', 'sms_email_notifications'], {
        view: true,
        create: true,
        export: true,
      });
      return m;
    },
  },
  {
    slug: 'secretary',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'School Secretary',
    description: 'Handles admissions, student/parent records, notices, documents, and timetable coordination.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'admissions_enrolment', 'parent_guardian', 'class_department', 'timetable', 'communication_announcements', 'sms_email_notifications', 'document_management'], {
        view: true,
        create: true,
        edit: true,
        export: true,
        print: true,
      });
      applyModuleGrants(m, ['attendance', 'results_reports'], {
        view: true,
        print: true,
      });
      return m;
    },
  },
  {
    slug: 'librarian',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'Librarian',
    description: 'Manages library catalog, book lending/returns, and inventory without confidential finance or payroll.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'communication_announcements', 'document_management'], {
        view: true,
      });
      applyModuleGrants(m, ['library', 'inventory'], {
        view: true,
        create: true,
        edit: true,
        export: true,
        print: true,
      });
      return m;
    },
  },
  {
    slug: 'receptionist',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'Receptionist',
    description: 'Front-desk enquiries, visitor announcements, student lookup, and transport/attendance view.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['admissions_enrolment', 'communication_announcements'], {
        view: true,
        create: true,
        edit: true,
      });
      applyModuleGrants(m, ['student_management', 'parent_guardian', 'transport', 'timetable'], {
        view: true,
      });
      return m;
    },
  },
  {
    slug: 'non_teaching',
    baseType: 'staff',
    staffType: 'Non-Teaching',
    name: 'Non-Teaching Staff',
    description: 'General support staff with campus operations (transport, hostel, inventory, notices).',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, ['student_management', 'communication_announcements'], { view: true });
      applyModuleGrants(m, ['transport', 'hostel', 'inventory'], {
        view: true,
        create: true,
        edit: true,
      });
      return m;
    },
  },
  {
    slug: 'student',
    baseType: 'student',
    staffType: 'Student',
    name: 'Student',
    description: 'Accesses own profile, QR ID badge, timetable, attendance, homework submissions, report card, and invoices.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, [
        'student_management',
        'attendance',
        'subject_management',
        'results_reports',
        'fees_financial',
        'timetable',
        'library',
        'transport',
        'hostel',
        'communication_announcements',
        'document_management',
      ], { view: true, print: true });
      applyModuleGrants(m, ['homework_assignments'], {
        view: true,
        create: true,
      });
      return m;
    },
  },
  {
    slug: 'parent',
    baseType: 'parent',
    staffType: 'Parent',
    name: 'Parent / Guardian',
    description: 'Accesses registered children’s attendance, terminal reports, homework, fee invoices, and school notices.',
    buildPermissions: () => {
      const m = createEmptyPermissions();
      applyModuleGrants(m, [
        'student_management',
        'parent_guardian',
        'attendance',
        'subject_management',
        'results_reports',
        'fees_financial',
        'payments_receipts',
        'timetable',
        'homework_assignments',
        'transport',
        'communication_announcements',
        'document_management',
      ], { view: true, print: true });
      return m;
    },
  },
];

export function getDefaultEnabledModules(): Record<ModuleKey, boolean> {
  const res = {} as Record<ModuleKey, boolean>;
  for (const mod of SYSTEM_MODULES) {
    res[mod.key] = mod.defaultEnabled;
  }
  return res;
}

export interface SchoolTypeProfile {
  id: 'early_childhood' | 'preschool' | 'primary' | 'jhs' | 'basic_full' | 'boarding_campus' | 'all_levels';
  label: string;
  shortLabel: string;
  description: string;
  levels: EducationLevelKey[];
  includeBoardingHostel?: boolean;
}

export const SCHOOL_TYPE_PROFILES: SchoolTypeProfile[] = [
  {
    id: 'early_childhood',
    label: 'Creche & Daycare Center',
    shortLabel: 'Creche & Daycare',
    description: 'Opens care attendance, parent updates, fee ledger, transport & staff payroll (hides 30/70 exams & hostel).',
    levels: ['creche', 'daycare'],
  },
  {
    id: 'preschool',
    label: 'Pre-School (Nursery & KG 1–2)',
    shortLabel: 'Nursery & KG',
    description: 'Opens early literacy subjects, timetable, activity homework, library, attendance & fees.',
    levels: ['nursery', 'kindergarten'],
  },
  {
    id: 'primary',
    label: 'Primary School (Basic 1–6)',
    shortLabel: 'Primary Only',
    description: 'Opens full NaCCA Primary modules including 30/70 SBA assessments, terminal reports, library & homework.',
    levels: ['primary'],
  },
  {
    id: 'basic_full',
    label: 'Basic School (Primary & JHS 1–3)',
    shortLabel: 'Primary & JHS',
    description: 'Opens full academic suite, BECE readiness, exam seating, class broadsheets, finance & payroll.',
    levels: ['primary', 'jhs'],
  },
  {
    id: 'boarding_campus',
    label: 'Boarding Campus (KG – JHS 3)',
    shortLabel: 'Boarding School',
    description: 'Opens all 26 modules including Hostel / Dormitory Management, dining/transport & full academics.',
    levels: ['kindergarten', 'primary', 'jhs'],
    includeBoardingHostel: true,
  },
  {
    id: 'all_levels',
    label: 'Complete Academy (Creche – JHS 3)',
    shortLabel: 'All Levels',
    description: 'Opens every class level from Creche through JHS 3 with the complete campus management suite.',
    levels: ['creche', 'daycare', 'nursery', 'kindergarten', 'primary', 'jhs'],
    includeBoardingHostel: true,
  },
];

export function getRecommendedModulesForLevels(
  levels: EducationLevelKey[],
  options?: { includeHostel?: boolean; overrides?: Partial<Record<ModuleKey, boolean>> }
): Record<ModuleKey, boolean> {
  const hasPrimaryOrJhs = levels.includes('primary') || levels.includes('jhs');
  const hasNurseryOrKg = levels.includes('nursery') || levels.includes('kindergarten');
  const isEarlyChildhoodOnly =
    levels.length > 0 && levels.every((l) => l === 'creche' || l === 'daycare');

  const base = getDefaultEnabledModules();

  if (isEarlyChildhoodOnly) {
    base.examination_assessment = false;
    base.results_reports = false;
    base.homework_assignments = false;
    base.timetable = false;
    base.library = false;
    base.hostel = false;
  } else if (!hasPrimaryOrJhs && hasNurseryOrKg) {
    base.examination_assessment = false;
    base.results_reports = false;
    base.homework_assignments = true;
    base.timetable = true;
    base.library = true;
    base.hostel = false;
  } else {
    base.examination_assessment = true;
    base.results_reports = true;
    base.homework_assignments = true;
    base.timetable = true;
    base.library = true;
    base.hostel = Boolean(options?.includeHostel);
  }

  return {
    ...base,
    ...(options?.overrides || {}),
    school_settings: true,
  };
}

export function getClassesForLevels(levels: EducationLevelKey[]): string[] {
  const validLevels = new Set(levels);
  const classes: string[] = [];
  for (const lvl of GHANA_EDUCATION_LEVELS) {
    if (validLevels.has(lvl.key)) {
      classes.push(...lvl.classes);
    }
  }
  return classes;
}

export function checkModuleDependencies(
  enabledMap: Record<ModuleKey, boolean>,
  targetKey: ModuleKey,
  nextEnabled: boolean
): { ok: boolean; error?: string; blockers?: ModuleKey[] } {
  const targetMod = SYSTEM_MODULES.find((m) => m.key === targetKey);
  if (!targetMod) {
    return { ok: false, error: 'Unknown module.' };
  }
  if (targetKey === 'school_settings' && !nextEnabled) {
    return { ok: false, error: 'School Settings & Configuration cannot be disabled.' };
  }
  if (nextEnabled) {
    const missing = targetMod.dependsOn.filter((dep) => !enabledMap[dep]);
    if (missing.length > 0) {
      const labels = missing
        .map((k) => SYSTEM_MODULES.find((m) => m.key === k)?.label || k)
        .join(', ');
      return {
        ok: false,
        error: `Enable required prerequisite module(s) first: ${labels}.`,
        blockers: missing,
      };
    }
  } else {
    const dependents = SYSTEM_MODULES.filter(
      (m) => m.key !== targetKey && enabledMap[m.key] && m.dependsOn.includes(targetKey)
    ).map((m) => m.key);
    if (dependents.length > 0) {
      const labels = dependents
        .map((k) => SYSTEM_MODULES.find((m) => m.key === k)?.label || k)
        .join(', ');
      return {
        ok: false,
        error: `Cannot disable ${targetMod.label} while dependent module(s) are active: ${labels}.`,
        blockers: dependents,
      };
    }
  }
  return { ok: true };
}
