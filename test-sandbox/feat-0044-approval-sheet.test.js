/** FEAT-0044 — `sdd approve <ID>` shows what is about to be approved, on one screen. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

const LONG = 'con un texto bastante largo que no entra en una sola línea de la terminal y que por eso hay que acortar o repartir en varias líneas sin perder el identificador del criterio';
const list = (prefix, count, text) => Array.from({ length: count }, (_, i) => `- ${prefix}-${String(i + 1).padStart(prefix === 'AF' ? 2 : 3, '0')}: ${text} ${LONG}`).join('\n');
function project({ br = 7, ac = 8, assumptions = '- [x] Ninguno', status = 'DRAFT', mode = 'GATE' } = {}) {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', `# CONTRACT: Cobrar con tarjeta
# ID: FEAT-0001
# Status: ${status}
# Mode: ${mode}
# Gate-Mode: EXPRESS

## Intent
Cobrar sin efectivo ${LONG}.

## User Story
- Como: cajera
- Quiero: cobrar con tarjeta
- Para: cerrar antes

## Use Case
### Main Flow
1. Uno
2. Dos
3. Tres

### Alternative Flows
${list('AF', 1, 'Sin red')}

## Business Rules
${list('BR', br, 'El monto es válido')}

## Acceptance Criteria
${ac ? list('AC', ac, 'GIVEN a WHEN b THEN c') : ''}

## Inferred Assumptions
${assumptions}

## Ambiguity Log
- [x] Ninguno
`);
  return { ...p, text: () => p.read('contracts/FEAT-0001.md'), approve: (...args) => p.run('approve', 'FEAT-0001', ...args) };
}
const OPEN = `- [ ] AS-01: Solo pesos ${LONG} → fin uno\n- [ ] AS-02: Una sola caja → fin dos`;
const flat = text => text.replace(/\s+/g, ' ');

after(cleanup);

describe('FEAT-0044 — approval sheet', () => {
  test('FEAT-0044 AC-001 / Main Flow: the largest contract fits in 40 lines of 100 columns with its 15 criteria', () => {
    const { code, stdout } = project().approve();
    const lines = stdout.trimEnd().split('\n');
    assert.strictEqual(code, 2);
    assert.ok(lines.length <= 40, `${lines.length} lines`);
    assert.ok(lines.every(line => line.length <= 100));
    for (let i = 1; i <= 8; i += 1) assert.match(stdout, new RegExp(`AC-00${i} `));
    for (let i = 1; i <= 7; i += 1) assert.match(stdout, new RegExp(`BR-00${i} `));
    assert.match(stdout, /Quiero: cobrar con tarjeta/);
    assert.match(stdout, /20 ítems a verificar/);
    assert.match(lines.at(-1), /Para aprobar: sdd approve FEAT-0001 --yes$/);
  });

  test('FEAT-0044 BR-001: without --yes the contract is never written', () => {
    for (const options of [{}, { assumptions: OPEN }, { ac: 0 }]) {
      const p = project(options);
      const before = p.text();
      for (const args of [[], ['--json'], ['--confirm-assumptions']]) p.approve(...args);
      assert.strictEqual(p.text(), before);
    }
  });

  test('FEAT-0044 AF-01 / BR-002: open assumptions are shown whole, shortened criteria end in … and the file is named', () => {
    const { code, stdout } = project({ assumptions: OPEN }).approve();
    assert.strictEqual(code, 1);
    assert.ok(flat(stdout).includes(`AS-01: Solo pesos ${LONG} → fin uno`));
    assert.match(stdout, /AS-02: Una sola caja → fin dos/);
    assert.match(stdout, /BR-001 [^\n]*…\n/);
    assert.match(stdout, /texto completo: contracts\/FEAT-0001\.md/);
    assert.match(stdout, /--yes --confirm-assumptions$/m);
  });

  test('FEAT-0044 AF-02: other problems go first and approval is not offered', () => {
    const { code, stdout } = project({ ac: 0, assumptions: OPEN }).approve();
    assert.strictEqual(code, 1);
    assert.ok(stdout.indexOf('Falta resolver') < stdout.indexOf('Supuestos por confirmar'));
    assert.match(stdout, /at least 1 AC-XXX/);
    assert.match(stdout, /Todavía no se puede aprobar/);
    assert.doesNotMatch(stdout, /--yes/);
  });

  test('FEAT-0044 AF-03: an approved contract says who and when', () => {
    const p = project();
    assert.strictEqual(p.approve('--yes').code, 0);
    const by = p.text().match(/^# Approved-By: (.*)$/m)[1];
    const { code, stdout } = p.approve();
    assert.strictEqual(code, 0);
    assert.ok(stdout.includes(`ya está en APPROVED: lo aprobó ${by} el 20`), stdout);
    assert.doesNotMatch(stdout, /--yes/);
  });

  test('FEAT-0044 AC-002 / BR-004: one yes confirms the assumptions and the Loop accepts the spec', () => {
    const p = project({ assumptions: OPEN });
    assert.strictEqual(p.approve('--yes', '--confirm-assumptions').code, 0);
    assert.match(p.text(), /- \[x\] CONFIRMED AS-01: .*\n- \[x\] CONFIRMED AS-02: /);
    assert.match(p.text(), /^# Status: APPROVED$/m);
    assert.strictEqual(JSON.parse(p.run('loop', 'FEAT-0001', '--json').stdout).item_status, 'IN_PROGRESS');
  });

  test('FEAT-0044 BR-003: --yes alone still refuses open assumptions', () => {
    const p = project({ assumptions: OPEN });
    const before = p.text();
    const { code, stdout } = p.approve('--yes');
    assert.strictEqual(code, 1);
    assert.match(stdout, /--confirm-assumptions/);
    assert.strictEqual(p.text(), before);
  });

  test('FEAT-0044 AC-003 / BR-004: if anything else is missing nothing changes', () => {
    const p = project({ ac: 0, assumptions: OPEN });
    const before = p.text();
    assert.strictEqual(p.approve('--yes', '--confirm-assumptions').code, 1);
    assert.strictEqual(p.text(), before);
  });

  test('FEAT-0044 AC-004: --json keeps its fields and adds the sheet as data', () => {
    const { code, stdout } = project().approve('--json');
    const data = JSON.parse(stdout);
    assert.strictEqual(code, 2);
    assert.deepStrictEqual([data.contract_id, data.approved, data.reason], ['FEAT-0001', false, 'confirmation required (--yes)']);
    assert.strictEqual(data.summary.acceptance_criteria.length, 8);
    assert.strictEqual(data.summary.acceptance_criteria[0].text, `GIVEN a WHEN b THEN c ${LONG}`);
    assert.strictEqual(data.summary.items_to_verify, 20);
  });

  test('FEAT-0044 AC-005: protocol and orchestrators ask to show the sheet', () => {
    for (const file of ['protocol/gate.md', 'CLAUDE.md', 'AGENTS.md', '.agents/skills/sdd-gate/SKILL.md']) {
      const text = readRepo(file);
      assert.match(text, /sdd approve (<ID>|\[ID\])[`\n]/, file);
      assert.match(text, /--confirm-assumptions/, file);
    }
    assert.match(flat(readRepo('protocol/gate.md')), /usarlo solo si el humano los vio en la ficha y su sí los incluye/);
    for (const file of ['README.md', 'README.es.md']) assert.match(readRepo(file), /\| `sdd approve <ID>` \|/);
  });
});
