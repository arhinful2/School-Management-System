import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useDynamicOverlay } from '../context/OverlayContext';

interface DynamicPosition {
  left: number;
  top: number;
  originX: string;
  originY: string;
  ready: boolean;
}

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(val, max));
}

function getViewportBounds() {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800, offsetTop: 0, offsetLeft: 0 };
  }
  const vv = window.visualViewport;
  return {
    width: vv?.width || window.innerWidth || document.documentElement.clientWidth || 1280,
    height: vv?.height || window.innerHeight || document.documentElement.clientHeight || 800,
    offsetTop: vv?.offsetTop || 0,
    offsetLeft: vv?.offsetLeft || 0,
  };
}

export interface DynamicPositionOverlayProps {
  open: boolean;
  onClose: () => void;
  maxWidth?: string;
  backdropClassName?: string;
  panelClassName?: string;
  align?: 'trigger' | 'right-drawer';
  ariaLabelledBy?: string;
  children: React.ReactNode;
}

export function DynamicPositionOverlay({
  open,
  onClose,
  maxWidth = 'max-w-xl',
  backdropClassName = 'bg-slate-900/40 backdrop-blur-[2px]',
  panelClassName = '',
  align = 'trigger',
  ariaLabelledBy,
  children,
}: DynamicPositionOverlayProps) {
  const { getTriggerCoordinates } = useDynamicOverlay();
  const panelRef = useRef<HTMLDivElement>(null);
  const anchorSnapshotRef = useRef<{ x: number; y: number } | null>(null);
  const [pos, setPos] = useState<DynamicPosition>({
    left: 16,
    top: 24,
    originX: '50%',
    originY: '50%',
    ready: false,
  });

  useEffect(() => {
    if (!open) {
      anchorSnapshotRef.current = null;
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const coords = getTriggerCoordinates();
    anchorSnapshotRef.current = coords ? { x: coords.x, y: coords.y } : null;
  }, [open, getTriggerCoordinates]);

  const recomputePosition = useCallback(() => {
    if (!open || !panelRef.current || typeof window === 'undefined') return;
    const { width: vw, height: vh } = getViewportBounds();
    const rect = panelRef.current.getBoundingClientRect();
    const panelW = rect.width || Math.min(vw - 32, 576);
    const panelH = rect.height || Math.min(vh - 32, 420);
    const pad = vw < 640 ? 10 : 20;

    if (align === 'right-drawer') {
      const anchorY = anchorSnapshotRef.current?.y ?? vh / 2;
      const desiredTop = clamp(anchorY - Math.min(panelH * 0.35, 160), pad, vh - panelH - pad);
      setPos({
        left: Math.max(0, vw - panelW),
        top: vh > 960 && anchorSnapshotRef.current ? desiredTop : 0,
        originX: '100%',
        originY: `${Math.round(clamp(anchorY - desiredTop, 24, panelH - 24))}px`,
        ready: true,
      });
      return;
    }

    // Center neatly on compact mobile screens, anchor right over interaction coordinates on tablet/desktop
    const anchor = vw >= 640 ? anchorSnapshotRef.current : null;
    const targetX = anchor ? anchor.x : vw / 2;
    const targetY = anchor ? anchor.y : vh / 2;

    const desiredLeft = targetX - panelW / 2;
    // Bias slightly above the click vertical midpoint so the modal header & primary fields sit directly under the user's eye
    const desiredTop = targetY - Math.min(panelH * 0.42, 180);

    const clampedLeft = clamp(desiredLeft, pad, vw - panelW - pad);
    const clampedTop = clamp(desiredTop, pad, vh - panelH - pad);

    const originX = `${Math.round(clamp(targetX - clampedLeft, 24, Math.max(24, panelW - 24)))}px`;
    const originY = `${Math.round(clamp(targetY - clampedTop, 24, Math.max(24, panelH - 24)))}px`;

    setPos({
      left: clampedLeft,
      top: clampedTop,
      originX,
      originY,
      ready: true,
    });
  }, [open, align]);

  useLayoutEffect(() => {
    if (!open) return;
    recomputePosition();
  }, [open, recomputePosition]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const el = panelRef.current;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => recomputePosition()) : null;
    ro?.observe(el);
    window.addEventListener('resize', recomputePosition, { passive: true });
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', recomputePosition);
    };
  }, [open, recomputePosition]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] overscroll-contain transition-opacity duration-150 ${backdropClassName}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          left: `${pos.left}px`,
          top: `${pos.top}px`,
          transformOrigin: `${pos.originX} ${pos.originY}`,
          opacity: pos.ready ? 1 : 0,
        }}
        className={
          align === 'right-drawer'
            ? `w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl animate-modal-enter ${panelClassName}`
            : `w-[calc(100vw-20px)] sm:w-[calc(100vw-40px)] ${maxWidth} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[88vh] flex flex-col shadow-2xl animate-modal-enter ${panelClassName}`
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
