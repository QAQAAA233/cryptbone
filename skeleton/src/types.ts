export type VarValue = number | boolean | string;
export type VarMap = Record<string, VarValue>;

export type MachineDomain = 'workflow' | 'game' | 'protocol';
export type NodeKind = 'normal' | 'goal' | 'hazard';

export interface NodeDef {
  id: string;
  label: string;
  kind: NodeKind;
  x: number;
  y: number;
  description?: string;
  meta?: Record<string, VarValue>;
}

export interface TransitionDef {
  id: string;
  from: string;
  to: string;
  event: string;
  guard?: string;
  effects?: string;
  description?: string;
}

export interface InvariantDef {
  id: string;
  name: string;
  description: string;
  expr: string;
}

export interface StateMachineSpec {
  id: string;
  name: string;
  domain: MachineDomain;
  description: string;
  initialNodeId: string;
  initialVars: VarMap;
  nodes: NodeDef[];
  transitions: TransitionDef[];
  invariants: InvariantDef[];
}

export interface ExecutionSnapshot {
  nodeId: string;
  vars: VarMap;
  step: number;
  lastTransitionId: string | null;
  lastEvent: string | null;
}

export type TraceStatus = 'ok' | 'deadlock' | 'invariant_violated' | 'goal_reached';

export interface CausalTrace {
  initial: ExecutionSnapshot;
  frames: ExecutionSnapshot[];
  status: TraceStatus;
  violatedInvariantId?: string;
  violatedInvariantName?: string;
}

export interface VerificationOptions {
  maxStates?: number;
  maxDepth?: number;
  maxDeadlocks?: number;
  maxViolations?: number;
}

export interface VerificationReport {
  exploredStates: number;
  exploredTransitions: number;
  truncated: boolean;
  reachableNodeIds: string[];
  unreachableNodeIds: string[];
  deadlockTraces: CausalTrace[];
  invariantViolations: CausalTrace[];
  shortestGoalTrace: CausalTrace | null;
  isSound: boolean;
  durationMs: number;
}

export type VerdictFormat = 'machine-json' | 'played-run' | 'unknown';

export interface BfsPair {
  /** BFS result for the spec as found in the artefact. Always present when no rejection. */
  exported: VerificationReport & { maxDepth: number };
  /** BFS result for the matching built-in preset. Present only for Machine_JSON with a preset match. */
  shipped?: VerificationReport & { maxDepth: number };
  /** Set of transitions whose guard or effects differ from the preset. Empty when shipped is absent. */
  guardDiff: Array<{ event: string; original: { guard?: string; effects?: string }; edited: { guard?: string; effects?: string } }>;
  /** Set of invariant rules whose expression differs from the preset. Empty when shipped is absent. */
  ruleDiff: Array<{ name: string; original: string; edited: string }>;
}

export interface PlayedRunFacts {
  /** Number of steps in the played history (steps.length from the artefact). */
  stepCount: number;
  /** Label of the final node. */
  finalNodeLabel: string;
  /** Kind of the final node. */
  finalNodeKind: 'goal' | 'hazard' | 'normal';
  /** Label of the goal node reached (non-null only if reachable). */
  goalLabel: string | null;
  /** Live BFS report from verifyMachine called by the adapter. */
  bfsReport: VerificationReport & { maxDepth: number };
}

export interface VerdictFacts {
  format: VerdictFormat;
  /** Populated for Machine_JSON artefacts. Null when rejected or Played_Run. */
  bfsPair: BfsPair | null;
  /** Populated for Played_Run artefacts when replay succeeded. Null otherwise. */
  playedRun: PlayedRunFacts | null;
  /** Set when the adapter rejected the input before any BFS ran. Null otherwise. */
  rejectionReason: string | null;
  /** Spec id, used to build the "Check it yourself" CLI command. */
  specId: string | null;
  /** Human-readable name of the spec, used for the verdict title. */
  specName: string | null;
  /**
   * Base file name (no directory path) under which the artefact is saved or
   * downloaded. The CLI passes the real base name from argv; the apps pass the
   * name they would use for the download (e.g. idempotent-checkout.json or
   * cryptcraft-run-2.json). Used to build the "Check it yourself" command.
   */
  fileName: string | null;
}

export interface VerdictResult {
  exitCode: 0 | 1 | 2 | 3;
  markdown: string;
  format: VerdictFormat;
}
