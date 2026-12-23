/** FIX-0015 — a verification command that hangs is stopped, with everything it started.
 *  Every file is written inside tempProject(), which isolates it with mkdtemp. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup } = require('./fixtures/temp-project');
const { timeoutFrom, DEFAULT_TIMEOUT_MS } = require('../mcp/run-command.js');

const CONTRACT = `# CONTRACT: x
# ID: FIX-0001
# Status: APPROVED
# Mode: LOOP

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c

## Ambiguity Log
- [x] Ninguno

## Completion Map
# AC-001 | functional | t | tester | ⏳
`;

// Verifies AC-001 through the real server code, with `script` as the layer command.
function verify(script, limit) {
  const project = tempProject();
  project.write('contracts/FIX-0001.md', CONTRACT);
  project.write('check.js', script);
  project.write('test/x.test.js', "test('FIX-0001 AC-001: ok', () => {});\n"); // names the criterion (FEAT-0040)
  const env = { ...process.env, SDD_PROJECT_ROOT: project.root, SDD_LOOP_CMD_FUNCTIONAL: `"${process.execPath}" check.js` };
  delete env.SDD_LOOP_ACTIVE;
  delete env.SDD_LOOP_TIMEOUT_MS;
  if (limit !== undefined) env.SDD_LOOP_TIMEOUT_MS = limit;
  const call = `const {handleToolCall}=require('./mcp/server.js');console.log(JSON.stringify(handleToolCall('sdd_step_loop',{contract_id:'FIX-0001',item_id:'AC-001',verify:true})))`;
  const started = Date.now();
  const run = spawnSync(process.execPath, ['-e', call], { cwd: REPO, env, encoding: 'utf8', timeout: 30000 });
  assert.strictEqual(run.status, 0, run.stderr);
  return { project, elapsed: Date.now() - started, result: JSON.parse(run.stdout.trim().split('\n').pop()) };
}

const alive = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return false;
  }
};

const HANG = 'setInterval(() => {}, 1000);';

after(cleanup);

describe('FIX-0015 — verification time limit', () => {
  test('FIX-0015 AC-001 / BR-001 / BR-002 / Main Flow: a hung command is stopped and never passes', () => {
    const { project, elapsed, result } = verify(HANG, '1000');
    assert.ok(elapsed >= 1000 && elapsed < 10000, `took ${elapsed} ms`);
    assert.strictEqual(result.item_status, 'FAIL');
    assert.match(project.read('contracts/FIX-0001.md'), /# AC-001 .*\| ❌/);
    assert.match(fs.readFileSync(result.audit_log_path, 'utf8'), /exit: timeout/);
  });

  test('FIX-0015 AC-002: the answer names the command, the limit and how to change it', () => {
    const { result } = verify(HANG, '1000');
    assert.match(result.reason, /check\.js/);
    assert.match(result.reason, /1000 ms/);
    assert.match(result.reason, /SDD_LOOP_TIMEOUT_MS/);
  });

  test('FIX-0015 AC-003: the processes started by the command end too', async () => {
    const { project } = verify(`
      const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(HANG)}], { stdio: 'inherit' });
      require('node:fs').writeFileSync('pids', child.pid + ' ' + process.pid);
      ${HANG}`, '2000');
    const pids = project.read('pids').split(' ').map(Number);
    for (let i = 0; i < 20 && pids.some(alive); i += 1) await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepStrictEqual(pids.filter(alive), []);
  });

  test('FIX-0015 AC-004: a command that finishes in time keeps its result and output', () => {
    const pass = verify('console.log("todo bien")', '20000');
    assert.strictEqual(pass.result.item_status, 'PASS');
    assert.strictEqual(pass.result.reason, undefined);
    assert.match(fs.readFileSync(pass.result.audit_log_path, 'utf8'), /exit: 0\ntodo bien/);

    const fail = verify('console.log("salida"); console.error("detalle"); process.exitCode = 3', '20000');
    assert.strictEqual(fail.result.item_status, 'FAIL');
    assert.match(fs.readFileSync(fail.result.audit_log_path, 'utf8'), /exit: 3\nsalida\ndetalle/);
  });

  test('FIX-0015 AC-005: an invalid limit falls back to five minutes', () => {
    assert.strictEqual(DEFAULT_TIMEOUT_MS, 300000);
    for (const value of [undefined, '', 'mucho', '0', '-5', 'Infinity']) assert.strictEqual(timeoutFrom(value), DEFAULT_TIMEOUT_MS, String(value));
    assert.strictEqual(timeoutFrom('1500'), 1500);
    assert.ok(timeoutFrom('99999999999') < 2 ** 31, 'a huge limit must not fire immediately');
    assert.strictEqual(verify('console.log(1)', '-5').result.item_status, 'PASS');
  });
});
