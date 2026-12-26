/** FIX-0020 — a file another program holds for a moment does not stop the tool.
 *  Every file is written inside tempProject(), which isolates it with mkdtemp. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

const CLI = path.join(REPO, 'bin', 'sdd.js');
const FILES = { metrics: '.sdd/metrics.json', state: '.sdd/state/FEAT-0001.json', usage: '.sdd/usage.json' };
const CONTRACT = '# CONTRACT: x\n# ID: FEAT-0001\n# Status: APPROVED\n# Mode: LOOP\n\n## Acceptance Criteria\n- AC-001: GIVEN a WHEN b THEN c\n';

// Makes renameSync fail for one file, as Windows does while another program has it open.
const LOCK = `const fs = require('node:fs');
const rename = fs.renameSync;
let left = Number(process.env.LOCK_TIMES);
fs.renameSync = (from, to) => {
  if (new RegExp(process.env.LOCK_FILE).test(String(to).replace(/\\\\/g, '/')) && left > 0) {
    left -= 1;
    fs.appendFileSync(process.env.LOCK_LOG, 'x');
    throw Object.assign(new Error(process.env.LOCK_CODE + ': simulated, rename'), { code: process.env.LOCK_CODE });
  }
  return rename(from, to);
};`;

function project() {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', CONTRACT);
  p.write('test/x.test.js', "test('FEAT-0001 AC-001: ok', () => {});");
  p.write('.sdd/config.json', JSON.stringify({ commands: { functional: 'node -e "0"' } }));
  p.write('lock.js', LOCK);
  return p;
}
function locked(p, args, { file = '.', times = 1e9, code = 'EPERM' } = {}) {
  const env = { ...process.env, LOCK_FILE: file, LOCK_TIMES: String(times), LOCK_CODE: code, LOCK_LOG: p.file('attempts') };
  for (const key of Object.keys(env)) if (/^SDD_/.test(key)) delete env[key];
  const started = Date.now();
  const run = spawnSync(process.execPath, ['--require', p.file('lock.js'), CLI, ...args], { cwd: p.root, env, encoding: 'utf8' });
  return { code: run.status, out: `${run.stdout}${run.stderr}`, ms: Date.now() - started, attempts: p.exists('attempts') ? p.read('attempts').length : 0 };
}
const status = p => (p.read('contracts/FEAT-0001.md').match(/^# AC-001 \| functional.*\| (\S+)$/m) || [])[1];
const leftovers = p => ['.sdd', '.sdd/state'].flatMap(dir => (p.exists(dir) ? require('node:fs').readdirSync(p.file(dir)) : [])).filter(name => name.includes('.tmp'));

after(cleanup);

describe('FIX-0020 — files locked for a moment', () => {
  for (const [name, file] of Object.entries(FILES)) {
    test(`FIX-0020 AC-001 / BR-001 / Main Flow: ${name} is saved after two failed attempts`, () => {
      for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
        const p = project();
        const run = locked(p, ['verify', 'FEAT-0001'], { file, times: 2, code });
        assert.strictEqual(run.code, 0, run.out);
        assert.strictEqual(run.attempts, 2);
        assert.strictEqual(status(p), '✅');
        for (const saved of Object.values(FILES)) assert.ok(p.exists(saved), saved);
        assert.strictEqual(JSON.parse(p.read(FILES.usage)).totals.calls, 1);
      }
    });
  }

  test('FIX-0020 AC-002 / BR-003: metrics that stay locked are named and nothing changes', () => {
    const p = project();
    assert.strictEqual(p.run('verify', 'FEAT-0001').code, 0);
    const before = p.read(FILES.metrics);
    p.write('contracts/FEAT-0001.md', p.read('contracts/FEAT-0001.md').replace('✅', '❌'));
    const run = locked(p, ['verify', 'FEAT-0001'], { file: FILES.metrics });
    assert.notStrictEqual(run.code, 0);
    assert.match(run.out, /\.sdd\/metrics\.json/);
    assert.strictEqual(status(p), '❌');
    assert.strictEqual(p.read(FILES.metrics), before);
    assert.deepStrictEqual(leftovers(p), []);
    assert.ok(run.attempts > 2 && run.ms < 5000, `${run.attempts} attempts, ${run.ms} ms`);
  });

  test('FIX-0020 AC-003: a locked contract state ends with a message, not a crash', () => {
    for (const args of [['verify', 'FEAT-0001'], ['loop', 'FEAT-0001'], ['reconcile', 'FEAT-0001']]) {
      const p = project();
      const run = locked(p, args, { file: FILES.state });
      assert.notStrictEqual(run.code, 0, args[0]);
      assert.match(run.out, /\.sdd\/state\/FEAT-0001\.json/);
      assert.doesNotMatch(run.out, /\n\s+at |Node\.js v/);
      assert.deepStrictEqual(leftovers(p), []);
    }
  });

  test('FIX-0020 AC-004: a locked usage file does not change the result', () => {
    const p = project();
    const run = locked(p, ['verify', 'FEAT-0001'], { file: FILES.usage });
    assert.strictEqual(run.code, 0, run.out);
    assert.strictEqual(status(p), '✅');
    assert.deepStrictEqual(leftovers(p), []);
  });

  test('FIX-0020 BR-002: any other error is reported at the first attempt', () => {
    const p = project();
    const run = locked(p, ['verify', 'FEAT-0001'], { file: FILES.state, code: 'ENOSPC' });
    assert.notStrictEqual(run.code, 0);
    assert.match(run.out, /ENOSPC/);
    assert.strictEqual(run.attempts, 1);
  });

  test('FIX-0020 AC-005: four processes verifying at once all finish', async () => {
    const worker = `const { handleToolCall } = require(process.argv[1]);
const fs = require('node:fs');
for (let i = 0; i < 6; i += 1) {
  fs.writeFileSync('contracts/FEAT-0001.md', ${JSON.stringify(CONTRACT)});
  const result = handleToolCall('sdd_step_loop', { contract_id: 'FEAT-0001', item_id: 'all', verify: true });
  if (result.item_status !== 'PASS' && !(result.runs && result.closed === 1)) throw new Error(JSON.stringify(result));
}`;
    const results = await Promise.all(Array.from({ length: 4 }, () => new Promise(resolve => {
      const p = project();
      const env = { ...process.env, SDD_PROJECT_ROOT: p.root };
      for (const key of Object.keys(env)) if (/^SDD_LOOP_/.test(key)) delete env[key];
      const child = spawn(process.execPath, ['-e', worker, path.join(REPO, 'mcp', 'server.js')], { cwd: p.root, env });
      let err = '';
      child.stderr.on('data', chunk => { err += chunk; });
      child.on('close', code => resolve(code === 0 ? 'ok' : err));
    })));
    assert.deepStrictEqual(results, ['ok', 'ok', 'ok', 'ok']);
  });
});
