'use client';

// Three-state view mode (Day → PS → Swarm → Day …) layered on top of the existing
// Day/PS theme. The existing theme state and its persistence stay the source of truth
// for Day vs PS; this store only adds 'swarm' and the 'portfolio-view' key.

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { prefersReducedMotion, prepareSwarmHide } from './engine';
import { VIEW_STORAGE_KEY, type BaseMode, type ViewMode } from './types';

export type OverlayState = 'off' | 'on' | 'exiting';

interface State {
  mode: ViewMode;
  overlay: OverlayState;
  hydrated: boolean;
}

let state: State = { mode: 'day', overlay: 'off', hydrated: false };
const listeners = new Set<() => void>();
let applyBase: ((b: BaseMode) => void) | null = null;

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = (): State => state;
const SERVER_STATE: State = { mode: 'day', overlay: 'off', hydrated: false };
const getServerSnapshot = (): State => SERVER_STATE;

function read(): ViewMode | null {
  try {
    const v = localStorage.getItem(VIEW_STORAGE_KEY);
    return v === 'day' || v === 'ps' || v === 'swarm' ? v : null;
  } catch {
    return null;
  }
}

function write(m: ViewMode): void {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, m);
  } catch {
    /* private mode */
  }
}

function enterSwarm(): void {
  applyBase?.('day'); // Swarm rebuilds the Day look, and hands off to Day.
  if (prefersReducedMotion()) {
    // Reduced motion: skip the effect entirely, land on Day immediately.
    write('day');
    set({ mode: 'day', overlay: 'off', hydrated: true });
    return;
  }
  document.documentElement.setAttribute('data-view', 'swarm');
  prepareSwarmHide(); // blank canvas on the same frame as the click
  write('swarm');
  set({ mode: 'swarm', overlay: 'on', hydrated: true });
}

/** Leave Swarm. The overlay runs its Phase 3 hand-off, then calls finishSwarm(). */
function exitSwarm(next: BaseMode): void {
  write(next);
  set({ mode: next, overlay: state.overlay === 'off' ? 'off' : 'exiting' });
  if (state.overlay === 'off') document.documentElement.removeAttribute('data-view');
}

/** Called by the overlay when Phase 3 finishes (build complete, Go Live, Esc or toggle). */
export function finishSwarm(): void {
  document.documentElement.removeAttribute('data-view');
  const next: BaseMode = state.mode === 'ps' ? 'ps' : 'day';
  if (state.mode === 'swarm') write('day'); // natural completion lands on Day
  set({ mode: next, overlay: 'off' });
  applyBase?.(next);
}

export function useViewModeState(): State {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Hook for the existing toggle.
 * @param base     the current Day/PS value from the existing theme state
 * @param setBase  the existing setter (keeps the existing Day/PS persistence)
 */
export function useViewMode(base: BaseMode, setBase: (b: BaseMode) => void): {
  mode: ViewMode;
  overlay: OverlayState;
  cycle: () => void;
} {
  const s = useViewModeState();
  const setBaseRef = useRef(setBase);
  setBaseRef.current = setBase;

  useEffect(() => {
    applyBase = (b) => setBaseRef.current(b);
  });

  // Hydrate once per page load: restore Swarm if it was the last mode.
  useEffect(() => {
    if (state.hydrated) return;
    if (read() === 'swarm') enterSwarm();
    else set({ mode: base, hydrated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow Day/PS changes made elsewhere (e.g. the existing boot script).
  useEffect(() => {
    if (state.hydrated && state.overlay === 'off' && state.mode !== 'swarm' && state.mode !== base) {
      set({ mode: base });
    }
  }, [base]);

  const cycle = useCallback(() => {
    const m = state.mode;
    if (state.overlay === 'exiting') return; // hand-off already running
    if (m === 'day') {
      setBaseRef.current('ps');
      write('ps');
      set({ mode: 'ps' });
    } else if (m === 'ps') {
      enterSwarm();
    } else {
      // Clicking during the build = Go Live, landing on the next mode (Day).
      exitSwarm('day');
    }
  }, []);

  return { mode: s.hydrated ? s.mode : base, overlay: s.overlay, cycle };
}
