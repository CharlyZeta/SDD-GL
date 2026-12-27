/** FIX-0022 — the drafts of `sdd split` keep the structure of their type and the parent's data. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup } = require('./fixtures/temp-project');

const STORY = `## User Story
- Como: cajera
- Quiero: cobrar sin errores
- Para: cerrar la caja a tiempo

`;
const BUG = `## Reproduction Steps
1. Abrir la caja.
2. Cobrar $& en efectivo.
3. Ver el total.

## Current Behavior
El total sale duplicado.

## Expected Behavior
El total es el cobrado.

`;
const FLOW = `## Use Case
**Actor:** cajera
**Goal:** cobrar

### Main Flow
1. Uno
2. Dos
3. Tres

`;
function split(id, middle, story = STORY) {
  const p = tempProject();
  const criteria = Array.from({ length: 12 }, (_, i) => `- AC-${String(i + 1).padStart(3, '0')}: GIVEN a WHEN b THEN ${i}`).join('\n');
  p.write(`contracts/${id}.md`, `# CONTRACT: x\n# ID: ${id}\n# Status: DRAFT\n# Mode: GATE\n\n${story}${middle}## Acceptance Criteria\n${criteria}\n`);
  const result = p.run('split', id, '--write');
  assert.strictEqual(result.code, 0, result.out);
  const type = id.slice(0, -4);
  const parts = ['0002', '0003'].map(number => p.read(`contracts/${type}${number}.md`));
  return { p, parts, type };
}

after(cleanup);

describe('FIX-0022 — split drafts', () => {
  test('FIX-0022 AC-001 / Main Flow: the parts of a FIX carry its steps and behaviors, not a use case', () => {
    for (const part of split('FIX-0001', BUG).parts) {
      assert.ok(part.includes(BUG.trim()), part);
      assert.doesNotMatch(part, /Use Case|Main Flow|Alternative Flows/);
    }
  });

  test('FIX-0022 AC-002: Como and Para are kept, Quiero is left to complete with the original as reference', () => {
    for (const id of ['FIX-0001', 'FEAT-0001']) {
      for (const part of split(id, id.startsWith('FIX') ? BUG : FLOW).parts) {
        assert.match(part, /^- Como: cajera$/m);
        assert.match(part, /^- Quiero: \[completar: .*cobrar sin errores\]$/m);
        assert.match(part, /^- Para: cerrar la caja a tiempo$/m);
      }
    }
  });

  test('FIX-0022 AC-003: the parts of a FEAT keep the FEAT structure', () => {
    for (const part of split('FEAT-0001', FLOW).parts) {
      for (const heading of ['## Use Case', '### Main Flow', '### Alternative Flows', '## Business Rules']) assert.ok(part.includes(heading));
      assert.doesNotMatch(part, /Reproduction Steps|Current Behavior/);
    }
  });

  test('FIX-0022 AC-004: a parent without story gives parts to complete', () => {
    for (const part of split('FIX-0001', BUG, '').parts) assert.match(part, /- Como: \[completar\]\n- Quiero: \[completar: [^\n]*\]\n- Para: \[completar\]/);
  });

  test('FIX-0022 BR-001: a draft is never ready to approve as it is', () => {
    const { p } = split('FIX-0001', BUG);
    const verdict = JSON.parse(p.run('validate', 'FIX-0002', '--json').stdout);
    assert.strictEqual(verdict.status, 'INCOMPLETE');
    assert.match(verdict.missing.join(), /PLACEHOLDER/);
  });

  test('FIX-0022 BR-002: every criterion goes to one part, in order', () => {
    const ids = split('FIX-0001', BUG).parts.map(part => part.match(/^- AC-\d+/gm).map(line => line.slice(2)));
    assert.deepStrictEqual(ids.map(list => list.length), [6, 6]);
    assert.deepStrictEqual(ids.flat(), Array.from({ length: 12 }, (_, i) => `AC-${String(i + 1).padStart(3, '0')}`));
  });
});
