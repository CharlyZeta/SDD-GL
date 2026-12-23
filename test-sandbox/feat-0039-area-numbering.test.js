/** FEAT-0039 — `sdd new --area UI` numbers each area on its own. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup } = require('./fixtures/temp-project');

function seeded() {
  const project = tempProject();
  for (const id of ['FIX-UI-007', 'FIX-0003']) project.write(`contracts/${id}.md`, `# ID: ${id}\n# Status: DRAFT\n`);
  return project;
}
const listing = project => fs.readdirSync(project.file('contracts')).sort();
const createdId = result => {
  assert.strictEqual(result.code, 0, result.out);
  return JSON.parse(result.stdout).contract_id;
};

function rejected(project, ...args) {
  const before = listing(project);
  const result = project.run('new', ...args);
  assert.strictEqual(result.code, 2, result.out);
  assert.deepStrictEqual(listing(project), before);
  return result.out;
}

after(cleanup);

describe('FEAT-0039 — area numbering', () => {
  test('FEAT-0039 AC-001 / BR-001 / BR-003 / Main Flow: the next number of the area', () => {
    const project = seeded();
    assert.strictEqual(createdId(project.run('new', 'x', '--type', 'FIX', '--area', 'UI', '--json')), 'FIX-UI-008');
    assert.match(project.read('contracts/FIX-UI-008.md'), /^# ID: FIX-UI-008$[\s\S]*^## Reproduction Steps$/m);
    assert.strictEqual(createdId(project.run('new', 'x', '--type', 'FIX', '--area', 'UI', '--json')), 'FIX-UI-009');
    assert.strictEqual(createdId(project.run('new', 'x', '--type', 'FEAT', '--area', 'UI', '--json')), 'FEAT-UI-001');
    assert.strictEqual(project.read('contracts/FIX-UI-007.md'), '# ID: FIX-UI-007\n# Status: DRAFT\n');
  });

  test('FEAT-0039 AC-002 / BR-002: without an area the sequence does not change', () => {
    assert.strictEqual(createdId(seeded().run('new', 'x', '--type', 'FIX', '--json')), 'FIX-0004');
  });

  test('FEAT-0039 AC-003 / AF-01: a new area starts at 001, in upper case', () => {
    const project = seeded();
    // Options may come before the title.
    assert.strictEqual(createdId(project.run('new', '--type', 'FEAT', '--area', 'ventas', 'Cobro', '--json')), 'FEAT-VENTAS-001');
    assert.match(project.read('contracts/FEAT-VENTAS-001.md'), /^# CONTRACT: Cobro$/m);
  });

  test('FEAT-0039 AC-004 / AF-02: an invalid area creates nothing', () => {
    for (const area of ['UI/x', '../UI', '9UI', 'UI-']) {
      assert.match(rejected(seeded(), 'x', '--type', 'FIX', '--area', area), /Área inválida/, area);
    }
    assert.match(rejected(seeded(), 'x', '--area'), /falta el valor de --area/);
  });

  test('FEAT-0039 AC-005 / AF-03: an unknown option creates nothing and is named', () => {
    assert.match(rejected(seeded(), 'x', '--type', 'FIX', '--id', 'FIX-UI-1000'), /--id/);
  });

  test('FEAT-0039 AC-006: the MCP tool assigns the same ID', () => {
    const project = seeded();
    const script = `const {handleToolCall}=require(${JSON.stringify(path.join(REPO, 'mcp', 'server.js'))});`
      + "process.stdout.write(JSON.stringify(handleToolCall('sdd_create_contract',{title:'x',type:'FIX',area:'UI'})))";
    const env = { ...process.env, SDD_PROJECT_ROOT: project.root };
    const { stdout } = spawnSync(process.execPath, ['-e', script], { env, cwd: project.root, encoding: 'utf8' });
    assert.strictEqual(JSON.parse(stdout).contract_id, 'FIX-UI-008');
  });
});
