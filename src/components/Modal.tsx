import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface DynamicPositionOverlayProps {
  open: boolean;
  onClose: () => void;
  maxWidth?: string;
  backdropClassName?: string;
  panelClassName?: string;
  align?: 'center' | 'trigger' | 'right-drawer';
  ariaLabelledBy?: string;
  children: React.ReactNode;
}

export function DynamicPositionOverlay({
  open,
  onClose,
  maxWidth = 'max-w-xl',
  backdropClassName = 'bg-slate-900/45 backdrop-blur-[2px]',
  panelClassName = '',
  align = 'center',
  ariaLabelledBy,
  children,
}: DynamicPositionOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const isRightDrawer = align === 'right-drawer';

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] overscroll-contain transition-opacity duration-150 ${
        isRightDrawer
          ? 'flex justify-end items-stretch'
          : 'flex items-center justify-center p-3 sm:p-6 overflow-y-auto'
      } ${backdropClassName}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ transformOrigin: isRightDrawer ? '100% 50%' : '50% 50%' }}
        className={
          isRightDrawer
            ? `w-full max-w-2xl h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl animate-modal-enter ${panelClassName}`
            : `relative my-auto w-full ${maxWidth} mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-[88vh] flex flex-col shadow-2xl animate-modal-enter ${panelClassName}`
        }
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

export const ModalPortal = DynamicPositionOverlay;

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-xl',
  children,
}: ModalProps) {
  return (
    <DynamicPositionOverlay
      open={open}
      onClose={onClose}
      maxWidth={maxWidth}
      ariaLabelledBy="modal-title"
    >
      <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#faf8f3] dark:bg-slate-900 shrink-0">
        <div className="min-w-0">
          <h2 id="modal-title" className="text-base font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-white dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-6 py-5 overflow-y-auto app-scroll flex-1">{children}</div>
    </DynamicPositionOverlay>
  );
}

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function Drawer({ open, onClose, title, subtitle, children }: DrawerProps) {
  return (
    <DynamicPositionOverlay
      open={open}
      onClose={onClose}
      align="right-drawer"
      ariaLabelledBy="drawer-title"
      panelClassName="h-full max-h-screen"
    >
      <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-[#faf8f3] dark:bg-slate-900 shrink-0">
        <div className="min-w-0">
          <h2 id="drawer-title" className="text-lg font-semibold text-slate-900 dark:text-white">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-white dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#047857] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="px-6 py-5 overflow-y-auto flex-1 app-scroll">{children}</div>
    </DynamicPositionOverlay>
  );
}

export function ImageZoomModal({
  open,
  onClose,
  imageUrl,
  title,
  subtitle,
}: {
  open: boolean;
  onClose: () => void;
  imageUrl?: string | null;
  title: string;
  subtitle?: string;
}) {
  return (
    <DynamicPositionOverlay
      open={open}
      onClose={onClose}
      maxWidth="max-w-md"
      backdropClassName="bg-slate-900/65 backdrop-blur-xs"
      panelClassName="rounded-2xl"
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#faf8f3] dark:bg-slate-900 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image preview"
          className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-white dark:hover:bg-slate-800 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-6 flex items-center justify-center bg-[#faf8f3]/70 dark:bg-slate-950/40">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={title}
            className="max-h-[65vh] max-w-full object-contain rounded-xl shadow-md border border-slate-200 bg-white"
          />
        ) : (
          <div className="py-16 text-center text-slate-400 text-xs">
            No photo available for enlargement.
          </div>
        )}
      </div>
    </DynamicPositionOverlay>
  );
}
