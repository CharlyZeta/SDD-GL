/** FIX-0017 — agent texts agree with the protocol on both platforms. */
const { test, describe } = require('node:test');
const assert = require('node:assert');
const { readRepo } = require('./fixtures/temp-project');

const both = name => [`.claude/agents/${name}.md`, `.agents/skills/sdd-${name}/SKILL.md`];

describe('FIX-0017 — texts', () => {
  test('FIX-0017 AC-001 / BR-001 / Main Flow: the guided retry is counted per item', () => {
    const loop = readRepo('protocol/loop.md');
    assert.strictEqual(loop.split('ReviewerRetries = 0').length, 2, 'initialised once');
    const start = loop.indexOf('WHILE hay ítems');
    const reset = loop.indexOf('ReviewerRetries = 0');
    assert.ok(start !== -1 && start < reset && reset < loop.indexOf('WHILE intentos < 3'));
    assert.match(readRepo('.agents/skills/sdd-loop/SKILL.md'), /already attempted for this item/);
  });

  test('FIX-0017 AC-002 / BR-002: stack.md is optional and no stack is assumed', () => {
    for (const file of [...both('coder-agent'), ...both('tester-agent')]) {
      const text = readRepo(file);
      const lines = text.split('\n').filter(line => line.includes('stack.md'));
      assert.ok(lines.length > 0, file);
      for (const line of lines) assert.match(line, /si existe|if it exists/, `${file}: ${line}`);
      assert.doesNotMatch(text, /backend/i, file);
    }
  });

  test('FIX-0017 AC-003: the reviewer looks for tacit assumptions', () => {
    for (const file of both('reviewer-agent')) {
      assert.match(readRepo(file), /(?:supuesto tácito|tacit assumption).*AS-XX/, file);
    }
  });

  test('FIX-0017 AC-004: gate and loop skills name each other without a slash', () => {
    assert.match(readRepo('.agents/skills/sdd-gate/SKILL.md'), /use the `sdd-loop` skill/);
    assert.match(readRepo('.agents/skills/sdd-loop/SKILL.md'), /use the `sdd-gate` skill/);
    for (const skill of ['sdd-gate', 'sdd-loop']) {
      assert.doesNotMatch(readRepo(`.agents/skills/${skill}/SKILL.md`), /\/sdd-(?:gate|loop)\b(?!\/)/, skill);
    }
  });

  test('FIX-0017 AC-005 / BR-003: the audit starts from the core tool', () => {
    for (const file of ['.claude/commands/sdd-audit.md', '.agents/skills/sdd-audit/SKILL.md']) {
      const text = readRepo(file);
      assert.match(text, /sdd_audit_traceability/, file);
      assert.match(text, /sdd review/, file);
    }
  });

  test('FIX-0017 AC-006: the contract template is one Markdown code block', () => {
    // CommonMark: a fence closes with at least as many backticks as it opened with.
    const blocks = [];
    let open = null;
    for (const line of readRepo('protocol/contract.md').split('\n')) {
      const fence = line.match(/^(`{3,})(.*)$/);
      if (open && fence && fence[1].length >= open.size && !fence[2].trim()) {
        blocks.push(open.lines.join('\n'));
        open = null;
      } else if (open) open.lines.push(line);
      else if (fence) open = { size: fence[1].length, lines: [] };
    }
    assert.strictEqual(open, null, 'every block is closed');
    const template = blocks.find(block => block.includes('# CONTRACT:'));
    for (const section of ['## Intent', '## Inferred Assumptions', '## Ambiguity Log', '## Completion Map']) {
      assert.ok(template.includes(section), section);
    }
  });
});
