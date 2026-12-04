import React, { useState } from 'react';
import { Modal } from './Modal';
import { Sparkles, ArrowRight, ArrowLeft, CheckCircle2, LayoutDashboard, FileSpreadsheet, CreditCard, Users, GraduationCap, MapPin, ShieldCheck, BookOpen } from 'lucide-react';
import type { NavSection } from './Sidebar';

interface TourStep {
  title: string;
  description: string;
  section: NavSection;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: 'Welcome to Sirbus Campus OS',
    description: 'Your unified school operating studio. Let us guide you through the core modules designed to automate grading, fees, attendance, and reporting.',
    section: 'overview',
    icon: Sparkles,
    badge: 'Step 1 of 6',
  },
  {
    title: 'Executive Dashboard & Live Activity',
    description: 'Track student enrollment totals, roll-call attendance rates, fee collection percentages, and real-time activity feeds instantly.',
    section: 'overview',
    icon: LayoutDashboard,
    badge: 'Step 2 of 6',
  },
  {
    title: '30/70 Marks Entry & Broadsheets',
    description: 'Effortlessly record 30% continuous assessment and 70% exam scores. Automatic class ranking (1, 1, 3 tie order) and A4 report cards built-in.',
    section: 'marks_entry',
    icon: FileSpreadsheet,
    badge: 'Step 3 of 6',
  },
  {
    title: 'Fee Collection & Tuition Ledger',
    description: 'Manage tuition billing, payment collection, QR receipts, and WhatsApp guardian balance reminders securely.',
    section: 'fees',
    icon: CreditCard,
    badge: 'Step 4 of 6',
  },
  {
    title: 'All Reports & Data Import Studio',
    description: 'Explore centralized executive reports, letterhead PDF exports, CSV templates, and clean data bulk importing.',
    section: 'all_reports',
    icon: Users,
    badge: 'Step 5 of 6',
  },
  {
    title: 'Official Transcripts & Certificates',
    description: 'Issue multi-term verified alumni academic transcripts and graduation certificates with Headmaster signature pairing.',
    section: 'transcript_requests',
    icon: GraduationCap,
    badge: 'Step 6 of 6',
  },
];

export function DriverTourModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const current = TOUR_STEPS[stepIndex];
  const Icon = current.icon;

  function handleNext() {
    if (stepIndex < TOUR_STEPS.length - 1) {
      setStepIndex(stepIndex + 1);
    } else {
      onClose();
    }
  }

  function handlePrev() {
    if (stepIndex > 0) {
      setStepIndex(stepIndex - 1);
    }
  }

  function handleJump() {
    onNavigate(current.section);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Getting Started Platform Tour"
      subtitle="Driver.js-style interactive platform guide for new administrators, teachers, and staff"
      maxWidth="max-w-lg"
    >
      <div className="space-y-6">
        <div className="relative p-6 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50/50 to-white dark:from-slate-900 dark:via-emerald-950/40 dark:to-slate-900 border-2 border-emerald-300 dark:border-emerald-800 shadow-lg text-center space-y-4">
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-200/80 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-200 text-[10px] font-bold font-mono">
            {current.badge}
          </div>

          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#047857] text-white flex items-center justify-center shadow-md animate-pulse">
            <Icon className="w-7 h-7" />
          </div>

          <div>
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              {current.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed max-w-sm mx-auto">
              {current.description}
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={handleJump}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-xl shadow-sm transition-all"
            >
              <span>Explore this Module</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={handlePrev}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all ${
                  i === stepIndex ? 'bg-[#047857] w-6' : 'bg-slate-300 dark:bg-slate-700 w-2'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg shadow-xs"
          >
            <span>{stepIndex === TOUR_STEPS.length - 1 ? 'Finish Tour' : 'Next Step'}</span>
            {stepIndex < TOUR_STEPS.length - 1 && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </Modal>
  );
}
