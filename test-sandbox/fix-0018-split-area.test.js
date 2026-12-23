/** FIX-0018 — the parts of a split contract stay in the series of its area. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup } = require('./fixtures/temp-project');

const contract = (id, criteria = 10) => `# CONTRACT: x
# ID: ${id}
# Status: DRAFT
# Mode: GATE

## Acceptance Criteria
${Array.from({ length: criteria }, (_, i) => `- AC-${String(i + 1).padStart(3, '0')}: GIVEN a WHEN b THEN ${i}`).join('\n')}
`;
function project(id, others = []) {
  const p = tempProject();
  p.write(`contracts/${id}.md`, contract(id));
  for (const other of others) p.write(`contracts/${other}.md`, contract(other, 1));
  return p;
}
const proposed = (p, id) => JSON.parse(p.run('split', id, '--json').stdout).proposed_ids;

after(cleanup);

describe('FIX-0018 — sdd split keeps the area', () => {
  test('FIX-0018 AC-001 / BR-001 / Main Flow: the parts follow the numbering of the area', () => {
    const p = project('FIX-UI-001', ['FIX-UI-007', 'FIX-0003']);
    assert.strictEqual(p.run('split', 'FIX-UI-001', '--write').code, 0);
    for (const id of ['FIX-UI-008', 'FIX-UI-009']) assert.match(p.read(`contracts/${id}.md`), new RegExp(`^# ID: ${id}$`, 'm'));
    assert.match(p.read('contracts/FIX-UI-001.md'), /## Splits\n- FIX-UI-008: .*\n- FIX-UI-009: /);
    assert.ok(!p.exists('contracts/FIX-0004.md'));
  });

  test('FIX-0018 AC-002 / BR-002: several areas are read like in the rest of the tool', () => {
    assert.deepStrictEqual(proposed(project('FEAT-UI-MOBILE-001', ['FEAT-UI-005']), 'FEAT-UI-MOBILE-001'), ['FEAT-UI-MOBILE-002', 'FEAT-UI-MOBILE-003']);
    // The prefix decides the type, also when an area is called FIX.
    assert.deepStrictEqual(proposed(project('FEAT-FIX-001'), 'FEAT-FIX-001'), ['FEAT-FIX-002', 'FEAT-FIX-003']);
  });

  test('FIX-0018 AC-003: contracts without area keep their numbering', () => {
    assert.deepStrictEqual(proposed(project('FEAT-0001', ['FEAT-UI-008']), 'FEAT-0001'), ['FEAT-0002', 'FEAT-0003']);
    assert.deepStrictEqual(proposed(project('FIX-0001'), 'FIX-0001'), ['FIX-0002', 'FIX-0003']);
  });

  test('FIX-0018 AC-004: the preview and --json propose what --write creates', () => {
    const p = project('FIX-UI-001');
    const ids = proposed(p, 'FIX-UI-001');
    assert.deepStrictEqual(ids, ['FIX-UI-002', 'FIX-UI-003']);
    const preview = p.run('split', 'FIX-UI-001').stdout;
    for (const id of ids) assert.ok(preview.includes(id));
    p.run('split', 'FIX-UI-001', '--write');
    for (const id of ids) assert.ok(p.exists(`contracts/${id}.md`));
  });
});
