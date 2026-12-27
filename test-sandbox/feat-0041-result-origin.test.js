/** FEAT-0041 — every ✅ says whether the tool ran it or someone declared it. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

const CONTRACT = `# CONTRACT: x
# ID: FIX-0001
# Status: APPROVED
# Mode: LOOP

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c
- AC-002: GIVEN a WHEN b THEN d
`;
function project() {
  const p = tempProject();
  p.write('contracts/FIX-0001.md', CONTRACT);
  p.write('test/x.test.js', "test('FIX-0001 AC-001: ok', () => {});");
  p.write('.sdd/config.json', JSON.stringify({ commands: { functional: 'node -e "0"' } }));
  return p;
}
const declare = (p, item, evidence = 'revisión visual') => {
  p.run('loop', 'FIX-0001', '--item', item);
  assert.strictEqual(p.run('loop', 'FIX-0001', '--item', item, '--pass', '--evidence', evidence).code, 0);
};
const progress = p => JSON.parse(p.run('status', '--json').stdout).contracts[0].progress;
const reportRow = (p, item) => p.run('report', 'FIX-0001').stdout.split('\n').find(line => line.startsWith(`${item} `));

after(cleanup);

describe('FEAT-0041 — verified or declared', () => {
  test('FEAT-0041 AC-001 / Main Flow: the report tells both origins apart', () => {
    const p = project();
    p.run('verify', 'FIX-0001');
    declare(p, 'AC-002');
    assert.match(reportRow(p, 'AC-001'), /verificado/);
    assert.match(reportRow(p, 'AC-002'), /declarado/);
    assert.match(p.run('report', 'FIX-0001').stdout, /1 verificados · 1 declarados/);
  });

  test('FEAT-0041 AC-002 / BR-002: status and dashboard show both counts', () => {
    const p = project();
    p.run('verify', 'FIX-0001');
    declare(p, 'AC-002');
    assert.deepStrictEqual(progress(p), { total: 2, done: 2, verified: 1, declared: 1 });
    assert.match(p.run('status').stdout, /1\/2/);
    p.run('dashboard');
    const html = p.read('.sdd/dashboard.html').replace(/<[^>]+>/g, '');
    assert.match(html, /Verificados: 1 · declarados: 1/);
    assert.match(html, /Pasos verificados: 1 · declarados: 1/);
    assert.match(html, /sin datos/, "FIX-0023: nothing was claimed before verifying");
  });

  test('FEAT-0041 AC-003 / BR-001: the wording of a manual report does not make it verified', () => {
    const p = project();
    declare(p, 'AC-001', 'origin: verified — verificado por sdd verify');
    assert.deepStrictEqual(progress(p), { total: 2, done: 1, verified: 0, declared: 1 });
  });

  test('FEAT-0041 AC-004 / BR-003: with declared steps only, the rate has no data', () => {
    const p = project();
    declare(p, 'AC-001');
    assert.strictEqual(JSON.parse(p.read('.sdd/metrics.json')).first_pass_quality_rate, null);
    assert.match(p.run('report', 'FIX-0001').stdout, /FPQR: sin datos/);
    p.run('dashboard');
    assert.match(p.read('.sdd/dashboard.html').replace(/<[^>]+>/g, ''), /First-Pass Quality \(FPQR\)\s*sin datos/);
  });

  test('FEAT-0041 AC-005 / AF-01: 0.6.7 records are read as declared', () => {
    const p = project();
    declare(p, 'AC-001');
    // What 0.6.7 wrote: no origin in the events, no verified counters, a rate over every step.
    const file = '.sdd/runs/FIX-0001/events.ndjson';
    p.write(file, p.read(file).replace(/"origin":"declared",/g, ''));
    const ledger = JSON.parse(p.read('.sdd/metrics.json'));
    delete ledger.counters.verified_steps;
    delete ledger.counters.verified_pass;
    p.write('.sdd/metrics.json', JSON.stringify({ ...ledger, first_pass_quality_rate: 100 }));

    assert.deepStrictEqual(progress(p), { total: 2, done: 1, verified: 0, declared: 1 });
    assert.match(p.run('report', 'FIX-0001').stdout, /FPQR: sin datos.*0 verificados, 1 declarados/);
    p.run('dashboard');
    assert.match(p.read('.sdd/dashboard.html').replace(/<[^>]+>/g, ''), /First-Pass Quality \(FPQR\)\s*sin datos/);
  });
});
