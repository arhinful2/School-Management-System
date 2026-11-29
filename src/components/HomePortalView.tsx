import React, { useState } from 'react';
import {
  Fingerprint,
  BookOpen,
  GraduationCap,
  FileText,
  Bed,
  CheckSquare,
  Award,
  CreditCard,
  RefreshCw,
  Video,
  FileSpreadsheet,
  Users,
  HeartPulse,
  CalendarClock,
  Bus,
  Package,
  Printer,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Search,
  BookMarked,
  Layers,
  BarChart3,
  Building,
  ClipboardList,
  UserPlus,
} from 'lucide-react';
import type { NavSection } from './Sidebar';
import type { AuthUser, School } from '../types';

interface FeatureCardItem {
  id: string;
  title: string;
  description: string;
  section: NavSection;
  icon: React.ComponentType<{ className?: string }>;
  category: 'academic' | 'student' | 'finance' | 'campus' | 'admin';
  badge?: string;
  isPopular?: boolean;
}

const FEATURE_CARDS: FeatureCardItem[] = [
  {
    id: 'status_checker',
    title: 'Status Checker',
    description: 'Discover your academic standing, enrollment validity, and fee clearance for the current academic year.',
    section: 'user_profile',
    icon: Fingerprint,
    category: 'student',
    isPopular: true,
  },
  {
    id: 'course_registration',
    title: 'Course Registration',
    description: 'Register for semester and elective courses with curriculum subjects and class assignment module.',
    section: 'courses',
    icon: BookOpen,
    category: 'academic',
    isPopular: true,
  },
  {
    id: 'matriculation_oath',
    title: 'Matriculation Oath',
    description: 'The official oath taken by students upon enrollment, affirming their commitment to uphold the institution values.',
    section: 'enquiries',
    icon: GraduationCap,
    category: 'student',
  },
  {
    id: 'registration_slip',
    title: 'Registration Slip',
    description: 'A summary of course registration and enrollment details with QR badge studio to view and download.',
    section: 'id_cards',
    icon: FileText,
    category: 'student',
    isPopular: true,
  },
  {
    id: 'hostel_accommodation',
    title: 'Hostel Accommodation',
    description: 'Search, select, and book student boarding residence in just a few steps with room allocation oversight.',
    section: 'hostel',
    icon: Bed,
    category: 'campus',
  },
  {
    id: 'check_results',
    title: 'Check Results',
    description: 'Check Results module displays class broadsheets, 30/70 SBA trails, and term grade reports for students.',
    section: 'class_results',
    icon: CheckSquare,
    category: 'academic',
    isPopular: true,
  },
  {
    id: 'assess_lecturer',
    title: 'Assess Lecturer',
    description: 'Provide feedback and ratings on teaching staff and faculty to improve teaching quality and curriculum delivery.',
    section: 'staff',
    icon: Award,
    category: 'academic',
  },
  {
    id: 'bill_payments',
    title: 'Bill and Payments',
    description: 'Manage tuition invoices, fee structures, payment receipts, and balance reminders conveniently.',
    section: 'fees',
    icon: CreditCard,
    category: 'finance',
    isPopular: true,
  },
  {
    id: 'option_change',
    title: 'Option Change',
    description: 'Module for batch-promoting students across active Ghana educational levels and modifying class sections.',
    section: 'promotion',
    icon: RefreshCw,
    category: 'student',
  },
  {
    id: 'virtual_classroom',
    title: 'Virtual Classroom',
    description: 'Class timetable scheduling, period allocations, homework assignments, and teacher lecture rooms.',
    section: 'timetable',
    icon: Video,
    category: 'academic',
  },
  {
    id: 'graduation',
    title: 'Graduation',
    description: 'Graduation and alumni module helps students track and fulfill graduation requirements and SHS placements.',
    section: 'passed_out',
    icon: GraduationCap,
    category: 'student',
  },
  {
    id: 'transcript_request',
    title: 'Transcript Request',
    description: 'Transcript request and verified document repository allows students and staff to request official records.',
    section: 'documents',
    icon: FileSpreadsheet,
    category: 'admin',
  },
  {
    id: 'alumni_details',
    title: 'Alumni Details',
    description: 'Provide information on alumni such as their bio, secondary school placement history, and achievements.',
    section: 'passed_out',
    icon: Users,
    category: 'student',
  },
  {
    id: 'students_guide',
    title: "Students' Guide",
    description: 'Official school handbook, academic policy files, PTA circulars, and campus-wide noticeboard bulletins.',
    section: 'announcements',
    icon: BookMarked,
    category: 'admin',
  },
  {
    id: 'uhs_ehealth',
    title: 'UHS e-Health Services',
    description: 'A unified system for online health appointment, medical records, allergy flags, and clinic first aid logs.',
    section: 'analytics',
    icon: HeartPulse,
    category: 'campus',
  },
  {
    id: 'lectures_timetable',
    title: 'Lectures Timetable',
    description: 'View and manage class period schedules in a structured format to stay organized and prepared every day.',
    section: 'timetable',
    icon: CalendarClock,
    category: 'academic',
    isPopular: true,
  },
  {
    id: 'transport_services',
    title: 'Transport & Fleet',
    description: 'Bus transit routes, pickup locations, driver credentials, and fleet scheduling across Accra districts.',
    section: 'transport',
    icon: Bus,
    category: 'campus',
  },
  {
    id: 'inventory_supplies',
    title: 'Inventory & Supplies',
    description: 'Textbook stocks, science lab reagents, stationery replenishment, and sports equipment inventory.',
    section: 'inventory',
    icon: Package,
    category: 'campus',
  },
  {
    id: 'reports_analytics',
    title: 'Reports & Analytics Hub',
    description: 'Enterprise intelligence workspace with 27-module exploration, period-over-period comparison, and charts.',
    section: 'analytics',
    icon: BarChart3,
    category: 'admin',
    isPopular: true,
  },
  {
    id: 'new_admission',
    title: 'New Admission Register',
    description: 'Formal student admission registration with guardian details, emergency contacts, and class placement.',
    section: 'new_admission',
    icon: UserPlus,
    category: 'student',
  },
  {
    id: 'print_studio',
    title: 'Global Print & PDF Studio',
    description: 'Print-ready A4 document preview and vector PDF engine that reliably outputs reports without popup restrictions.',
    section: 'analytics',
    icon: Printer,
    category: 'admin',
    isPopular: true,
  },
  {
    id: 'classes_levels',
    title: 'Classes & Ghana Levels',
    description: 'Configure active Creche, Nursery, Kindergarten, Primary, and JHS classes with class teachers.',
    section: 'classes',
    icon: Layers,
    category: 'academic',
  },
  {
    id: 'school_settings',
    title: 'School Settings & Branding',
    description: 'Custom crest emblem, authorized signatures, academic terms, and institution identity configuration.',
    section: 'settings',
    icon: Building,
    category: 'admin',
  },
  {
    id: 'quick_fee_collect',
    title: 'Quick Fee POS Counter',
    description: 'Instant counter fee collection with instant receipt generation, balance updates, and payment logs.',
    section: 'quick_fee',
    icon: CreditCard,
    category: 'finance',
  },
];

