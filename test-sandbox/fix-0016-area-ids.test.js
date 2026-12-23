/** FIX-0016 — IDs with an area (FIX-UI-999) are first-class in the whole core. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { REPO, tempProject, cleanup } = require('./fixtures/temp-project');

const contract = (id, { front = '', extra = '' } = {}) => `${front}# CONTRACT: total negativo
# ID: ${id}
# Status: DRAFT
# Mode: GATE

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
${extra}
## Ambiguity Log
- [x] Ninguno

## Completion Map
(se construye al pasar a LOOP)
`;

function projectWith(contracts) {
  const project = tempProject();
  for (const [id, options] of Object.entries(contracts)) project.write(`contracts/${id}.md`, contract(id, options));
  return project;
}
const validate = (project, id) => JSON.parse(project.run('validate', id, '--json').stdout);
const graphLine = (out, id) => out.split('\n').find(line => line.trim().startsWith(`${id} `)) || '';
const ready = out => out.split('\n').find(line => line.startsWith('Listos')) || '';

function validateOverMcp(project, id) {
  const script = `const {handleToolCall}=require(${JSON.stringify(path.join(REPO, 'mcp', 'server.js'))});`
    + `process.stdout.write(JSON.stringify(handleToolCall('sdd_validate_gate',{contract_id:${JSON.stringify(id)}})))`;
  const env = { ...process.env, SDD_PROJECT_ROOT: project.root };
  return JSON.parse(spawnSync(process.execPath, ['-e', script], { env, cwd: project.root, encoding: 'utf8' }).stdout);
}

after(cleanup);

describe('FIX-0016 — area IDs', () => {
  test('FIX-0016 AC-001 / BR-003 / Main Flow: a FIX with area passes the FIX Gate in CLI and MCP', () => {
    const project = projectWith({ 'FIX-UI-999': {}, 'FIX-UI-MOBILE-001': {} });
    for (const id of ['FIX-UI-999', 'FIX-UI-MOBILE-001']) {
      for (const result of [validate(project, id), validateOverMcp(project, id)]) {
        assert.strictEqual(result.type, 'fix');
        assert.strictEqual(result.status, 'READY_FOR_APPROVAL');
      }
    }
    assert.strictEqual(project.run('approve', 'FIX-UI-999', '--yes').code, 0);
    assert.strictEqual(project.run('loop', 'FIX-UI-999').code, 0);
  });

  test('FIX-0016 AC-002: a dependency with area counts, in any line of the section and in front matter', () => {
    const forms = {
      section: { extra: '\n## Depende de\n- FIX-0500\n- FIX-UI-999\n' },
      'front matter': { front: '---\ntype: fix\ndepends_on: [FIX-0500, FIX-UI-999]\n---\n' }
    };
    for (const [name, options] of Object.entries(forms)) {
      const { stdout } = projectWith({ 'FIX-0500': {}, 'FIX-UI-999': {}, 'FEAT-UI-001': options }).run('graph');
      assert.match(graphLine(stdout, 'FEAT-UI-001'), /FIX-0500.*FIX-UI-999/, name);
      assert.doesNotMatch(ready(stdout), /FEAT-UI-001/, name);
    }
  });

  test('FIX-0016 AC-003 / BR-001: the prefix decides, also when an area is called FIX', () => {
    assert.strictEqual(validate(projectWith({ 'FEAT-FIX-001': {} }), 'FEAT-FIX-001').type, 'feature');
    const { findContractIds } = require('../mcp/server.js');
    assert.deepStrictEqual(findContractIds('02-FIX-0002-slug.md, FEAT-FIX-001 y PREFIX-9').map(found => found.id), ['FIX-0002', 'FEAT-FIX-001']);
  });

  test('FIX-0016 AC-004: numeric IDs behave as before', () => {
    const project = projectWith({ 'FIX-0001': {}, 'FEAT-0001': { extra: '\n## Depends On\n- FIX-0001\n' } });
    assert.strictEqual(validate(project, 'FIX-0001').type, 'fix');
    assert.strictEqual(validate(project, 'FEAT-0001').type, 'feature');
    const { stdout } = project.run('graph');
    assert.match(graphLine(stdout, 'FEAT-0001'), /<- FIX-0001/);
    assert.match(ready(stdout), /FIX-0001/);
  });

  test('FIX-0016 AC-005 / BR-002: a type declared in the front matter wins', () => {
    const project = projectWith({ 'FIX-UI-999': { front: '---\ntype: feature\n---\n' } });
    assert.strictEqual(validate(project, 'FIX-UI-999').type, 'feature');
  });
});
