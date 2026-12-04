import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ActionProgressStatus = 'idle' | 'running' | 'success' | 'error';

export interface ActionProgressState {
  status: ActionProgressStatus;
  percent: number;
  label: string;
  detail?: string;
}

type Listener = (state: ActionProgressState) => void;

const listeners = new Set<Listener>();
let currentState: ActionProgressState = { status: 'idle', percent: 0, label: '' };
let timerRef: ReturnType<typeof setInterval> | null = null;
let dismissRef: ReturnType<typeof setTimeout> | null = null;
let activeId = 0;

function emit(next: ActionProgressState) {
  currentState = next;
  listeners.forEach((cb) => cb(next));
}

function clearTimers() {
  if (timerRef) {
    clearInterval(timerRef);
    timerRef = null;
  }
  if (dismissRef) {
    clearTimeout(dismissRef);
    dismissRef = null;
  }
}

export const actionProgressBus = {
  start(label = 'Saving changes...', detail?: string): number {
    clearTimers();
    activeId += 1;
    const id = activeId;
    emit({ status: 'running', percent: 18, label, detail });
    timerRef = setInterval(() => {
      if (currentState.status !== 'running') {
        if (timerRef) clearInterval(timerRef);
        return;
      }
      const nextPct = currentState.percent >= 90 ? 90 : Math.min(90, currentState.percent + Math.max(4, Math.round((92 - currentState.percent) * 0.25)));
      emit({ ...currentState, percent: nextPct });
    }, 180);
    return id;
  },

  succeed(id: number, label = 'Saved successfully', detail?: string) {
    if (id !== activeId) return;
    clearTimers();
    emit({ status: 'success', percent: 100, label, detail });
    dismissRef = setTimeout(() => {
      if (id === activeId) {
        emit({ status: 'idle', percent: 0, label: '' });
      }
    }, 2400);
  },

  fail(id: number, label = 'Action could not be completed', detail?: string) {
    if (id !== activeId) return;
    clearTimers();
    emit({ status: 'error', percent: 100, label, detail });
    dismissRef = setTimeout(() => {
      if (id === activeId) {
        emit({ status: 'idle', percent: 0, label: '' });
      }
    }, 4200);
  },

  dismiss() {
    clearTimers();
    emit({ status: 'idle', percent: 0, label: '' });
  },

  subscribe(cb: Listener) {
    listeners.add(cb);
    cb(currentState);
    return () => {
      listeners.delete(cb);
    };
  },
};

interface ActionProgressContextValue {
  state: ActionProgressState;
  trackAction: <T>(label: string, fn: () => Promise<T>, successLabel?: string) => Promise<T>;
  dismiss: () => void;
}

const ActionProgressContext = createContext<ActionProgressContextValue | null>(null);

export function ActionProgressProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ActionProgressState>(currentState);

  useEffect(() => {
    return actionProgressBus.subscribe(setState);
  }, []);

  const trackAction = useCallback(async <T,>(label: string, fn: () => Promise<T>, successLabel?: string): Promise<T> => {
    const id = actionProgressBus.start(label);
    try {
      const result = await fn();
      actionProgressBus.succeed(id, successLabel || `${label.replace(/\.\.\.$/, '')} completed`);
      return result;
    } catch (err: unknown) {
      actionProgressBus.fail(
        id,
        'Action failed',
        err instanceof Error ? err.message : 'Please review your entries and try again.'
      );
      throw err;
    }
  }, []);

  const dismiss = useCallback(() => actionProgressBus.dismiss(), []);

  return (
    <ActionProgressContext.Provider value={{ state, trackAction, dismiss }}>
      {children}
    </ActionProgressContext.Provider>
  );
}

export function useActionProgress() {
  const ctx = useContext(ActionProgressContext);
  if (!ctx) {
    return {
      state: { status: 'idle' as const, percent: 0, label: '' },
      trackAction: async <T,>(_label: string, fn: () => Promise<T>) => fn(),
      dismiss: () => {},
    };
  }
  return ctx;
}