export function HomePortalView({
  onNavigate,
  school,
  user,
}: {
  onNavigate: (section: NavSection) => void;
  school: School | null;
  user: AuthUser | null;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'student' | 'academic' | 'finance' | 'campus' | 'admin'>('all');
  const [activeCardId, setActiveCardId] = useState<string>('graduation');

  const filteredCards = FEATURE_CARDS.filter((card) => {
    const matchesCategory = selectedCategory === 'all' || card.category === selectedCategory;
    const matchesSearch =
      card.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      card.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const schoolName = school?.name || 'Apex Academy';
  const academicYear = school?.academic_year || '2025/2026';
  const currentTerm = school?.current_term || 'Term 3';

  return (
    <div className="space-y-6">
      {/* Top Welcome Banner with Search & Spotlight */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#047857] bg-emerald-50 px-2 py-0.5 rounded-md">
                Enterprise Portal Home
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 font-medium">
                {academicYear} · {currentTerm}
              </span>
            </div>
            <h2 className="text-2xl font-display font-bold text-slate-900 tracking-tight">
              Welcome to {schoolName}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Quick access directory for all academic, student, finance, and campus services.
              Select any feature card below to navigate directly into the system module.
            </p>
          </div>

          {/* Feature Spotlight Card (matching user reference attachment) */}
          <div className="bg-slate-900 text-white rounded-xl p-4 sm:p-5 w-full lg:w-80 shadow-md border border-slate-800 shrink-0 relative overflow-hidden">
            <div className="relative z-10 space-y-3">
              <div className="space-y-1">
                <h3 className="font-display font-semibold text-sm text-white">
                  Automate report scheduling &amp; period comparisons
                </h3>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-slate-800 border border-slate-700 rounded text-[10px] text-slate-300 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>New feature</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition-colors group"
              >
                <span>Launch Analytics Hub</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
            {/* Background 4-box decorative tiles matching user attachment */}
            <div className="absolute right-3 bottom-3 opacity-15 flex flex-col gap-1.5 pointer-events-none">
              <div className="flex gap-1.5">
                <div className="w-6 h-6 rounded-md bg-white" />
                <div className="w-6 h-6 rounded-md bg-white" />
              </div>
              <div className="flex gap-1.5">
                <div className="w-6 h-6 rounded-md bg-white" />
                <div className="w-6 h-6 rounded-md bg-white" />
              </div>
            </div>
          </div>
        </div>

        {/* Search Bar & Category Segment Controls */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/80 rounded-lg">
            {[
              { id: 'all', label: 'All Services' },
              { id: 'student', label: 'Students & Admissions' },
              { id: 'academic', label: 'Academics & Exams' },
              { id: 'finance', label: 'Fees & Finance' },
              { id: 'campus', label: 'Campus & Facilities' },
              { id: 'admin', label: 'Administration' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                  selectedCategory === cat.id
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search features (e.g., fees, results)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#047857] focus:bg-white transition-all"
            />
          </div>
        </div>
      </div>

      {/* Feature Cards Grid (Faithfully modeled after user's reference image_a697019b.png) */}
      <div>
        <div className="flex items-center justify-between pb-3">
          <p className="text-xs font-medium text-slate-500">
            Showing {filteredCards.length} active ERP modules &amp; student services
          </p>
          <span className="text-[11px] font-mono text-slate-400">
            Click any card to open module
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filteredCards.map((card) => {
            const Icon = card.icon;
            const isActive = activeCardId === card.id;

            return (
              <div
                key={card.id}
                onClick={() => {
                  setActiveCardId(card.id);
                  onNavigate(card.section);
                }}
                className={`group bg-white rounded-lg p-5 cursor-pointer transition-all duration-150 flex flex-col justify-between min-h-[140px] ${
                  isActive
                    ? 'border-2 border-emerald-600 shadow-xs ring-1 ring-emerald-500/20'
                    : 'border border-slate-200 hover:border-emerald-500 hover:shadow-md'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Icon matching user attachment */}
                  <div className="text-slate-800 group-hover:text-[#047857] transition-colors">
                    <Icon className="w-5 h-5 stroke-[1.75]" />
                  </div>

                  {/* Title in distinctive dark green font */}
                  <div className="space-y-1">
                    <h3 className="font-display font-semibold text-sm text-[#047857] group-hover:text-[#065f46] tracking-tight">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                      {card.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 flex items-center justify-between text-[11px] text-slate-400 group-hover:text-emerald-700 transition-colors">
                  <span className="font-mono text-[10px] uppercase tracking-wider">
                    {card.category}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
