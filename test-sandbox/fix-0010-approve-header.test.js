/** FIX-0010 — approving changes the approval header and nothing else. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup } = require('./fixtures/temp-project');

const FILE = 'contracts/FIX-0001.md';
const contract = (gateMode = '') => `# CONTRACT: total negativo
# ID: FIX-0001
# Status: DRAFT
# Mode: GATE
${gateMode}
## Intent
El total queda negativo.

## User Story
- Como: vendedor
- Quiero: ver un total correcto
- Para: cobrar bien

## Reproduction Steps
1. Crear un pedido.
2. Aplicar un descuento mayor.
3. Ver el total.

## Acceptance Criteria
- AC-001: GIVEN un pedido de 100 WHEN se descuentan 150 THEN el total es 0

## Ambiguity Log
- [x] Ninguno

## Completion Map
(se construye al pasar a LOOP)
`;

function approved(text) {
  const project = tempProject();
  project.write(FILE, text);
  const result = project.run('approve', 'FIX-0001', '--yes');
  assert.strictEqual(result.code, 0, result.out);
  return project;
}
const body = text => text.split(/\r?\n/).filter(line => !/^# (Status|Mode|Approved-[\w-]+):/.test(line));

after(cleanup);

describe('FIX-0010 — approve keeps the spec intact', () => {
  test('FIX-0010 AC-001 / BR-001 / Main Flow: without Gate-Mode the Loop claims the first item', () => {
    const project = approved(contract());
    assert.deepStrictEqual(body(project.read(FILE)), body(contract()));
    const loop = project.run('loop', 'FIX-0001');
    assert.strictEqual(loop.code, 0, loop.out);
    assert.match(loop.out, /Main Flow/);
  });

  test('FIX-0010 AC-002: the same with CRLF line endings', () => {
    const project = approved(contract().replace(/\n/g, '\r\n'));
    assert.deepStrictEqual(body(project.read(FILE)), body(contract()));
    assert.strictEqual(project.run('loop', 'FIX-0001').code, 0);
  });

  test('FIX-0010 AC-003: with Gate-Mode it works as before', () => {
    const project = approved(contract('# Gate-Mode: EXPRESS\n'));
    assert.strictEqual(project.run('loop', 'FIX-0001').code, 0);
  });

  test('FIX-0010 AC-004: a spec edited after approval still goes back to the Gate', () => {
    const project = approved(contract());
    project.write(FILE, project.read(FILE).replace('THEN el total es 0', 'THEN el total es 1'));
    const loop = project.run('loop', 'FIX-0001');
    assert.strictEqual(loop.code, 1);
    assert.match(loop.out, /La spec cambió/);
    assert.match(project.read(FILE), /^# Status: DRAFT$/m);
  });

  test('FIX-0010 AC-005 / BR-002: logging an ambiguity keeps the blank line after Mode', () => {
    const project = tempProject();
    // Approved by hand: Mode is the last header line, right above the blank one.
    project.write(FILE, contract().replace('Status: DRAFT', 'Status: APPROVED').replace('Mode: GATE', 'Mode: LOOP'));
    assert.strictEqual(project.run('loop', 'FIX-0001').code, 0);
    project.run('loop', 'FIX-0001', '--blocked', 'falta una decisión');
    assert.match(project.read(FILE), /^# Status: DRAFT\n# Mode: GATE\n\n## Intent$/m);
  });
});
