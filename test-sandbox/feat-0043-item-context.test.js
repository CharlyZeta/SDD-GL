/** FEAT-0043 — a claimed item comes with the context an agent needs, not the whole contract. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { REPO, tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key)) delete process.env[key];

const FILLER = 'con el detalle que suele llevar un contrato real de este tamaño para que la medida sea representativa de verdad y no un caso armado';
const CONTRACT = `# CONTRACT: Cobrar con tarjeta
# ID: FEAT-0001
# Status: APPROVED
# Mode: LOOP

## Intent
Cobrar sin efectivo $& ${FILLER}.

## User Story
- Como: cajera
- Quiero: cobrar con tarjeta
- Para: no manejar efectivo

### Main Flow
1. Paso uno ${FILLER}.
2. Paso dos ${FILLER}.
3. Paso tres ${FILLER}.

### Alternative Flows
- AF-01: Tarjeta vencida -> se rechaza ${FILLER}
- AF-02: Sin red -> se reintenta ${FILLER}
- AF-03: Monto cero -> se rechaza ${FILLER}

## Business Rules
- BR-001: El monto es mayor a cero ${FILLER}.
- BR-002: Un cobro no se duplica ${FILLER}.
- BR-003: El comprobante lleva fecha ${FILLER}.

## Acceptance Criteria
- AC-001: GIVEN una venta WHEN se cobra THEN queda pagada ${FILLER}
- AC-002: GIVEN una tarjeta vencida WHEN se cobra THEN pasa lo de AF-01
  y se informa el motivo
- AC-003: GIVEN un corte WHEN vuelve la red THEN no se duplica ${FILLER}
- AC-004: GIVEN un cobro WHEN se imprime THEN lleva fecha ${FILLER}

## Entities Affected
- Venta: estado
- Cobro: monto ${FILLER}

## Inferred Assumptions
- [x] CONFIRMED AS-01: Solo pesos ${FILLER}

## Ambiguity Log
- [x] Nota interna del registro
`;
function project(text = CONTRACT) {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', text);
  return { ...p, claim: (item, layer = 'functional') => JSON.parse(p.run('loop', 'FEAT-0001', '--item', item, '--layer', layer, '--json').stdout) };
}

after(cleanup);

describe('FEAT-0043 — item context', () => {
  test('FEAT-0043 AC-001 / BR-001 / Main Flow: the criterion, every rule, entities and assumptions, and no other criterion', () => {
    const { context } = project().claim('AC-002');
    assert.match(context, /Cobrar con tarjeta/);
    assert.ok(context.includes(CONTRACT.match(/## Intent\n.*/)[0]));
    assert.match(context, /- AC-002: [^\n]*AF-01\n {2}y se informa el motivo/);
    for (const kept of ['BR-001', 'BR-002', 'BR-003', 'Venta: estado', 'Cobro: monto', 'AS-01']) assert.ok(context.includes(kept), kept);
    for (const left of ['AC-001', 'AC-003', 'AC-004', 'AF-02', 'Paso uno', 'Nota interna']) assert.ok(!context.includes(left), left);
  });

  test('FEAT-0043 BR-002: a cited criterion travels with it', () => {
    const { context } = project().claim('AC-002');
    assert.match(context, /## Criterios citados\n- AF-01: Tarjeta vencida/);
    assert.doesNotMatch(project().claim('AC-001').context, /Criterios citados/);
  });

  test('FEAT-0043 BR-003: every line of the spec is copied as written', () => {
    const { context } = project().claim('AC-003');
    const spec = context.slice(0, context.indexOf('## Cómo trabajar')).split('\n').filter(line => /^- /.test(line));
    assert.ok(spec.length >= 7);
    for (const line of spec) assert.ok(CONTRACT.includes(line), line);
  });

  test('FEAT-0043 BR-004: it says where the contract is and to escalate instead of inventing', () => {
    const { context } = project().claim('BR-001');
    assert.match(context, /contracts\/FEAT-0001\.md/);
    assert.match(context, /no la inventes.*BLOCKED.*sdd loop FEAT-0001 --blocked/);
  });

  test('FEAT-0043 AF-01: Main Flow gets the whole spec without map or Ambiguity Log', () => {
    for (const layer of ['functional', 'security']) {
      const { context } = project().claim('Main Flow', layer);
      for (const kept of ['Paso uno', 'AF-03', 'BR-003', 'AC-004', 'Como: cajera']) assert.ok(context.includes(kept), kept);
      for (const left of ['Completion Map\n', 'functional-tests:', 'Ambiguity Log', 'Nota interna', 'Aviso:']) assert.ok(!context.includes(left), left);
    }
  });

  test('FEAT-0043 AF-02: a criterion that is not a list item gives the whole spec and says why', () => {
    const { context } = project(CONTRACT.replace('- AC-003: GIVEN', '#### AC-003\nGIVEN')).claim('AC-003');
    assert.match(context, /Aviso: AC-003 no está en la spec como ítem de lista/);
    assert.match(context, /#### AC-003\nGIVEN un corte/);
  });

  test('FEAT-0043 AC-002: on average at most 35% of the contract plus the Loop protocol', () => {
    const p = project();
    p.claim('AC-001');
    const contract = p.read('contracts/FEAT-0001.md');
    const rows = contract.split('## Completion Map\n')[1].trim().split('\n').slice(1).map(row => row.slice(2).split('|').map(cell => cell.trim()));
    assert.strictEqual(rows.length, 14);
    assert.ok(contract.length > 3500 && contract.length < 4900, String(contract.length));
    const average = rows.reduce((total, [item, layer]) => total + p.claim(item, layer).context.length, 0) / rows.length;
    const share = average / (contract.length + readRepo('protocol/loop.md').length);
    assert.ok(share <= 0.35, `${Math.round(share * 100)}%`);
  });

  test('FEAT-0043 AC-003: terminal, --json and MCP give the same context', () => {
    const p = project();
    const { context } = p.claim('AC-001');
    assert.ok(p.run('loop', 'FEAT-0001', '--item', 'AC-001').stdout.includes(context));
    const script = `const { handleToolCall } = require(${JSON.stringify(path.join(REPO, 'mcp', 'server.js'))});
      process.stdout.write(handleToolCall('sdd_step_loop', { contract_id: 'FEAT-0001', item_id: 'AC-001' }).context);`;
    const mcp = spawnSync(process.execPath, ['-e', script], { cwd: p.root, env: { ...process.env, SDD_PROJECT_ROOT: p.root }, encoding: 'utf8' });
    assert.strictEqual(mcp.stdout, context);
  });

  test('FEAT-0043 AC-004: the claim keeps every field it had', () => {
    const { context, audit_log_path: log, ...rest } = project().claim('AC-001');
    assert.ok(context && log);
    assert.deepStrictEqual(rest, {
      contract_id: 'FEAT-0001', item_id: 'AC-001', layer: 'functional', test_id: 'assertion:FEAT-0001-ac001', agent: 'tester',
      item_status: 'IN_PROGRESS', previous_status: '❌', new_status: '⏳',
      criterion: `AC-001: GIVEN una venta WHEN se cobra THEN queda pagada ${FILLER}`,
      next_action: 'Execute the criterion, then report back via sdd_step_loop with result (PASS/FAIL/BLOCKED/NOT_WRITABLE) and evidence.'
    });
  });

  test('FEAT-0043 AC-005: orchestrators and agents ask for the item context', () => {
    assert.match(readRepo('CLAUDE.md'), /En Loop: el \*\*contexto del ítem\*\*[\s\S]*Contract completo[^\n]*solo en Gate[\s\S]*tercer fallo[\s\S]*cuando el agente lo pide/);
    assert.match(readRepo('AGENTS.md'), /In Loop: the \*\*item context\*\*[\s\S]*full Contract[^\n]*only in Gate[\s\S]*third failure[\s\S]*when the subagent asks/);
    assert.match(readRepo('protocol/loop.md'), /contexto del ítem que devuelve `sdd loop <ID>`/);
    for (const file of ['.claude/agents/coder-agent.md', '.claude/agents/tester-agent.md']) assert.match(readRepo(file), /contexto del ítem que devuelve `sdd loop`/);
    for (const name of ['coder-agent', 'tester-agent', 'loop']) assert.match(readRepo(`.agents/skills/sdd-${name}/SKILL.md`), /item context returned by `sdd loop/);
  });
});
