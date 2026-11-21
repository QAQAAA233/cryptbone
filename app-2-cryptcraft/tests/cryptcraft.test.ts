import { describe, expect, it } from 'vitest';
import { verifyMachine } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';

describe('CryptCraft Campaign Solvability & Softlock Prover', () => {
  it('proves levels I-III are mathematically winnable within par moves', () => {
    for (const lvl of CRYPT_LEVELS.slice(0, 3)) {
      const report = verifyMachine(lvl.spec);
      expect(report.shortestGoalTrace).not.toBeNull();
      expect(report.shortestGoalTrace!.frames.length).toBeLessThanOrEqual(lvl.parMoves + 1);
    }
  });

  it('proves level IV catches the intentional softlock and becomes solvable once fixed', () => {
    const broken = CRYPT_LEVELS[3];
    const brokenReport = verifyMachine(broken.spec);
    expect(brokenReport.shortestGoalTrace).toBeNull();
    expect(brokenReport.deadlockTraces.length).toBeGreaterThan(0);

    const fix = broken.softlockShowcase!;
    const fixedSpec = {
      ...broken.spec,
      transitions: broken.spec.transitions.map((t) =>
        t.id === fix.transitionId ? { ...t, guard: fix.newGuard } : t
      ),
    };
    const fixedReport = verifyMachine(fixedSpec);
    expect(fixedReport.shortestGoalTrace).not.toBeNull();
  });
});
