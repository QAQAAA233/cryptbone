// A bundled SpecterFlow input runs against the shared kernel, without npm or a Kiro host.
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Use Node.js 24 LTS or newer for the CryptBone source quick check.');
  process.exitCode = 1;
} else {
  const { SPECTERFLOW_PRESETS } = await import('../app-1-specterflow/src/presets.ts');
  const { verifyMachine } = await import('../skeleton/src/index.ts');
  const { spec } = SPECTERFLOW_PRESETS.find(({ spec }) => spec.name === 'Verified Connection Lifecycle');
  const result = verifyMachine(spec);
  const verified = result.isSound === true && result.invariantViolations.length === 0;
  console.log(JSON.stringify({
    application: 'SpecterFlow',
    engine: '@cryptbone/core',
    machine: spec.name,
    invariantViolations: result.invariantViolations.length,
    verified,
    kiroHostUsed: false,
  }));
  if (!verified) process.exitCode = 1;
}
