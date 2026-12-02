// Shared types and constants for Swarm view mode.

export type ViewMode = 'day' | 'ps' | 'swarm';
export type BaseMode = 'day' | 'ps';

export const VIEW_STORAGE_KEY = 'portfolio-view';
export const HIDE_STYLE_ID = 'swarm-hide-style';

export type SectionKey = 'nav' | 'hero' | 'skills' | 'projects' | 'experience' | 'contact';

/** Layer a task lives in: 'page' scrolls with the document, 'fixed' stays in the viewport (sticky nav). */
export type Layer = 'page' | 'fixed';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface VisualStyle {
  backgroundColor: string;
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
  borderTop: string;
  borderRight: string;
  borderBottom: string;
  borderLeft: string;
  borderRadius: string;
  boxShadow: string;
  backdropFilter: string;
}

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  fontStyle: string;
  lineHeight: string;
  letterSpacing: string;
  color: string;
  textTransform: string;
  textAlign: string;
  whiteSpace: string;
  textShadow: string;
  /** Gradient text: background-image clipped to text. Empty when not gradient text. */
  gradient: string;
}

export type TaskKind = 'rect' | 'text' | 'line' | 'guide' | 'asset' | 'duplicate';
export type TaskStatus = 'pending' | 'active' | 'done' | 'failed';

interface TaskBase {
  id: number;
  kind: TaskKind;
  section: number;
  layer: Layer;
  deps: number[];
  status: TaskStatus;
  /** Short label shown in the cursor badge / HUD. */
  label: string;
  /** Paint order inside the build layer (pre-order DOM index). */
  z: number;
  /** Anchor used for nearest-task picking (layer coordinates). */
  box: Box;
}

export interface RectTask extends TaskBase {
  kind: 'rect';
  style: VisualStyle;
}

export interface TextTask extends TaskBase {
  kind: 'text';
  text: string;
  style: TextStyle;
  heading: boolean;
  signature: boolean;
  placeholder: boolean;
  magnet: boolean;
}

export interface LineTask extends TaskBase {
  kind: 'line';
  from: Point;
  to: Point;
  color: string;
  width: number;
}

export interface GuideTask extends TaskBase {
  kind: 'guide';
  orientation: 'h' | 'v';
  pos: number;
}

export interface AssetTask extends TaskBase {
  kind: 'asset';
  source: Element;
  style: VisualStyle | null;
  color: string;
}

export type StructNode =
  | { kind: 'rect'; box: Box; style: VisualStyle; z: number }
  | { kind: 'asset'; box: Box; source: Element; style: VisualStyle | null; color: string; z: number }
  | { kind: 'line'; from: Point; to: Point; color: string; width: number; z: number };

export interface DuplicateTask extends TaskBase {
  kind: 'duplicate';
  masterIds: number[];
  masterBox: Box;
  /** Box of the sibling the ghost is dragged from (master or previous duplicate). */
  fromBox: Box;
  structure: StructNode[];
  groupSize: number;
}

export type Task = RectTask | TextTask | LineTask | GuideTask | AssetTask | DuplicateTask;

export interface SectionInfo {
  index: number;
  key: SectionKey;
  label: string;
  roots: Element[];
  layer: Layer;
  state: 'waiting' | 'snapshotting' | 'ready' | 'done';
  taskIds: number[];
}

export interface AgentDef {
  name: string;
  color: string;
  /** Task kinds this agent prefers (others are still allowed, at a distance penalty). */
  prefers: TaskKind[];
}

export const AGENTS: AgentDef[] = [
  { name: 'Frame', color: '#0078D4', prefers: ['rect', 'guide'] },
  { name: 'Type', color: '#00B4A0', prefers: ['text'] },
  { name: 'Style', color: '#8A2BE2', prefers: ['duplicate', 'line'] },
  { name: 'Asset', color: '#FFB900', prefers: ['asset'] },
];

export const FIGMA_BLUE = '#0D99FF';
export const GUIDE_RED = '#F24822';
