/** FIX-0021 — the demo project never deletes files, and the open SonarCloud findings. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

const DEMO = path.join(REPO, 'test-sandbox', 'fixtures', 'demo-project.js');
const demo = target => spawnSync(process.execPath, [DEMO, target], { encoding: 'utf8' });

after(cleanup);

describe('FIX-0021 — demo project and SonarCloud findings', () => {
  test('FIX-0021 AC-001 / BR-001 / Main Flow: a folder with files is refused and left alone', () => {
    const p = tempProject();
    p.write('mio.txt', 'importante');
    p.write('contracts/FEAT-0001.md', 'privado');
    const run = demo(p.root);
    assert.notStrictEqual(run.status, 0);
    assert.match(run.stderr, /no está vacía/);
    assert.doesNotMatch(run.stderr, /\n\s+at /);
    assert.strictEqual(p.read('mio.txt'), 'importante');
    assert.strictEqual(p.read('contracts/FEAT-0001.md'), 'privado');
    assert.deepStrictEqual(fs.readdirSync(p.root).sort(), ['contracts', 'mio.txt']);

    // A file as target is not replaced either.
    assert.notStrictEqual(demo(p.file('mio.txt')).status, 0);
    assert.strictEqual(p.read('mio.txt'), 'importante');
  });

  test('FIX-0021 AC-002: a missing or empty folder gets the project', () => {
    const p = tempProject();
    for (const target of [p.root, p.file('nueva/demo')]) {
      if (target === p.root) assert.deepStrictEqual(fs.readdirSync(target), []);
      const run = demo(target);
      assert.strictEqual(run.status, 0, run.stderr);
      assert.ok(fs.existsSync(path.join(target, '.sdd', 'dashboard.html')));
    }
  });

  test('FIX-0021 AC-003 / BR-002: no control character reaches the terminal', () => {
    const cases = ['\u001b[31;1mhola\u001b[0m', '\u001b]0;ventana\u0007hola', '\u001b]0;ventana\u001b\\hola', '\u001b]8;;http://x\u0007hola\u001b]8;;\u0007',
      '\u001b]0;sin cierre hola', '\u009b2Jhola\u0008', '\u001bP1$q\u001b\\hola', '\u202ehola\u2066', '\u001b[?1049hhola'];
    for (const title of cases) {
      const p = tempProject();
      p.write('contracts/FEAT-0001.md', `# CONTRACT: ${title}\n# ID: FEAT-0001\n# Status: APPROVED\n# Mode: LOOP\n\n## Ambiguity Log\n- [ ] AC-001: ${title}\n`);
      const out = p.run('watch', '--once').stdout;
      assert.doesNotMatch(out.replaceAll('\n', ''), /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u, JSON.stringify(title));
      assert.match(out, /hola/);
    }
  });

  test('FIX-0021 AC-004 / BR-003: sdd split keeps its output and exit codes', () => {
    const p = tempProject();
    const contract = (id, count) => p.write(`contracts/${id}.md`, `# CONTRACT: x\n# ID: ${id}\n# Status: DRAFT\n# Mode: GATE\n\n## Acceptance Criteria\n${Array.from({ length: count }, (_, i) => `- AC-${String(i + 1).padStart(3, '0')}: GIVEN a WHEN b THEN ${i}`).join('\n')}\n`);
    contract('FEAT-0001', 1);
    contract('FEAT-0002', 10);
    const expected = [
      [['FEAT-0001'], /ya es atómico/], [['FEAT-0001', '--json'], /"needs_split": false/], [['FEAT-0001', '--write'], /ya es atómico/],
      [['FEAT-0002'], /Propuesta: 2 contrato/], [['FEAT-0002', '--json'], /"proposed_ids"/], [['FEAT-0002', '--write'], /Borradores creados: FEAT-0003, FEAT-0004/]
    ];
    for (const [args, output] of expected) {
      const run = p.run('split', ...args);
      assert.strictEqual(run.code, 0, args.join(' '));
      assert.match(run.out, output);
    }
    const missing = p.run('split', 'FEAT-0099');
    assert.strictEqual(missing.code, 2);
    assert.match(missing.out, /contrato FEAT-0099 no encontrado/);
  });

  test('FIX-0021 AC-005: the flagged patterns are gone', () => {
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(readRepo('bin/watch.js'), /\\u00[01][0-9a-f][^'`]*\/[gu]+[.;]/, 'S6324: control characters in a regular expression');
    const split = readRepo('bin/sdd.js').split('function commandSplit() {')[1].split('\n}\n')[0];
    assert.doesNotMatch(split, /return 0;/, 'S3516');
    const client = readRepo('test-sandbox/mcp-client-e2e.js');
    assert.doesNotMatch(client, /spawn\('node'/, 'S4036');
    assert.doesNotMatch(client, /^\s*executeFullLifecycle\(\);/m, 'S9383');
    for (const line of readRepo('.github/workflows/test.yml').split('\n').filter(text => /npm (ci|install)/.test(text))) assert.match(line, /--ignore-scripts/, 'S6505');
    assert.match(readRepo('.sonarcloud.properties'), /^sonar\.tests=test-sandbox$/m);
  });
});
