/** FEAT-0040 — the project's commands close the items, not the reporter's word. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { tempProject, cleanup } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

const CONTRACT = `# CONTRACT: cobro
# ID: FEAT-0001
# Status: APPROVED
# Mode: LOOP

## Use Case

### Main Flow
1. a
2. b
3. c

### Alternative Flows
- AF-01: x -> y

## Business Rules
- BR-001: regla

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c
- AC-002: GIVEN a WHEN b THEN d
`;
const SUITE = `require('node:fs').appendFileSync('runs.txt', 'x'); console.log('salida de la suite');`;
const TITLES = ids => ids.map(id => `test('FEAT-0001 ${id}: ok', () => {});`).join('\n');

function project({ suite = SUITE, titles = ['AF-01', 'BR-001', 'AC-001', 'AC-002'], commands = {} } = {}) {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', CONTRACT);
  p.write('suite.js', suite);
  p.write('test/x.test.js', TITLES(titles));
  p.write('.sdd/config.json', JSON.stringify({ commands: { functional: 'node suite.js', ...commands } }));
  return p;
}
const row = (p, item, layer = 'functional') => p.read('contracts/FEAT-0001.md').split('\n').find(line => line.startsWith(`# ${item} | ${layer}`));
const verify = p => {
  const result = p.run('verify', 'FEAT-0001', '--json');
  return { code: result.code, ...JSON.parse(result.stdout) };
};
const events = p => p.read('.sdd/runs/FEAT-0001/events.ndjson').trim().split('\n').map(line => JSON.parse(line));

after(cleanup);

describe('FEAT-0040 — sdd verify', () => {
  test('FEAT-0040 AC-001 / Main Flow: one run closes every item the suite proves', () => {
    const p = project();
    verify(p);
    for (const item of ['Main Flow', 'AF-01', 'BR-001', 'AC-001', 'AC-002']) assert.match(row(p, item), /✅$/, item);
    assert.strictEqual(p.read('runs.txt'), 'x', 'the command ran once');
    assert.match(row(p, 'Main Flow', 'static'), /❌$/);
  });

  test('FEAT-0040 AC-002 / AF-01: a failing suite closes nothing and shows its output', () => {
    const p = project({ suite: 'console.error("esperaba 1"); process.exitCode = 4' });
    const result = p.run('verify', 'FEAT-0001');
    assert.strictEqual(result.code, 1);
    assert.match(result.out, /salida 4[\s\S]*esperaba 1/);
    assert.doesNotMatch(p.read('contracts/FEAT-0001.md'), /✅/);
  });

  test('FEAT-0040 AC-003 / AF-03 / BR-001: a criterion no test names stays open', () => {
    const p = project({ titles: ['AC-001'] });
    p.write('test/otro.test.js', "// FEAT-0001\ntest('AC-002: no dice de qué contrato', () => {});\ntest('FEAT-0002 AC-002: es de otro', () => {});");
    const result = p.run('verify', 'FEAT-0001');
    assert.strictEqual(result.code, 1);
    assert.match(result.out, /ningún título de test los nombra: .*AC-002/);
    assert.match(row(p, 'AC-001'), /✅$/);
    assert.match(row(p, 'AC-002'), /❌$/);
  });

  test('FEAT-0040 BR-001: JUnit and Python test names count too', () => {
    const p = project({ titles: ['AF-01'] });
    p.write('test/CobroTest.java', '@DisplayName("FEAT-0001 BR-001: regla")\nvoid regla() {}\nvoid FEAT_0001_AC_001_cobra() {}');
    p.write('test/test_cobro.py', 'def test_FEAT_0001_AC_002_total():\n    pass');
    verify(p);
    for (const item of ['BR-001', 'AC-001', 'AC-002']) assert.match(row(p, item), /✅$/, item);
  });

  test('FEAT-0040 AC-004 / AF-02: a layer without command runs nothing and says how to set it', () => {
    const p = project();
    const result = p.run('verify', 'FEAT-0001');
    assert.match(result.out, /static: sin comando[\s\S]*\.sdd\/config\.json: "commands": \{ "static"/);
    assert.strictEqual(p.read('runs.txt'), 'x');
  });

  test('FEAT-0040 BR-002 / BR-003: environment, then config, then npm test; no other default', () => {
    const configured = project({ commands: { static: 'node -e "0"' } });
    assert.deepStrictEqual(verify(configured).runs.map(run => run.command), ['node suite.js', 'node -e "0"', null, null]);

    process.env.SDD_LOOP_CMD_FUNCTIONAL = 'node -e "1"';
    try {
      assert.strictEqual(verify(project()).runs[0].command, 'node -e "1"');
    } finally {
      delete process.env.SDD_LOOP_CMD_FUNCTIONAL;
    }

    const bare = project();
    bare.write('.sdd/config.json', '{}');
    assert.deepStrictEqual(verify(bare).runs.map(run => run.command), [null, null, null, null]);
    bare.write('package.json', JSON.stringify({ scripts: { test: 'node suite.js' } }));
    assert.strictEqual(verify(bare).runs[0].command, 'npm test');
  });

  test('FEAT-0040 BR-004: a failure is an attempt only for the claimed item', () => {
    const p = project({ suite: 'process.exitCode = 1' });
    p.run('loop', 'FEAT-0001', '--item', 'AC-001');
    verify(p);
    assert.deepStrictEqual(events(p).filter(event => event.result === 'FAIL').map(event => event.item), ['AC-001']);
  });

  test('FEAT-0040 BR-005: the time limit and the spec check apply', () => {
    const slow = project({ suite: 'setInterval(() => {}, 1000)' });
    process.env.SDD_LOOP_TIMEOUT_MS = '1000';
    try {
      const result = verify(slow);
      assert.strictEqual(result.runs[0].exit_code, 'timeout');
      assert.doesNotMatch(slow.read('contracts/FEAT-0001.md'), /✅/);
    } finally {
      delete process.env.SDD_LOOP_TIMEOUT_MS;
    }

    const edited = project();
    edited.write('contracts/FEAT-0001.md', CONTRACT.replace('# Mode: LOOP\n', '# Mode: LOOP\n# Approved-Hash: 000000000000\n# Approved-Hash-Format: 2\n'));
    const refused = edited.run('verify', 'FEAT-0001');
    assert.strictEqual(refused.code, 1);
    assert.match(refused.out, /La spec cambió/);
    assert.ok(!edited.exists('runs.txt'), 'nothing ran');
  });

  test('FEAT-0040 AC-005: the record has command, exit code, commit and uncommitted changes', () => {
    const p = project();
    const git = (...args) => assert.strictEqual(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: p.root }).status, 0);
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'x');
    p.write('nuevo.txt', 'x');
    verify(p);
    const event = events(p).find(entry => entry.item === 'AC-001');
    assert.strictEqual(event.verification.command, 'node suite.js');
    assert.strictEqual(event.verification.exit_code, 0);
    assert.match(event.verification.commit, /^[0-9a-f]{7,}$/);
    assert.strictEqual(event.verification.dirty, true);
    assert.match(fs.readFileSync(event.audit_log_path, 'utf8'), /command: node suite\.js\nexit: 0\nsalida de la suite\ncommit: /);
  });

  test('FEAT-0040 AC-006: --json prints one document with every item', () => {
    const p = project({ titles: ['AC-001'] });
    const result = verify(p);
    assert.strictEqual(result.items.length, 8);
    assert.strictEqual(result.items.find(item => item.item === 'AC-001').status, '✅');
    assert.match(result.items.find(item => item.item === 'AC-002').reason, /AC-002/);
    assert.strictEqual(result.code, 1);
  });
});
