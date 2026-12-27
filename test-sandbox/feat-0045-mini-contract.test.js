/** FEAT-0045 — a mini contract: an intent and 1 to 4 acceptance criteria. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

const criteria = count => Array.from({ length: count }, (_, i) => `- AC-00${i + 1}: GIVEN a WHEN b THEN ${i}`).join('\n');
function mini({ ac = 2, extra = '', intent = 'Corregir un texto' } = {}) {
  const p = tempProject();
  assert.strictEqual(p.run('new', 'Texto del botón', '--mini', '--type', 'FIX', '--intent', intent).code, 0);
  const file = 'contracts/FIX-0001.md';
  p.write(file, p.read(file).replace(/- AC-001.*/, () => criteria(ac) + extra));
  return { ...p, text: () => p.read(file), validate: () => JSON.parse(p.run('validate', 'FIX-0001', '--json').stdout) };
}
const approved = options => {
  const p = mini(options);
  assert.strictEqual(p.run('approve', 'FIX-0001', '--yes').code, 0);
  return p;
};
const map = p => p.text().split('## Completion Map\n')[1].trim().split('\n').slice(1).map(row => row.slice(2).split('|').map(cell => cell.trim()));

after(cleanup);

describe('FEAT-0045 — mini contract', () => {
  test('FEAT-0045 AC-001 / Main Flow: --mini creates a short contract', () => {
    const p = tempProject();
    assert.strictEqual(p.run('new', 'x', '--mini', '--type', 'FIX').code, 0);
    const text = p.read('contracts/FIX-0001.md');
    assert.match(text, /^# Gate-Mode: MINI$/m);
    assert.ok(text.length < 700, String(text.length));
    assert.match(p.run('validate', 'FIX-0001').stdout, /PLACEHOLDER/);
  });

  test('FEAT-0045 AC-002: an intent and two criteria are enough', () => {
    assert.deepStrictEqual([mini().validate().status, mini().validate().missing], ['READY_FOR_APPROVAL', []]);
    assert.doesNotMatch(mini().text(), /User Story|Steps|Main Flow/);
  });

  test('FEAT-0045 AC-003 / BR-003: the map has one item per criterion plus static, security and arch', () => {
    const p = approved();
    p.run('loop', 'FIX-0001');
    assert.deepStrictEqual(map(p).map(row => `${row[0]}/${row[1]}`), ['Main Flow/static', 'Main Flow/security', 'Main Flow/arch', 'AC-001/functional', 'AC-002/functional']);
    // Claiming again reconciles the map with the spec: the three layers must stay.
    p.run('loop', 'FIX-0001');
    p.run('reconcile', 'FIX-0001');
    assert.strictEqual(map(p).length, 5);
  });

  test('FEAT-0045 AC-004 / AF-01 / BR-001: beyond its limit it explains how to turn it into a normal contract', () => {
    for (const options of [{ ac: 5 }, { extra: '\n\n## Business Rules\n- BR-001: x' }, { extra: '\n\n## Alternative Flows\n- AF-01: x -> y' }]) {
      const { status, missing } = mini(options).validate();
      assert.strictEqual(status, 'INCOMPLETE');
      assert.match(missing.join(), /MINI_EXCEEDED: .*EXPRESS.*User Story/);
    }
    assert.match(mini({ ac: 0 }).validate().missing.join(), /at least 1 AC-XXX/);
    assert.strictEqual(mini({ ac: 4 }).validate().status, 'READY_FOR_APPROVAL');
  });

  test('FEAT-0045 AF-02: --mini with --gate is a usage error and creates nothing', () => {
    const p = tempProject();
    const { code, out } = p.run('new', 'x', '--mini', '--gate', 'STRICT');
    assert.strictEqual(code, 2);
    assert.match(out, /--mini.*--gate/);
    assert.ok(!p.exists('contracts/FEAT-0001.md'));
  });

  test('FEAT-0045 BR-002: approval, spec hash and evidence are required as always', () => {
    const p = mini();
    assert.strictEqual(JSON.parse(p.run('loop', 'FIX-0001', '--json').stdout).item_status, 'NOT_WRITABLE');
    assert.strictEqual(p.run('approve', 'FIX-0001').code, 2);
    p.run('approve', 'FIX-0001', '--yes');
    p.run('loop', 'FIX-0001');
    assert.strictEqual(p.run('loop', 'FIX-0001', '--pass').code, 2);
    p.write('contracts/FIX-0001.md', p.text().replace('THEN 0', 'THEN otra cosa'));
    assert.match(JSON.parse(p.run('loop', 'FIX-0001', '--json').stdout).reason, /spec cambió/);
  });

  test('FEAT-0045 AC-005: sdd verify closes every item', () => {
    const p = approved();
    p.write('test/x.test.js', "test('FIX-0001 AC-001'); test('FIX-0001 AC-002');");
    const ok = 'node -e "0"';
    p.write('.sdd/config.json', JSON.stringify({ commands: { functional: ok, static: ok, security: ok, arch: ok } }));
    assert.strictEqual(p.run('verify', 'FIX-0001').code, 0);
    assert.deepStrictEqual(map(p).map(row => row.at(-1)), Array(5).fill('✅'));
  });

  test('FEAT-0045 AC-006: every view handles a mini', () => {
    const p = approved();
    p.run('loop', 'FIX-0001');
    for (const args of [['status'], ['report', 'FIX-0001'], ['watch', 'FIX-0001', '--once'], ['review'], ['dashboard'], ['reconcile', 'FIX-0001'], ['next'], ['graph']]) {
      const { code, out } = p.run(...args);
      assert.ok(code === 0 || code === 1, `${args[0]}: ${code}`);
      assert.doesNotMatch(out, /TypeError|undefined|NaN/, args[0]);
    }
    assert.match(p.read('.sdd/dashboard.html'), /100% MINI/);
  });

  test('FEAT-0045 AC-007: MCP creates the same contract', () => {
    const p = tempProject();
    const { spawnSync } = require('node:child_process');
    const server = require('node:path').join(__dirname, '..', 'mcp', 'server.js');
    p.run('new', 'x', '--mini', '--type', 'FIX');
    const call = `require(${JSON.stringify(server)}).handleToolCall('sdd_create_contract', { title: 'x', type: 'FIX', intent: 'x', gate_mode: 'MINI' })`;
    spawnSync(process.execPath, ['-e', call], { cwd: p.root, env: { ...process.env, SDD_PROJECT_ROOT: p.root } });
    assert.strictEqual(p.read('contracts/FIX-0002.md').replace('FIX-0002', 'FIX-0001'), p.read('contracts/FIX-0001.md'));
    assert.deepStrictEqual(require(server).TOOLS.find(tool => tool.name === 'sdd_create_contract').inputSchema.properties.gate_mode.enum, ['EXPRESS', 'STRICT', 'MINI']);
  });

  test('FEAT-0045 BR-004: normal contracts keep their rules, and a mini can become one', () => {
    const p = tempProject();
    p.run('new', 'x', '--type', 'FIX');
    assert.match(p.read('contracts/FIX-0001.md'), /# Gate-Mode: EXPRESS[\s\S]*## User Story[\s\S]*## Reproduction Steps/);
    assert.match(p.run('validate', 'FIX-0001').stdout, /INCOMPLETE/);

    const grown = approved();
    grown.run('loop', 'FIX-0001');
    grown.write('contracts/FIX-0001.md', grown.text().replace('MINI', 'EXPRESS').replace(/^# Approved.*\n/gm, '')
      .replace('## Acceptance Criteria', '## Reproduction Steps\n1. a\n2. b\n3. c\n\n## Acceptance Criteria'));
    grown.run('loop', 'FIX-0001');
    assert.strictEqual(map(grown).filter(row => row[0] === 'Main Flow').length, 4);
  });

  test('FEAT-0045 BR-001: the protocol and the commands say when to use it', () => {
    assert.match(readRepo('protocol/contract.md'), /## Contrato mini[\s\S]*1 a 4 AC/);
    for (const file of ['protocol/gate.md', '.claude/commands/sdd-feature.md', '.claude/commands/sdd-fix.md', '.agents/skills/sdd-feature/SKILL.md', '.agents/skills/sdd-fix/SKILL.md', 'README.md', 'README.es.md']) assert.match(readRepo(file), /--mini/, file);
  });
});
