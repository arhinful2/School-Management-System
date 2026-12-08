import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';
import { GHANA_EDUCATION_LEVELS, getDefaultEnabledModules, type EducationLevelKey } from '../src/ghanaConfig.ts';
import { buildPortraitPath, inferStaffPortraitRole } from '../src/server/portraitGenerator.ts';

const dbPath = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.resolve(process.cwd(), 'school_management.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -32000');

function formatDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function computeLetterGrade(score: number, maxScore = 100): string {
  const pct = maxScore > 0 ? (score / maxScore) * 100 : 0;
  if (pct >= 80) return '1 (Highest)';
  if (pct >= 70) return '2 (Higher)';
  if (pct >= 65) return '3 (High)';
  if (pct >= 60) return '4 (High Avg)';
  if (pct >= 55) return '5 (Average)';
  if (pct >= 50) return '6 (Low Avg)';
  if (pct >= 45) return '7 (Pass)';
  if (pct >= 40) return '8 (Weak Pass)';
  return '9 (Fail)';
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const MALE_FIRST_NAMES = [
  'Kofi', 'Kwame', 'Yaw', 'Kwabena', 'Kwadwo', 'Kojo', 'Fiifi', 'Nii', 'Selorm', 'Delali',
  'Ebo', 'Paa', 'Samuel', 'Daniel', 'Joseph', 'Michael', 'David', 'Prince', 'Isaac', 'Gideon',
  'Emmanuel', 'Caleb', 'Nathan', 'Joshua', 'Richmond', 'Francis', 'Stephen', 'Richard', 'Evans', 'Clement',
  'Bernard', 'Bright', 'Ebenezer', 'Kelvin', 'Desmond', 'Benjamin', 'felix', 'Raymond', 'Eric', 'Kenneth',
].map((n) => n.charAt(0).toUpperCase() + n.slice(1));

const FEMALE_FIRST_NAMES = [
  'Abena', 'Akua', 'Yaa', 'Afia', 'Ama', 'Efua', 'Adwoa', 'Esi', 'Kafui', 'Dzifa',
  'Naa', 'Akosua', 'Grace', 'Mercy', 'Abigail', 'Faith', 'Hannah', 'Beatrice', 'Miriam', 'Nadia',
  'Priscilla', 'Rebecca', 'Esther', 'Lydia', 'Cynthia', 'Serwaa', 'Sandra', 'Comfort', 'Elizabeth', 'Patience',
  'Felicia', 'Joana', 'Dorcas', 'Mavis', 'Victoria', 'Bridget', 'Clara', 'Belinda', 'Joyce', 'Millicent',
];

const LAST_NAMES = [
  'Mensah', 'Owusu', 'Boateng', 'Osei', 'Appiah', 'Asante', 'Adjei', 'Tetteh', 'Amponsah', 'Amoako',
  'Agyeman', 'Bonsu', 'Quartey', 'Nartey', 'Annan', 'Sarpong', 'Darko', 'Frimpong', 'Boadi', 'Yeboah',
  'Kumi', 'Antwi', 'Aryee', 'Lartey', 'Addo', 'Donkor', 'Adom', 'Danso', 'Twumasi', 'Gyamfi',
  'Ofori', 'Kyei', 'Asamoah', 'Baidoo', 'Nkrumah', 'Bediako', 'Adomako', 'Tettey', 'Kwakye', 'Nimo',
  'Opoku', 'Alhassan', 'Mahama', 'Yakubu', 'Sulemana', 'Amankwah', 'Baffour', 'Danquah', 'Acquah', 'Quaye',
];

const NEIGHBORHOODS = [
  'East Legon', 'Cantonments', 'Airport Residential', 'Labone', 'Osu', 'Ridge',
  'Roman Ridge', 'Spintex', 'Tema Comm. 11', 'Dzorwulu', 'Abelemkpe', 'Dansoman',
  'Adenta', 'Madina', 'Achimota', 'Haatso', 'Teshie', 'Nungua', 'Kasoa', 'Weija',
];

const BLOOD_GROUPS = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-', 'B-'];

function main() {
  const demoSchool = db.prepare('SELECT id, name, tenant_id FROM schools WHERE is_demo = 1 LIMIT 1').get() as
    | { id: number; name: string; tenant_id?: number }
    | undefined;

  if (!demoSchool) {
    console.error('No demo school found in school_management.db. Start the server once first.');
    process.exit(1);
  }

  const schoolId = demoSchool.id;
  const tenantId = demoSchool.tenant_id || 1;
  const startTime = Date.now();
  console.log(`Importing complete 3,000-student school dataset for "${demoSchool.name}" (School ID: ${schoolId})...`);

  // 1. Enable ALL 6 educational levels & ALL modules
  const allLevels: EducationLevelKey[] = ['creche', 'daycare', 'nursery', 'kindergarten', 'primary', 'jhs'];
  const allModules = getDefaultEnabledModules();
  db.prepare(
    `UPDATE schools
     SET motto = COALESCE(NULLIF(motto, ''), 'Excellence Through Discipline & Knowledge'),
         educational_levels_json = ?,
         enabled_modules_json = ?,
         academic_year = '2025/2026',
         current_term = 'Term 2',
         reopening_date = 'Tuesday, 21st April, 2026'
     WHERE id = ?`
  ).run(JSON.stringify(allLevels), JSON.stringify(allModules), schoolId);

  // 2. Seed ALL 220 Teaching & Non-Teaching Staff / Campus Workers (with portrait URLs)
  const existingTeacherCodes = new Set(
    (db.prepare('SELECT employee_code FROM teachers WHERE school_id = ?').all(schoolId) as Array<{ employee_code: string }>).map(
      (r) => r.employee_code
    )
  );
  const existingTeacherEmails = new Set(
    (db.prepare('SELECT LOWER(email) as email FROM teachers WHERE school_id = ?').all(schoolId) as Array<{ email: string }>).map(
      (r) => r.email
    )
  );

  const insertTeacher = db.prepare(`
    INSERT INTO teachers (
      school_id, employee_code, first_name, last_name, email, phone, staff_type, department,
      designation, qualification, base_salary, photo_url, hire_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const teachingCatalog: Array<{ dept: string; roles: string[]; quals: string[]; salaryRange: [number, number] }> = [
    { dept: 'Early Childhood', roles: ['Creche Caregiver & Lead', 'Daycare Educator', 'Nursery Phonics Teacher', 'KG Early Years Teacher'], quals: ['Diploma ECE (UEW)', 'B.Ed. Early Childhood'], salaryRange: [2900, 3400] },
    { dept: 'Languages', roles: ['English Language Teacher', 'Ghanaian Language (Twi) Teacher', 'French Language Tutor', 'Literature Specialist'], quals: ['B.Ed. English', 'M.A. Applied Linguistics', 'B.A. French'], salaryRange: [3400, 4100] },
    { dept: 'Mathematics', roles: ['Primary Numeracy Teacher', 'Upper Basic Mathematics Teacher', 'JHS Core Mathematics Lead', 'Olympiad Maths Coach'], quals: ['B.Ed. Mathematics', 'B.Sc. Mathematics', 'M.Sc. Applied Math'], salaryRange: [3500, 4400] },
    { dept: 'Sciences', roles: ['Integrated Science Teacher', 'JHS Biology & Chemistry Tutor', 'Practical Physics Instructor', 'STEM Fair Coordinator'], quals: ['B.Sc. Science Education', 'M.Phil. Science Education'], salaryRange: [3600, 4350] },
    { dept: 'Computing', roles: ['ICT & Computing Instructor', 'Coding & Robotics Coach', 'Digital Literacy Teacher'], quals: ['B.Sc. Computer Science', 'B.Sc. IT Education'], salaryRange: [3700, 4300] },
    { dept: 'Humanities', roles: ['Social Studies Teacher', 'Our World Our People Teacher', 'History & Citizenship Tutor', 'RME Instructor'], quals: ['B.Ed. Social Studies', 'B.A. History & Governance'], salaryRange: [3250, 3800] },
    { dept: 'Creative Arts', roles: ['Creative Arts & Design Teacher', 'School Music & Choir Director', 'Physical Education Coach'], quals: ['B.F.A. Fine Arts', 'B.Ed. Physical Education'], salaryRange: [3100, 3700] },
    { dept: 'Vocational', roles: ['Career Technology Instructor', 'Home Economics & Textiles Tutor', 'Pre-Technical Skills Teacher'], quals: ['B.Ed. Vocational Studies', 'HND Home Economics'], salaryRange: [3200, 3750] },
  ];

  const nonTeachingCatalog: Array<{ dept: string; designation: string; qual: string; salary: number; count: number }> = [
    { dept: 'Administration', designation: 'Assistant Headteacher (Academics)', qual: 'M.Ed. Educational Leadership', salary: 4800, count: 2 },
    { dept: 'Administration', designation: 'Academic Registrar & Admissions Officer', qual: 'B.A. Public Administration', salary: 3450, count: 3 },
    { dept: 'Administration', designation: 'Front Office Receptionist & Records Clerk', qual: 'HND Secretarial Studies', salary: 2350, count: 3 },
    { dept: 'Accounts', designation: 'Senior Bursar & Payroll Officer', qual: 'ICAG / B.Sc. Accounting', salary: 4100, count: 2 },
    { dept: 'Accounts', designation: 'Fees Cashier & Accounts Assistant', qual: 'HND Accountancy', salary: 2650, count: 4 },
    { dept: 'Library & Records', designation: 'Assistant Librarian & Media Clerk', qual: 'B.A. Information Studies', salary: 2550, count: 4 },
    { dept: 'ICT & Lab Operations', designation: 'Science & Computer Lab Technician', qual: 'B.Sc. Lab Technology', salary: 2950, count: 5 },
    { dept: 'Infirmary', designation: 'Senior Registered School Nurse (SRN)', qual: 'B.Sc. Nursing (NMC)', salary: 3600, count: 2 },
    { dept: 'Infirmary', designation: 'Sick Bay Nursing Assistant', qual: 'Cert. Community Health Nursing', salary: 2450, count: 3 },
    { dept: 'Catering & Canteen', designation: 'Catering Supervisor & Head Chef', qual: 'HND Hospitality & Catering', salary: 2900, count: 2 },
    { dept: 'Catering & Canteen', designation: 'Kitchen Cook & Canteen Food Server', qual: 'NVTI Catering Cert.', salary: 1850, count: 10 },
    { dept: 'Transport', designation: 'Campus School Bus Driver', qual: 'Commercial Class D License', salary: 2250, count: 10 },
    { dept: 'Transport', designation: 'School Bus Safety Attendant', qual: 'First Aid & Child Safety Cert.', salary: 1650, count: 6 },
    { dept: 'Security & Estate', designation: 'Campus Security & Gate Guard', qual: 'Security Patrol Cert.', salary: 1950, count: 10 },
    { dept: 'Boarding', designation: 'Hostel Matron & Dormitory Warden', qual: 'Cert. Youth Welfare & Care', salary: 2400, count: 5 },
    { dept: 'Maintenance & Sanitation', designation: 'Estate Electrician & Plumber', qual: 'NVTI Technical Trade Cert.', salary: 2300, count: 4 },
    { dept: 'Maintenance & Sanitation', designation: 'Campus Cleaner & Grounds Caretaker', qual: 'Sanitation & Safety Training', salary: 1600, count: 6 },
  ];

  db.transaction(() => {
    // Update existing teachers with crisp studio portraits if blank or legacy SVG badge
    const curTeachers = db
      .prepare('SELECT id, employee_code, staff_type, department, designation, first_name FROM teachers WHERE school_id = ?')
      .all(schoolId) as Array<{ id: number; employee_code: string; staff_type: string; department: string; designation: string; first_name: string }>;
    const updTPhoto = db.prepare('UPDATE teachers SET photo_url = ? WHERE id = ?');
    for (const tc of curTeachers) {
      const gender = FEMALE_FIRST_NAMES.includes(tc.first_name) || ['Elena', 'Clara', 'Sora', 'Grace'].includes(tc.first_name) ? 'Female' : 'Male';
      const roleStyle = inferStaffPortraitRole(tc.designation, tc.department, tc.staff_type);
      updTPhoto.run(buildPortraitPath({ role: roleStyle, gender, code: tc.employee_code }), tc.id);
    }

    // Add Teaching Staff up to 145 total teachers
    for (let i = 1; i <= 140; i++) {
      const code = `FAC-${105 + i}`;
      if (existingTeacherCodes.has(code)) continue;
      const isFemale = i % 2 === 0;
      const fname = isFemale ? FEMALE_FIRST_NAMES[(i * 3) % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[(i * 5) % MALE_FIRST_NAMES.length];
      const lname = LAST_NAMES[(i * 7 + 3) % LAST_NAMES.length];
      let email = `${fname.toLowerCase()}.${lname.toLowerCase()}.${code.toLowerCase()}@northbridge.edu`;
      while (existingTeacherEmails.has(email)) {
        email = `${fname.toLowerCase()}.${lname.toLowerCase()}.${code.toLowerCase()}_${i}@northbridge.edu`;
      }
      existingTeacherEmails.add(email);
      existingTeacherCodes.add(code);

      const cat = teachingCatalog[i % teachingCatalog.length];
      const roleTitle = cat.roles[i % cat.roles.length];
      const qual = cat.quals[i % cat.quals.length];
      const baseSalary = cat.salaryRange[0] + ((i * 85) % (cat.salaryRange[1] - cat.salaryRange[0]));
      const phone = `054-${String(120 + (i % 800)).padStart(3, '0')}-${String(1000 + ((i * 37) % 8900)).padStart(4, '0')}`;
      const hireYear = 2016 + (i % 10);
      const hireMonth = String((i % 12) + 1).padStart(2, '0');
      const photoUrl = buildPortraitPath({ role: 'teacher', gender: isFemale ? 'Female' : 'Male', code });

      insertTeacher.run(
        schoolId,
        code,
        fname,
        lname,
        email,
        phone,
        'Teaching',
        cat.dept,
        roleTitle,
        qual,
        baseSalary,
        photoUrl,
        `${hireYear}-${hireMonth}-01`,
        'Active'
      );
    }

    // Add Non-Teaching Staff & Campus Workers
    let stfSeq = 202;
    for (const grp of nonTeachingCatalog) {
      for (let c = 0; c < grp.count; c++) {
        stfSeq++;
        const code = `STF-${stfSeq}`;
        if (existingTeacherCodes.has(code)) continue;
        const isFemale =
          grp.designation.includes('Nurse') ||
          grp.designation.includes('Matron') ||
          grp.designation.includes('Receptionist') ||
          (grp.designation.includes('Driver') ? false : stfSeq % 2 === 0);
        const fname = isFemale ? FEMALE_FIRST_NAMES[(stfSeq * 3) % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[(stfSeq * 5) % MALE_FIRST_NAMES.length];
        const lname = LAST_NAMES[(stfSeq * 11 + c) % LAST_NAMES.length];
        const email = `${fname.toLowerCase()}.${lname.toLowerCase()}.${code.toLowerCase()}@northbridge.edu`;
        existingTeacherEmails.add(email);
        existingTeacherCodes.add(code);

        const phone = `024-${String(300 + (stfSeq % 650)).padStart(3, '0')}-${String(1000 + ((stfSeq * 29) % 8900)).padStart(4, '0')}`;
        const hireYear = 2017 + (stfSeq % 9);
        const roleStyle = inferStaffPortraitRole(grp.designation, grp.dept, 'Non-Teaching');
        const photoUrl = buildPortraitPath({ role: roleStyle, gender: isFemale ? 'Female' : 'Male', code });

        insertTeacher.run(
          schoolId,
          code,
          fname,
          lname,
          email,
          phone,
          'Non-Teaching',
          grp.dept,
          grp.designation,
          grp.qual,
          grp.salary + (c % 3) * 120,
          photoUrl,
          `${hireYear}-09-01`,
          'Active'
        );
      }
    }
  })();

  const allTeachers = db
    .prepare("SELECT id, employee_code, first_name, last_name, email, phone, staff_type, department, designation, base_salary, photo_url FROM teachers WHERE school_id = ? AND status = 'Active' ORDER BY id ASC")
    .all(schoolId) as Array<{
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    staff_type: string;
    department: string;
    designation: string;
    base_salary: number;
    photo_url: string;
  }>;
  const teachingStaff = allTeachers.filter((t) => t.staff_type === 'Teaching');
  const busDrivers = allTeachers.filter((t) => t.designation.toLowerCase().includes('driver'));
  const nurses = allTeachers.filter((t) => t.department === 'Infirmary');
  const matrons = allTeachers.filter((t) => t.department === 'Boarding');
  const securityOfficers = allTeachers.filter((t) => t.department === 'Security & Estate');

  // 3. Provision ALL 15 Ghanaian Classes across Sections A, B, C, D with assigned class teachers
  const insertClassStmt = db.prepare(
    `INSERT OR IGNORE INTO school_classes (school_id, level_key, name, section, capacity, class_teacher_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  );
  const updateClassCap = db.prepare(
    `UPDATE school_classes SET capacity = MAX(capacity, 80), class_teacher_id = COALESCE(class_teacher_id, ?) WHERE school_id = ? AND name = ? AND section = ?`
  );
  let clsTeacherIdx = 0;
  db.transaction(() => {
    for (const lvl of GHANA_EDUCATION_LEVELS) {
      for (const clsName of lvl.classes) {
        for (const sec of ['A', 'B', 'C', 'D']) {
          const ct = teachingStaff[clsTeacherIdx % teachingStaff.length];
          clsTeacherIdx++;
          insertClassStmt.run(schoolId, lvl.key, clsName, sec, 80, ct?.id || null);
          updateClassCap.run(ct?.id || null, schoolId, clsName, sec);
        }
      }
    }
  })();

  // 4. Seed 3,000 ACTIVE Students + 80 GRADUATED Alumni Students (ALL with studio portrait images!)
  const targetActiveStudents = 3000;
  const gradeDistribution: Array<{ grade: string; target: number; birthYear: number }> = [
    { grade: 'Creche', target: 80, birthYear: 2024 },
    { grade: 'Daycare', target: 100, birthYear: 2023 },
    { grade: 'Nursery 1', target: 140, birthYear: 2022 },
    { grade: 'Nursery 2', target: 150, birthYear: 2021 },
    { grade: 'KG 1', target: 190, birthYear: 2020 },
    { grade: 'KG 2', target: 200, birthYear: 2019 },
    { grade: 'Basic 1', target: 240, birthYear: 2018 },
    { grade: 'Basic 2', target: 240, birthYear: 2017 },
    { grade: 'Basic 3', target: 240, birthYear: 2016 },
    { grade: 'Basic 4', target: 250, birthYear: 2015 },
    { grade: 'Basic 5', target: 250, birthYear: 2014 },
    { grade: 'Basic 6', target: 240, birthYear: 2013 },
    { grade: 'JHS 1', target: 240, birthYear: 2012 },
    { grade: 'JHS 2', target: 230, birthYear: 2011 },
    { grade: 'JHS 3', target: 210, birthYear: 2010 },
  ]; // Total target = 3,000 Active Students

  const existingStudentCodes = new Set(
    (db.prepare('SELECT student_code FROM students WHERE school_id = ?').all(schoolId) as Array<{ student_code: string }>).map(
      (r) => r.student_code
    )
  );
  const existingCountByGrade = new Map<string, number>();
  for (const r of db
    .prepare("SELECT grade_level, COUNT(*) as c FROM students WHERE school_id = ? AND is_archived = 0 AND status = 'Active' GROUP BY grade_level")
    .all(schoolId) as Array<{ grade_level: string; c: number }>) {
    existingCountByGrade.set(r.grade_level, r.c);
  }

  const insertStudent = db.prepare(`
    INSERT INTO students (
      school_id, student_code, admission_form_no, roll_no, first_name, last_name, email, phone, alt_phone,
      date_of_birth, gender, blood_group, grade_level, section, guardian_name, mother_name, guardian_phone,
      address, district, state_region, transport_fee, photo_url, enrollment_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    // Update existing students to use studio portrait paths
    const curStudents = db
      .prepare('SELECT id, student_code, gender FROM students WHERE school_id = ?')
      .all(schoolId) as Array<{ id: number; student_code: string; gender: string }>;
    const updStuPhoto = db.prepare('UPDATE students SET photo_url = ? WHERE id = ?');
    for (const st of curStudents) {
      updStuPhoto.run(buildPortraitPath({ role: 'student', gender: st.gender, code: st.student_code }), st.id);
    }

    let seq = 1009;
    const sections = ['A', 'B', 'C', 'D'];
    for (let gIdx = 0; gIdx < gradeDistribution.length; gIdx++) {
      const cfg = gradeDistribution[gIdx];
      const currentInGrade = existingCountByGrade.get(cfg.grade) || 0;
      const toInsert = Math.max(0, cfg.target - currentInGrade);

      for (let i = 1; i <= toInsert; i++) {
        seq++;
        let code = `ADM-26-${seq}`;
        while (existingStudentCodes.has(code)) {
          seq++;
          code = `ADM-26-${seq}`;
        }
        existingStudentCodes.add(code);

        const isFemale = (seq + i) % 2 === 0;
        const fname = isFemale
          ? FEMALE_FIRST_NAMES[(seq + gIdx * 7 + i) % FEMALE_FIRST_NAMES.length]
          : MALE_FIRST_NAMES[(seq + gIdx * 5 + i) % MALE_FIRST_NAMES.length];
        const lname = LAST_NAMES[(seq * 7 + i * 3 + gIdx) % LAST_NAMES.length];
        const guardFirst = (i % 2 === 0 ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES)[(seq + 4) % 20];
        const motherFirst = FEMALE_FIRST_NAMES[(seq + 9) % FEMALE_FIRST_NAMES.length];
        const dobMonth = String(((seq + i) % 12) + 1).padStart(2, '0');
        const dobDay = String(((seq * 3 + i) % 27) + 1).padStart(2, '0');
        const section = sections[(i - 1) % sections.length];
        const hood = NEIGHBORHOODS[(seq + i) % NEIGHBORHOODS.length];
        const phoneMid = String(210 + (seq % 750)).padStart(3, '0');
        const phoneTail = String(1000 + ((seq * 17 + i) % 8900)).padStart(4, '0');
        const transportFee = seq % 4 === 0 ? 450 : 0;
        const genderStr = isFemale ? 'Female' : 'Male';
        const photoUrl = buildPortraitPath({ role: 'student', gender: genderStr, code });

        insertStudent.run(
          schoolId,
          code,
          `FORM-26-${String(seq - 1000).padStart(4, '0')}`,
          currentInGrade + i,
          fname,
          lname,
          `${fname.toLowerCase()}.${lname.toLowerCase()}.${seq}@student.northbridge.edu`,
          `054-${phoneMid}-${phoneTail}`,
          `024-${phoneMid}-${phoneTail}`,
          `${cfg.birthYear}-${dobMonth}-${dobDay}`,
          genderStr,
          BLOOD_GROUPS[(seq + i) % BLOOD_GROUPS.length],
          cfg.grade,
          section,
          `${guardFirst} ${lname}`,
          `${motherFirst} ${lname}`,
          `024-${phoneMid}-${phoneTail}`,
          `Plot ${10 + (seq % 180)} ${hood} Drive, Accra`,
          'Accra Metro',
          'Greater Accra',
          transportFee,
          photoUrl,
          '2025-09-02',
          'Active'
        );
      }
    }

    // Seed 80 Alumni ("Passed Out") students if not yet seeded
    for (let a = 1; a <= 80; a++) {
      const code = `ALU-25-${String(a).padStart(3, '0')}`;
      if (existingStudentCodes.has(code)) continue;
      existingStudentCodes.add(code);
      const isFemale = a % 2 === 1;
      const fname = isFemale ? FEMALE_FIRST_NAMES[(a * 2) % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[(a * 3) % MALE_FIRST_NAMES.length];
      const lname = LAST_NAMES[(a * 5 + 2) % LAST_NAMES.length];
      const genderStr = isFemale ? 'Female' : 'Male';
      const photoUrl = buildPortraitPath({ role: 'student', gender: genderStr, code });
      insertStudent.run(
        schoolId,
        code,
        `FORM-22-${100 + a}`,
        a,
        fname,
        lname,
        `${fname.toLowerCase()}.${lname.toLowerCase()}.alu${a}@alumni.northbridge.edu`,
        `054-800-${String(1000 + a).padStart(4, '0')}`,
        `024-800-${String(1000 + a).padStart(4, '0')}`,
        `2009-${String((a % 12) + 1).padStart(2, '0')}-14`,
        genderStr,
        BLOOD_GROUPS[a % BLOOD_GROUPS.length],
        'JHS 3',
        sections[a % 4],
        `Mr. ${lname}`,
        `Mrs. ${lname}`,
        `024-800-${String(1000 + a).padStart(4, '0')}`,
        `${20 + a} Cantonments Link, Accra`,
        'Accra Metro',
        'Greater Accra',
        0,
        photoUrl,
        '2022-09-05',
        'Graduated'
      );
    }
  })();

  const activeStudents = db
    .prepare("SELECT id, student_code, first_name, last_name, gender, grade_level, section, guardian_name, guardian_phone, address FROM students WHERE school_id = ? AND is_archived = 0 AND status = 'Active' ORDER BY id ASC")
    .all(schoolId) as Array<{
    id: number;
    student_code: string;
    first_name: string;
    last_name: string;
    gender: string;
    grade_level: string;
    section: string;
    guardian_name: string;
    guardian_phone: string;
    address: string;
  }>;
  const graduatedStudents = db
    .prepare("SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND status = 'Graduated' ORDER BY id ASC")
    .all(schoolId) as Array<{ id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string }>;

  // 5. Update ALL user accounts with studio portrait avatars + ensure additional worker portal accounts exist
  db.transaction(() => {
    const users = db.prepare('SELECT id, role, role_slug, full_name, identifier_code FROM users WHERE school_id = ?').all(schoolId) as Array<{
      id: number;
      role: string;
      role_slug: string;
      full_name: string;
      identifier_code: string;
    }>;
    const updAvatar = db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?');
    for (const u of users) {
      const roleStyle =
        u.role === 'student'
          ? 'student'
          : u.role === 'parent'
          ? 'parent'
          : u.role_slug === 'librarian'
          ? 'librarian'
          : u.role_slug === 'bursar' || u.role_slug === 'accountant'
          ? 'bursar'
          : u.role_slug === 'teacher'
          ? 'teacher'
          : 'admin';
      const isFem = /margaret|elena|grace|cassandra|akosua|comfort|abena/i.test(u.full_name);
      updAvatar.run(buildPortraitPath({ role: roleStyle, gender: isFem ? 'Female' : 'Male', code: u.identifier_code || `USR-${u.id}` }), u.id);
    }
  })();

  // 6. Guardians & Sibling Household Linkage
  const guardianCount = (db.prepare('SELECT COUNT(*) as c FROM guardians WHERE school_id = ? AND deleted = 0').get(schoolId) as { c: number }).c;
  if (guardianCount < 500) {
    const insGuardian = db.prepare(
      `INSERT INTO guardians (uuid, tenant_id, school_id, full_name, relationship, phone, email, address, occupation)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insStuGuard = db.prepare(
      `INSERT OR IGNORE INTO student_guardians (uuid, school_id, student_id, guardian_id, is_primary, relationship)
       VALUES (?, ?, ?, ?, 1, ?)`
    );
    const occupations = ['Civil Engineer', 'Medical Doctor', 'Chartered Accountant', 'Entrepreneur', 'Senior Pharmacist', 'Legal Practitioner', 'Architect', 'Educator', 'Bank Manager', 'ICT Consultant'];

    db.transaction(() => {
      let lastGuardianId = 0;
      for (let i = 0; i < Math.min(1800, activeStudents.length); i++) {
        const stu = activeStudents[i];
        // Pair every ~4th student as sibling to previous guardian household
        const reuseSibling = i > 10 && i % 4 === 0 && lastGuardianId > 0;
        let gId = lastGuardianId;
        if (!reuseSibling) {
          const info = insGuardian.run(
            crypto.randomUUID(),
            tenantId,
            schoolId,
            stu.guardian_name || `Guardian of ${stu.last_name}`,
            i % 2 === 0 ? 'Father' : 'Mother',
            stu.guardian_phone || '024-555-0000',
            `${stu.guardian_name.toLowerCase().replace(/[^a-z0-9]/g, '.')}@guardian.gh`,
            stu.address || 'Cantonments, Accra',
            occupations[i % occupations.length]
          );
          gId = Number(info.lastInsertRowid);
          lastGuardianId = gId;
        }
        insStuGuard.run(crypto.randomUUID(), schoolId, stu.id, gId, i % 2 === 0 ? 'Father' : 'Mother');
      }
    })();
  }

  // 7. School Departments (Academic & Operational Workers)
  const deptExisting = new Set(
    (db.prepare('SELECT dept_code FROM school_departments WHERE school_id = ?').all(schoolId) as Array<{ dept_code: string }>).map(
      (r) => r.dept_code
    )
  );
  const deptDefs: Array<[string, string, string, string, number, string]> = [
    ['DEPT-EC', 'Early Childhood', 'Early Years', 'Early Childhood Block', 12000, 'Creche, Daycare, Nursery & Kindergarten foundational learning & care.'],
    ['DEPT-ART', 'Creative Arts', 'Arts & Culture', 'Creative Studio B', 7500, 'Visual arts, Ghanaian music, cultural dance, and physical education.'],
    ['DEPT-VOC', 'Vocational', 'Career & Tech', 'Workshop Annex', 9800, 'Career technology, culinary skills, textiles, and basic engineering.'],
    ['DEPT-INF', 'Infirmary', 'Student Welfare', 'Campus Clinic Bay', 14000, 'Campus nursing care, allergy tracking, first aid, and health screening.'],
    ['DEPT-CAT', 'Catering & Canteen', 'Student Services', 'Main Dining Hall', 28000, 'Nutritious hot school lunches, tap-and-go meal plans, and hygiene.'],
    ['DEPT-TRN', 'Transport', 'Campus Logistics', 'Fleet Transport Yard', 24000, 'Daily Accra school bus shuttles, GPS routing, and fleet safety.'],
  ];
  const insDept = db.prepare(
    `INSERT INTO school_departments (school_id, dept_code, name, faculty_group, head_teacher_id, head_name, office_room, annual_budget, description, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
  );
  for (const [code, name, group, room, budget, desc] of deptDefs) {
    if (deptExisting.has(code)) continue;
    const head = allTeachers.find((t) => t.department === name) || allTeachers[0];
    insDept.run(schoolId, code, name, group, head?.id || null, head ? `${head.first_name} ${head.last_name}` : 'Department Head', room, budget, desc);
  }

  // 8. Courses & Class-Subject Mappings across ALL 15 Grade Levels (Creche -> JHS 3)
  const existingCourseCodes = new Set(
    (db.prepare('SELECT course_code FROM courses WHERE school_id = ?').all(schoolId) as Array<{ course_code: string }>).map(
      (r) => r.course_code
    )
  );
  const insertCourse = db.prepare(
    `INSERT INTO courses (school_id, course_code, title, department, grade_level, teacher_id, room, schedule, capacity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insClassMap = db.prepare(
    `INSERT OR IGNORE INTO class_subject_mappings (school_id, class_name, course_id, teacher_id, is_mandatory)
     VALUES (?, ?, ?, ?, 1)`
  );

  db.transaction(() => {
    let teacherCursor = 0;
    for (const lvl of GHANA_EDUCATION_LEVELS) {
      for (const clsName of lvl.classes) {
        const clsTag = clsName.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        for (const subj of lvl.starterSubjects) {
          const courseCode = `${subj.codePrefix}-${clsTag}`;
          if (existingCourseCodes.has(courseCode)) continue;
          existingCourseCodes.add(courseCode);

          const matchingTeachers = teachingStaff.filter((t) => t.department === subj.department);
          const assignedTeacher =
            matchingTeachers.length > 0
              ? matchingTeachers[teacherCursor % matchingTeachers.length]
              : teachingStaff[teacherCursor % teachingStaff.length];
          teacherCursor++;

          const room =
            subj.department === 'Computing'
              ? 'ICT Lab'
              : subj.department === 'Sciences'
              ? 'Science Lab'
              : `${clsName} Hall`;

          insertCourse.run(
            schoolId,
            courseCode,
            subj.title,
            subj.department,
            clsName,
            assignedTeacher?.id || null,
            room,
            'Mon - Fri · Morning & Midday Slots',
            260
          );
        }
      }
    }
  })();

  const allCourses = db
    .prepare('SELECT id, course_code, title, department, grade_level, teacher_id, room FROM courses WHERE school_id = ? ORDER BY id ASC')
    .all(schoolId) as Array<{ id: number; course_code: string; title: string; department: string; grade_level: string; teacher_id: number | null; room: string }>;

  const coursesByGrade = new Map<string, typeof allCourses>();
  for (const c of allCourses) {
    const arr = coursesByGrade.get(c.grade_level) || [];
    arr.push(c);
    coursesByGrade.set(c.grade_level, arr);
    insClassMap.run(schoolId, c.grade_level, c.id, c.teacher_id);
  }

  // 9. Mon–Fri Timetables across ALL 15 Grade Levels
  const ttExisting = new Set(
    (
      db.prepare('SELECT day_of_week, period_label, class_name FROM timetables WHERE school_id = ?').all(schoolId) as Array<{
        day_of_week: string;
        period_label: string;
        class_name: string;
      }>
    ).map((r) => `${r.class_name}|${r.day_of_week}|${r.period_label}`)
  );
  const insertTT = db.prepare(`
    INSERT INTO timetables (school_id, day_of_week, period_label, start_time, end_time, class_name, course_id, teacher_id, room)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const slots = [
    { label: 'Period 1', start: '08:00', end: '09:00' },
    { label: 'Period 2', start: '09:05', end: '10:05' },
    { label: 'Period 3', start: '10:30', end: '11:30' },
    { label: 'Period 4', start: '11:35', end: '12:35' },
    { label: 'Period 5', start: '13:20', end: '14:20' },
  ];
  db.transaction(() => {
    for (const [gradeName, gradeCourses] of coursesByGrade.entries()) {
      if (gradeCourses.length === 0) continue;
      for (let dIdx = 0; dIdx < days.length; dIdx++) {
        for (let sIdx = 0; sIdx < slots.length; sIdx++) {
          const key = `${gradeName}|${days[dIdx]}|${slots[sIdx].label}`;
          if (ttExisting.has(key)) continue;
          const course = gradeCourses[(dIdx * 2 + sIdx) % gradeCourses.length];
          insertTT.run(
            schoolId,
            days[dIdx],
            slots[sIdx].label,
            slots[sIdx].start,
            slots[sIdx].end,
            gradeName,
            course.id,
            course.teacher_id || teachingStaff[0]?.id || null,
            course.room || `${gradeName} Room`
          );
        }
      }
    }
  })();

  // 10. Enrollments & Multi-Term Grades across ALL 3,000 Active Students + 80 Alumni
  const existingEnrollKeys = new Set(
    (
      db.prepare('SELECT student_id, course_id FROM enrollments WHERE school_id = ?').all(schoolId) as Array<{
        student_id: number;
        course_id: number;
      }>
    ).map((r) => `${r.student_id}|${r.course_id}`)
  );
  const existingGradeKeys = new Set(
    (
      db.prepare('SELECT student_id, course_id, term FROM grades WHERE school_id = ? AND is_archived = 0').all(schoolId) as Array<{
        student_id: number;
        course_id: number;
        term: string;
      }>
    ).map((r) => `${r.student_id}|${r.course_id}|${r.term}`)
  );
  const existingMetaStudentIds = new Set(
    (
      db.prepare("SELECT student_id FROM student_report_meta WHERE school_id = ? AND term = 'Term 2'").all(schoolId) as Array<{
        student_id: number;
      }>
    ).map((r) => r.student_id)
  );

  const insertEnroll = db.prepare('INSERT OR IGNORE INTO enrollments (school_id, student_id, course_id, enrolled_at) VALUES (?, ?, ?, ?)');
  const insertGrade = db.prepare(`
    INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)
  `);
  const insertReportMeta = db.prepare(`
    INSERT OR IGNORE INTO student_report_meta (school_id, student_id, term, conduct, attitude, interest, teacher_remarks, promoted_to)
    VALUES (?, ?, 'Term 2', ?, ?, ?, ?, ?)
  `);

  const conducts = ['Respectful', 'Disciplined', 'Exemplary', 'Courteous', 'Focused'];
  const attitudes = ['Hardworking', 'Curious', 'Cooperative', 'Diligent', 'Enthusiastic'];
  const interests = ['Reading & Debate', 'Mathematics & Puzzles', 'Science & Coding', 'Athletics & Music', 'Creative Arts'];
  const remarksPool = [
    'Consistent academic performance and positive classroom engagement.',
    'Shows strong mastery of core concepts and participates actively.',
    'Dependable learner with steady progress across term assessments.',
    'Excellent analytical work in both class assignments and exams.',
  ];

  db.transaction(() => {
    const basic4Fallback = coursesByGrade.get('Basic 4') || allCourses.slice(0, 4);
    for (let sIdx = 0; sIdx < activeStudents.length; sIdx++) {
      const stu = activeStudents[sIdx];
      const stuCourses = coursesByGrade.get(stu.grade_level) || basic4Fallback;

      // Enroll student in ALL subjects for their grade level
      for (let cIdx = 0; cIdx < stuCourses.length; cIdx++) {
        const course = stuCourses[cIdx];
        const eKey = `${stu.id}|${course.id}`;
        if (!existingEnrollKeys.has(eKey)) {
          existingEnrollKeys.add(eKey);
          insertEnroll.run(schoolId, stu.id, course.id, '2025-09-08');
        }

        // Seed Term 1 and Term 2 30/70 marks across top 4 core subjects per student (12,000+ grade rows, crisp & fast!)
        if (cIdx < 4) {
          for (const termName of ['Term 1', 'Term 2']) {
            const gKey = `${stu.id}|${course.id}|${termName}`;
            if (!existingGradeKeys.has(gKey)) {
              existingGradeKeys.add(gKey);
              const r1 = deterministicRand(stu.id * 17 + course.id * 31 + (termName === 'Term 1' ? 3 : 7));
              const r2 = deterministicRand(stu.id * 29 + course.id * 13 + (termName === 'Term 1' ? 5 : 11));
              const cls = Math.round((18 + r1 * 11.5) * 10) / 10;
              const exm = Math.round((39 + r2 * 29.5) * 10) / 10;
              const total = Math.min(100, Math.round((cls + exm) * 10) / 10);
              insertGrade.run(
                schoolId,
                stu.id,
                course.id,
                'Terminal Examination',
                termName,
                cls,
                exm,
                total,
                computeLetterGrade(total, 100),
                termName === 'Term 1' ? '2025-12-12' : formatDateOffset(-2)
              );
            }
          }
        }
      }

      if (!existingMetaStudentIds.has(stu.id)) {
        existingMetaStudentIds.add(stu.id);
        insertReportMeta.run(
          schoolId,
          stu.id,
          conducts[sIdx % conducts.length],
          attitudes[(sIdx * 3) % attitudes.length],
          interests[(sIdx * 5) % interests.length],
          remarksPool[sIdx % remarksPool.length],
          ''
        );
      }
    }

    // Alumni multi-term grades across JHS 3 subjects
    const jhs3Courses = (coursesByGrade.get('JHS 3') || allCourses).slice(0, 6);
    for (const alu of graduatedStudents) {
      for (const course of jhs3Courses) {
        for (const termName of ['Term 1', 'Term 2', 'Term 3']) {
          const gKey = `${alu.id}|${course.id}|${termName}`;
          if (!existingGradeKeys.has(gKey)) {
            existingGradeKeys.add(gKey);
            const r1 = deterministicRand(alu.id * 19 + course.id * 7 + termName.length);
            const r2 = deterministicRand(alu.id * 23 + course.id * 11 + termName.charCodeAt(5));
            const cls = Math.round((21 + r1 * 8.5) * 10) / 10;
            const exm = Math.round((46 + r2 * 22.5) * 10) / 10;
            const total = Math.min(100, Math.round((cls + exm) * 10) / 10);
            insertGrade.run(
              schoolId,
              alu.id,
              course.id,
              'BECE Mock & Terminal Assessment',
              termName,
              cls,
              exm,
              total,
              computeLetterGrade(total, 100),
              '2025-07-18'
            );
          }
        }
      }
    }
  })();

  // 11. Daily Student Attendance (Today + 4 recent school days across ALL 3,000 students = 15,000 records)
  //     AND Staff Attendance across ALL 220 teaching & non-teaching staff for 7 school days!
  const recentSchoolDates: string[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    if (offset !== 0 && (d.getDay() === 0 || d.getDay() === 6)) continue;
    recentSchoolDates.push(d.toISOString().slice(0, 10));
  }
  const attDates = recentSchoolDates.slice(-5);
  const existingAttDatesSet = new Set(
    (db.prepare('SELECT DISTINCT date FROM attendance WHERE school_id = ?').all(schoolId) as Array<{ date: string }>).map((r) => r.date)
  );
  const existingAttKeySet = new Set(
    (
      db.prepare('SELECT student_id, course_id, date FROM attendance WHERE school_id = ?').all(schoolId) as Array<{
        student_id: number;
        course_id: number;
        date: string;
      }>
    ).map((r) => `${r.student_id}|${r.course_id}|${r.date}`)
  );

  const insertAtt = db.prepare('INSERT OR IGNORE INTO attendance (school_id, student_id, course_id, date, status, remarks) VALUES (?, ?, ?, ?, ?, ?)');
  const fallbackCourseId = allCourses[0]?.id || 1;

  db.transaction(() => {
    for (const dateStr of attDates) {
      const skipPrecheck = !existingAttDatesSet.has(dateStr);
      for (let i = 0; i < activeStudents.length; i++) {
        const stu = activeStudents[i];
        const stuCourses = coursesByGrade.get(stu.grade_level);
        const courseId = stuCourses?.[0]?.id || fallbackCourseId;
        if (!skipPrecheck && existingAttKeySet.has(`${stu.id}|${courseId}|${dateStr}`)) continue;

        const r = deterministicRand(stu.id * 13 + dateStr.charCodeAt(9) * 7);
        let status = 'Present';
        let remarks = '';
        if (r > 0.955) {
          status = 'Absent';
          remarks = 'Guardian excused / unwell';
        } else if (r > 0.915) {
          status = 'Late';
          remarks = 'Arrived shortly after morning assembly';
        }
        insertAtt.run(schoolId, stu.id, courseId, dateStr, status, remarks);
      }
    }

    const existingStaffAttKeys = new Set(
      (
        db.prepare('SELECT teacher_id, date FROM staff_attendance WHERE school_id = ?').all(schoolId) as Array<{
          teacher_id: number;
          date: string;
        }>
      ).map((r) => `${r.teacher_id}|${r.date}`)
    );
    const insertStaffAtt = db.prepare(`
      INSERT OR IGNORE INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, check_out_time, sign_method, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let dIdx = 0; dIdx < recentSchoolDates.length; dIdx++) {
      const dateStr = recentSchoolDates[dIdx];
      const isToday = dIdx === recentSchoolDates.length - 1;
      for (const staff of allTeachers) {
        if (existingStaffAttKeys.has(`${staff.id}|${dateStr}`)) continue;
        const r = deterministicRand(staff.id * 11 + dIdx * 5);
        const status = r > 0.96 ? 'On Leave' : r > 0.91 ? 'Late' : 'Present';
        const checkIn = status === 'On Leave' ? '' : status === 'Late' ? '08:10' : '07:22';
        insertStaffAtt.run(
          schoolId,
          staff.id,
          dateStr,
          status,
          checkIn,
          isToday || status === 'On Leave' ? '' : '15:35',
          'Biometric / QR',
          status === 'On Leave' ? 'Approved staff leave' : status === 'Late' ? 'Morning commute delay' : 'Punctual arrival'
        );
      }
    }
  })();

  // 12. Fee Structures, 3,000 Student Fee Invoices, Installment Plans, 120 Scholarships, Payroll (ALL 220 Workers), & Expenses
  const feeStructuresByGrade: Array<[string, string, number]> = [
    ['Creche', 'Infant Care, Nursery Meals & Day Supervision', 880],
    ['Daycare', 'Toddler Care, Nutrition & Developmental Play', 900],
    ['Nursery 1', 'Nursery 1 Tuition & Phonics Activity Kit', 920],
    ['Nursery 2', 'Nursery 2 Tuition & Pre-Numeracy Materials', 940],
    ['KG 1', 'Kindergarten Early Years Tuition & Care', 960],
    ['KG 2', 'Kindergarten Activity & Primary Readiness Fee', 980],
    ['Basic 1', 'Lower Primary Tuition & Literacy Kit', 1150],
    ['Basic 2', 'Lower Primary Tuition & Learning Materials', 1150],
    ['Basic 3', 'Lower Primary Tuition & Science Practicals', 1200],
    ['Basic 4', 'Upper Primary Tuition & Learning Materials', 1250],
    ['Basic 5', 'Upper Primary Tuition & STEM Workbook Levy', 1300],
    ['Basic 6', 'Primary 6 Exam Prep & Tuition Package', 1400],
    ['JHS 1', 'JHS Tuition & Science Lab Practicals Levy', 1550],
    ['JHS 2', 'JHS Tuition & Computing Workshop Levy', 1620],
    ['JHS 3', 'BECE Candidate Mock, Tuition & Registration', 1800],
  ];
  const existingFeeStructs = new Set(
    (
      db.prepare('SELECT grade_level, fee_name FROM fee_structures WHERE school_id = ?').all(schoolId) as Array<{
        grade_level: string;
        fee_name: string;
      }>
    ).map((r) => `${r.grade_level}|${r.fee_name}`)
  );
  const insFeeStruct = db.prepare('INSERT INTO fee_structures (school_id, grade_level, fee_name, amount, frequency) VALUES (?, ?, ?, ?, ?)');
  for (const [grade, name, amt] of feeStructuresByGrade) {
    if (!existingFeeStructs.has(`${grade}|${name}`)) {
      insFeeStruct.run(schoolId, grade, name, amt, 'Per Term');
    }
  }

  const existingInvNumbers = new Set(
    (db.prepare('SELECT invoice_number FROM fee_invoices WHERE school_id = ?').all(schoolId) as Array<{ invoice_number: string }>).map(
      (r) => r.invoice_number
    )
  );
  const existingInvStudents = new Set(
    (db.prepare('SELECT DISTINCT student_id FROM fee_invoices WHERE school_id = ? AND is_archived = 0').all(schoolId) as Array<{ student_id: number }>).map(
      (r) => r.student_id
    )
  );

  const insertInv = db.prepare(`
    INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status, paid_at, payment_method, paid_amount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertInstallment = db.prepare(`
    INSERT INTO fee_installments (school_id, invoice_id, installment_number, total_installments, due_date, amount, amount_paid, status, paid_at)
    VALUES (?, ?, ?, 2, ?, ?, ?, ?, ?)
  `);

  const payMethods = ['Paystack Mobile Money', 'MTN MoMo', 'Bank Transfer (GCB)', 'Cash at Bursary'];

  db.transaction(() => {
    let invCounter = 2000;
    for (let i = 0; i < activeStudents.length; i++) {
      const stu = activeStudents[i];
      if (existingInvStudents.has(stu.id)) continue;
      invCounter++;
      let invNum = `INV-26-${String(invCounter).padStart(4, '0')}`;
      while (existingInvNumbers.has(invNum)) {
        invCounter++;
        invNum = `INV-26-${String(invCounter).padStart(4, '0')}`;
      }
      existingInvNumbers.add(invNum);

      const baseAmt =
        stu.grade_level.startsWith('Creche') || stu.grade_level.startsWith('Daycare') || stu.grade_level.startsWith('Nursery')
          ? 920
          : stu.grade_level.startsWith('KG')
          ? 980
          : stu.grade_level.startsWith('JHS')
          ? 1650
          : 1280;

      const r = deterministicRand(stu.id * 37);
      let status: 'Paid' | 'Pending' | 'Overdue' = 'Paid';
      let paidAt: string | null = formatDateOffset(-(i % 28) - 2);
      let dueDate = formatDateOffset(-10);
      let paidAmt = baseAmt;
      let method = payMethods[i % payMethods.length];

      if (r > 0.85) {
        status = 'Overdue';
        paidAt = null;
        dueDate = formatDateOffset(-((i % 15) + 2));
        paidAmt = 0;
        method = '';
      } else if (r > 0.70) {
        status = 'Pending';
        paidAt = null;
        dueDate = formatDateOffset((i % 21) + 4);
        paidAmt = Math.round(baseAmt * 0.5);
        method = payMethods[i % payMethods.length];
      }

      const info = insertInv.run(
        schoolId,
        invNum,
        stu.id,
        `Term 2 ${stu.grade_level} Consolidated Tuition & Academic Levy`,
        baseAmt,
        dueDate,
        status,
        paidAt,
        method,
        paidAmt
      );
      if (status === 'Pending' && i % 5 === 0) {
        const invId = Number(info.lastInsertRowid);
        const half = Math.round(baseAmt / 2);
        insertInstallment.run(schoolId, invId, 1, formatDateOffset(-12), half, half, 'Paid', formatDateOffset(-12));
        insertInstallment.run(schoolId, invId, 2, dueDate, baseAmt - half, 0, 'Pending', null);
      }
    }

    // Seed 120 Merit & Need-Based Scholarships
    const curScholCount = (db.prepare('SELECT COUNT(*) as c FROM scholarships WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (curScholCount < 120) {
      const insSchol = db.prepare(`
        INSERT INTO scholarships (school_id, student_id, scholarship_name, donor_or_type, discount_type, discount_value, academic_year, term, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, '2025/2026', 'Term 2', 'Active', ?)
      `);
      const scholPrograms = [
        ['Kwame Nkrumah STEM Excellence Award', 'Merit', 'Percentage', 50],
        ['Alumni Endowment Need-Based Bursary', 'Need-Based', 'Fixed Amount', 400],
        ['Sirbus Sports & Athletics Fellowship', 'Athletics', 'Percentage', 35],
        ['Staff Family Welfare Tuition Rebate', 'Staff Welfare', 'Percentage', 60],
      ] as const;
      for (let i = curScholCount; i < 120; i++) {
        const stu = activeStudents[(i * 23) % activeStudents.length];
        const prog = scholPrograms[i % scholPrograms.length];
        insSchol.run(schoolId, stu.id, prog[0], prog[1], prog[2], prog[3], 'Approved by Academic & Bursary Scholarship Committee.');
      }
    }

    // Seed Payroll Records for ALL 220 Staff & Workers (current month + previous month)
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = prevDate.toISOString().slice(0, 7);

    const existingPayrollKeys = new Set(
      (db.prepare('SELECT teacher_id, pay_month FROM payroll_records WHERE school_id = ? AND is_archived = 0').all(schoolId) as Array<{ teacher_id: number; pay_month: string }>).map(
        (r) => `${r.teacher_id}|${r.pay_month}`
      )
    );
    const insertPay = db.prepare(`
      INSERT INTO payroll_records (school_id, teacher_id, pay_month, basic_salary, allowances, deductions, net_pay, status, paid_at, attendance_days_worked, overtime_hours, overtime_pay)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const monthStr of [prevMonth, curMonth]) {
      const isPrev = monthStr === prevMonth;
      for (let i = 0; i < allTeachers.length; i++) {
        const t = allTeachers[i];
        if (existingPayrollKeys.has(`${t.id}|${monthStr}`)) continue;
        existingPayrollKeys.add(`${t.id}|${monthStr}`);
        const allow = t.staff_type === 'Teaching' ? 320 : 220;
        const ded = Math.round(t.base_salary * 0.055); // SSNIT Tier 1/2 style deduction
        const otHours = i % 4 === 0 ? 5 : 0;
        const otPay = otHours * 25;
        const net = t.base_salary + allow + otPay - ded;
        const status = isPrev || i < Math.floor(allTeachers.length * 0.8) ? 'Paid' : 'Pending';
        insertPay.run(
          schoolId,
          t.id,
          monthStr,
          t.base_salary,
          allow,
          ded,
          net,
          status,
          status === 'Paid' ? (isPrev ? `${prevMonth}-26` : formatDateOffset(-1)) : null,
          21,
          otHours,
          otPay
        );
      }
    }

    // Seed 35 Campus Operational Expenses
    const existingVouchers = new Set(
      (db.prepare('SELECT voucher_no FROM expenses WHERE school_id = ?').all(schoolId) as Array<{ voucher_no: string }>).map((r) => r.voucher_no)
    );
    const insExp = db.prepare('INSERT INTO expenses (school_id, voucher_no, category, description, amount, expense_date, paid_to) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const expenseCatalog: Array<[string, string, number, number, string]> = [
      ['Utilities', 'Campus Electricity & ECG Prepaid Top-up', 6450, -18, 'Electricity Company of Ghana'],
      ['Utilities', 'Ghana Water Bulk Campus Supply & Tanker Refill', 2100, -16, 'Ghana Water Company Ltd'],
      ['Catering & Kitchen', '50kg Local Jasmine Rice, Cooking Oil & Chicken Supply', 14200, -14, 'Makola Wholesale Foods'],
      ['Transport', '10-Bus Fleet Diesel Refill & Routine Brake Inspection', 9800, -12, 'Goil Commercial Fleet'],
      ['Supplies', 'Bulk Examination Answer Booklets & Printer Toner', 4200, -10, 'Academic Press Ghana'],
      ['Maintenance', 'JHS Block Roofing, Lighting & Plumbing Repairs', 3650, -8, 'Accra Artisans Guild'],
      ['ICT & Internet', 'Dedicated Fiber Broadband & CBT Lab Maintenance', 2900, -5, 'Telecel Business Ghana'],
      ['Sanitation & Infirmary', 'Infirmary First-Aid Antibiotics, Bandages & Sanitizer', 1950, -3, 'Ernest Chemists Ltd'],
      ['Library', 'NaCCA Primary & JHS Core Curriculum Reference Books', 5400, -2, 'Sedco Publishing Accra'],
    ];
    for (let i = 1; i <= 35; i++) {
      const vNo = `EXP-2026-${String(i).padStart(2, '0')}`;
      if (existingVouchers.has(vNo)) continue;
      const item = expenseCatalog[i % expenseCatalog.length];
      insExp.run(schoolId, vNo, item[0], `${item[1]} (Batch #${i})`, item[2] + (i % 5) * 240, formatDateOffset(-((i % 25) + 1)), item[4]);
    }
  })();

  // 13. Admission Enquiries (45), Matriculation Oaths (35), Question Banks (8), Homework & Quizzes (18) + Submissions (400)
  db.transaction(() => {
    const enqCount = (db.prepare('SELECT COUNT(*) as c FROM admission_enquiries WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (enqCount < 45) {
      const insEnq = db.prepare(`
        INSERT INTO admission_enquiries (school_id, enquiry_no, student_name, guardian_name, phone, email, target_grade, notes, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const statuses = ['New', 'Follow-Up', 'Admitted', 'Closed'];
      const grades = ['Creche', 'Daycare', 'Nursery 1', 'KG 1', 'KG 2', 'Basic 1', 'Basic 3', 'Basic 4', 'Basic 6', 'JHS 1', 'JHS 2'];
      for (let i = enqCount + 1; i <= 45; i++) {
        const fname = i % 2 === 0 ? FEMALE_FIRST_NAMES[i % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[i % MALE_FIRST_NAMES.length];
        const lname = LAST_NAMES[(i * 3) % LAST_NAMES.length];
        insEnq.run(
          schoolId,
          `ENQ-2026-${String(i).padStart(2, '0')}`,
          `${fname} ${lname}`,
          `Mrs. ${lname}`,
          `024-710-${String(1000 + i * 19).slice(0, 4)}`,
          `parent.${lname.toLowerCase()}${i}@gmail.com`,
          grades[i % grades.length],
          'Campus tour scheduled; reviewing previous school terminal report.',
          statuses[i % statuses.length]
        );
      }
    }

    // Question Banks & Homework / Quizzes
    const qbCount = (db.prepare('SELECT COUNT(*) as c FROM question_banks WHERE school_id = ?').get(schoolId) as { c: number }).c;
    const sampleQuestions = JSON.stringify([
      { id: 'q1', type: 'mcq', prompt: 'Solve for x: 3x + 7 = 22', options: ['3', '5', '7', '15'], correctAnswer: '5', points: 5 },
      { id: 'q2', type: 'mcq', prompt: 'Which organelle is responsible for photosynthesis in plant cells?', options: ['Mitochondria', 'Chloroplast', 'Ribosome', 'Nucleus'], correctAnswer: 'Chloroplast', points: 5 },
      { id: 'q3', type: 'short_answer', prompt: 'Explain two civic responsibilities of a Ghanaian citizen.', correctAnswer: 'Paying taxes and obeying laws', points: 10 },
    ]);
    if (qbCount < 8) {
      const insQb = db.prepare('INSERT INTO question_banks (school_id, title, topic, class_name, course_id, teacher_id, questions_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
      for (let i = qbCount; i < 8; i++) {
        const c = allCourses[(i * 3) % allCourses.length];
        insQb.run(schoolId, `${c.title} Term 2 Mastery Bank`, 'Core NaCCA Objectives', c.grade_level, c.id, c.teacher_id, sampleQuestions);
      }
    }

    const hwCount = (db.prepare('SELECT COUNT(*) as c FROM homework WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (hwCount < 18) {
      const insHw = db.prepare(`
        INSERT INTO homework (school_id, title, description, class_name, course_id, teacher_id, due_date, max_points, status, assessment_type, questions_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, 20, ?, ?, ?)
      `);
      for (let i = hwCount; i < 18; i++) {
        const c = allCourses[(i * 4) % allCourses.length];
        const isQuiz = i % 2 === 0;
        insHw.run(
          schoolId,
          `${c.grade_level} ${c.title} ${isQuiz ? 'CBT Quiz' : 'Workbook Assignment'} #${i + 1}`,
          `Complete all structured ${c.title} questions aligned to the NaCCA curriculum.`,
          c.grade_level,
          c.id,
          c.teacher_id || teachingStaff[0]?.id || null,
          formatDateOffset((i % 10) + 2),
          i < 14 ? 'Active' : 'Closed',
          isQuiz ? 'Quiz' : 'Assignment',
          isQuiz ? sampleQuestions : '[]'
        );
      }
    }
    const allHomeworks = db.prepare('SELECT id, class_name FROM homework WHERE school_id = ?').all(schoolId) as Array<{ id: number; class_name: string }>;
    const insHwSub = db.prepare(`
      INSERT OR IGNORE INTO homework_submissions (school_id, homework_id, student_id, submission_text, score, feedback, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const hw of allHomeworks) {
      const matchingStudents = activeStudents.filter((s) => s.grade_level === hw.class_name).slice(0, 25);
      matchingStudents.forEach((stu, idx) => {
        const graded = idx < 18;
        insHwSub.run(
          schoolId,
          hw.id,
          stu.id,
          `Submitted full workings and typed responses for ${hw.class_name} assessment.`,
          graded ? 14 + (idx % 7) : null,
          graded ? 'Neat step-by-step workings.' : '',
          graded ? 'Graded' : 'Submitted'
        );
      });
    }
  })();

  // 14. Exam Schedules (36) & Exam Seating Plans (6)
  db.transaction(() => {
    const exCnt = (db.prepare('SELECT COUNT(*) as c FROM exam_schedules WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (exCnt < 36) {
      const insExam = db.prepare(`
        INSERT INTO exam_schedules (school_id, exam_name, term, class_name, course_id, exam_date, start_time, end_time, room, invigilator)
        VALUES (?, 'End of Term 2 Examination', 'Term 2', ?, ?, ?, ?, ?, ?, ?)
      `);
      for (let i = exCnt; i < 36; i++) {
        const c = allCourses[(i * 2) % allCourses.length];
        const inv = teachingStaff[i % teachingStaff.length];
        insExam.run(
          schoolId,
          c.grade_level,
          c.id,
          formatDateOffset(5 + (i % 8)),
          i % 2 === 0 ? '08:30' : '11:30',
          i % 2 === 0 ? '10:30' : '13:30',
          i % 3 === 0 ? 'Assembly Hall A' : i % 3 === 1 ? 'Exam Pavilion B' : `${c.grade_level} Block`,
          inv ? `${inv.first_name} ${inv.last_name}` : 'Senior Invigilator'
        );
      }
    }

    const seatCnt = (db.prepare('SELECT COUNT(*) as c FROM exam_seating_plans WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (seatCnt < 6) {
      const insSeat = db.prepare(`
        INSERT INTO exam_seating_plans (school_id, title, room_name, exam_date, session_time, rows_count, cols_count, seating_strategy, assignments_json, invigilator, notes)
        VALUES (?, ?, ?, ?, ?, 6, 8, 'interleaved_grades', ?, ?, 'Zero adjacent peers from same section.')
      `);
      const halls = ['Main Assembly Hall A', 'Science Examination Hall', 'JHS Wing Exam Hall 1', 'Primary Multi-Purpose Pavilion', 'Upper Block Exam Room 2', 'ICT CBT Examination Suite'];
      for (let h = seatCnt; h < halls.length; h++) {
        const sampleAssign = activeStudents.slice(h * 48, h * 48 + 48).map((st, idx) => ({
          seat: `R${Math.floor(idx / 8) + 1}-C${(idx % 8) + 1}`,
          student_id: st.id,
          student_code: st.student_code,
          student_name: `${st.first_name} ${st.last_name}`,
          grade_level: st.grade_level,
        }));
        const inv = teachingStaff[(h * 5) % teachingStaff.length];
        insSeat.run(
          schoolId,
          `Term 2 Exam Seating · ${halls[h]}`,
          halls[h],
          formatDateOffset(5 + h),
          '08:30 - 10:30',
          JSON.stringify(sampleAssign),
          inv ? `${inv.first_name} ${inv.last_name}` : 'Chief Invigilator'
        );
      }
    }
  })();

  // 15. Library Books (45 titles, 1,900+ copies) & 180 Student Loans
  const libraryCatalog: Array<[string, string, string, string, number, number, string]> = [
    ['978-9988-101-01', 'NaCCA Primary English Reader Book 4', 'Prof. E. Dolphyne', 'Textbook', 65, 58, 'Shelf A2'],
    ['978-9988-101-02', 'Integrated Science for Basic Schools Vol. 5', 'Dr. K. Yankson', 'Science', 60, 52, 'Shelf C1'],
    ['978-9988-101-03', 'JHS Core Mathematics Mastery Guide', 'M. Osei-Bonsu', 'Mathematics', 80, 68, 'Shelf B4'],
    ['978-9988-101-04', 'Social Studies & Ghanaian Heritage JHS 1–3', 'N. K. Boateng', 'Humanities', 55, 49, 'Shelf D2'],
    ['978-9988-101-05', 'Things Fall Apart (School Edition)', 'Chinua Achebe', 'Literature', 48, 39, 'Shelf A4'],
    ['978-9988-101-06', 'The Marriage of Anansewa', 'Efua T. Sutherland', 'Literature', 45, 38, 'Shelf A3'],
    ['978-9988-101-07', 'Ghana Junior Atlas & Cartography', 'Macmillan Education', 'Reference', 40, 35, 'Shelf R1'],
    ['978-9988-101-08', 'Computing & Python Fundamentals for JHS', 'D. Kulkarni', 'Computing', 50, 42, 'Shelf E1'],
    ['978-9988-101-09', 'Akan Twi Orthography & Proverbs Workbook', 'J. A. Anyidoho', 'Languages', 45, 40, 'Shelf A5'],
    ['978-9988-101-10', 'Creative Arts & Crafts Studio Manual', 'I. Darko', 'Arts', 35, 31, 'Shelf F2'],
    ['978-9988-101-11', 'Early Phonics & Picture Reading KG 1–2', 'A. Boadi', 'Early Years', 60, 54, 'Shelf K1'],
    ['978-9988-101-12', 'Oxford Advanced Learner Dictionary (10th Ed.)', 'Oxford Press', 'Reference', 42, 36, 'Shelf R2'],
    ['978-9988-101-13', 'BECE Past Questions & Worked Solutions (2018–2025)', 'WAEC Prep Ghana', 'Exam Prep', 95, 78, 'Shelf B1'],
    ['978-9988-101-14', 'First Aid & Adolescent Health Handbook', 'Ghana Health Service', 'Health', 30, 27, 'Shelf H1'],
    ['978-9988-101-15', 'French Made Easy for Basic & JHS Learners', 'B. Adomako', 'Languages', 50, 44, 'Shelf A6'],
    ['978-9988-101-16', 'Environmental Science & Climate Action', 'UNESCO Press', 'Science', 36, 33, 'Shelf C3'],
    ['978-9988-101-17', 'Junior Encyclopedia of World History', 'DK Publishing', 'Reference', 28, 25, 'Shelf R3'],
    ['978-9988-101-18', 'Storytelling Across West Africa', 'Ama Ata Aidoo', 'Literature', 40, 35, 'Shelf A3'],
    ['978-9988-101-19', 'Religious & Moral Education Living Values', 'N. Agyemang', 'Humanities', 55, 50, 'Shelf D3'],
    ['978-9988-101-20', 'Mental Arithmetic & Olympiad Puzzles', 'C. Amankwah', 'Mathematics', 44, 38, 'Shelf B3'],
    ['978-9988-101-21', 'Robotics & Micro:bit Starter Guide', 'J. Tettey', 'Computing', 36, 31, 'Shelf E2'],
    ['978-9988-101-22', 'Agricultural Science & School Gardening', 'K. Mensah-Bonsu', 'Science', 38, 34, 'Shelf C4'],
    ['978-9988-101-23', 'Civics, Constitution & Citizenship', 'NCCE Ghana', 'Humanities', 45, 42, 'Shelf D4'],
    ['978-9988-101-24', 'Anowa & Other Plays', 'Ama Ata Aidoo', 'Literature', 34, 29, 'Shelf A4'],
    ['978-9988-101-25', 'Primary Mathematics Basic 1–3 Workbook Set', 'Prof. K. Asiedu', 'Mathematics', 85, 75, 'Shelf B2'],
    ['978-9988-101-26', 'Ga & Ewe Heritage Reader Series', 'Bureau of Ghana Languages', 'Languages', 40, 37, 'Shelf A5'],
    ['978-9988-101-27', 'Career Technology & Basic Design for JHS', 'NaCCA Press', 'Vocational', 52, 46, 'Shelf G1'],
    ['978-9988-101-28', 'Illustrated Encyclopedia of Space & Earth', 'National Geographic', 'Science', 24, 21, 'Shelf C5'],
    ['978-9988-101-29', 'Nursery Rhymes & Tactile Colouring Primer', 'Sirbus Early Years', 'Early Years', 70, 66, 'Shelf K2'],
    ['978-9988-101-30', 'National Science & Maths Quiz Prep Compendium', 'NSMQ Alumni Press', 'Exam Prep', 40, 32, 'Shelf B1'],
  ];
  const existingIsbns = new Set(
    (db.prepare('SELECT isbn FROM library_books WHERE school_id = ?').all(schoolId) as Array<{ isbn: string }>).map((r) => r.isbn)
  );
  const insBook = db.prepare('INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const b of libraryCatalog) {
    if (!existingIsbns.has(b[0])) insBook.run(schoolId, ...b);
  }
  const allBookIds = (db.prepare('SELECT id FROM library_books WHERE school_id = ?').all(schoolId) as Array<{ id: number }>).map((r) => r.id);
  const loanCount = (db.prepare('SELECT COUNT(*) as c FROM library_loans WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (loanCount < 180 && allBookIds.length > 0) {
    const insLoan = db.prepare('INSERT INTO library_loans (school_id, book_id, student_id, issued_date, due_date, returned_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
    db.transaction(() => {
      for (let i = loanCount; i < 180; i++) {
        const stu = activeStudents[(i * 15) % activeStudents.length];
        const bookId = allBookIds[i % allBookIds.length];
        const isReturned = i % 3 === 0;
        const isOverdue = !isReturned && i % 5 === 1;
        insLoan.run(
          schoolId,
          bookId,
          stu.id,
          formatDateOffset(-(18 - (i % 15))),
          isOverdue ? formatDateOffset(-(1 + (i % 4))) : formatDateOffset(5 + (i % 10)),
          isReturned ? formatDateOffset(-1) : null,
          isReturned ? 'Returned' : isOverdue ? 'Overdue' : 'Issued'
        );
      }
    })();
  }

  // 16. Transport Routes (12 Accra campus routes with real Drivers) & 650 Bus Assignments
  const routeDefs: Array<[string, string, string, number, number]> = [
    ['Cantonments – Osu – Labone Loop', 'GW-2104-25', 'Osu Oxford St · Labone Junction · Danquah Circle · Campus', 420, 60],
    ['Airport Residential – Dzorwulu Express', 'GE-7140-25', 'Airport Shell · Fiesta Royale · Dzorwulu · Campus', 450, 65],
    ['Spintex Road – Manet Shuttle', 'GR-5912-24', 'Manet Junction · Palace Mall · Flower Pot · Campus', 480, 65],
    ['Tema Community 11 – Harbour Express', 'GT-8421-25', 'Comm 11 · Comm 6 · Motorway Toll · Campus', 550, 60],
    ['Adenta – Madina North Corridor', 'GM-3390-24', 'Adenta Barrier · Madina Zongo Jnc · Legon · Campus', 490, 65],
    ['Achimota – Roman Ridge Shuttle', 'GA-4029-25', 'Achimota Mall · Abelemkpe · Roman Ridge · Campus', 460, 60],
    ['Dansoman – Korle Bu – Ridge Route', 'GD-6182-24', 'Dansoman Control · Mamprobi · High St · Campus', 500, 55],
    ['Haatso – Dome – Atomic Express', 'GH-7731-25', 'Atomic Down · Dome Pillar 2 · Haatso · Campus', 510, 60],
    ['Teshie – Nungua Coastal Bus', 'GN-9021-24', 'Nungua Barrier · Teshie Tsuibleoo · Labadi · Campus', 470, 55],
    ['Weija – Kasoa Highway Coach', 'GK-1182-25', 'West Hills Mall · Mallam Jnc · Kaneshie · Campus', 580, 60],
    ['East Legon Hills – Adjiringanor', 'GL-5520-25', 'Adjiringanor · American House · A&C Mall · Campus', 450, 65],
  ];
  const existingRouteNames = new Set(
    (db.prepare('SELECT route_name FROM transport_routes WHERE school_id = ?').all(schoolId) as Array<{ route_name: string }>).map(
      (r) => r.route_name
    )
  );
  const insRoute = db.prepare('INSERT INTO transport_routes (school_id, route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  routeDefs.forEach((rt, idx) => {
    if (!existingRouteNames.has(rt[0])) {
      const drv = busDrivers[idx % Math.max(1, busDrivers.length)];
      insRoute.run(
        schoolId,
        rt[0],
        rt[1],
        drv ? `${drv.first_name} ${drv.last_name}` : 'Emmanuel Tetteh',
        drv?.phone || '024-880-1122',
        rt[2],
        rt[3],
        rt[4]
      );
    }
  });
  const allRouteIds = (db.prepare('SELECT id FROM transport_routes WHERE school_id = ?').all(schoolId) as Array<{ id: number }>).map((r) => r.id);
  const existingTransportStudents = new Set(
    (db.prepare('SELECT student_id FROM transport_assignments WHERE school_id = ?').all(schoolId) as Array<{ student_id: number }>).map(
      (r) => r.student_id
    )
  );
  const insTransAssign = db.prepare('INSERT INTO transport_assignments (school_id, route_id, student_id, pickup_stop) VALUES (?, ?, ?, ?)');
  const stopsPool = ['Main Junction Stop', 'Mall Bus Bay', 'Roundabout Pickup', 'Community Gate', 'Central Station'];
  db.transaction(() => {
    let added = existingTransportStudents.size;
    for (let i = 0; i < activeStudents.length && added < 650; i += 4) {
      const stu = activeStudents[i];
      if (existingTransportStudents.has(stu.id)) continue;
      existingTransportStudents.add(stu.id);
      insTransAssign.run(schoolId, allRouteIds[added % allRouteIds.length], stu.id, stopsPool[added % stopsPool.length]);
      added++;
    }
  })();

  // 17. Hostel Boarding Houses (24 Rooms) & 140 Student Bed Allocations
  const existingRooms = new Set(
    (db.prepare('SELECT room_no FROM hostel_rooms WHERE school_id = ?').all(schoolId) as Array<{ room_no: string }>).map((r) => r.room_no)
  );
  const insHostelRoom = db.prepare('INSERT INTO hostel_rooms (school_id, hostel_name, room_no, gender_group, capacity, term_fee, warden_name) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const houses: Array<[string, string, 'Girls' | 'Boys']> = [
    ['Yaa Asantewaa House', 'YA', 'Girls'],
    ['Efua Sutherland Residence', 'ES', 'Girls'],
    ['Nkrumah Leadership Hall', 'NL', 'Boys'],
    ['Aggrey Memorial Hall', 'AM', 'Boys'],
  ];
  for (let h = 0; h < houses.length; h++) {
    for (let r = 1; r <= 6; r++) {
      const rNo = `${houses[h][1]}-${100 + r}`;
      if (existingRooms.has(rNo)) continue;
      const matron = matrons[h % Math.max(1, matrons.length)];
      insHostelRoom.run(
        schoolId,
        houses[h][0],
        rNo,
        houses[h][2],
        6,
        850,
        matron ? `${matron.first_name} ${matron.last_name}` : 'House Warden'
      );
    }
  }
  const allRooms = db.prepare('SELECT id, gender_group FROM hostel_rooms WHERE school_id = ?').all(schoolId) as Array<{ id: number; gender_group: string }>;
  const existingBoarders = new Set(
    (db.prepare('SELECT student_id FROM hostel_allocations WHERE school_id = ?').all(schoolId) as Array<{ student_id: number }>).map(
      (r) => r.student_id
    )
  );
  const insBoarder = db.prepare('INSERT INTO hostel_allocations (school_id, room_id, student_id, bed_no) VALUES (?, ?, ?, ?)');
  const jhsBoarderPool = activeStudents.filter((s) => s.grade_level.startsWith('JHS') || s.grade_level === 'Basic 6');
  db.transaction(() => {
    let girlIdx = 0;
    let boyIdx = 0;
    const girlRooms = allRooms.filter((r) => r.gender_group === 'Girls');
    const boyRooms = allRooms.filter((r) => r.gender_group === 'Boys');
    for (let i = 0; i < jhsBoarderPool.length && existingBoarders.size < 140; i += 4) {
      const stu = jhsBoarderPool[i];
      if (existingBoarders.has(stu.id)) continue;
      const targetRooms = stu.gender === 'Female' ? girlRooms : boyRooms;
      if (targetRooms.length === 0) continue;
      const idx = stu.gender === 'Female' ? girlIdx++ : boyIdx++;
      const room = targetRooms[Math.floor(idx / 6) % targetRooms.length];
      existingBoarders.add(stu.id);
      insBoarder.run(schoolId, room.id, stu.id, `Bed-${(idx % 6) + 1}`);
    }
  })();

  // 18. Inventory Items (30), Canteen Items (14) & 250 Canteen Sales, Visitor Passes (30)
  const existingInvCodes = new Set(
    (db.prepare('SELECT item_code FROM inventory_items WHERE school_id = ?').all(schoolId) as Array<{ item_code: string }>).map((r) => r.item_code)
  );
  const insInvItem = db.prepare('INSERT INTO inventory_items (school_id, item_code, name, category, quantity, unit, reorder_level, location, unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const invCatalog: Array<[string, string, string, number, string, number, string, number]> = [
    ['INV-ICT-01', 'Desktop Workstations (Core i5)', 'ICT Lab', 120, 'units', 15, 'ICT Center Labs 1-3', 3800],
    ['INV-ICT-02', 'Interactive Smart Projectors', 'ICT Lab', 24, 'units', 4, 'Block A-C', 4500],
    ['INV-SCI-01', 'Electronic Digital Balances', 'Science Lab', 32, 'units', 6, 'Science Lab 1', 420],
    ['INV-SCI-02', 'Bunsen Burners & Lab Glassware Sets', 'Science Lab', 45, 'sets', 10, 'Science Lab 2', 280],
    ['INV-FUR-01', 'Single Wooden Student Desks & Chairs', 'Furniture', 3150, 'sets', 50, 'All Classrooms', 310],
    ['INV-FUR-02', 'Teacher Ergonomic Swivel Chairs', 'Furniture', 165, 'units', 10, 'Staff Rooms & Classes', 480],
    ['INV-INF-01', 'Digital Infrared Thermometers', 'Infirmary', 14, 'units', 5, 'School Sick Bay', 190],
    ['INV-INF-02', 'First Aid Refill & ORS Packs', 'Infirmary', 85, 'boxes', 20, 'School Sick Bay', 65],
    ['INV-SPT-01', 'FIFA Size 5 Leather Footballs', 'Sports', 40, 'units', 10, 'Sports Store', 180],
    ['INV-SPT-02', 'Track Relay Batons & Athletics Cones', 'Sports', 60, 'sets', 12, 'Sports Store', 95],
    ['INV-STA-01', 'Whiteboard Markers (Bulk 12-Pack)', 'Stationery', 240, 'packs', 40, 'Central Store', 42],
    ['INV-STA-02', 'A4 Printing Paper Reams (80gsm)', 'Stationery', 180, 'reams', 35, 'Central Store', 78],
    ['INV-CAN-01', 'Stainless Steel Compartment Trays', 'Kitchen', 650, 'trays', 50, 'Main Kitchen', 45],
    ['INV-SAN-01', 'Campus Liquid Handwash & Sanitizer (5L)', 'Sanitation', 48, 'gallons', 15, 'Estate Store', 90],
    ['INV-SEC-01', 'High-Visibility Gate Marshal Vests & Radios', 'Security', 18, 'sets', 4, 'Main Security Post', 240],
  ];
  for (const item of invCatalog) {
    if (!existingInvCodes.has(item[0])) insInvItem.run(schoolId, ...item);
  }

  // Canteen Items & 250 Canteen POS Transactions
  const existingCanteenCodes = new Set(
    (db.prepare('SELECT item_code FROM canteen_items WHERE school_id = ?').all(schoolId) as Array<{ item_code: string }>).map((r) => r.item_code)
  );
  const insCanItem = db.prepare(`
    INSERT INTO canteen_items (school_id, item_code, name, category, unit_price, available_qty, meal_slot, dietary_tag, status, is_special)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?)
  `);
  const canteenCatalog: Array<[string, string, string, number, number, string, string, number]> = [
    ['CAN-05', 'Waakye with Fried Fish, Gari & Shito', 'Hot Meal', 20, 120, 'Lunch', 'Standard', 1],
    ['CAN-06', 'Red-Red (Beans Stew) & Ripe Plantain', 'Hot Meal', 16, 95, 'Lunch', 'Vegetarian Option', 0],
    ['CAN-07', 'Fried Rice & Shito Grilled Wings', 'Hot Meal', 22, 110, 'Lunch', 'Standard', 1],
    ['CAN-08', 'Hausa Koko, Milk & 4 Hot Koose', 'Breakfast', 10, 140, 'Breakfast', 'Nut-Free', 0],
    ['CAN-09', 'Oats Porridge, Toast & Boiled Egg', 'Breakfast', 12, 90, 'Breakfast', 'Nut-Free', 0],
    ['CAN-10', 'Fufu & Light Chicken Soup (JHS Special)', 'Hot Meal', 24, 70, 'Lunch', 'Standard', 1],
    ['CAN-11', 'Fresh Pineapple & Watermelon Cup', 'Snack & Drink', 8, 120, 'Break', 'Vegan', 0],
    ['CAN-12', 'Voltic Bottled Mineral Water (500ml)', 'Snack & Drink', 4, 400, 'Break', 'Standard', 0],
    ['CAN-13', 'Spiced Cocoa Milo Cup & Butter Bread', 'Breakfast', 11, 130, 'Breakfast', 'Standard', 0],
    ['CAN-14', 'Kenkey & Grilled Tilapia with Pepper', 'Hot Meal', 22, 85, 'Lunch', 'Nut-Free', 0],
  ];
  for (const item of canteenCatalog) {
    if (!existingCanteenCodes.has(item[0])) insCanItem.run(schoolId, ...item);
  }
  const allCanItems = db.prepare('SELECT id, name, unit_price FROM canteen_items WHERE school_id = ?').all(schoolId) as Array<{ id: number; name: string; unit_price: number }>;
  const curSalesCnt = (db.prepare('SELECT COUNT(*) as c FROM canteen_sales WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (curSalesCnt < 250 && allCanItems.length > 0) {
    const insSale = db.prepare(`
      INSERT INTO canteen_sales (school_id, item_id, item_name, student_id, student_name, student_code, buyer_label, quantity, unit_price, total_amount, payment_method, order_status, order_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?)
    `);
    const payOpts = ['QR Meal Wallet', 'Mobile Money', 'Term Meal Plan', 'Cash'];
    db.transaction(() => {
      for (let i = curSalesCnt; i < 250; i++) {
        const stu = activeStudents[(i * 11) % activeStudents.length];
        const ci = allCanItems[i % allCanItems.length];
        const qty = i % 7 === 0 ? 2 : 1;
        insSale.run(
          schoolId,
          ci.id,
          ci.name,
          stu.id,
          `${stu.first_name} ${stu.last_name}`,
          stu.student_code,
          `${stu.first_name} ${stu.last_name} (${stu.grade_level})`,
          qty,
          ci.unit_price,
          ci.unit_price * qty,
          payOpts[i % payOpts.length],
          i % 3 === 0 ? 'Tap-and-Go QR' : 'Counter POS'
        );
      }
    })();
  }

  // Visitor Passes (30)
  const visCount = (db.prepare('SELECT COUNT(*) as c FROM visitor_passes WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (visCount < 30) {
    const insVis = db.prepare(`
      INSERT INTO visitor_passes (school_id, pass_code, visitor_name, visitor_phone, id_type, id_number, organization, purpose, host_name, host_student_id, security_officer, vehicle_plate, status, checked_out_at, notes)
      VALUES (?, ?, ?, ?, 'Ghana Card', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const purposes = ['Parent Tuition Clearance', 'Admissions Campus Tour', 'Supplier Inventory Delivery', 'PTA Committee Meeting', 'NaCCA Curriculum Inspection', 'Parent Early Pickup'];
    for (let i = visCount + 1; i <= 30; i++) {
      const stu = activeStudents[(i * 19) % activeStudents.length];
      const sec = securityOfficers[i % Math.max(1, securityOfficers.length)];
      const checkedOut = i % 3 !== 0;
      insVis.run(
        schoolId,
        `GATE-2026-${String(i).padStart(2, '0')}`,
        stu.guardian_name,
        stu.guardian_phone,
        `GHA-${710000000 + i * 13}-4`,
        i % 4 === 0 ? 'Supplier / Vendor' : 'Parent / Guardian',
        purposes[i % purposes.length],
        'School Office / Bursary',
        stu.id,
        sec ? `${sec.first_name} ${sec.last_name}` : 'Chief Gate Security',
        `GR-${2100 + i * 7}-25`,
        checkedOut ? 'Checked Out' : 'Checked In',
        checkedOut ? formatDateOffset(0) : null,
        'Verified ID badge issued at Main Security Gate.'
      );
    }
  }

  // 19. Health Clinic (45), Clubs (10) & Memberships (240), Evaluations (45), Transcripts (25), Grad Certs (30)
  db.transaction(() => {
    const hrCount = (db.prepare('SELECT COUNT(*) as c FROM health_records WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (hrCount < 45) {
      const insHealth = db.prepare(`
        INSERT INTO health_records (school_id, student_name, grade_level, visit_type, symptoms, treatment, nurse_name, status, visit_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const cases: Array<[string, string, string, string]> = [
        ['Clinic Visit', 'Mild fever and fatigue (37.8°C)', 'Paracetamol 250mg, hydration & 45 mins bay rest', 'Treated'],
        ['Allergy Flag', 'Severe peanut & tree-nut allergy', 'EpiPen standby in Infirmary Locker + Canteen flagged', 'Active Flag'],
        ['Clinic Visit', 'Minor playground abrasion on knee', 'Cleaned with Savlon antiseptic & sterile dressing', 'Treated'],
        ['Health Screening', 'Term 2 Vision & Dental Screening', '20/20 acuity passed; routine checkup logged', 'Treated'],
        ['Allergy Flag', 'Mild seasonal asthma', 'Personal Ventolin inhaler logged at Sick Bay', 'Active Flag'],
      ];
      for (let i = hrCount; i < 45; i++) {
        const stu = activeStudents[(i * 29) % activeStudents.length];
        const nurse = nurses[i % Math.max(1, nurses.length)];
        const c = cases[i % cases.length];
        insHealth.run(
          schoolId,
          `${stu.first_name} ${stu.last_name}`,
          stu.grade_level,
          c[0],
          c[1],
          c[2],
          nurse ? `Nurse ${nurse.first_name} ${nurse.last_name}` : 'Nurse Akosua',
          c[3],
          formatDateOffset(-(i % 20))
        );
      }
    }

    const existingClubCodes = new Set(
      (db.prepare('SELECT club_code FROM school_clubs WHERE school_id = ?').all(schoolId) as Array<{ club_code: string }>).map((r) => r.club_code)
    );
    const insClub = db.prepare(`
      INSERT INTO school_clubs (school_id, club_code, name, category, patron_teacher_id, patron_name, meeting_day, meeting_time, venue, max_members, description, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 60, ?, 'Active')
    `);
    const extraClubs: Array<[string, string, string, string, string, string, string]> = [
      ['CLB-COD', 'Coding, Web & AI Innovators', 'Academic & STEM', 'Tuesday', '14:30', 'ICT Lab 2', 'Python, Scratch games, and practical AI literacy workshops.'],
      ['CLB-CHM', 'School Choir & Cultural Ensemble', 'Leadership & Arts', 'Thursday', '14:15', 'Music Auditorium', 'Choral harmonies, Atumpan drumming, and cultural choreography.'],
      ['CLB-SPT', 'Northbridge Football & Athletics Academy', 'Service & Sports', 'Wednesday', '15:15', 'Main Sports Field', 'Inter-school track sprints, football tactics, and relay training.'],
      ['CLB-FRN', 'Le Cercle Francophone', 'Languages & Culture', 'Monday', '14:30', 'JHS Wing Room 3', 'Conversational French, drama skits, and Francophone culture.'],
      ['CLB-CHS', 'Chess & Mental Maths Olympiad Club', 'Academic & STEM', 'Friday', '14:00', 'Library Reading Hall', 'Competitive chess strategy and mental arithmetic speed drills.'],
      ['CLB-RDC', 'Red Cross & First Aid Brigade', 'Service & Sports', 'Tuesday', '14:15', 'Clinic Courtyard', 'Practical CPR, campus first aid support, and health awareness.'],
      ['CLB-SPL', 'Spelling Bee & Young Journalists', 'Leadership & Arts', 'Wednesday', '14:00', 'Library Seminar Room', 'National Spelling Bee training and termly campus newsletter.'],
    ];
    extraClubs.forEach((clb, idx) => {
      if (!existingClubCodes.has(clb[0])) {
        const pt = teachingStaff[(idx * 7) % teachingStaff.length];
        insClub.run(schoolId, clb[0], clb[1], clb[2], pt?.id || null, pt ? `${pt.first_name} ${pt.last_name}` : 'Staff Patron', clb[3], clb[4], clb[5], clb[6]);
      }
    });
    const allClubs = db.prepare('SELECT id FROM school_clubs WHERE school_id = ?').all(schoolId) as Array<{ id: number }>;
    const insClubMem = db.prepare('INSERT OR IGNORE INTO club_memberships (school_id, club_id, student_id, role_title) VALUES (?, ?, ?, ?)');
    for (let i = 0; i < 240 && allClubs.length > 0; i++) {
      const stu = activeStudents[(i * 12) % activeStudents.length];
      const club = allClubs[i % allClubs.length];
      insClubMem.run(schoolId, club.id, stu.id, i < allClubs.length ? 'Club Prefect' : 'Member');
    }

    // Staff Evaluations (45)
    const evCount = (db.prepare('SELECT COUNT(*) as c FROM staff_evaluations WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (evCount < 45) {
      const insEval = db.prepare(`
        INSERT INTO staff_evaluations (school_id, teacher_id, teacher_name, subject_or_department, clarity_rating, punctuality_rating, mastery_rating, overall_rating, comments, submitted_by_user_id, submitted_by_role)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Parent')
      `);
      for (let i = evCount; i < 45; i++) {
        const t = allTeachers[(i * 3) % allTeachers.length];
        const c1 = 4 + (i % 2);
        const c2 = 4 + ((i + 1) % 2);
        const c3 = 5;
        const avg = Math.round(((c1 + c2 + c3) / 3) * 10) / 10;
        insEval.run(schoolId, t.id, `${t.first_name} ${t.last_name}`, t.department, c1, c2, c3, avg, 'Commendable professionalism, punctual delivery, and strong care for learners.');
      }
    }

    // Graduation Certificates (30) & Transcript Requests (25)
    const gradCertCount = (db.prepare('SELECT COUNT(*) as c FROM graduation_certificates WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (gradCertCount < 30 && graduatedStudents.length > 0) {
      const insCert = db.prepare(`
        INSERT OR IGNORE INTO graduation_certificates (
          school_id, student_id, certificate_no, template_key, award_title, honours_label, graduation_year,
          issued_date, citation_text, cumulative_average, cumulative_gpa, issued_by_name, verification_hash
        ) VALUES (?, ?, ?, ?, ?, ?, '2025', '2025-07-24', ?, ?, ?, 'Dr. Margaret Hayes', ?)
      `);
      for (let i = gradCertCount; i < Math.min(30, graduatedStudents.length); i++) {
        const alu = graduatedStudents[i];
        const hash = crypto.createHash('sha256').update(`cert:${schoolId}:${alu.student_code}:2025`).digest('hex').slice(0, 16).toUpperCase();
        insCert.run(
          schoolId,
          alu.id,
          `CERT-2025-${String(100 + i).padStart(4, '0')}`,
          i % 3 === 0 ? 'honours' : 'diploma',
          'Basic Education Certificate & School Honours Diploma',
          i % 3 === 0 ? 'First Class Honours' : 'Distinction',
          'Awarded upon successful completion of JHS 1–3 BECE studies with exemplary conduct.',
          84.5 + (i % 12),
          3.65 + ((i % 4) * 0.08),
          hash
        );
      }
    }

    const trCount = (db.prepare('SELECT COUNT(*) as c FROM transcript_requests WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (trCount < 25) {
      const insTr = db.prepare(`
        INSERT INTO transcript_requests (school_id, user_id, requester_name, student_code, document_type, destination, delivery_method, status, notes)
        VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?)
      `);
      const docTypes = ['Official Transcript', 'Enrollment Attestation', 'Transfer Certificate', 'Fee Clearance Letter'];
      const statuses = ['Pending', 'Processing', 'Ready', 'Issued'];
      for (let i = trCount; i < 25; i++) {
        const stu = i % 2 === 0 && graduatedStudents[i % graduatedStudents.length] ? graduatedStudents[i % graduatedStudents.length] : activeStudents[(i * 40) % activeStudents.length];
        insTr.run(
          schoolId,
          `${stu.first_name} ${stu.last_name}`,
          stu.student_code,
          docTypes[i % docTypes.length],
          i % 2 === 0 ? 'Achimota Senior High School Registrar' : 'Ghana Education Service Metro Office',
          i % 3 === 0 ? 'Sealed Hardcopy' : 'PDF Download',
          statuses[i % statuses.length],
          'Verified multi-term academic record & fee clearance check.'
        );
      }
    }
  })();

  // 20. Announcements (10), Community Board (20), Calendar Events (14), Deadlines (8), Documents (10), Student Voice (12), Scheduled Reports (6)
  db.transaction(() => {
    const annCnt = (db.prepare('SELECT COUNT(*) as c FROM announcements WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (annCnt < 10) {
      const insAnn = db.prepare('INSERT INTO announcements (school_id, title, audience, channel, body, author_name) VALUES (?, ?, ?, ?, ?, ?)');
      const notices: Array<[string, string, string, string]> = [
        ['Term 2 Terminal Examination Timetable Published', 'All Classes', 'All Channels', 'Subject schedules and Assembly Hall seating allocations are now live on the student and parent portals.'],
        ['Cashless Canteen QR Card Activation Reminder', 'Parents & Students', 'Portal & SMS', 'Parents can top up weekly or term meal credits cleanly via MTN MoMo or Paystack.'],
        ['Annual Speech, Prize-Giving & Cultural Day', 'Parents, Staff & Alumni', 'All Channels', 'Join us at the Northbridge Main Auditorium to celebrate academic excellence and student talent.'],
        ['Science & Computing Fair Project Submissions', 'Basic 4 – JHS 3', 'Portal', 'All STEM project prototypes must be submitted to Lab 1 by next Thursday afternoon.'],
        ['School Bus Route Timing Update (Spintex & Tema)', 'Bus Riders', 'SMS & Portal', 'Morning pickup along Spintex Manet starts 5 minutes earlier at 6:25 AM to avoid traffic delays.'],
        ['Free Term 2 Dental & Vision Health Screening', 'Creche – Basic 6', 'Portal & Email', 'Campus nurses and visiting pediatric specialists will screen learners this Wednesday morning.'],
        ['BECE Intensive Mock Workshop for JHS 3', 'JHS 3 Candidates', 'Portal', 'Saturday remedial clinics run 9:00 AM – 1:00 PM in JHS Block A & B.'],
        ['Library Book Return Clearance Before Vacation', 'All Students', 'Portal', 'All borrowed library books must be returned to the Main Library desk prior to final exams.'],
        ['Staff First-Aid & Child Safeguarding Refresher', 'All Staff & Workers', 'Staff Portal', 'Mandatory briefing for all teaching, canteen, transport, and security workers this Friday.'],
      ];
      for (const n of notices) insAnn.run(schoolId, ...n, 'Dr. Margaret Hayes');
    }

    const cbCnt = (db.prepare('SELECT COUNT(*) as c FROM community_board_posts WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (cbCnt < 20) {
      const insCb = db.prepare(`
        INSERT INTO community_board_posts (school_id, category, title, description, author_name, author_role, author_contact, event_date, event_location, lost_found_status, lost_found_item, location_found, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
      `);
      const extraPosts: Array<[string, string, string, string, string, string, string, string, string]> = [
        ['event', 'Annual STEM & Robotics Expo 2026', 'Student-built solar circuits, Scratch games, and robotics demonstrations open to parents.', 'Devon Kulkarni', 'staff', 'ict@northbridge.edu', formatDateOffset(15), 'ICT & Science Quadrangle', ''],
        ['event', 'JHS 3 Founders Day & Graduation Rehearsal', 'Mandatory rehearsal for all graduating JHS 3 candidates and prefects.', 'Mr. Daniel Osei-Bonsu', 'staff', 'head@northbridge.edu', formatDateOffset(19), 'Main Auditorium', ''],
        ['club_notice', 'French Circle Cultural Food & Drama Morning', 'Practice lines and prepare Francophone presentations for Cultural Heritage Day.', 'Beatrice Adomako', 'staff', 'french@northbridge.edu', formatDateOffset(5), 'JHS Wing Room 3', ''],
        ['club_notice', 'Chess Olympiad Qualifier Round', 'Open to Basic 4 through JHS 3 students aiming to represent Northbridge at Metro Finals.', 'Chess Club Coordinator', 'student', 'chess@northbridge.edu', formatDateOffset(7), 'Main Library Hall', ''],
        ['lost_found', 'Found: Emerald School Cardigan Sweater (Basic 3)', 'Neatly folded cardigan left on the bus seat of the East Legon Shuttle.', 'Emmanuel Tetteh (Driver)', 'staff', 'transport@northbridge.edu', '', '', 'found'],
        ['lost_found', 'Found: Stainless Steel Insulated Water Flask (Blue)', 'Found beside the Main Canteen tap counter after lunch break.', 'Kitchen Supervisor', 'staff', 'canteen@northbridge.edu', '', '', 'found'],
        ['lost_found', 'Lost: Black Casio Digital Wristwatch', 'Lost near the Sports Pavilion after Wednesday athletics practice.', 'Kwame Boateng (JHS 2B)', 'student', '024-555-2211', '', '', 'lost'],
        ['announcement', 'Campus Security Car Sticker Renewal', 'Parents picking up children by vehicle should collect the Term 2 colour-coded gate pass.', 'Sgt. Richard Nartey', 'staff', 'security@northbridge.edu', '', 'Main Gate Desk', ''],
        ['announcement', 'Updated Canteen Menu: Waakye & Fresh Fruit Days', 'Added fresh pineapple cups and nutritious millet porridge to morning breakfast options.', 'Catering Manager', 'staff', 'canteen@northbridge.edu', '', 'Main Dining Hall', ''],
        ['event', 'Parents & Teachers Consultative Forum', 'Individual 1-on-1 progress conferences across all 15 grade levels from Creche to JHS 3.', 'Academic Dean', 'staff', 'admin@northbridge.edu', formatDateOffset(10), 'All Classrooms', ''],
        ['lost_found', 'Found: Prescription Eyeglasses in Green Case', 'Discovered on Desk 12 inside Science Lab 1.', 'Lab Technician', 'staff', 'labs@northbridge.edu', '', '', 'found'],
        ['club_notice', 'Red Cross Campus First Aid Training', 'Hands-on bandaging and emergency response workshop for new student volunteers.', 'Nurse Akosua', 'staff', 'clinic@northbridge.edu', formatDateOffset(4), 'Infirmary Lawn', ''],
        ['announcement', 'Library Extended Afternoon Study Hours', 'Main Library remains open until 5:15 PM Monday through Thursday for BECE candidates.', 'Grace Appiah', 'staff', 'library@northbridge.edu', '', 'Main Library', ''],
        ['event', 'Early Years Nursery & KG Show-and-Tell Day', 'Parents of Creche, Nursery, and KG learners invited for storytelling and rhymes.', 'Adwoa Boadi', 'staff', 'ece@northbridge.edu', formatDateOffset(9), 'Early Years Courtyard', ''],
        ['lost_found', 'Lost: Oxford Advanced Learner Dictionary', 'Name "Abena Owusu" written on inside cover.', 'Abena Owusu (Basic 6A)', 'student', '054-332-8812', '', '', 'lost'],
      ];
      for (const p of extraPosts) {
        insCb.run(schoolId, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[8] ? p[1].replace(/^(Found|Lost):\s*/i, '') : '', p[8] ? p[7] || 'Campus Desk' : '');
      }
    }

    const calCnt = (db.prepare('SELECT COUNT(*) as c FROM calendar_events WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (calCnt < 12) {
      const insCal = db.prepare(`
        INSERT INTO calendar_events (school_id, title, event_date, end_date, category, is_public_holiday, location, description, created_by_name)
        VALUES (?, ?, ?, '', ?, ?, ?, ?, 'Dr. Margaret Hayes')
      `);
      const events: Array<[string, number, string, number, string, string]> = [
        ['Founders Day Public Holiday', 32, 'public_holiday', 1, 'National Holiday', 'Statutory Ghanaian public holiday; campus closed.'],
        ['End of Term 2 Written Examinations Begin', 5, 'school_event', 0, 'Assembly Hall & Blocks', 'All classes from Basic 1 to JHS 3 sit morning and midday papers.'],
        ['JHS 3 BECE Final Mock Week', 18, 'school_event', 0, 'JHS Examination Hall', 'Full WAEC-standard mock papers across 10 BECE subjects.'],
        ['Early Years Sports & Funfair Morning', 11, 'school_event', 0, 'KG Courtyard', 'Egg-and-spoon, relay games, and family picnic for Creche–KG 2.'],
        ['Vacation & Terminal Report Distribution', 25, 'academic_break', 0, 'All Classrooms & Portal', 'Term 2 closes; digital and stamped PDF reports published.'],
        ['Staff Marking & Grade Moderation Workshop', 23, 'non_public_holiday', 0, 'Staff Conference Hall', 'Faculty moderation of 30% SBA and 70% exam scripts.'],
        ['Term 3 Reopening & Orientation Day', 38, 'school_event', 0, 'Main Campus', 'Resumption of academic work for Term 3 (2025/2026).'],
        ['Inter-House Quiz & Debate Finals', 16, 'school_event', 0, 'Main Auditorium', 'Grand finale between Yaa Asantewaa, Nkrumah, Aggrey & Sutherland Houses.'],
      ];
      for (const ev of events) insCal.run(schoolId, ev[0], formatDateOffset(ev[1]), ev[2], ev[3], ev[4], ev[5]);
    }

    const docCnt = (db.prepare('SELECT COUNT(*) as c FROM school_documents WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (docCnt < 8) {
      const insDoc = db.prepare(`
        INSERT INTO school_documents (school_id, title, category, target_role, file_name, mime_type, size_bytes, content_base64, uploaded_by)
        VALUES (?, ?, ?, ?, ?, 'text/plain', ?, ?, 'Dr. Margaret Hayes')
      `);
      const docs: Array<[string, string, string, string, string]> = [
        ['NaCCA Term 2 Examination Regulations', 'Policy', 'All', 'exam_regulations_2026.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nAll candidates must arrive 15 minutes before exam start with school QR ID badges.'],
        ['Student & Staff Code of Conduct Handbook', 'Handbook', 'All', 'code_of_conduct.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nRespect, punctuality, academic integrity, and campus safety guidelines.'],
        ['Transport & Bus Safety Guidelines', 'Circular', 'Parents', 'bus_safety_policy.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nStudents must wear seatbelts and check in with bus attendants via QR scan.'],
        ['Campus Health & Allergy Protocol', 'Policy', 'Staff', 'infirmary_protocol.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nAll allergy flags must be cross-checked before administering canteen meals or medication.'],
        ['30/70 SBA Assessment Weighting Guide', 'Academic', 'Teachers', 'sba_30_70_guide.txt', 'SIRBUS NORTHBRIDGE ACADEMY\n30% Continuous Class Assessment + 70% Terminal Examination scoring formula.'],
        ['Boarding House Packing & Visiting Schedule', 'Circular', 'Parents', 'boarding_schedule.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nVisiting hours run Saturdays 10:00 AM - 4:00 PM at Yaa Asantewaa & Nkrumah Halls.'],
        ['Tuition Installment & Paystack Guide', 'Finance', 'Parents', 'fee_payment_guide.txt', 'SIRBUS NORTHBRIDGE ACADEMY\nParents can clear invoices in full or split installments using Paystack MoMo or Bank Card.'],
      ];
      for (const d of docs) {
        const b64 = Buffer.from(d[4], 'utf8').toString('base64');
        insDoc.run(schoolId, d[0], d[1], d[2], d[3], Buffer.from(b64, 'base64').length, b64);
      }
    }

    const schedCnt = (db.prepare('SELECT COUNT(*) as c FROM scheduled_reports WHERE school_id = ?').get(schoolId) as { c: number }).c;
    if (schedCnt < 6) {
      const insSched = db.prepare(`
        INSERT INTO scheduled_reports (school_id, title, module_key, frequency, format, recipient_email, is_active, next_run_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      `);
      const reps: Array<[string, string, string, string, string, number]> = [
        ['Daily Gate & Student Attendance Digest', 'attendance', 'Daily', 'PDF', 'headteacher@northbridge.edu', 1],
        ['Monthly Staff & Worker Payroll Audit', 'payroll', 'Monthly', 'CSV', 's.mensah@northbridge.edu', 12],
        ['Termly BECE & Class Performance Ranking', 'results_reports', 'End of Term', 'PDF', 'admin@northbridge.edu', 24],
        ['Weekly Canteen Sales & Stock Level Report', 'inventory', 'Weekly', 'CSV', 'admin@northbridge.edu', 5],
      ];
      for (const r of reps) insSched.run(schoolId, r[0], r[1], r[2], r[3], r[4], formatDateOffset(r[5]));
    }
  })();

  // Seed matriculation oaths for early students/staff
  const oathCnt = (db.prepare('SELECT COUNT(*) as c FROM matriculation_oaths WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (oathCnt === 0) {
    const users = db.prepare('SELECT id, full_name, role FROM users WHERE school_id = ?').all(schoolId) as Array<{ id: number; full_name: string; role: string }>;
    const insOath = db.prepare('INSERT OR IGNORE INTO matriculation_oaths (school_id, user_id, signer_name, role_label, oath_statement) VALUES (?, ?, ?, ?, ?)');
    for (const u of users) {
      insOath.run(schoolId, u.id, u.full_name, u.role.toUpperCase(), 'I pledge to uphold academic integrity, discipline, and mutual respect at Sirbus Northbridge Academy.');
    }
  }

  const elapsedMs = Date.now() - startTime;
  const counts = {
    elapsed_ms: elapsedMs,
    students_active: (db.prepare("SELECT COUNT(*) as c FROM students WHERE school_id = ? AND status = 'Active' AND is_archived = 0").get(schoolId) as { c: number }).c,
    students_alumni: (db.prepare("SELECT COUNT(*) as c FROM students WHERE school_id = ? AND status = 'Graduated'").get(schoolId) as { c: number }).c,
    students_with_photos: (db.prepare("SELECT COUNT(*) as c FROM students WHERE school_id = ? AND photo_url != ''").get(schoolId) as { c: number }).c,
    guardians: (db.prepare('SELECT COUNT(*) as c FROM guardians WHERE school_id = ? AND deleted = 0').get(schoolId) as { c: number }).c,
    teaching_staff: (db.prepare("SELECT COUNT(*) as c FROM teachers WHERE school_id = ? AND staff_type = 'Teaching'").get(schoolId) as { c: number }).c,
    non_teaching_workers: (db.prepare("SELECT COUNT(*) as c FROM teachers WHERE school_id = ? AND staff_type = 'Non-Teaching'").get(schoolId) as { c: number }).c,
    staff_with_photos: (db.prepare("SELECT COUNT(*) as c FROM teachers WHERE school_id = ? AND photo_url != ''").get(schoolId) as { c: number }).c,
    classes: (db.prepare('SELECT COUNT(*) as c FROM school_classes WHERE school_id = ? AND is_active = 1').get(schoolId) as { c: number }).c,
    departments: (db.prepare('SELECT COUNT(*) as c FROM school_departments WHERE school_id = ?').get(schoolId) as { c: number }).c,
    courses: (db.prepare('SELECT COUNT(*) as c FROM courses WHERE school_id = ?').get(schoolId) as { c: number }).c,
    enrollments: (db.prepare('SELECT COUNT(*) as c FROM enrollments WHERE school_id = ?').get(schoolId) as { c: number }).c,
    timetables: (db.prepare('SELECT COUNT(*) as c FROM timetables WHERE school_id = ?').get(schoolId) as { c: number }).c,
    attendance: (db.prepare('SELECT COUNT(*) as c FROM attendance WHERE school_id = ?').get(schoolId) as { c: number }).c,
    staff_attendance: (db.prepare('SELECT COUNT(*) as c FROM staff_attendance WHERE school_id = ?').get(schoolId) as { c: number }).c,
    grades: (db.prepare('SELECT COUNT(*) as c FROM grades WHERE school_id = ?').get(schoolId) as { c: number }).c,
    fee_invoices: (db.prepare('SELECT COUNT(*) as c FROM fee_invoices WHERE school_id = ?').get(schoolId) as { c: number }).c,
    scholarships: (db.prepare('SELECT COUNT(*) as c FROM scholarships WHERE school_id = ?').get(schoolId) as { c: number }).c,
    payroll_records: (db.prepare('SELECT COUNT(*) as c FROM payroll_records WHERE school_id = ?').get(schoolId) as { c: number }).c,
    expenses: (db.prepare('SELECT COUNT(*) as c FROM expenses WHERE school_id = ?').get(schoolId) as { c: number }).c,
    library_books: (db.prepare('SELECT COUNT(*) as c FROM library_books WHERE school_id = ?').get(schoolId) as { c: number }).c,
    library_loans: (db.prepare('SELECT COUNT(*) as c FROM library_loans WHERE school_id = ?').get(schoolId) as { c: number }).c,
    transport_routes: (db.prepare('SELECT COUNT(*) as c FROM transport_routes WHERE school_id = ?').get(schoolId) as { c: number }).c,
    transport_assignments: (db.prepare('SELECT COUNT(*) as c FROM transport_assignments WHERE school_id = ?').get(schoolId) as { c: number }).c,
    hostel_rooms: (db.prepare('SELECT COUNT(*) as c FROM hostel_rooms WHERE school_id = ?').get(schoolId) as { c: number }).c,
    hostel_allocations: (db.prepare('SELECT COUNT(*) as c FROM hostel_allocations WHERE school_id = ?').get(schoolId) as { c: number }).c,
    canteen_items: (db.prepare('SELECT COUNT(*) as c FROM canteen_items WHERE school_id = ?').get(schoolId) as { c: number }).c,
    canteen_sales: (db.prepare('SELECT COUNT(*) as c FROM canteen_sales WHERE school_id = ?').get(schoolId) as { c: number }).c,
    visitor_passes: (db.prepare('SELECT COUNT(*) as c FROM visitor_passes WHERE school_id = ?').get(schoolId) as { c: number }).c,
    health_records: (db.prepare('SELECT COUNT(*) as c FROM health_records WHERE school_id = ?').get(schoolId) as { c: number }).c,
    school_clubs: (db.prepare('SELECT COUNT(*) as c FROM school_clubs WHERE school_id = ?').get(schoolId) as { c: number }).c,
    club_memberships: (db.prepare('SELECT COUNT(*) as c FROM club_memberships WHERE school_id = ?').get(schoolId) as { c: number }).c,
    community_board_posts: (db.prepare('SELECT COUNT(*) as c FROM community_board_posts WHERE school_id = ?').get(schoolId) as { c: number }).c,
    calendar_events: (db.prepare('SELECT COUNT(*) as c FROM calendar_events WHERE school_id = ?').get(schoolId) as { c: number }).c,
  };
  console.log('Complete 3,000-Student School Import Finished:', JSON.stringify(counts, null, 2));
}

main();
