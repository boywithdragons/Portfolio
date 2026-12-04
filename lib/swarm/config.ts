// Swarm agent configuration. The first four keep the original names/colours;
// the rest extend the swarm without changing the Day/PS experience.

import type { AgentDef } from './types';

/** Default desktop agent count. */
export const AGENT_COUNT = 8;
/** Hard upper bound. */
export const MAX_AGENTS = 12;
/** Adaptive scaling never goes below this. */
export const MIN_AGENTS = 4;

export const AGENT_PALETTE: readonly AgentDef[] = [
  { name: 'Frame', color: '#0078D4', prefers: ['rect', 'guide'] },
  { name: 'Type', color: '#00B4A0', prefers: ['text'] },
  { name: 'Style', color: '#8A2BE2', prefers: ['duplicate', 'line'] },
  { name: 'Asset', color: '#FFB900', prefers: ['asset'] },
  { name: 'Layout', color: '#E3008C', prefers: ['rect', 'guide'] },
  { name: 'Motion', color: '#FF6B35', prefers: ['duplicate', 'line'] },
  { name: 'Icon', color: '#7FBA00', prefers: ['asset'] },
  { name: 'Copy', color: '#00A4EF', prefers: ['text'] },
  { name: 'Grid', color: '#B4009E', prefers: ['rect', 'guide'] },
  { name: 'Flow', color: '#00CC6A', prefers: ['line', 'guide'] },
  { name: 'Node', color: '#FF4343', prefers: ['rect', 'duplicate'] },
  { name: 'Tone', color: '#9A7BFF', prefers: ['text', 'asset'] },
];

/** Slice of the palette for a given count, clamped to the hard bounds. */
export function agentDefsFor(count: number): AgentDef[] {
  const n = Math.max(MIN_AGENTS, Math.min(MAX_AGENTS, Math.round(count)));
  return AGENT_PALETTE.slice(0, n);
}

/**
 * Desktop starts at 8. Low-core machines and touch/mobile start at 4–5 so the
 * first frames stay smooth; the engine can still drop further if it must.
 */
export function initialAgentCount(): number {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return MIN_AGENTS;
  const cores = Number(navigator.hardwareConcurrency) || AGENT_COUNT;
  if (cores <= 4) return MIN_AGENTS;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  if (coarse || window.innerWidth < 768) return Math.min(5, MAX_AGENTS);
  return Math.min(AGENT_COUNT, MAX_AGENTS);
}
