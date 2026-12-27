/** FIX-0023 — the first-pass rate counts claimed items once, with their first verified result. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

function project() {
  const p = tempProject();
  p.write('contracts/FIX-0001.md', '# CONTRACT: x\n# ID: FIX-0001\n# Status: APPROVED\n# Mode: LOOP\n\n## Acceptance Criteria\n- AC-001: GIVEN a WHEN b THEN c\n- AC-002: GIVEN a WHEN b THEN d\n');
  p.write('test/x.test.js', "test('FIX-0001 AC-001'); test('FIX-0001 AC-002');");
  p.write('.sdd/config.json', JSON.stringify({ commands: { functional: 'node check.js' } }));
  const suite = passes => p.write('check.js', `process.exit(${passes ? 0 : 1})`);
  const metrics = () => JSON.parse(p.read('.sdd/metrics.json'));
  return { ...p, suite, metrics, claim: item => p.run('loop', 'FIX-0001', '--item', item), verify: () => p.run('verify', 'FIX-0001') };
}

after(cleanup);

describe('FIX-0023 — first-pass rate', () => {
  test('FIX-0023 AC-001 / BR-002 / Main Flow: without claims there is no rate, and the steps still count as verified', () => {
    const p = project();
    p.suite(false);
    for (let i = 0; i < 3; i += 1) p.verify();
    p.suite(true);
    assert.strictEqual(p.verify().code, 0);
    assert.strictEqual(p.metrics().first_pass_quality_rate, null);
    assert.strictEqual(p.metrics().counters.verified_pass, 2);
  });

  test('FIX-0023 AC-002: one item at the first attempt and one after a failure give 50', () => {
    const p = project();
    p.claim('AC-001');
    p.suite(false);
    p.verify();
    p.suite(true);
    p.claim('AC-002');
    p.verify();
    assert.strictEqual(p.metrics().first_pass_quality_rate, 50);
  });

  test('FIX-0023 AC-003 / BR-001: an item that fails twice counts once', () => {
    const p = project();
    p.suite(false);
    for (let i = 0; i < 2; i += 1) { p.claim('AC-001'); p.verify(); }
    p.suite(true);
    p.claim('AC-001');
    p.verify();
    const { counters, first_pass_quality_rate: rate } = p.metrics();
    assert.deepStrictEqual([counters.first_pass_items, counters.first_pass_ok, rate], [1, 0, 0]);
  });

  test('FIX-0023 BR-001: a declared failure before the first verification is not a first pass', () => {
    const p = project();
    p.suite(true);
    p.claim('AC-001');
    p.run('loop', 'FIX-0001', '--item', 'AC-001', '--fail', '--evidence', 'rojo');
    p.verify();
    assert.strictEqual(p.metrics().first_pass_quality_rate, 0);
  });

  test('FIX-0023 AC-004 / BR-003: a 0.7.0 ledger keeps its totals and starts the rate again', () => {
    const p = project();
    p.suite(true);
    p.write('.sdd/metrics.json', JSON.stringify({ schema_version: 1, first_pass_quality_rate: 100, counters: { steps_total: 6, steps_pass: 6, verified_steps: 6, verified_pass: 6 } }));
    assert.match(p.run('report', 'FIX-0001').stdout, /FPQR: sin datos/);
    p.claim('AC-001');
    assert.strictEqual(p.verify().code, 0);
    const { counters, first_pass_quality_rate: rate } = p.metrics();
    assert.deepStrictEqual([counters.verified_steps, counters.first_pass_items, rate], [8, 1, 100]);
  });

  test('FIX-0023 AC-005: report and dashboard show the same rate, and the documentation says what counts', () => {
    const p = project();
    p.suite(true);
    p.claim('AC-001');
    p.verify();
    assert.match(p.run('report', 'FIX-0001').stdout, /FPQR: 100%/);
    p.run('dashboard');
    assert.match(p.read('.sdd/dashboard.html').replace(/<[^>]+>/g, ''), /100%[\s\S]*Ítems reclamados y verificados: 1/);
    assert.match(readRepo('README.md'), /first-pass rate counts the items claimed with `sdd loop` and then verified/);
    assert.match(readRepo('README.es.md'), /cuenta los ítems reclamados con `sdd loop` y después verificados/);
    for (const file of ['.claude/commands/sdd-metrics.md', '.agents/skills/sdd-metrics/SKILL.md']) assert.match(readRepo(file), /items claimed \(`sdd loop`\) and then verified/);
  });
});
