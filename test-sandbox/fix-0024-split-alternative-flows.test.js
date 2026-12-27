/** FIX-0024 — `sdd split` reads the alternative flows where the template writes them. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup } = require('./fixtures/temp-project');

const criteria = (prefix, digits, count) => Array.from({ length: count }, (_, i) =>
  `- ${prefix}-${String(i + 1).padStart(digits, '0')}: caso ${i + 1} $& -> resultado\n  sigue en otra línea ${prefix}${i + 1}`);
function project({ af = 3, ac = 9, heading = '### Alternative Flows' } = {}) {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', `# CONTRACT: x\n# ID: FEAT-0001\n# Status: DRAFT\n# Mode: GATE\n\n## Use Case\n### Main Flow\n1. Uno\n\n${heading}\n${criteria('AF', 2, af).join('\n')}\n\n### Notas\n- AF-99: no es un flujo\n\n## Acceptance Criteria\n${criteria('AC', 3, ac).join('\n')}\n`);
  return p;
}
const parts = p => ['0002', '0003'].map(number => p.read(`contracts/FEAT-${number}.md`));

after(cleanup);

describe('FIX-0024 — split and alternative flows', () => {
  test('FIX-0024 AC-001 / Main Flow: every AF lands in exactly one part with its whole text', () => {
    for (const heading of ['### Alternative Flows', '### Flujos Alternativos', '## Alternative Flows']) {
      const p = project({ heading });
      assert.strictEqual(p.run('split', 'FEAT-0001', '--write').code, 0);
      for (const item of [...criteria('AF', 2, 3), ...criteria('AC', 3, 9)]) {
        assert.strictEqual(parts(p).filter(text => text.includes(item)).length, 1, `${heading}: ${item}`);
      }
      if (heading.startsWith('###')) assert.ok(parts(p).every(text => !text.includes('AF-99')));
    }
  });

  test('FIX-0024 AC-002: the proposal and --json count them and say where each one goes', () => {
    const p = project();
    const { stdout } = p.run('split', 'FEAT-0001');
    assert.match(stdout, /9 AC · 3 AF/);
    assert.match(stdout, /AF: AF-01, AF-02\n[\s\S]*AF: AF-03\n/);
    const data = JSON.parse(p.run('split', 'FEAT-0001', '--json').stdout);
    assert.strictEqual(data.counts.alternativeFlows, 3);
    assert.match(JSON.stringify(data.parts), /AF-01.*AF-02.*AF-03/);
  });

  test('FIX-0024 AC-003: more than 5 AF is enough to propose the cut', () => {
    for (const ac of [2, 0]) {
      const { stdout } = project({ af: 6, ac }).run('split', 'FEAT-0001');
      assert.match(stdout, /Propuesta: 2 contrato/);
      assert.doesNotMatch(stdout, /ya es atómico/);
    }
    assert.match(project({ af: 5, ac: 2 }).run('split', 'FEAT-0001').stdout, /ya es atómico/);
  });
});
