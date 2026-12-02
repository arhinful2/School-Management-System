import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';

export interface ReportKpi {
  label: string;
  value: string | number;
  change?: string;
  positive?: boolean;
}

export interface ReportChartDataPoint {
  name: string;
  value: number;
  secondary?: number;
  tertiary?: number;
}

export interface ReportChartConfig {
  title: string;
  type: 'bar' | 'line' | 'pie';
  data: ReportChartDataPoint[];
  dataKeys?: {
    primary?: string;
    secondary?: string;
    tertiary?: string;
  };
}

export interface ReportTableConfig {
  title?: string;
  columns: string[];
  rows: (string | number)[][];
  summary?: string;
}

export interface PrintReportPayload {
  title: string;
  subtitle?: string;
  category?: string;
  schoolName?: string;
  schoolDistrict?: string;
  schoolAddress?: string;
  schoolPhone?: string;
  schoolEmail?: string;
  schoolLogoUrl?: string;
  headSignatureUrl?: string;
  schoolMotto?: string;
  academicYear?: string;
  term?: string;
  referenceCode?: string;
  date?: string;
  kpis?: ReportKpi[];
  charts?: ReportChartConfig[];
  table?: ReportTableConfig;
  notes?: string[];
  preparedBy?: string;
  verifiedBy?: string;
  approvedBy?: string;
}

interface PrintReportContextValue {
  isOpen: boolean;
  payload: PrintReportPayload | null;
  openPrintReport: (payload: PrintReportPayload) => void;
  closePrintReport: () => void;
}

const PrintReportContext = createContext<PrintReportContextValue | undefined>(undefined);

export function PrintReportProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [payload, setPayload] = useState<PrintReportPayload | null>(null);

  const openPrintReport = useCallback((newPayload: PrintReportPayload) => {
    // Generate a default reference code if missing
    const ref =
      newPayload.referenceCode ||
      `REP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const date = newPayload.date || new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    setPayload({
      ...newPayload,
      referenceCode: ref,
      date,
    });
    setIsOpen(true);
  }, []);

  const closePrintReport = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      isOpen,
      payload,
      openPrintReport,
      closePrintReport,
    }),
    [isOpen, payload, openPrintReport, closePrintReport]
  );

  return <PrintReportContext.Provider value={value}>{children}</PrintReportContext.Provider>;
}

export function usePrintReport(): PrintReportContextValue {
  const context = useContext(PrintReportContext);
  if (!context) {
    throw new Error('usePrintReport must be used within a PrintReportProvider');
  }
  return context;
}
