import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';

export interface TriggerCoordinates {
  x: number;
  y: number;
  rect: {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  };
  timestamp: number;
}

interface OverlayContextValue {
  registerTrigger: (
    source?:
      | React.SyntheticEvent<HTMLElement>
      | MouseEvent
      | PointerEvent
      | HTMLElement
      | null
  ) => void;
  getTriggerCoordinates: () => TriggerCoordinates | null;
}

const OverlayContext = createContext<OverlayContextValue | null>(null);

function extractRect(el: HTMLElement): TriggerCoordinates['rect'] | null {
  if (typeof el.getBoundingClientRect !== 'function') return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

function getViewportSize() {
  if (typeof window === 'undefined') return { width: 1280, height: 800 };
  const vw = window.visualViewport?.width || window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.visualViewport?.height || window.innerHeight || document.documentElement.clientHeight || 800;
  return { width: vw, height: vh };
}

export function OverlayProvider({ children }: { children: React.ReactNode }) {
  const latestTriggerRef = useRef<TriggerCoordinates | null>(null);

  const captureElementOrPoint = useCallback((el: HTMLElement | null, clientX?: number, clientY?: number) => {
    const rect = el ? extractRect(el) : null;
    const vw = getViewportSize();
    const x =
      typeof clientX === 'number' && clientX > 0
        ? clientX
        : rect
        ? rect.left + rect.width / 2
        : vw.width / 2;
    const y =
      typeof clientY === 'number' && clientY > 0
        ? clientY
        : rect
        ? rect.top + rect.height / 2
        : vw.height / 2;

    latestTriggerRef.current = {
      x,
      y,
      rect: rect || {
        top: y - 16,
        left: x - 40,
        right: x + 40,
        bottom: y + 16,
        width: 80,
        height: 32,
      },
      timestamp: Date.now(),
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePointerDown = (e: PointerEvent) => {
      // Ignore clicks already inside an open dialog so nested interactions keep outer context sane
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"]')) return;
      const interactive = (target?.closest('button, a, [role="button"], label, input, select, tr') as HTMLElement | null) || target;
      captureElementOrPoint(interactive, e.clientX, e.clientY);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body || active.closest('[role="dialog"]')) return;
      captureElementOrPoint(active);
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
    window.addEventListener('keydown', handleKeyDown, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [captureElementOrPoint]);

  const registerTrigger = useCallback(
    (
      source?:
        | React.SyntheticEvent<HTMLElement>
        | MouseEvent
        | PointerEvent
        | HTMLElement
        | null
    ) => {
      if (!source) {
        const active = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
        captureElementOrPoint(active);
        return;
      }
      if (source instanceof HTMLElement) {
        captureElementOrPoint(source);
        return;
      }
      const nativeEvt = 'nativeEvent' in source ? (source.nativeEvent as MouseEvent | PointerEvent) : source;
      const target =
        ('currentTarget' in source && source.currentTarget instanceof HTMLElement
          ? source.currentTarget
          : (nativeEvt.target as HTMLElement | null)) || null;
      captureElementOrPoint(
        target,
        'clientX' in nativeEvt ? nativeEvt.clientX : undefined,
        'clientY' in nativeEvt ? nativeEvt.clientY : undefined
      );
    },
    [captureElementOrPoint]
  );

  const getTriggerCoordinates = useCallback((): TriggerCoordinates | null => {
    const latest = latestTriggerRef.current;
    if (latest && Date.now() - latest.timestamp < 5000) {
      return latest;
    }
    if (typeof document !== 'undefined') {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && !active.closest('[role="dialog"]')) {
        const rect = extractRect(active);
        if (rect) {
          return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            rect,
            timestamp: Date.now(),
          };
        }
      }
    }
    return null;
  }, []);

  const value = useMemo<OverlayContextValue>(
    () => ({ registerTrigger, getTriggerCoordinates }),
    [registerTrigger, getTriggerCoordinates]
  );

  return <OverlayContext.Provider value={value}>{children}</OverlayContext.Provider>;
}

export function useDynamicOverlay(): OverlayContextValue {
  const ctx = useContext(OverlayContext);
  if (ctx) return ctx;
  return {
    registerTrigger: () => {},
    getTriggerCoordinates: () => null,
  };
}
