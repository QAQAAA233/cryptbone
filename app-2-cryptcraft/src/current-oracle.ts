import {
  findViolatedInvariant,
  getAvailableTransitions,
  verifyMachine,
  type ExecutionSnapshot,
  type StateMachineSpec,
} from '@cryptbone/core';

export type OracleHint =
  | { status: 'found'; transitionId: string; remainingMoves: number }
  | { status: 'goal' | 'blocked' | 'limit' | 'invalid' };

export function getCurrentOracleHint(
  spec: StateMachineSpec,
  snapshot: ExecutionSnapshot,
  maxDepth: number,
): OracleHint {
  const node = spec.nodes.find((item) => item.id === snapshot.nodeId);
  if (!node || !Number.isInteger(maxDepth) || maxDepth < 0) return { status: 'invalid' };
  try {
    if (node.kind === 'hazard' || findViolatedInvariant(spec, snapshot.vars)) return { status: 'blocked' };
    if (node.kind === 'goal') return { status: 'goal' };

    // The studio still verifies the level from its original start. The oracle
    // verifies a separate state rooted at the player's exact room and inventory.
    const proof = verifyMachine(
      { ...spec, initialNodeId: snapshot.nodeId, initialVars: { ...snapshot.vars } },
      { maxDepth, maxDeadlocks: 0, maxViolations: 0 },
    );
    const transitionId = proof.shortestGoalTrace?.frames[0]?.lastTransitionId;
    if (transitionId) {
      if (!getAvailableTransitions(spec, snapshot).some((t) => t.id === transitionId)) {
        return { status: 'invalid' };
      }
      return { status: 'found', transitionId, remainingMoves: proof.shortestGoalTrace!.frames.length };
    }
    return { status: proof.truncated ? 'limit' : 'blocked' };
  } catch {
    return { status: 'invalid' };
  }
}
