/** FIX-0013 — both platforms carry agent instructions that match protocol/. */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { readRepo } = require('./fixtures/temp-project');

const both = name => [`.claude/agents/${name}.md`, `.agents/skills/sdd-${name}/SKILL.md`];
const loopTable = file => {
  const text = readRepo(file);
  return text.slice(text.search(/^#+ (?:En modo Loop|Loop mode|Delegation table)/m)).split('\n').filter(line => line.startsWith('|')).join('\n');
};

describe('FIX-0013 — agents aligned with the protocol', () => {
  test('FIX-0013 AC-001 / BR-001: the verifier reports a category and never delegates', () => {
    for (const file of both('verifier-agent')) {
      const text = readRepo(file);
      assert.match(text, /STATUS: FAIL/, file);
      assert.match(text, /LOCALIZED_FINDING/, file);
      assert.match(text, /STRUCTURAL_FINDING/, file);
      assert.match(text, /orchestrator decides/, file);
      assert.doesNotMatch(text, /delegate to/i, file);
    }
  });

  test('FIX-0013 AC-002 / BR-002: the reviewer separates FEAT from FIX', () => {
    for (const file of both('reviewer-agent')) {
      const text = readRepo(file);
      assert.match(text, /\*\*FEAT\*\*:.*Main Flow/, file);
      assert.match(text, /\*\*FIX\*\*:.*Reproduction Steps/, file);
      assert.match(text, /sdd validate/, file);
      assert.match(text, /protocol\/gate\.md/, file);
    }
  });

  test('FIX-0013 AC-003 / BR-003: the one-section rule is scoped to STRICT', () => {
    for (const file of [...both('requirements-agent'), '.agents/skills/sdd-gate/SKILL.md']) {
      const text = readRepo(file);
      const rules = text.split('\n').filter(line => /^\s*- .*(?:una sola sección|one section)/.test(line));
      assert.ok(rules.length > 0, file);
      for (const rule of rules) assert.match(rule, /STRICT/, `${file}: ${rule}`);
      assert.match(text, /EXPRESS/, file);
    }
  });

  test('FIX-0013 AC-004 / BR-004: the Loop tables name the verifier and the solver', () => {
    for (const file of ['CLAUDE.md', 'AGENTS.md', '.agents/skills/sdd-loop/SKILL.md']) {
      const table = loopTable(file);
      assert.match(table, /static.*verifier-agent/, file);
      assert.match(table, /solve-agent/, file);
    }
  });

  test('FIX-0013 AC-005 / BR-005: the no-implementation rule is scoped to contracts', () => {
    assert.match(readRepo('CLAUDE.md'), /En un work item con contrato no implementás/);
    assert.match(readRepo('CLAUDE.md'), /Fuera de un contrato, resolvé directo/);
    assert.match(readRepo('AGENTS.md'), /Within a work item that has a contract you do not implement/);
    assert.match(readRepo('AGENTS.md'), /Outside a contract, handle questions/);
  });
});
