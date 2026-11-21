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
