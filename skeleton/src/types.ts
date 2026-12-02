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

/** A search result together with the depth it was run at. No verdict is written without that depth. */
export type CheckedReport = VerificationReport & { maxDepth: number };

/** What separates an edited machine from the scenario that ships with the app. */
export interface SpecDiff {
  /** Guards or effects that differ, one entry per transition. */
  guardDiff: Array<{
    event: string;
    original: { guard: string; effects: string };
    edited: { guard: string; effects: string };
  }>;
  /** Invariants whose expression differs. Changing one means the two results answer different questions. */
  ruleDiff: Array<{ name: string; original: string; edited: string }>;
}

export interface ShippedComparison extends SpecDiff {
  report: CheckedReport;
}

/** Facts for one artefact, prepared by an app adapter. The formatter never reads files or runs a search. */
export type VerdictFacts =
  | { format: VerdictFormat; rejection: string }
  | {
      format: 'machine-json';
      name: string;
      /** Name the artefact is saved under, without a directory. Null when there is no file. */
      fileName: string | null;
      report: CheckedReport;
      shipped: ShippedComparison | null;
    }
  | {
      format: 'played-run';
      name: string;
      fileName: string | null;
      /** Moves in the recorded run, after the adapter replayed every one of them. */
      stepCount: number;
      finalNode: { label: string; kind: NodeKind };
      /** Label of the goal room the shortest route ends in. Null when no route was found. */
      goalLabel: string | null;
      report: CheckedReport;
      shipped: ShippedComparison | null;
    };

export interface VerdictResult {
  /** 0 passed, 1 counterexample or softlock, 2 search stopped early, 3 input rejected. */
  exitCode: 0 | 1 | 2 | 3;
  markdown: string;
  format: VerdictFormat;
}
