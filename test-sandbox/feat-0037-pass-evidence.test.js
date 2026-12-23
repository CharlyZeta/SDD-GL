/**
 * FEAT-0037 — A PASS without evidence is never recorded.
 *
 * The CLI used to default to "(sin evidencia)" and the MCP core to
 * "agent-reported (no evidence supplied)", so any item could reach ✅ with no
 * trace of the real outcome. Runs in throw-away projects (non-destructive).
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'mcp', 'server.js');
const CLI = path.join(__dirname, '..', 'bin', 'sdd.js');
const roots = [];

const MAP_HEADER = '# [item-id]|[layer]|[test-id]|[agente]|[status]';

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-feat-0037-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'contracts'), { recursive: true });
  const file = path.join(root, 'contracts', 'FEAT-9371.md');
  fs.writeFileSync(file, `# CONTRACT: fixture
# ID: FEAT-9371
# Status: APPROVED
# Mode: LOOP
# Gate-Mode: EXPRESS

## Business Rules
- BR-001: regla

## Ambiguity Log
- [x] Ninguno

## Completion Map
${MAP_HEADER}
# BR-001 | functional | unit-test:FEAT-9371-br001 | tester | ⏳
`, 'utf8');
  return { root, file };
}

// The server reads its project root at load time: one process per project.
function step(root, args) {
  const script = `process.env.SDD_PROJECT_ROOT = ${JSON.stringify(root)};
const { handleToolCall } = require(${JSON.stringify(SERVER)});
process.stdout.write(JSON.stringify(handleToolCall('sdd_step_loop', ${JSON.stringify({ contract_id: 'FEAT-9371', item_id: 'BR-001', ...args })})));`;
  const result = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function cli(root, args) {
  const env = { ...process.env };
  delete env.SDD_PROJECT_ROOT;
  return spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8' });
}

function status(file) {
  return fs.readFileSync(file, 'utf8').match(/^# BR-001 \|.*\| (✅|⏳|❌)$/m)[1];
}

function snapshot(root) {
  const runs = path.join(root, '.sdd', 'runs', 'FEAT-9371');
  const metrics = path.join(root, '.sdd', 'metrics.json');
  return {
    runs: fs.existsSync(runs) ? fs.readdirSync(runs).sort() : [],
    events: fs.existsSync(path.join(runs, 'events.ndjson')) ? fs.readFileSync(path.join(runs, 'events.ndjson'), 'utf8') : '',
    metrics: fs.existsSync(metrics) ? fs.readFileSync(metrics, 'utf8') : ''
  };
}

after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe('FEAT-0037 — evidence is mandatory for PASS', () => {
  test('FEAT-0037 AC-001 / BR-001 / AF-01: an MCP PASS without evidence is BLOCKED and the item stays ⏳', () => {
    const { root, file } = project();

    const result = step(root, { result: 'PASS' });

    assert.strictEqual(result.item_status, 'BLOCKED');
    assert.match(result.reason, /evidence/);
    assert.strictEqual(status(file), '⏳');
  });

  test('FEAT-0037 AC-002 / BR-002: sdd loop --pass without --evidence is a usage error and the contract is unchanged', () => {
    const { root, file } = project();
    const before = fs.readFileSync(file);

    const result = cli(root, ['loop', 'FEAT-9371', '--item', 'BR-001', '--pass']);

    assert.strictEqual(result.status, 2);
    assert.match(result.stderr, /--evidence/);
    assert.ok(fs.readFileSync(file).equals(before));
  });

  test('FEAT-0037 AC-003 / BR-001: whitespace-only evidence is rejected like no evidence', () => {
    const { root, file } = project();

    const mcp = step(root, { result: 'PASS', evidence: '   \n\t ' });
    const viaCli = cli(root, ['loop', 'FEAT-9371', '--item', 'BR-001', '--pass', '--evidence', '   ']);

    assert.strictEqual(mcp.item_status, 'BLOCKED');
    assert.strictEqual(viaCli.status, 2);
    assert.strictEqual(status(file), '⏳');
  });

  test('FEAT-0037 AC-004 / Main Flow: a PASS with real evidence marks ✅ and stores it in the ledger', () => {
    const { root, file } = project();

    const result = step(root, { result: 'PASS', evidence: 'ok 1 - FEAT-9371 BR-001 (node --test)' });

    assert.strictEqual(result.item_status, 'PASS');
    assert.strictEqual(status(file), '✅');
    const events = snapshot(root).events.trim().split('\n').map(line => JSON.parse(line));
    const recorded = events.find(event => event.event === 'RESULT');
    assert.strictEqual(recorded.evidence, 'ok 1 - FEAT-9371 BR-001 (node --test)');
  });

  test('FEAT-0037 AC-005 / AF-02 / BR-002: FAIL without evidence is recorded as before, with no invented text', () => {
    const { root, file } = project();

    const result = step(root, { result: 'FAIL' });

    assert.strictEqual(result.item_status, 'FAIL');
    assert.strictEqual(status(file), '❌');
    const log = fs.readFileSync(result.audit_log_path, 'utf8');
    assert.doesNotMatch(log, /no evidence supplied|sin evidencia/);
  });

  test('FEAT-0037 AC-006 / BR-003: a refused PASS writes no run events and no metrics', () => {
    const { root } = project();
    const before = snapshot(root);

    step(root, { result: 'PASS', evidence: '' });

    assert.deepStrictEqual(snapshot(root), before);
  });

  test('FEAT-0037 BR-004: a PASS produced by the layer verification command still needs no reported evidence', () => {
    const { root, file } = project();
    const ok = path.join(root, 'ok.js');
    fs.writeFileSync(ok, 'console.log("verified");\n', 'utf8');
    // FEAT-0040: the suite proves the criterion only when a test title names it.
    fs.mkdirSync(path.join(root, 'test'), { recursive: true });
    fs.writeFileSync(path.join(root, 'test', 'x.test.js'), "test('FEAT-9371 BR-001: ok', () => {});\n", 'utf8');
    delete process.env.SDD_LOOP_ACTIVE; // set when this suite runs inside sdd verify
    process.env.SDD_LOOP_CMD_FUNCTIONAL = `"${process.execPath}" "${ok}"`;
    try {
      const result = step(root, { verify: true });
      assert.strictEqual(result.item_status, 'PASS', JSON.stringify(result));
      assert.strictEqual(status(file), '✅');
    } finally {
      delete process.env.SDD_LOOP_CMD_FUNCTIONAL;
    }
  });
});
