import type { StateMachineSpec } from '@cryptbone/core';

export interface HauntedPreset {
  spec: StateMachineSpec;
  hauntSummary: string;
  suggestedFix?: {
    label: string;
    description: string;
    transitionId: string;
    newGuard: string;
    newEffects?: string;
  };
}

export const SPECTERFLOW_PRESETS: HauntedPreset[] = [
  {
    spec: {
      id: 'idempotent-checkout',
      name: 'Idempotent Checkout Retry',
      domain: 'workflow',
      description:
        'Payment retry pipeline where an unguarded timeout retry triggers a silent double-charge.',
      initialNodeId: 'cart',
      initialVars: { charges: 0, retries: 0, idempotencyKey: true },
      nodes: [
        { id: 'cart', label: 'Cart Ready', kind: 'normal', x: 90, y: 180 },
        { id: 'pending', label: 'Gateway Pending', kind: 'normal', x: 310, y: 100 },
        { id: 'timeout', label: 'Network Timeout', kind: 'normal', x: 310, y: 270 },
        { id: 'settled', label: 'Order Settled', kind: 'goal', x: 560, y: 100 },
        { id: 'failed', label: 'Order Aborted', kind: 'goal', x: 560, y: 270 },
      ],
      transitions: [
        {
          id: 't_submit',
          from: 'cart',
          to: 'pending',
          event: 'SUBMIT_PAYMENT',
          guard: 'charges == 0',
          effects: 'charges += 1',
        },
        {
          id: 't_ack',
          from: 'pending',
          to: 'settled',
          event: 'GATEWAY_OK',
          guard: 'charges == 1',
          effects: '',
        },
        {
          id: 't_timeout',
          from: 'pending',
          to: 'timeout',
          event: 'HTTP_504',
          guard: '',
          effects: 'retries += 1',
        },
        {
          id: 't_retry_charge',
          from: 'timeout',
          to: 'pending',
          event: 'RETRY_PAYMENT',
          guard: 'retries <= 2',
          effects: 'charges += 1',
        },
        {
          id: 't_abort',
          from: 'timeout',
          to: 'failed',
          event: 'GIVE_UP',
          guard: 'retries >= 1',
          effects: '',
        },
      ],
      invariants: [
        {
          id: 'inv-single-charge',
          name: 'At-Most-Once Charge',
          description: 'Customer must never be charged more than once across retries',
          expr: 'charges <= 1',
        },
      ],
    },
    hauntSummary: 'RETRY_PAYMENT increments charges without checking charges == 0.',
    suggestedFix: {
      label: 'Enforce Idempotency Key Guard',
      description: 'Change RETRY_PAYMENT effect to preserve existing charge instead of charging again.',
      transitionId: 't_retry_charge',
      newGuard: 'retries <= 2 && idempotencyKey',
      newEffects: 'retries += 0',
    },
  },
  {
    spec: {
      id: 'oauth-pkce-refresh',
      name: 'OAuth PKCE Token Refresh',
      domain: 'protocol',
      description:
        'Session rotation workflow where an expired refresh token strands users in a deadlock.',
      initialNodeId: 'signed_in',
      initialVars: { accessValid: true, refreshUsed: false, revoked: false },
      nodes: [
        { id: 'signed_in', label: 'Active Session', kind: 'normal', x: 100, y: 170 },
        { id: 'expired', label: 'Access Expired', kind: 'normal', x: 320, y: 90 },
        { id: 'reauth_trap', label: 'Zombie Refresh Loop', kind: 'normal', x: 320, y: 270 },
        { id: 'signed_out', label: 'Clean Sign-Out', kind: 'goal', x: 560, y: 170 },
      ],
      transitions: [
        {
          id: 't_expire',
          from: 'signed_in',
          to: 'expired',
          event: 'TTL_EXPIRED',
          guard: '',
          effects: 'accessValid = false',
        },
        {
          id: 't_refresh',
          from: 'expired',
          to: 'signed_in',
          event: 'ROTATE_TOKEN',
          guard: '!refreshUsed && !revoked',
          effects: 'accessValid = true; refreshUsed = true',
        },
        {
          id: 't_stale_race',
          from: 'expired',
          to: 'reauth_trap',
          event: 'CONCURRENT_REFRESH',
          guard: 'refreshUsed',
          effects: 'revoked = true',
        },
        {
          id: 't_logout',
          from: 'signed_in',
          to: 'signed_out',
          event: 'USER_LOGOUT',
          guard: '',
          effects: 'accessValid = false',
        },
        {
          id: 't_relogin',
          from: 'reauth_trap',
          to: 'signed_out',
          event: 'FORCE_REAUTH',
          guard: 'false',
          effects: 'accessValid = false',
        },
      ],
      invariants: [
        {
          id: 'inv-no-zombie',
          name: 'No Revoked Active Session',
          description: 'A revoked token must never hold an active session',
          expr: '!(revoked && accessValid)',
        },
      ],
    },
    hauntSummary: 'CONCURRENT_REFRESH enters Zombie Refresh Loop with disabled FORCE_REAUTH recovery.',
    suggestedFix: {
      label: 'Enable Clean Sign-Out on Reuse Detection',
      description: 'Enable FORCE_REAUTH when revoked == true so stale token races exit cleanly.',
      transitionId: 't_relogin',
      newGuard: 'revoked',
    },
  },
  {
    spec: {
      id: 'distributed-lock-lease',
      name: 'Distributed Lock Lease',
      domain: 'protocol',
      description:
        'Two workers racing on a shared lease where a slow GC pause causes split-brain ownership.',
      initialNodeId: 'free',
      initialVars: { holders: 0, leaseEpoch: 0, gcPaused: false },
      nodes: [
        { id: 'free', label: 'Lock Free', kind: 'normal', x: 95, y: 170 },
        { id: 'worker_a', label: 'Worker A Held', kind: 'normal', x: 315, y: 90 },
        { id: 'split_brain', label: 'Split-Brain Lease', kind: 'normal', x: 315, y: 270 },
        { id: 'committed', label: 'Safe Commit', kind: 'goal', x: 560, y: 170 },
      ],
      transitions: [
        {
          id: 't_acq_a',
          from: 'free',
          to: 'worker_a',
          event: 'ACQUIRE_A',
          guard: 'holders == 0',
          effects: 'holders += 1; leaseEpoch += 1',
        },
        {
          id: 't_gc_b',
          from: 'worker_a',
          to: 'split_brain',
          event: 'LEASE_STEAL_B',
          guard: 'leaseEpoch < 3',
          effects: 'holders += 1; gcPaused = true',
        },
        {
          id: 't_commit_a',
          from: 'worker_a',
          to: 'committed',
          event: 'COMMIT_A',
          guard: 'holders == 1 && !gcPaused',
          effects: 'holders -= 1',
        },
        {
          id: 't_release_b',
          from: 'split_brain',
          to: 'committed',
          event: 'STALE_WRITE_B',
          guard: '',
          effects: 'holders -= 1',
        },
      ],
      invariants: [
        {
          id: 'inv-mutex',
          name: 'Mutual Exclusion',
          description: 'At most 1 worker may hold the lock at any step',
          expr: 'holders <= 1',
        },
      ],
    },
    hauntSummary: 'LEASE_STEAL_B grants Worker B while Worker A still holds the lock.',
    suggestedFix: {
      label: 'Require Fencing Token & Zero Holders',
      description: 'Guard LEASE_STEAL_B with holders == 0 so split-brain cannot occur.',
      transitionId: 't_gc_b',
      newGuard: 'holders == 0',
    },
  },
  {
    spec: {
      id: 'webhook-dead-letter',
      name: 'Webhook Retry & Backpressure',
      domain: 'workflow',
      description:
        'Event dispatcher that overflows its retry buffer unless capped with a dead-letter route.',
      initialNodeId: 'queued',
      initialVars: { queueDepth: 1, maxQueue: 3, delivered: false },
      nodes: [
        { id: 'queued', label: 'Queued', kind: 'normal', x: 100, y: 170 },
        { id: 'retrying', label: 'Backoff Retry', kind: 'normal', x: 330, y: 170 },
        { id: 'delivered', label: 'Delivered', kind: 'goal', x: 560, y: 95 },
        { id: 'dlq', label: 'Dead Letter Queue', kind: 'goal', x: 560, y: 255 },
      ],
      transitions: [
        {
          id: 't_dispatch_ok',
          from: 'queued',
          to: 'delivered',
          event: 'DELIVER_200',
          guard: 'queueDepth <= maxQueue',
          effects: 'delivered = true; queueDepth -= 1',
        },
        {
          id: 't_fail',
          from: 'queued',
          to: 'retrying',
          event: 'WEBHOOK_500',
          guard: '',
          effects: '',
        },
        {
          id: 't_requeue',
          from: 'retrying',
          to: 'queued',
          event: 'REQUEUE',
          guard: '',
          effects: 'queueDepth += 1',
        },
        {
          id: 't_dlq',
          from: 'retrying',
          to: 'dlq',
          event: 'MOVE_TO_DLQ',
          guard: 'queueDepth >= maxQueue',
          effects: 'queueDepth = 0',
        },
      ],
      invariants: [
        {
          id: 'inv-bounded-queue',
          name: 'Bounded Buffer Capacity',
          description: 'Queue depth must never exceed maxQueue',
          expr: 'queueDepth <= maxQueue',
        },
      ],
    },
    hauntSummary: 'REQUEUE increments queueDepth unboundedly when retries keep failing.',
    suggestedFix: {
      label: 'Cap Requeue Below Max Buffer',
      description: 'Guard REQUEUE with queueDepth < maxQueue so overflowing items hit DLQ.',
      transitionId: 't_requeue',
      newGuard: 'queueDepth < maxQueue',
    },
  },
  {
    spec: {
      id: 'clean-tcp-handshake',
      name: 'Verified Connection Lifecycle',
      domain: 'protocol',
      description:
        'Reference clean state machine demonstrating zero violations and clean teardown.',
      initialNodeId: 'closed',
      initialVars: { synSent: false, acked: false, openSockets: 0 },
      nodes: [
        { id: 'closed', label: 'CLOSED', kind: 'normal', x: 95, y: 175 },
        { id: 'syn_sent', label: 'SYN_SENT', kind: 'normal', x: 270, y: 95 },
        { id: 'established', label: 'ESTABLISHED', kind: 'normal', x: 455, y: 175 },
        { id: 'terminated', label: 'FIN_CLOSED', kind: 'goal', x: 270, y: 265 },
      ],
      transitions: [
        {
          id: 't_syn',
          from: 'closed',
          to: 'syn_sent',
          event: 'SEND_SYN',
          guard: 'openSockets == 0',
          effects: 'synSent = true',
        },
        {
          id: 't_synack',
          from: 'syn_sent',
          to: 'established',
          event: 'RECV_SYN_ACK',
          guard: 'synSent',
          effects: 'acked = true; openSockets = 1',
        },
        {
          id: 't_abort_syn',
          from: 'syn_sent',
          to: 'terminated',
          event: 'TIMEOUT_RST',
          guard: '',
          effects: 'synSent = false; openSockets = 0',
        },
        {
          id: 't_fin',
          from: 'established',
          to: 'terminated',
          event: 'CLOSE_FIN',
          guard: 'acked',
          effects: 'openSockets = 0; acked = false',
        },
      ],
      invariants: [
        {
          id: 'inv-single-socket',
          name: 'Single Active Socket',
          description: 'Open sockets stay bounded between 0 and 1',
          expr: 'openSockets >= 0 && openSockets <= 1',
        },
      ],
    },
    hauntSummary: 'Reference model: all invariants hold across the full reachable state space.',
  },
];
