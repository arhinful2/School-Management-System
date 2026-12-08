import React from 'react';
import { Modal } from './Modal';
import { FileText, ShieldCheck, Mail, Phone, BookOpen, Layers, CheckCircle2 } from 'lucide-react';
import type { School } from '../types';

export function SystemDocsModal({ open, onClose, school }: { open: boolean; onClose: () => void; school: School }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="System Documentation, User Guide & Legal Agreements"
      subtitle={`Complete institutional reference, data protection policy, and developer contact for ${school.name}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-6 text-xs text-slate-700 max-h-[70vh] overflow-y-auto pr-2">
        {/* Section 1: System Overview & Section Explanations */}
        <div className="space-y-2">
          <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#047857]" />
            <span>1. Architecture &amp; Module Scope (Section A vs Section B)</span>
          </h3>
          <p className="leading-relaxed text-slate-600">
            Sirbus Campus OS is structured into modular operating sections designed to mirror real-world school hierarchies.
            <strong className="text-slate-900"> Section A</strong> typically governs Early Years and Primary (Creche, Kindergarten, and Basic 1 to 3) with foundational roll-call attendance, formative assessment tracking, and guardian liaison portals.
            <strong className="text-slate-900"> Section B</strong> governs Upper Primary and Junior High (Basic 4 to 9) featuring rigorous 30% continuous assessment (SBA) + 70% end-of-term examinations, class rank broadsheets (1, 1, 3 competition ordering), examination hall seating plans, and official multi-term alumni transcripts.
          </p>
        </div>

        {/* Section 2: Data Ownership & Protection */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#047857]" />
            <span>2. Data Ownership &amp; Data Protection Policy</span>
          </h3>
          <p className="leading-relaxed text-slate-600">
            <strong className="text-slate-900">{school.name} owns 100% of its institutional software and data.</strong> All student records, fee ledgers, staff payroll, and academic transcripts are securely protected with dedicated institutional encryption. Your school has complete private ownership with zero external data sharing. You retain full sovereign export and backup privileges (JSON full backups and Excel/CSV registers) at any time.
          </p>
        </div>

        {/* Section 3: Terms & Subscription Agreements */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <h3 className="font-display font-bold text-sm text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#047857]" />
            <span>3. Subscription, Licensing &amp; Terms of Service</span>
          </h3>
          <p className="leading-relaxed text-slate-600">
            Subscription plans range from the 30-Day Free Trial to Growth and One-Time Lifetime School Licenses. By operating this workspace, authorized school administrators agree to uphold student privacy, adhere to FERPA/GDPR compliance standards, and utilize official digital signoffs for academic transcripts and fee receipts.
          </p>
        </div>

        {/* Section 4: Developer Support Contacts */}
        <div className="space-y-3 pt-3 border-t border-slate-100 bg-emerald-50/60 p-4 rounded-xl border border-emerald-200">
          <h3 className="font-display font-bold text-sm text-emerald-950 flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#047857]" />
            <span>4. Official Developer &amp; Technical Support Contacts</span>
          </h3>
          <p className="text-emerald-900 text-xs">
            For technical assistance, custom module integrations, or server setup inquiries, contact the development team directly:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 font-mono text-xs">
            <div className="bg-white p-2.5 rounded-lg border border-emerald-200 flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-[#047857]" />
              <span>sdms.support@eland.com</span>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-emerald-200 flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-[#047857]" />
              <span>sdms.help@eland.com</span>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-emerald-200 flex items-center gap-2 sm:col-span-2">
              <Phone className="w-3.5 h-3.5 text-[#047857]" />
              <span>WhatsApp / Direct Helpline: +233 50 110 2988 (0501102988)</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
