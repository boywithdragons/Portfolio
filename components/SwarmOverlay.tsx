'use client';

import { useEffect, useRef } from 'react';
import { SwarmEngine } from '../lib/swarm/engine';
import { finishSwarm, revealSwarmBase, useViewModeState } from '../lib/swarm/view-mode';

export interface SwarmOverlayProps {
  /** Called when Phase 3 (hand-off) ends. */
  onComplete: () => void;
  /** 1 = normal, 2 = fast. The HUD's 2× button toggles it at runtime. */
  speed: 1 | 2;
  /** Set true to trigger Go Live from outside (e.g. the toggle was clicked during the build). */
  exitRequested?: boolean;
}

/**
 * Swarm view layer. Renders nothing into the React tree: it mounts a <swarm-host>
 * custom element with an open Shadow DOM (fully CSS-isolated) on document.body,
 * and removes every trace of it on hand-off or unmount.
 */
export default function SwarmOverlay({ onComplete, speed, exitRequested = false }: SwarmOverlayProps) {
  const engineRef = useRef<SwarmEngine | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const engine = new SwarmEngine({
      speed,
      onComplete: () => onCompleteRef.current(),
      onReveal: revealSwarmBase,
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // The engine is created once per mount; speed/exit changes are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setSpeed(speed);
  }, [speed]);

  useEffect(() => {
    if (exitRequested) engineRef.current?.goLive();
  }, [exitRequested]);

  return null;
}

/** Drop-in mount point: renders the overlay while the view mode is (or is leaving) 'swarm'. */
export function SwarmMount() {
  const { overlay } = useViewModeState();
  if (overlay === 'off') return null;
  return <SwarmOverlay speed={1} onComplete={finishSwarm} exitRequested={overlay === 'exiting'} />;
}
