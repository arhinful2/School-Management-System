import React from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Building,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Lock,
  MessageSquare,
  QrCode,
  Receipt,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';

interface CampusScreenSimulatorProps {
  slideId: string;
  zoomMode?: boolean;
}

export function CampusScreenSimulator({ slideId, zoomMode = false }: CampusScreenSimulatorProps) {
  return (
    <div className={`w-full bg-[#faf8f3] text-slate-900 font-sans select-none overflow-hidden ${zoomMode ? 'p-4 sm:p-6' : 'p-3 sm:p-5'}`}>
      {/* Top Application Chrome Frame */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        {/* Browser / App Desktop Header */}
        <div className="px-3.5 py-2.5 bg-[#f5f2e9] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 mr-1">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </div>
            <div className="w-6 h-6 rounded-md bg-[#047857] text-white flex items-center justify-center font-bold text-[11px]">
              S
            </div>
            <span className="font-semibold text-slate-900 tracking-tight">Sirbus Northbridge Academy</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600 font-mono text-[11px]">Accra Campus</span>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-700 font-medium">
              Term 2 (2025/2026)
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[#047857] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
              <ShieldCheck className="w-3 h-3" /> Dedicated School Database
            </span>
          </div>
        </div>

        {/* Inner Module Viewport */}
        <div className="p-4 sm:p-5 bg-white space-y-4">
          {slideId === 'students_admissions' && <StudentsAdmissionsScreen />}
          {slideId === 'fees_accounts' && <FeesAccountsScreen />}
          {slideId === 'exams_reports' && <ExamsReportsScreen />}
          {slideId === 'attendance_timetable' && <AttendanceTimetableScreen />}
          {slideId === 'library_transport' && <LibraryTransportScreen />}
          {slideId === 'staff_payroll' && <StaffPayrollScreen />}
          {slideId === 'visitor_security' && <VisitorSecurityScreen />}
          {slideId === 'health_clinic' && <HealthClinicScreen />}
          {slideId === 'canteen_meals' && <CanteenMealsScreen />}
          {slideId === 'community_board' && <CommunityBoardScreen />}
        </div>
      </div>
    </div>
  );
}

/* 01. STUDENTS & ADMISSIONS */
function StudentsAdmissionsScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#047857]" />
            <span>Learner Directory &amp; Sibling Household Registry</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Creche, Nursery, KG 1–2, Basic 1–6, and JHS 1–3</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Filter: All Classes
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + New Admission
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Active Learners</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">482 Pupils</p>
          <p className="text-[10px] text-emerald-700 font-medium">100% Profile Complete</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Term 2 Admissions</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">34 Admitted</p>
          <p className="text-[10px] text-slate-500">Auto ADM Numbers</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Sibling Households</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">68 Families</p>
          <p className="text-[10px] text-emerald-700 font-medium">Unified Parent Login</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Photo ID Badges</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">482 Printed</p>
          <p className="text-[10px] text-emerald-700 font-medium">QR Barcodes Active</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Enrolled Pupil Register</span>
          <span className="font-mono text-[11px] text-slate-500">Showing 4 of 482</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Kwame Mensah</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1001</span>
              <span className="ml-2 px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-semibold">Basic 4A</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Guardian: Dr. Emmanuel Addo (0244-112-233) · Sibling: Akosua Addo (Basic 2)</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Enrolled &amp; Verified
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Akosua Addo</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1002</span>
              <span className="ml-2 px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-semibold">Basic 2</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Guardian: Dr. Emmanuel Addo (0244-112-233) · Sibling: Kwame Mensah (Basic 4A)</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Enrolled &amp; Verified
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Kofi Boateng</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1044</span>
              <span className="ml-2 px-1.5 py-0.5 bg-sky-50 text-sky-800 border border-sky-200 rounded text-[10px] font-semibold">JHS 2</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Guardian: Mrs. Lydia Boateng (0208-445-566) · Primary Household Contact</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Enrolled &amp; Verified
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Efua Osei</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1089</span>
              <span className="ml-2 px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-semibold">Basic 6</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Guardian: Mr. Kwabena Osei (0553-889-911) · Sibling: Yaw Osei (KG 1)</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Enrolled &amp; Verified
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 02. FEES & ACCOUNTS */
function FeesAccountsScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#047857]" />
            <span>Bursar Tuition Counter &amp; Payment Ledger</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Cash, Bank Pay-in &amp; MTN / Telecel Mobile Money</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Defaulter Alerts
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + Quick Receipt
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Today Cashier Counter</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 6,450.00</p>
          <p className="text-[10px] text-emerald-700 font-medium">14 Receipts Signed</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Term 2 Total</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 148,920.00</p>
          <p className="text-[10px] text-emerald-700 font-medium">88.4% Recovered</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Mobile Money Total</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 94,500.00</p>
          <p className="text-[10px] text-slate-500">MTN MoMo / Telecel</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Defaulter Notices</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">142 Sent</p>
          <p className="text-[10px] text-emerald-700 font-medium">WhatsApp Billing Sync</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Recent Tuition Invoices &amp; Receipts</span>
          <span className="font-mono text-[11px] text-slate-500">All Amounts in Ghana Cedis (GH₵)</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Ama Serwaa · JHS 2</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">RC-2026-908</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Tuition &amp; ICT Levy · Paid GH₵ 1,450.00 (MTN Mobile Money) · Bal: GH₵ 0.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Settled · WhatsApp Sent
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Yaw Ofori · Basic 6</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">RC-2026-909</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Tuition &amp; Canteen · Paid GH₵ 800.00 (Cash at Counter) · Bal: GH₵ 400.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px] self-start sm:self-center">
              Part Payment Signed
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Efua Mensah · Basic 3</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">RC-2026-910</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Tuition Fee · Paid GH₵ 950.00 (GCB Bank Pay-in) · Bal: GH₵ 0.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Settled · Bank Verified
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 03. EXAMS & 30/70 REPORTS */
function ExamsReportsScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#047857]" />
            <span>NaCCA 30/70 SBA Broadsheet &amp; Terminal Reports</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Class Assessment (30%) + Terminal Exam (70%) with Tie-Aware Ranks</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-emerald-50 text-[#047857] border border-emerald-200 rounded-lg flex items-center gap-1">
            <Lock className="w-3 h-3" /> Grade Lock Active
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            Print A4 Reports
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Class Score Weight</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">30% SBA</p>
          <p className="text-[10px] text-slate-500">Classwork &amp; Homework</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Exam Score Weight</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">70% Exam</p>
          <p className="text-[10px] text-slate-500">End-of-Term Standard</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Class Average</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">84.6% Overall</p>
          <p className="text-[10px] text-emerald-700 font-medium">96.8% Pass Rate</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Headmaster Sign</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">Signed &amp; Sealed</p>
          <p className="text-[10px] text-emerald-700 font-medium">A4 PDF Transcripts</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Basic 5A Mathematics &amp; Science Broadsheet</span>
          <span className="font-mono text-[11px] text-slate-500">Tie-Aware Position Ranking</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">1st · Kwame Mensah</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1001</span>
              <p className="text-[11px] text-slate-600 mt-0.5">Mathematics: 29.5/30 + 68.0/70 = 97.5% (Grade 1) · Science: 28.0 + 67.0 = 95.0%</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Total 96.3% · Excellent
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">2nd · Akosua Addo</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1002</span>
              <p className="text-[11px] text-slate-600 mt-0.5">Mathematics: 28.0/30 + 66.0/70 = 94.0% (Grade 1) · Science: 29.0 + 64.0 = 93.0%</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Total 93.5% · Excellent
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">3rd · Nana Kwesi Gyasi</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ADM-26-1014</span>
              <p className="text-[11px] text-slate-600 mt-0.5">Mathematics: 27.0/30 + 63.0/70 = 90.0% (Grade 1) · Science: 26.5 + 63.5 = 90.0%</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Total 90.0% · Excellent
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 04. ATTENDANCE & TIMETABLE */
function AttendanceTimetableScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-[#047857]" />
            <span>Daily Morning Roll-Call &amp; Classroom Timetable</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Class Register with QR Badge Scan &amp; Period Allocation</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            30-Day Summary
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            Scan QR Roll-Call
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Today Attendance Rate</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">98.4% Present</p>
          <p className="text-[10px] text-emerald-700 font-medium">474 of 482 Checked In</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Recorded Lateness</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">5 Pupils</p>
          <p className="text-[10px] text-amber-700 font-medium">Flagged on Gate Scan</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Excused Absence</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">3 Pupils</p>
          <p className="text-[10px] text-slate-500">Parent Letter Verified</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Current Period</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">Period 2</p>
          <p className="text-[10px] text-emerald-700 font-medium">09:30 - 10:30 AM</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Active Morning Class Registers</span>
          <span className="font-mono text-[11px] text-slate-500">Live Period Allocations</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Basic 4A · 32/32 Present (100%)</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Class Teacher: Mr. Daniel Osei · Period: Mathematics (Algebra &amp; Geometry) · Roll-call marked 08:05 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              100% Present
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Basic 5B · 34/35 Present (97.1%)</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Class Teacher: Mrs. Grace Antwi · Period: Integrated Science (Plant Nutrition) · 1 Late (08:12 AM)</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px] self-start sm:self-center">
              1 Late Logged
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">JHS 1 · 28/29 Present (96.5%)</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Class Teacher: Mr. Samuel Mensah · Period: English Language (Grammar &amp; Essay) · 1 Excused</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold text-[11px] self-start sm:self-center">
              1 Excused Leave
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 05. LIBRARY & TRANSPORT */
function LibraryTransportScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#047857]" />
            <span>Library Textbook Circulation &amp; Campus Bus Fleet</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">ISBN Textbook Catalog &amp; Route Manifest Monitoring</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Fleet Manifest
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + Book Loan
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Catalogued Books</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">1,420 Titles</p>
          <p className="text-[10px] text-emerald-700 font-medium">NaCCA Approved List</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Active Book Loans</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">86 Borrowed</p>
          <p className="text-[10px] text-slate-500">Barcode Checked Out</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Campus Bus Routes</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">3 Active Routes</p>
          <p className="text-[10px] text-emerald-700 font-medium">East Legon, Airport, Madina</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Bus Commuters</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">114 Pupils</p>
          <p className="text-[10px] text-emerald-700 font-medium">Morning Drop Completed</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Active Book Circulation &amp; Fleet Routes</span>
          <span className="font-mono text-[11px] text-slate-500">Real-Time Status</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Gateway to English Book 4</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">ISBN-978-019</span>
              <p className="text-[11px] text-slate-500 mt-0.5">42 Available / 50 Total Copies · Borrower: Kojo Frimpong (Basic 4A) · Return Due: 14 Oct 2026</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Active Loan
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Route 1: East Legon &amp; Shiashie</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Toyota Coaster #GR-4412-24</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Driver: Uncle Mensah · 32 Pupils Onboard · Morning Drop-Off Cleared at 07:35 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Completed Safely
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 06. STAFF & PAYROLL */
function StaffPayrollScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#047857]" />
            <span>Staff Directory &amp; Monthly Attendance-Linked Payroll</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Clock-in Hours, Overtime Allowances, SSNIT &amp; Tax Deductions</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Bank Schedule
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            Export All Payslips
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Active Personnel</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">35 Staff</p>
          <p className="text-[10px] text-emerald-700 font-medium">28 Teaching · 7 Support</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Monthly Payroll</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 84,200.00</p>
          <p className="text-[10px] text-slate-500">Reconciled for Month</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Overtime Compensation</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 2,450.00</p>
          <p className="text-[10px] text-emerald-700 font-medium">Synced from Clock-in</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Tax Compliance</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">SSNIT &amp; GRA</p>
          <p className="text-[10px] text-emerald-700 font-medium">Itemized on Payslip</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Monthly Employee Payslip Sheet</span>
          <span className="font-mono text-[11px] text-slate-500">Amounts in Ghana Cedis (GH₵)</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Mr. Daniel Osei · JHS Science Master</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">FAC-101</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Basic Salary: GH₵ 3,200.00 · Overtime (6h): +GH₵ 240.00 · Statutory Tax &amp; SSNIT Deducted</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Net GH₵ 3,120.00 · Approved
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Mrs. Grace Antwi · Primary 3 Class Teacher</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">FAC-102</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Basic Salary: GH₵ 2,900.00 · Overtime (4.5h): +GH₵ 180.00 · Statutory Tax &amp; SSNIT Deducted</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Net GH₵ 2,840.00 · Approved
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Uncle Mensah · Head Campus Driver</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">SUP-004</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Basic Salary: GH₵ 1,800.00 · Transport Overtime (8h): +GH₵ 320.00 · Deductions Reconciled</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Net GH₵ 1,940.00 · Approved
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 07. VISITOR SECURITY */
function VisitorSecurityScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700" />
            <span>Front Gate Electronic Sign-In &amp; Security Gateway</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Photo Gate Badges, Host Verification &amp; Vehicle Number Plates</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded-lg">
            Lockdown Roll-Call
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + Issue Gate Pass
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Active Visitors</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">4 On Campus</p>
          <p className="text-[10px] text-emerald-700 font-medium">All Passes Logged</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Today Entries</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">18 Total</p>
          <p className="text-[10px] text-slate-500">Time In &amp; Out Recorded</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Vehicle Passes</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">6 Cleared</p>
          <p className="text-[10px] text-emerald-700 font-medium">Plate Verification Done</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Gate Security</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">100% Verified</p>
          <p className="text-[10px] text-emerald-700 font-medium">Host Staff Passcode</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Active Front Gate Passes</span>
          <span className="font-mono text-[11px] text-slate-500">Photo &amp; Identification Checked</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Alhaji Ibrahim Salifu</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Pass #GP-882</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Purpose: PTA Executive Consultation · Host: Headteacher · Vehicle: Toyota Corolla (GE-4421-24) · Time In: 08:45 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Active on Campus
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Mrs. Florence Mensah</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Pass #GP-883</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Purpose: Early Pickup for Ward · Host: Class Teacher (Basic 3) · Verified via Parent Passcode · Time In: 09:15 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Active on Campus
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">GCB Bank Courier Service</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Pass #GP-884</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Purpose: Term Deposit Booklets Delivery · Host: Bursar / Accounts Dept · Time In: 09:40 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px] self-start sm:self-center">
              Cleared &amp; Departed
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 08. HEALTH CLINIC */
function HealthClinicScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-rose-700" />
            <span>Campus Health Clinic &amp; Student Sick Bay Log</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Medical Profiles, Allergy Badges &amp; Instant Parent WhatsApp Alerts</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Dispensary Stock
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + New Admission
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Today Clinic Visits</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">3 Learners</p>
          <p className="text-[10px] text-emerald-700 font-medium">All Logged &amp; Treated</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Discharged to Class</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">2 Pupils</p>
          <p className="text-[10px] text-emerald-700 font-medium">Vitals Fully Normal</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Parent Pickups</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">1 Arranged</p>
          <p className="text-[10px] text-slate-500">Mild Fever Protocol</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Parent Alerts</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">Instant SMS</p>
          <p className="text-[10px] text-emerald-700 font-medium">100% Delivery Verified</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Daily Sick Bay Admissions Log</span>
          <span className="font-mono text-[11px] text-slate-500">Supervised by School Nurse</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Kojo Frimpong · Basic 3</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">LOG-041</span>
              <span className="ml-2 px-1.5 py-0.5 bg-rose-50 text-rose-800 border border-rose-200 rounded text-[10px] font-semibold">Penicillin Allergy</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Symptoms: Mild Fever &amp; Headache (37.9°C) · Paracetamol 250mg given · Resting in Bay · Guardian Notified (SMS Sent)</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-[11px] self-start sm:self-center">
              Resting · Parent Notified
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Ama Addo · KG 2</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">LOG-042</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Symptoms: Minor playground scrape · Cleaned with antiseptic &amp; plaster applied · Discharged at 09:45 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Discharged to Class
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Yaw Mensah · JHS 1</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">LOG-043</span>
              <span className="ml-2 px-1.5 py-0.5 bg-sky-50 text-sky-800 border border-sky-200 rounded text-[10px] font-semibold">Asthmatic</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Symptoms: Sports fatigue · Personal inhaler administered from clinic locker · Discharged at 10:30 AM</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Discharged to Class
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 09. CANTEEN & MEALS */
function CanteenMealsScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Utensils className="w-4 h-4 text-[#047857]" />
            <span>Cafeteria Canteen POS &amp; Cashless Meal Subscriptions</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Term Meal Plans, Student Tap-and-Go QR Badges &amp; Mobile Money Wallet</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Daily Menu Sheet
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            Tap-and-Go Scanner
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Term Meal Subscribers</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">310 Pupils</p>
          <p className="text-[10px] text-emerald-700 font-medium">Bundled with Term Fees</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Today Lunches Served</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">294 Meals</p>
          <p className="text-[10px] text-slate-500">Kitchen Counter Verified</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">MoMo Cashless Wallet</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">GH₵ 18,450.00</p>
          <p className="text-[10px] text-emerald-700 font-medium">Zero Cash Theft Risks</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Avg Checkout Speed</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">2.4 Seconds</p>
          <p className="text-[10px] text-emerald-700 font-medium">Fast Cafeteria Queue</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Today Cafeteria Pickup &amp; Tap-and-Go Orders</span>
          <span className="font-mono text-[11px] text-slate-500">Prices in Ghana Cedis (GH₵)</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Abena Darko · Basic 2</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">MEAL-842</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Plan: Term 2 Full Hot Lunch · Item: Jollof Rice + Grilled Chicken + Fresh Sobolo · Tap-and-Go QR · Bal: GH₵ 85.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Collected (12:35 PM)
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Kwabena Osei · Basic 5</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">MEAL-843</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Plan: Daily Lunch Voucher · Item: Waakye + Boiled Egg + Fried Plantain · Tap-and-Go QR · Bal: GH₵ 42.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Collected (12:40 PM)
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Sena Mensah · JHS 3</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">MEAL-844</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Plan: Term 2 Full Hot Lunch · Item: Fried Rice + Fish + Fresh Fruit · Tap-and-Go QR · Bal: GH₵ 110.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Collected (12:45 PM)
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Kofi Boateng · JHS 2</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">MEAL-845</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Plan: Morning Break Snack · Item: Warm Meat Pie + Fresh Juice · Canteen Wallet · Bal: GH₵ 64.00</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Collected (10:20 AM)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* 10. COMMUNITY BOARD */
function CommunityBoardScreen() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h4 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#047857]" />
            <span>Campus Community Bulletin Board, Lost &amp; Found &amp; Student Voice</span>
          </h4>
          <p className="text-xs text-slate-500 mt-0.5">Verified Headmaster Circulars, PTA Updates &amp; Anonymous Suggestion Box</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#faf8f3] border border-slate-200 text-slate-700 rounded-lg">
            Suggestion Box
          </span>
          <span className="px-2.5 py-1 text-xs font-semibold bg-[#047857] text-white rounded-lg">
            + Post Notice
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Published Notices</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">4 Circulars</p>
          <p className="text-[10px] text-emerald-700 font-medium">Headmaster Verified</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Lost &amp; Found</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">6 Items</p>
          <p className="text-[10px] text-emerald-700 font-medium">4 Claimed &amp; Returned</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">Student Voice</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">8 Reviewed</p>
          <p className="text-[10px] text-slate-500">Safe Anonymous Channel</p>
        </div>
        <div className="p-3 rounded-xl bg-[#faf8f3] border border-slate-200">
          <p className="text-[11px] font-medium text-slate-500">PTA Delivery</p>
          <p className="text-lg font-bold font-display text-slate-900 mt-0.5">100% Sent</p>
          <p className="text-[10px] text-emerald-700 font-medium">Parent Portal Active</p>
        </div>
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-3.5 py-2 bg-[#faf8f3] border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Active Campus Announcements &amp; Noticeboard</span>
          <span className="font-mono text-[11px] text-slate-500">Official Circulars</span>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Mid-Term PTA General Meeting &amp; Inter-House Sports Notice</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Notice #NB-101</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Author: Headmaster's Secretariat · Audience: All Parents &amp; Teaching Staff · Synced to Parent Portals</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Official Circular
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Found: Casio Scientific Calculator FX-991ES</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Item #LF-052</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Location: Science Lab Desk 4 · Verification: Owner's name inscribed inside cover · Handed over to JHS 3 pupil</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#047857] border border-emerald-200 font-semibold text-[11px] self-start sm:self-center">
              Claimed &amp; Returned
            </span>
          </div>

          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-900">Student Suggestion: Extended Library Hours for BECE Prep</span>
              <span className="ml-2 font-mono text-[11px] text-slate-500">Voice #SV-028</span>
              <p className="text-[11px] text-slate-500 mt-0.5">Channel: Anonymous Student Voice Box · Review: Headmaster approved Wednesday after-school study extension</p>
            </div>
            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-semibold text-[11px] self-start sm:self-center">
              Approved by Head
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
