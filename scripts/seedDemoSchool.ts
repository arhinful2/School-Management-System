import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';

const dbPath = path.resolve(process.cwd(), 'school_management.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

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

function main() {
  const demoSchool = db.prepare('SELECT id, name FROM schools WHERE is_demo = 1 LIMIT 1').get() as
    | { id: number; name: string }
    | undefined;

  if (!demoSchool) {
    console.error('No demo school found in school_management.db. Start the server once first.');
    process.exit(1);
  }

  const schoolId = demoSchool.id;
  console.log(`Seeding comprehensive real-world ecosystem for "${demoSchool.name}" (School ID: ${schoolId})...`);

  // 1. Ensure Demo School includes all Kindergarten, Primary & JHS levels and active modules
  const allDemoModules = {
    admissions_enrolment: true,
    student_management: true,
    staff_management: true,
    class_department: true,
    subject_management: true,
    attendance: true,
    timetable: true,
    examination_assessment: true,
    results_reports: true,
    fees_financial: true,
    expenses_accounting: true,
    payroll: true,
    library: true,
    transport: true,
    hostel: true,
    inventory: true,
    homework_assignments: true,
    communication_announcements: true,
    sms_email_notifications: true,
    document_management: true,
    reports_analytics: true,
    school_settings: true,
  };
  db.prepare(
    `UPDATE schools
     SET motto = COALESCE(NULLIF(motto, ''), 'Integrity, Scholarship & Service'),
         enabled_modules_json = ?
     WHERE id = ?`
  ).run(JSON.stringify(allDemoModules), schoolId);

  // 2. Seed 22 Total Faculty & Non-Teaching Staff Members (7 existing + 15 new = 22)
  const additionalTeachers: Array<[string, string, string, string, string, string, string, string, string, number, string, string]> = [
    ['FAC-106', 'Kwabena', 'Asante', 'k.asante@northbridge.edu', '054-110-0190', 'Teaching', 'Mathematics', 'JHS Mathematics Lead', 'M.Sc. Applied Mathematics', 4350, '2018-09-01', 'Active'],
    ['FAC-107', 'Abena', 'Osei-Tutu', 'a.oseitutu@northbridge.edu', '054-110-0192', 'Teaching', 'Languages', 'English & Literature Teacher', 'B.Ed. English', 3650, '2020-01-15', 'Active'],
    ['FAC-108', 'Kojo', 'Mensah-Bonsu', 'k.bonsu@northbridge.edu', '054-110-0194', 'Teaching', 'Sciences', 'Chemistry & Biology Tutor', 'M.Phil. Science Education', 4100, '2019-09-05', 'Active'],
    ['FAC-109', 'Adwoa', 'Boadi', 'a.boadi@northbridge.edu', '054-110-0196', 'Teaching', 'Early Years', 'KG 1 & KG 2 Lead Educator', 'Diploma ECE (UEW)', 3100, '2021-08-25', 'Active'],
    ['FAC-110', 'Nana', 'Agyemang', 'n.agyemang@northbridge.edu', '054-110-0198', 'Teaching', 'Humanities', 'Social Studies & RME Teacher', 'B.A. Social Studies', 3550, '2022-01-10', 'Active'],
    ['FAC-111', 'Miriam', 'Alhassan', 'm.alhassan@northbridge.edu', '054-110-0200', 'Teaching', 'Humanities', 'Basic 1 Class Teacher', 'B.Ed. Basic Education', 3250, '2022-09-01', 'Active'],
    ['FAC-112', 'Joseph', 'Tettey', 'j.tettey@northbridge.edu', '054-110-0202', 'Teaching', 'Computing', 'Career Technology & Coding', 'B.Sc. IT Education', 3850, '2021-09-01', 'Active'],
    ['FAC-113', 'Beatrice', 'Adomako', 'b.adomako@northbridge.edu', '054-110-0204', 'Teaching', 'Languages', 'French & Ghanaian Language', 'B.A. French & Linguistics', 3450, '2023-01-15', 'Active'],
    ['FAC-114', 'Francis', 'Quartey', 'f.quartey@northbridge.edu', '054-110-0206', 'Teaching', 'Humanities', 'Basic 2 Class Teacher', 'B.Ed. Primary Education', 3200, '2022-09-01', 'Active'],
    ['FAC-115', 'Cynthia', 'Amankwah', 'c.amankwah@northbridge.edu', '054-110-0208', 'Teaching', 'Mathematics', 'Basic 3 & 5 Numeracy Teacher', 'B.Ed. Mathematics', 3480, '2020-09-01', 'Active'],
    ['FAC-116', 'Isaac', 'Darko', 'i.darko@northbridge.edu', '054-110-0210', 'Teaching', 'Creative Arts', 'Music, Art & Physical Education', 'B.F.A. Fine Arts', 3150, '2023-08-18', 'Active'],
    ['STF-203', 'Akosua', 'Frimpong', 'a.frimpong@northbridge.edu', '054-110-0212', 'Non-Teaching', 'Infirmary', 'Senior School Nurse (UHS)', 'B.Sc. Nursing (SRN)', 3300, '2021-03-10', 'Active'],
    ['STF-204', 'Comfort', 'Boateng', 'c.boateng@northbridge.edu', '054-110-0214', 'Non-Teaching', 'Boarding', 'Girls Hostel Matron', 'Cert. Youth Welfare', 2400, '2020-08-01', 'Active'],
    ['STF-205', 'Emmanuel', 'Tetteh', 'e.tetteh@northbridge.edu', '054-110-0216', 'Non-Teaching', 'Transport', 'Lead Campus Bus Driver', 'Commercial Class D', 2100, '2019-11-01', 'Active'],
    ['STF-206', 'Richard', 'Nartey', 'r.nartey@northbridge.edu', '054-110-0218', 'Non-Teaching', 'Security & Estate', 'Chief Campus Security Officer', 'WASSCE & Security Cert.', 1950, '2020-05-12', 'Active'],
  ];

  const findTeacherByCode = db.prepare('SELECT id FROM teachers WHERE school_id = ? AND employee_code = ?');
  const insertTeacher = db.prepare(`
    INSERT INTO teachers (school_id, employee_code, first_name, last_name, email, phone, staff_type, department, designation, qualification, base_salary, hire_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const row of additionalTeachers) {
    if (!findTeacherByCode.get(schoolId, row[0])) {
      insertTeacher.run(schoolId, ...row);
    }
  }
  const allTeachers = db
    .prepare("SELECT id, employee_code, first_name, last_name, staff_type, department, base_salary FROM teachers WHERE school_id = ? AND status = 'Active' ORDER BY id ASC")
    .all(schoolId) as Array<{
    id: number;
    employee_code: string;
    first_name: string;
    last_name: string;
    staff_type: string;
    department: string;
    base_salary: number;
  }>;
  const teachingStaff = allTeachers.filter((t) => t.staff_type === 'Teaching');

  // 3. Seed 112 Active Students across ALL 10 levels + 12 Passed Out Alumni Students = 124 Students Total
  const firstNamesMale = ['Kofi', 'Kwame', 'Yaw', 'Kwabena', 'Kwadwo', 'Kojo', 'Fiifi', 'Nii', 'Selorm', 'Delali', 'Ebo', 'Paa', 'Samuel', 'Daniel', 'Joseph', 'Michael', 'David', 'Prince', 'Isaac', 'Gideon', 'Emmanuel', 'Caleb', 'Nathan', 'Joshua'];
  const firstNamesFemale = ['Abena', 'Akua', 'Yaa', 'Afia', 'Ama', 'Efua', 'Adwoa', 'Esi', 'Kafui', 'Dzifa', 'Naa', 'Akosua', 'Grace', 'Mercy', 'Abigail', 'Faith', 'Hannah', 'Beatrice', 'Miriam', 'Nadia', 'Priscilla', 'Rebecca', 'Esther', 'Lydia'];
  const lastNames = ['Mensah', 'Owusu', 'Boateng', 'Osei', 'Appiah', 'Asante', 'Adjei', 'Tetteh', 'Amponsah', 'Amoako', 'Agyeman', 'Bonsu', 'Quartey', 'Nartey', 'Annan', 'Sarpong', 'Darko', 'Frimpong', 'Boadi', 'Yeboah', 'Kumi', 'Antwi', 'Aryee', 'Lartey', 'Addo', 'Donkor', 'Adom', 'Danso'];
  const neighborhoods = ['East Legon', 'Cantonments', 'Airport Residential', 'Labone', 'Osu', 'Ridge', 'Roman Ridge', 'Spintex', 'Tema Comm. 11', 'Dzorwulu', 'Abelemkpe', 'Dansoman'];
  const bloodGroups = ['O+', 'A+', 'B+', 'AB+', 'O-', 'A-'];
  const gradeConfig: Array<{ grade: string; count: number; birthYear: number }> = [
    { grade: 'KG 1', count: 10, birthYear: 2021 },
    { grade: 'KG 2', count: 10, birthYear: 2020 },
    { grade: 'Basic 1', count: 11, birthYear: 2019 },
    { grade: 'Basic 2', count: 11, birthYear: 2018 },
    { grade: 'Basic 3', count: 11, birthYear: 2017 },
    { grade: 'Basic 4', count: 12, birthYear: 2016 },
    { grade: 'Basic 5', count: 12, birthYear: 2015 },
    { grade: 'Basic 6', count: 12, birthYear: 2014 },
    { grade: 'JHS 1', count: 11, birthYear: 2013 },
    { grade: 'JHS 2', count: 11, birthYear: 2012 },
    { grade: 'JHS 3', count: 11, birthYear: 2011 },
  ];

  const findStudentByCode = db.prepare('SELECT id FROM students WHERE school_id = ? AND student_code = ?');
  const insertStudent = db.prepare(`
    INSERT INTO students (
      school_id, student_code, admission_form_no, roll_no, first_name, last_name, email, phone, alt_phone,
      date_of_birth, gender, blood_group, grade_level, section, guardian_name, mother_name, guardian_phone,
      address, district, state_region, transport_fee, enrollment_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let seq = 1010;
  for (let gIdx = 0; gIdx < gradeConfig.length; gIdx++) {
    const cfg = gradeConfig[gIdx];
    for (let i = 1; i <= cfg.count; i++) {
      seq++;
      const code = `ADM-26-${seq}`;
      if (findStudentByCode.get(schoolId, code)) continue;
      const isFemale = (seq + i) % 2 === 0;
      const fname = isFemale
        ? firstNamesFemale[(seq + gIdx * 3) % firstNamesFemale.length]
        : firstNamesMale[(seq + gIdx * 5) % firstNamesMale.length];
      const lname = lastNames[(seq * 7 + i * 3) % lastNames.length];
      const guardFirst = (i % 2 === 0 ? firstNamesMale : firstNamesFemale)[(seq + 4) % 20];
      const motherFirst = firstNamesFemale[(seq + 9) % firstNamesFemale.length];
      const dobMonth = String(((seq + i) % 12) + 1).padStart(2, '0');
      const dobDay = String(((seq * 3 + i) % 27) + 1).padStart(2, '0');
      const section = i % 3 === 0 ? 'B' : 'A';
      const hood = neighborhoods[(seq + i) % neighborhoods.length];
      const phoneMid = String(210 + (seq % 700)).padStart(3, '0');
      const phoneTail = String(1000 + ((seq * 13) % 8900)).padStart(4, '0');
      const transportFee = seq % 3 === 0 ? 450 : 0;

      insertStudent.run(
        schoolId,
        code,
        `FORM-26-${seq - 1000}`,
        i + 10,
        fname,
        lname,
        `${fname.toLowerCase()}.${lname.toLowerCase()}${seq}@student.northbridge.edu`,
        `054-${phoneMid}-${phoneTail}`,
        `024-${phoneMid}-${phoneTail}`,
        `${cfg.birthYear}-${dobMonth}-${dobDay}`,
        isFemale ? 'Female' : 'Male',
        bloodGroups[(seq + i) % bloodGroups.length],
        cfg.grade,
        section,
        `${guardFirst} ${lname}`,
        `${motherFirst} ${lname}`,
        `024-${phoneMid}-${phoneTail}`,
        `${10 + (seq % 140)} ${hood} Avenue`,
        'Accra Metro',
        'Greater Accra',
        transportFee,
        '2024-09-02',
        'Active'
      );
    }
  }

  // Also seed 12 Alumni / Graduated ("Passed Out") students for Passed Out Archive & Alumni Transcript requests
  for (let a = 1; a <= 12; a++) {
    const code = `ALU-25-0${String(a).padStart(2, '0')}`;
    if (findStudentByCode.get(schoolId, code)) continue;
    const isFemale = a % 2 === 1;
    const fname = isFemale ? firstNamesFemale[(a * 2) % firstNamesFemale.length] : firstNamesMale[(a * 3) % firstNamesMale.length];
    const lname = lastNames[(a * 5 + 2) % lastNames.length];
    insertStudent.run(
      schoolId,
      code,
      `FORM-22-${100 + a}`,
      a,
      fname,
      lname,
      `${fname.toLowerCase()}.${lname.toLowerCase()}.alu${a}@alumni.northbridge.edu`,
      `054-800-01${String(a).padStart(2, '0')}`,
      `024-800-01${String(a).padStart(2, '0')}`,
      `2010-${String((a % 12) + 1).padStart(2, '0')}-14`,
      isFemale ? 'Female' : 'Male',
      bloodGroups[a % bloodGroups.length],
      'JHS 3',
      'A',
      `Mr. ${lname}`,
      `Mrs. ${lname}`,
      `024-800-01${String(a).padStart(2, '0')}`,
      `${20 + a} Cantonments Link, Accra`,
      'Accra Metro',
      'Greater Accra',
      0,
      '2022-09-05',
      'Graduated'
    );
  }

  const activeStudents = db
    .prepare("SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND is_archived = 0 AND status = 'Active' ORDER BY id ASC")
    .all(schoolId) as Array<{ id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string }>;
  const graduatedStudents = db
    .prepare("SELECT id, student_code, first_name, last_name, grade_level, section FROM students WHERE school_id = ? AND status = 'Graduated' ORDER BY id ASC")
    .all(schoolId) as Array<{ id: number; student_code: string; first_name: string; last_name: string; grade_level: string; section: string }>;

  // 4. Seed Multi-Grade Courses & Active Class Timetables (Mon - Fri)
  const findCourse = db.prepare('SELECT id FROM courses WHERE school_id = ? AND course_code = ?');
  const insertCourse = db.prepare(`
    INSERT INTO courses (school_id, course_code, title, department, grade_level, teacher_id, room, schedule, capacity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const extraCourses: Array<[string, string, string, string, number, string, string, number]> = [
    ['ENG-501', 'English Language', 'Languages', 'Basic 5', teachingStaff[1]?.id || allTeachers[0].id, 'Room 5A', 'Mon / Wed / Fri · 08:00', 35],
    ['MATH-501', 'Mathematics', 'Mathematics', 'Basic 5', teachingStaff[0]?.id || allTeachers[0].id, 'Room 5A', 'Mon - Fri · 09:00', 35],
    ['SCI-501', 'Integrated Science', 'Sciences', 'Basic 5', teachingStaff[2]?.id || allTeachers[0].id, 'Science Lab 1', 'Tue / Thu · 10:15', 35],
    ['COMP-501', 'Computing & Scratch', 'Computing', 'Basic 5', teachingStaff[3]?.id || allTeachers[0].id, 'ICT Lab', 'Wed · 11:30', 35],
    ['ENG-601', 'English Language', 'Languages', 'Basic 6', teachingStaff[5]?.id || allTeachers[0].id, 'Room 6A', 'Mon / Thu · 08:00', 35],
    ['MATH-601', 'Mathematics', 'Mathematics', 'Basic 6', teachingStaff[9]?.id || allTeachers[0].id, 'Room 6A', 'Mon / Wed / Fri · 09:00', 35],
    ['SCI-601', 'Integrated Science', 'Sciences', 'Basic 6', teachingStaff[7]?.id || allTeachers[0].id, 'Science Lab 1', 'Tue / Fri · 10:30', 35],
    ['MATH-701', 'JHS Mathematics', 'Mathematics', 'JHS 1', teachingStaff[5]?.id || allTeachers[0].id, 'JHS 1A', 'Mon - Thu · 08:00', 35],
    ['ENG-701', 'JHS English Language', 'Languages', 'JHS 1', teachingStaff[6]?.id || allTeachers[0].id, 'JHS 1A', 'Mon - Thu · 09:10', 35],
    ['SCI-701', 'JHS Integrated Science', 'Sciences', 'JHS 1', teachingStaff[7]?.id || allTeachers[0].id, 'Science Lab 2', 'Tue / Thu · 10:30', 35],
    ['SOC-701', 'Social Studies', 'Humanities', 'JHS 1', teachingStaff[9]?.id || allTeachers[0].id, 'JHS 1A', 'Wed / Fri · 11:30', 35],
    ['COMP-701', 'Computing & Web Skills', 'Computing', 'JHS 1', teachingStaff[11]?.id || allTeachers[0].id, 'ICT Lab', 'Thu · 13:00', 35],
    ['MATH-801', 'JHS 2 Mathematics', 'Mathematics', 'JHS 2', teachingStaff[5]?.id || allTeachers[0].id, 'JHS 2A', 'Mon / Wed / Fri · 08:00', 35],
    ['SCI-801', 'JHS 2 Integrated Science', 'Sciences', 'JHS 2', teachingStaff[7]?.id || allTeachers[0].id, 'Science Lab 2', 'Tue / Thu · 09:10', 35],
    ['ENG-801', 'JHS 2 English & Literature', 'Languages', 'JHS 2', teachingStaff[6]?.id || allTeachers[0].id, 'JHS 2A', 'Mon / Tue · 11:30', 35],
    ['MATH-901', 'BECE Core Mathematics', 'Mathematics', 'JHS 3', teachingStaff[5]?.id || allTeachers[0].id, 'JHS 3A', 'Mon - Fri · 08:00', 35],
    ['ENG-901', 'BECE English Language', 'Languages', 'JHS 3', teachingStaff[6]?.id || allTeachers[0].id, 'JHS 3A', 'Mon - Thu · 09:10', 35],
    ['SCI-901', 'BECE Integrated Science', 'Sciences', 'JHS 3', teachingStaff[7]?.id || allTeachers[0].id, 'Science Lab 2', 'Tue / Thu · 10:30', 35],
    ['SOC-901', 'BECE Social Studies', 'Humanities', 'JHS 3', teachingStaff[9]?.id || allTeachers[0].id, 'JHS 3A', 'Wed / Fri · 11:30', 35],
    ['FRN-901', 'French Language', 'Languages', 'JHS 3', teachingStaff[12]?.id || allTeachers[0].id, 'JHS 3A', 'Fri · 13:00', 35],
  ];
  for (const c of extraCourses) {
    if (!findCourse.get(schoolId, c[0])) {
      insertCourse.run(schoolId, ...c);
    }
  }
  const allCourses = db
    .prepare('SELECT id, course_code, title, grade_level, teacher_id, room FROM courses WHERE school_id = ? ORDER BY id ASC')
    .all(schoolId) as Array<{ id: number; course_code: string; title: string; grade_level: string; teacher_id: number | null; room: string }>;

  // Seed comprehensive Mon–Fri timetables across key grades
  const ttCount = (db.prepare('SELECT COUNT(*) as c FROM timetables WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (ttCount < 15) {
    const insertTT = db.prepare(`
      INSERT INTO timetables (school_id, day_of_week, period_label, start_time, end_time, class_name, course_id, teacher_id, room)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const slots = [
      { label: 'Period 1', start: '08:00', end: '09:00' },
      { label: 'Period 2', start: '09:10', end: '10:10' },
      { label: 'Period 3', start: '10:30', end: '11:30' },
      { label: 'Period 4', start: '11:45', end: '12:45' },
    ];
    for (const grade of ['Basic 4', 'Basic 5', 'Basic 6', 'JHS 1', 'JHS 2', 'JHS 3']) {
      const gradeCourses = allCourses.filter((c) => c.grade_level === grade);
      if (gradeCourses.length === 0) continue;
      for (let dIdx = 0; dIdx < days.length; dIdx++) {
        for (let sIdx = 0; sIdx < slots.length; sIdx++) {
          const course = gradeCourses[(dIdx + sIdx) % gradeCourses.length];
          const exists = db
            .prepare('SELECT id FROM timetables WHERE school_id = ? AND day_of_week = ? AND period_label = ? AND class_name = ?')
            .get(schoolId, days[dIdx], slots[sIdx].label, grade);
          if (!exists) {
            insertTT.run(
              schoolId,
              days[dIdx],
              slots[sIdx].label,
              slots[sIdx].start,
              slots[sIdx].end,
              grade,
              course.id,
              course.teacher_id || teachingStaff[0]?.id || null,
              course.room || `${grade} Hall`
            );
          }
        }
      }
    }
  }

  // 5. Enrollments + Multi-Term Grades (Term 1, Term 2, Term 3) for Transcripts & Results
  const checkEnroll = db.prepare('SELECT id FROM enrollments WHERE school_id = ? AND student_id = ? AND course_id = ?');
  const insertEnroll = db.prepare('INSERT INTO enrollments (school_id, student_id, course_id, enrolled_at) VALUES (?, ?, ?, ?)');
  const checkGrade = db.prepare('SELECT id FROM grades WHERE school_id = ? AND student_id = ? AND course_id = ? AND term = ? AND is_archived = 0');
  const insertGrade = db.prepare(`
    INSERT INTO grades (school_id, student_id, course_id, assessment_name, term, class_score, exam_score, score, max_score, letter_grade, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 100, ?, ?)
  `);

  db.transaction(() => {
    const basic4Courses = allCourses.filter((c) => c.grade_level === 'Basic 4');
    const jhs3Courses = allCourses.filter((c) => c.grade_level === 'JHS 3');

    // Enroll and grade active students
    for (let sIdx = 0; sIdx < activeStudents.length; sIdx++) {
      const stu = activeStudents[sIdx];
      let stuCourses = allCourses.filter((c) => c.grade_level === stu.grade_level);
      if (stuCourses.length === 0) stuCourses = basic4Courses.slice(0, 4);

      for (let cIdx = 0; cIdx < stuCourses.length; cIdx++) {
        const course = stuCourses[cIdx];
        if (!checkEnroll.get(schoolId, stu.id, course.id)) {
          insertEnroll.run(schoolId, stu.id, course.id, '2025-09-08');
        }
        // Populate Term 1 and Term 2 marks across students for multi-term transcripts & analytics
        for (const termName of ['Term 1', 'Term 2']) {
          if (!checkGrade.get(schoolId, stu.id, course.id, termName)) {
            const r1 = deterministicRand(stu.id * 17 + course.id * 31 + (termName === 'Term 1' ? 3 : 7));
            const r2 = deterministicRand(stu.id * 29 + course.id * 13 + (termName === 'Term 1' ? 5 : 11));
            const cls = Math.round((19 + r1 * 10.5) * 10) / 10; // 19.0 - 29.5 / 30
            const exm = Math.round((41 + r2 * 27.5) * 10) / 10; // 41.0 - 68.5 / 70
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
              termName === 'Term 1' ? '2025-12-12' : formatDateOffset(-3)
            );
          }
        }
      }
    }

    // Give Graduated Alumni students multi-term historical grades across Term 1, Term 2, Term 3 so Alumni Transcripts are rich
    for (const alu of graduatedStudents) {
      const coursesToGrade = jhs3Courses.length >= 4 ? jhs3Courses : allCourses.slice(0, 5);
      for (const course of coursesToGrade) {
        for (const termName of ['Term 1', 'Term 2', 'Term 3']) {
          if (!checkGrade.get(schoolId, alu.id, course.id, termName)) {
            const r1 = deterministicRand(alu.id * 19 + course.id * 7 + termName.length);
            const r2 = deterministicRand(alu.id * 23 + course.id * 11 + termName.charCodeAt(5));
            const cls = Math.round((21 + r1 * 8.5) * 10) / 10;
            const exm = Math.round((46 + r2 * 22.5) * 10) / 10;
            const total = Math.min(100, Math.round((cls + exm) * 10) / 10);
            insertGrade.run(schoolId, alu.id, course.id, 'BECE Mock & Terminal Assessment', termName, cls, exm, total, computeLetterGrade(total, 100), '2025-07-18');
          }
        }
      }
    }
  })();

  // 6. Student Attendance (Today + 14 School Days) & Staff Attendance (Today + Past Week)
  const checkAtt = db.prepare('SELECT id FROM attendance WHERE school_id = ? AND student_id = ? AND date = ? LIMIT 1');
  const insertAtt = db.prepare('INSERT INTO attendance (school_id, student_id, course_id, date, status, remarks) VALUES (?, ?, ?, ?, ?, ?)');
  const fallbackCourseId = allCourses[0]?.id || null;

  db.transaction(() => {
    for (let dayOffset = -12; dayOffset <= 0; dayOffset++) {
      const d = new Date();
      d.setDate(d.getDate() + dayOffset);
      if (dayOffset !== 0 && (d.getDay() === 0 || d.getDay() === 6)) continue;
      const dateStr = d.toISOString().slice(0, 10);
      for (let i = 0; i < activeStudents.length; i++) {
        const stu = activeStudents[i];
        if (checkAtt.get(schoolId, stu.id, dateStr)) continue;
        const r = deterministicRand(stu.id * 13 + dayOffset * 7);
        let status = 'Present';
        let remarks = '';
        if (r > 0.945) {
          status = 'Absent';
          remarks = 'Guardian excused / unwell';
        } else if (r > 0.90) {
          status = 'Late';
          remarks = 'Arrived 15 mins after morning assembly';
        }
        insertAtt.run(schoolId, stu.id, fallbackCourseId, dateStr, status, remarks);
      }
    }

    const checkStaffAtt = db.prepare('SELECT id FROM staff_attendance WHERE school_id = ? AND teacher_id = ? AND date = ?');
    const insertStaffAtt = db.prepare(`
      INSERT INTO staff_attendance (school_id, teacher_id, date, status, check_in_time, check_out_time, sign_method, remarks)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let dayOffset = -7; dayOffset <= 0; dayOffset++) {
      const d = new Date();
      d.setDate(d.getDate() + dayOffset);
      if (dayOffset !== 0 && (d.getDay() === 0 || d.getDay() === 6)) continue;
      const dateStr = d.toISOString().slice(0, 10);
      for (const staff of allTeachers) {
        if (checkStaffAtt.get(schoolId, staff.id, dateStr)) continue;
        const r = deterministicRand(staff.id * 11 + dayOffset * 5);
        const status = r > 0.94 ? 'Late' : 'Present';
        const checkIn = status === 'Late' ? '08:12' : '07:28';
        insertStaffAtt.run(schoolId, staff.id, dateStr, status, checkIn, dayOffset === 0 ? '' : '15:30', 'Biometric / QR', status === 'Late' ? 'Traffic along Ring Road' : 'On time');
      }
    }
  })();

  // 7. Fee Structures + 120+ Tuition Payment History Invoices (Paid / Pending / Overdue) + Payroll + Expenses
  const feeStructuresByGrade: Array<[string, string, number]> = [
    ['KG 1', 'Kindergarten Early Years Tuition & Care', 920],
    ['KG 2', 'Kindergarten Activity & Readiness Fee', 950],
    ['Basic 1', 'Lower Primary Tuition & Literacy Kit', 1100],
    ['Basic 2', 'Lower Primary Tuition & Learning Materials', 1100],
    ['Basic 3', 'Lower Primary Tuition & Science Practicals', 1150],
    ['Basic 4', 'Upper Primary Tuition & Learning Materials', 1200],
    ['Basic 5', 'Upper Primary Tuition & STEM Workbook Levy', 1250],
    ['Basic 6', 'Primary 6 Exam Prep & Tuition Package', 1350],
    ['JHS 1', 'JHS Tuition & Lab Practicals Levy', 1550],
    ['JHS 2', 'JHS Tuition & Computing Workshop Levy', 1600],
    ['JHS 3', 'BECE Candidate Mock, Tuition & Registration', 1750],
  ];
  for (const [grade, name, amt] of feeStructuresByGrade) {
    const exists = db.prepare('SELECT id FROM fee_structures WHERE school_id = ? AND grade_level = ? AND fee_name = ?').get(schoolId, grade, name);
    if (!exists) {
      db.prepare('INSERT INTO fee_structures (school_id, grade_level, fee_name, amount, frequency) VALUES (?, ?, ?, ?, ?)').run(schoolId, grade, name, amt, 'Per Term');
    }
  }

  const checkInv = db.prepare('SELECT id FROM fee_invoices WHERE school_id = ? AND invoice_number = ?');
  const insertInv = db.prepare(`
    INSERT INTO fee_invoices (school_id, invoice_number, student_id, description, amount, due_date, status, paid_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    for (let i = 0; i < activeStudents.length; i++) {
      const stu = activeStudents[i];
      const invNum = `INV-26-${String(2001 + i).padStart(4, '0')}`;
      if (checkInv.get(schoolId, invNum)) continue;
      const baseAmt = stu.grade_level.startsWith('KG')
        ? 950
        : stu.grade_level.startsWith('JHS')
        ? 1600
        : 1250;
      const r = deterministicRand(stu.id * 37);
      let status = 'Paid';
      let paidAt: string | null = formatDateOffset(-(i % 25) - 2);
      let dueDate = formatDateOffset(-10);
      if (r > 0.80) {
        status = 'Overdue';
        paidAt = null;
        dueDate = formatDateOffset(-((i % 14) + 2));
      } else if (r > 0.64) {
        status = 'Pending';
        paidAt = null;
        dueDate = formatDateOffset((i % 18) + 3);
      }
      insertInv.run(schoolId, invNum, stu.id, `Term 2 ${stu.grade_level} Consolidated Tuition & Academic Levy`, baseAmt, dueDate, status, paidAt);
    }

    // Seed Payroll Records for all 22 staff
    const payMonth = new Date().toISOString().slice(0, 7);
    const checkPay = db.prepare('SELECT id FROM payroll_records WHERE school_id = ? AND teacher_id = ? AND pay_month = ? AND is_archived = 0');
    const insertPay = db.prepare(`
      INSERT INTO payroll_records (school_id, teacher_id, pay_month, basic_salary, allowances, deductions, net_pay, status, paid_at, attendance_days_worked, overtime_hours, overtime_pay)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (let i = 0; i < allTeachers.length; i++) {
      const t = allTeachers[i];
      if (checkPay.get(schoolId, t.id, payMonth)) continue;
      const allow = 280;
      const ded = 140;
      const otHours = i % 3 === 0 ? 4 : 0;
      const otPay = otHours * 25;
      const net = t.base_salary + allow + otPay - ded;
      const paid = i < 16 ? 'Paid' : 'Pending';
      insertPay.run(schoolId, t.id, payMonth, t.base_salary, allow, ded, net, paid, paid === 'Paid' ? formatDateOffset(-1) : null, 20, otHours, otPay);
    }

    // Seed Additional Operational Expenses
    const extraExpenses: Array<[string, string, string, number, number, string]> = [
      ['EXP-2026-04', 'Maintenance', 'Classroom Ceiling Fans & Electrical Servicing (Block B)', 1450, -14, 'VoltEdge Electricals Ltd'],
      ['EXP-2026-05', 'ICT & Internet', 'Campus Fiber Broadband Quarterly Subscription', 1200, -9, 'Telecel Enterprise Ghana'],
      ['EXP-2026-06', 'Library', 'NaCCA Curriculum Textbooks & Reference Sets Procurement', 2850, -7, 'Sedco Publishing Accra'],
      ['EXP-2026-07', 'Sanitation & Infirmary', 'Infirmary Medical Restock & Campus Disinfectants', 680, -4, 'Ernest Chemists Ltd'],
      ['EXP-2026-08', 'Sports & Co-Curricular', 'Inter-House Athletics Jerseys & First Aid Kits', 940, -2, 'Accra Sports Outfitters'],
    ];
    for (const [v, cat, desc, amt, offset, paidTo] of extraExpenses) {
      if (!db.prepare('SELECT id FROM expenses WHERE school_id = ? AND voucher_no = ?').get(schoolId, v)) {
        db.prepare('INSERT INTO expenses (school_id, voucher_no, category, description, amount, expense_date, paid_to) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
          schoolId,
          v,
          cat,
          desc,
          amt,
          formatDateOffset(offset),
          paidTo
        );
      }
    }
  })();

  // 8. Seed Sample Library Inventory (25 Books + Loans)
  const libraryInventory: Array<[string, string, string, string, number, number, string]> = [
    ['978-9988-101-01', 'NaCCA Primary English Reader Book 4', 'Prof. E. Dolphyne', 'Textbook', 40, 34, 'Shelf A2'],
    ['978-9988-101-02', 'Integrated Science for Basic Schools Vol. 5', 'Dr. K. Yankson', 'Science', 35, 31, 'Shelf C1'],
    ['978-9988-101-03', 'JHS Core Mathematics Mastery Guide', 'M. Osei-Bonsu', 'Mathematics', 45, 38, 'Shelf B4'],
    ['978-9988-101-04', 'Social Studies & Ghanaian Heritage JHS 1–3', 'N. K. Boateng', 'Humanities', 30, 27, 'Shelf D2'],
    ['978-9988-101-05', 'Things Fall Apart (School Edition)', 'Chinua Achebe', 'Literature', 28, 22, 'Shelf A4'],
    ['978-9988-101-06', 'The Marriage of Anansewa', 'Efua T. Sutherland', 'Literature', 25, 20, 'Shelf A3'],
    ['978-9988-101-07', 'Ghana Junior Atlas & Cartography', 'Macmillan Education', 'Reference', 22, 19, 'Shelf R1'],
    ['978-9988-101-08', 'Computing & Python Fundamentals for JHS', 'D. Kulkarni', 'Computing', 32, 26, 'Shelf E1'],
    ['978-9988-101-09', 'Akan Twi Orthography & Proverbs Workbook', 'J. A. Anyidoho', 'Languages', 24, 21, 'Shelf A5'],
    ['978-9988-101-10', 'Creative Arts & Crafts Studio Manual', 'I. Darko', 'Arts', 18, 16, 'Shelf F2'],
    ['978-9988-101-11', 'Early Phonics & Picture Reading KG 1–2', 'A. Boadi', 'Early Years', 36, 33, 'Shelf K1'],
    ['978-9988-101-12', 'Oxford Advanced Learner Dictionary (10th Ed.)', 'Oxford Press', 'Reference', 20, 17, 'Shelf R2'],
    ['978-9988-101-13', 'BECE Past Questions & Worked Solutions (2018–2025)', 'WAEC Prep Ghana', 'Exam Prep', 50, 41, 'Shelf B1'],
    ['978-9988-101-14', 'First Aid & Adolescent Health Handbook', 'Ghana Health Service', 'Health', 14, 13, 'Shelf H1'],
    ['978-9988-101-15', 'French Made Easy for Basic & JHS Learners', 'B. Adomako', 'Languages', 26, 23, 'Shelf A6'],
    ['978-9988-101-16', 'Environmental Science & Climate Action', 'UNESCO Press', 'Science', 18, 17, 'Shelf C3'],
    ['978-9988-101-17', 'Junior Encyclopedia of World History', 'DK Publishing', 'Reference', 12, 11, 'Shelf R3'],
    ['978-9988-101-18', 'Storytelling Across West Africa', 'Ama Ata Aidoo', 'Literature', 20, 18, 'Shelf A3'],
    ['978-9988-101-19', 'Religious & Moral Education Living Values', 'N. Agyemang', 'Humanities', 28, 26, 'Shelf D3'],
    ['978-9988-101-20', 'Mental Arithmetic & Olympiad Puzzles', 'C. Amankwah', 'Mathematics', 22, 19, 'Shelf B3'],
    ['978-9988-101-21', 'Robotics & Micro:bit Starter Guide', 'J. Tettey', 'Computing', 16, 14, 'Shelf E2'],
    ['978-9988-101-22', 'Agricultural Science & School Gardening', 'K. Mensah-Bonsu', 'Science', 20, 19, 'Shelf C4'],
    ['978-9988-101-23', 'Civics, Constitution & Citizenship', 'NCCE Ghana', 'Humanities', 25, 24, 'Shelf D4'],
  ];

  const bookIds: number[] = [];
  for (const b of libraryInventory) {
    const existing = db.prepare('SELECT id FROM library_books WHERE school_id = ? AND isbn = ?').get(schoolId, b[0]) as { id: number } | undefined;
    if (existing) {
      bookIds.push(existing.id);
    } else {
      const info = db
        .prepare('INSERT INTO library_books (school_id, isbn, title, author, category, total_copies, available_copies, shelf_location) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(schoolId, ...b);
      bookIds.push(Number(info.lastInsertRowid));
    }
  }

  const existingLoanCount = (db.prepare('SELECT COUNT(*) as c FROM library_loans WHERE school_id = ?').get(schoolId) as { c: number }).c;
  if (existingLoanCount < 10 && bookIds.length >= 10) {
    const insLoan = db.prepare('INSERT INTO library_loans (school_id, book_id, student_id, issued_date, due_date, returned_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 12; i++) {
      const stu = activeStudents[(i * 7) % activeStudents.length];
      const bookId = bookIds[i % bookIds.length];
      const isReturned = i % 3 === 0;
      const isOverdue = !isReturned && i % 4 === 1;
      insLoan.run(
        schoolId,
        bookId,
        stu.id,
        formatDateOffset(-(18 - i)),
        isOverdue ? formatDateOffset(-2) : formatDateOffset(7 + i),
        isReturned ? formatDateOffset(-1) : null,
        isReturned ? 'Returned' : isOverdue ? 'Overdue' : 'Issued'
      );
    }
  }

  // 9. Transport Routes, Hostel Rooms, Inventory Items, Transcript Requests
  if ((db.prepare('SELECT COUNT(*) as c FROM transport_routes WHERE school_id = ?').get(schoolId) as { c: number }).c < 3) {
    const r2 = db
      .prepare('INSERT INTO transport_routes (school_id, route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(schoolId, 'Spintex – Airport Residential Shuttle', 'GE-7140-25', 'Kwasi Boateng', '024-880-2233', 'Manet · Palace Mall · Airport Shell · Campus', 450, 34);
    const r3 = db
      .prepare('INSERT INTO transport_routes (school_id, route_name, vehicle_no, driver_name, driver_phone, stops, term_fee, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(schoolId, 'Tema – Ridge Coastal Express', 'GR-5912-23', 'Kojo Darko', '024-880-3344', 'Tema Comm. 11 · Tetteh Quarshie · Ridge · Campus', 500, 30);
    for (let i = 0; i < 8; i++) {
      const stu = activeStudents[(i * 9) % activeStudents.length];
      db.prepare('INSERT INTO transport_assignments (school_id, route_id, student_id, pickup_stop) VALUES (?, ?, ?, ?)').run(
        schoolId,
        i % 2 === 0 ? Number(r2.lastInsertRowid) : Number(r3.lastInsertRowid),
        stu.id,
        i % 2 === 0 ? 'Airport Shell Stop' : 'Tetteh Quarshie Interchange'
      );
    }
  }

  if ((db.prepare('SELECT COUNT(*) as c FROM hostel_rooms WHERE school_id = ?').get(schoolId) as { c: number }).c < 3) {
    const hr2 = db
      .prepare('INSERT INTO hostel_rooms (school_id, hostel_name, room_no, gender_group, capacity, term_fee, warden_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(schoolId, 'Nkrumah Leadership Hall', 'NL-204', 'Boys', 6, 850, 'Mr. Richard Nartey');
    const hr3 = db
      .prepare('INSERT INTO hostel_rooms (school_id, hostel_name, room_no, gender_group, capacity, term_fee, warden_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(schoolId, 'Efua Sutherland Residence', 'ES-108', 'Girls', 6, 850, 'Mrs. Comfort Boateng');
    const jhsStu = activeStudents.filter((s) => s.grade_level.startsWith('JHS'));
    jhsStu.slice(0, 6).forEach((stu, idx) => {
      db.prepare('INSERT INTO hostel_allocations (school_id, room_id, student_id, bed_no) VALUES (?, ?, ?, ?)').run(
        schoolId,
        idx % 2 === 0 ? Number(hr2.lastInsertRowid) : Number(hr3.lastInsertRowid),
        stu.id,
        `Bed ${String.fromCharCode(65 + idx)}1`
      );
    });
  }

  // Sample Transcript Requests (Active + Alumni)
  const adminUser = db.prepare("SELECT id FROM users WHERE school_id = ? AND role = 'admin' LIMIT 1").get(schoolId) as { id: number } | undefined;
  const studentUser = db.prepare("SELECT id FROM users WHERE school_id = ? AND role = 'student' LIMIT 1").get(schoolId) as { id: number } | undefined;
  if ((db.prepare('SELECT COUNT(*) as c FROM transcript_requests WHERE school_id = ?').get(schoolId) as { c: number }).c < 3) {
    const insTr = db.prepare(
      `INSERT INTO transcript_requests (school_id, user_id, requester_name, student_code, document_type, destination, delivery_method, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insTr.run(
      schoolId,
      studentUser?.id || adminUser?.id || 1,
      'Cassandra Owusu Nyarko',
      'ADM-26-1001',
      'Official Transcript',
      'Presbyterian Boys’ Secondary School (Admissions Office)',
      'PDF Download',
      'Issued',
      'Verified multi-term academic record stamped by Academic Registrar.'
    );
    if (graduatedStudents[0]) {
      insTr.run(
        schoolId,
        adminUser?.id || 1,
        `${graduatedStudents[0].first_name} ${graduatedStudents[0].last_name} (Alumni)`,
        graduatedStudents[0].student_code,
        'Official Transcript',
        'Achimota Senior High School / Scholarship Board',
        'PDF Download',
        'Ready',
        'Completed JHS 3 BECE graduate record ready for official PDF download.'
      );
    }
    if (graduatedStudents[1]) {
      insTr.run(
        schoolId,
        adminUser?.id || 1,
        `${graduatedStudents[1].first_name} ${graduatedStudents[1].last_name} (Alumni)`,
        graduatedStudents[1].student_code,
        'Transfer Certificate',
        'Wesley Girls High School Registrar',
        'Sealed Hardcopy',
        'Pending',
        'Alumni requested signed sealed transcript & conduct attestation.'
      );
    }
  }

  // Ensure Cassandra Owusu's transcript row has her real ADM-26-1001 student code if older seed had STU-2026-001
  db.prepare("UPDATE transcript_requests SET student_code = 'ADM-26-1001' WHERE school_id = ? AND student_code = 'STU-2026-001'").run(schoolId);

  const counts = {
    students_active: (db.prepare("SELECT COUNT(*) as c FROM students WHERE school_id = ? AND status = 'Active' AND is_archived = 0").get(schoolId) as { c: number }).c,
    students_alumni: (db.prepare("SELECT COUNT(*) as c FROM students WHERE school_id = ? AND status = 'Graduated'").get(schoolId) as { c: number }).c,
    teachers: (db.prepare("SELECT COUNT(*) as c FROM teachers WHERE school_id = ? AND status = 'Active'").get(schoolId) as { c: number }).c,
    courses: (db.prepare('SELECT COUNT(*) as c FROM courses WHERE school_id = ?').get(schoolId) as { c: number }).c,
    timetables: (db.prepare('SELECT COUNT(*) as c FROM timetables WHERE school_id = ?').get(schoolId) as { c: number }).c,
    attendance: (db.prepare('SELECT COUNT(*) as c FROM attendance WHERE school_id = ?').get(schoolId) as { c: number }).c,
    staff_attendance: (db.prepare('SELECT COUNT(*) as c FROM staff_attendance WHERE school_id = ?').get(schoolId) as { c: number }).c,
    grades: (db.prepare('SELECT COUNT(*) as c FROM grades WHERE school_id = ?').get(schoolId) as { c: number }).c,
    invoices: (db.prepare('SELECT COUNT(*) as c FROM fee_invoices WHERE school_id = ?').get(schoolId) as { c: number }).c,
    library_books: (db.prepare('SELECT COUNT(*) as c FROM library_books WHERE school_id = ?').get(schoolId) as { c: number }).c,
    library_loans: (db.prepare('SELECT COUNT(*) as c FROM library_loans WHERE school_id = ?').get(schoolId) as { c: number }).c,
    transcript_requests: (db.prepare('SELECT COUNT(*) as c FROM transcript_requests WHERE school_id = ?').get(schoolId) as { c: number }).c,
  };
  console.log('Comprehensive Demo Seed Complete:', JSON.stringify(counts, null, 2));
}

main();
