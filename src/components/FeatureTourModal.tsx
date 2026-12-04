import React, { useState } from 'react';
import { Modal } from './Modal';
import { Sparkles, ArrowRight, ArrowLeft, CheckCircle2, LayoutDashboard, FileSpreadsheet, CreditCard, Users, GraduationCap, MapPin } from 'lucide-react';
import type { NavSection } from './Sidebar';

interface TourStep {
  title: string;
  description: string;
  section: NavSection;
  icon: React.ComponentType<{ className?: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: 'Executive Dashboard & Live Feed',
    description: 'Monitor active enrollment, daily roll-call attendance, fee collection rates, and real-time system activity events.',
    section: 'overview',
    icon: LayoutDashboard,
  },
  {
    title: '30/70 Marks Entry & Broadsheets',
    description: 'Easily enter 30% continuous assessment and 70% exam scores. System automatically ranks classes using competitive order (1, 1, 3).',
    section: 'marks_entry',
    icon: FileSpreadsheet,
  },
  {
    title: 'Fee Collection & Tuition Ledger',
    description: 'Manage termly tuition invoices, generate instant QR receipts, track payment status, and send WhatsApp guardian reminders.',
    section: 'fees',
    icon: CreditCard,
  },
  {
    title: 'All Reports & Clean Data Import Studio',
    description: 'Access centralized executive reports, branded letterhead PDF exports, CSV templates, and bulk data importing.',
    section: 'all_reports',
    icon: Users,
  },
  {
    title: 'Official Transcripts & Certificates',
    description: 'Generate multi-term verified alumni transcripts and graduation certificates with Headmaster signature pairing.',
    section: 'transcript_requests',
    icon: GraduationCap,
  },
  {
    title: 'Interactive Campus & Bus Route Map',
    description: 'Pin school location, explore transit routes, and locate campus landmarks using Google Maps integration.',
    section: 'campus_map',
    icon: MapPin,
  },
];

export function FeatureTourModal({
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

  function handleJumpToSection() {
    onNavigate(current.section);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Guided Feature Tour (${stepIndex + 1} of ${TOUR_STEPS.length})`}
      subtitle="Explore Sirbus Campus OS core operating capabilities with interactive shortcuts"
      maxWidth="max-w-xl"
    >
      <div className="space-y-6">
        <div className="p-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#047857] text-white flex items-center justify-center shadow-md">
            <Icon className="w-7 h-7" />
          </div>
          <div>
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              {current.title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed max-w-md mx-auto">
              {current.description}
            </p>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleJumpToSection}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-xl shadow-sm transition-colors"
            >
              <span>Jump to {current.title}</span>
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

          <div className="flex items-center gap-1">
            {TOUR_STEPS.map((_, i) => (
              <span
                key={i}
                className={`w-2 h-2 rounded-full transition-all ${
                  i === stepIndex ? 'bg-[#047857] w-5' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg"
          >
            <span>{stepIndex === TOUR_STEPS.length - 1 ? 'Finish Tour' : 'Next'}</span>
            {stepIndex < TOUR_STEPS.length - 1 && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </Modal>
  );
}
