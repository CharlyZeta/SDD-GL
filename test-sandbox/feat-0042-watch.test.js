/** FEAT-0042 — progress panel in the terminal, read-only. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { tempProject, cleanup } = require('./fixtures/temp-project');
const { startWatch, render, readState } = require('../bin/watch.js');

for (const key of Object.keys(process.env)) if (/^SDD_LOOP_/.test(key) || key === 'COLUMNS') delete process.env[key];

const APPROVED = new Date(Date.now() - 60000).toISOString();
const id = n => `AC-${String(n).padStart(3, '0')}`;
function project({ rows, title = 'Login con passkeys', status = 'APPROVED', log = '- [x] Ninguno', events = [] }) {
  const p = tempProject();
  p.write('contracts/FEAT-0001.md', `# CONTRACT: ${title}\n# ID: FEAT-0001\n# Status: ${status}\n# Mode: ${status === 'DRAFT' ? 'GATE' : 'LOOP'}\n# Approved-At: ${APPROVED}\n\n## Acceptance Criteria\n${rows.map((_, i) => `- ${id(i + 1)}: GIVEN a WHEN b THEN ${i}`).join('\n')}\n\n## Ambiguity Log\n${log}\n\n## Completion Map\n# [item-id]|[layer]|[test-id]|[agente]|[status]\n${rows.map((state, i) => `# ${id(i + 1)} | functional | t${i + 1} | tester | ${state === 'v' || state === 'd' ? '✅' : state}`).join('\n')}\n`);
  const ledger = rows.flatMap((state, i) => (state === 'v' || state === 'd'
    ? [{ ts: new Date().toISOString(), event: 'RESULT', item: id(i + 1), test_id: `t${i + 1}`, result: 'PASS', origin: state === 'v' ? 'verified' : 'declared' }] : []));
  p.write('.sdd/runs/FEAT-0001/events.ndjson', [...ledger, ...events].map(event => JSON.stringify(event)).join('\n'));
  return p;
}
const failure = (n, ts = new Date().toISOString()) => ({ ts, event: 'RESULT', item: id(n), test_id: `t${n}`, result: 'FAIL', origin: 'verified' });
const MIXED = [...Array(6).fill('v'), ...Array(3).fill('d'), '⏳', ...Array(5).fill('❌')];
const once = p => p.run('watch', '--once').stdout;

class FakeTerminal extends EventEmitter {
  constructor() {
    super();
    Object.assign(this, { isTTY: true, columns: 80, written: '' });
  }
  write(text) {
    this.written += text;
  }
}
async function until(check, ms) {
  const limit = Date.now() + ms;
  while (Date.now() < limit) {
    if (check()) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return false;
}
function snapshot(root) {
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [`${full}|${fs.statSync(full).mtimeMs}|${fs.readFileSync(full, 'utf8')}`];
  });
  return walk(root);
}

after(cleanup);

describe('FEAT-0042 — sdd watch', () => {
  test('FEAT-0042 AC-001 / AF-02: prints progress and both counts once', () => {
    const p = project({ rows: MIXED });
    const out = once(p);
    assert.match(out, /60%\s+9\/15/);
    assert.match(out, /6 verificados.*3 declarados.*6 abiertos/);
    assert.match(out, /Ahora\s+AC-010 \(Pruebas\) · intento 1 de 3/);
    assert.match(out, /Necesita\s+nada de vos/);
    assert.strictEqual(p.run('watch').stdout, out, 'without a terminal it prints once too');
  });

  test('FEAT-0042 AC-002 / Main Flow: the panel follows changes made by another process and restores the terminal', async () => {
    const p = project({ rows: ['⏳', '❌'] });
    const terminal = new FakeTerminal();
    const stop = startWatch(p.root, null, { stream: terminal, env: {} });
    try {
      assert.match(terminal.written, /0\/2/);
      const drawn = terminal.written.length;
      await new Promise(resolve => setTimeout(resolve, 1200));
      assert.strictEqual(terminal.written.length, drawn, 'nothing is redrawn without changes');
      assert.strictEqual(p.run('loop', 'FEAT-0001', '--pass', '--evidence', 'ok').code, 0);
      assert.ok(await until(() => /1\/2/.test(terminal.written), 2000), 'refreshed in under 2 seconds');
    } finally {
      stop();
    }
    assert.ok(terminal.written.endsWith('\u001b[?25h\u001b[?1049l'));
    assert.strictEqual(terminal.listenerCount('resize'), 0);
  });

  test('FEAT-0042 AC-003: an open ambiguity names the criterion and the question', () => {
    const p = project({ rows: ['v', '❌'], status: 'DRAFT', log: '- [ ] AC-002: ¿el límite incluye impuestos?' });
    assert.match(once(p), /Necesita\s+resolver AC-002: ¿el límite incluye impuestos\?/);
  });

  test('FEAT-0042 AC-004: two failures and a new claim are attempt 3 of 3', () => {
    const old = new Date(Date.now() - 3600000).toISOString();
    const p = project({ rows: ['⏳'], events: [failure(1, old), failure(1), failure(1)] });
    assert.match(once(p), /intento 3 de 3/, 'failures before the approval do not count');
  });

  test('FEAT-0042 BR-001: only the most urgent action is shown', () => {
    const three = [failure(1), failure(1), failure(1)];
    const needs = options => once(project(options)).split('\n').filter(line => line.startsWith('Necesita'));
    assert.match(needs({ rows: ['❌'], events: three, log: '- [ ] AC-001: duda' })[0], /resolver AC-001: duda/);
    assert.match(needs({ rows: ['❌'], events: three })[0], /revisar AC-001: falló 3 veces/);
    const draft = needs({ rows: ['❌'], status: 'DRAFT' });
    assert.strictEqual(draft.length, 1);
    assert.match(draft[0], /aprobar FEAT-0001/);
  });

  test('FEAT-0042 AF-01: with no contract in Loop it suggests the next step', () => {
    const empty = tempProject();
    assert.match(once(empty), /No hay contrato en Loop\nNecesita\s+nada de vos · próximo paso: sdd new/);
  });

  test('FEAT-0042 BR-002: verified, declared and open differ without color', () => {
    const bar = once(project({ rows: MIXED })).split('\n').find(line => line.startsWith('Avance'));
    assert.match(bar, /█+▓+░+/);
  });

  test('FEAT-0042 BR-003: watching writes nothing and counts no usage', () => {
    const p = project({ rows: MIXED });
    p.run('status');
    const before = snapshot(p.root);
    once(p);
    p.run('watch', 'FEAT-0001', '--json');
    assert.deepStrictEqual(snapshot(p.root), before);
  });

  test('FEAT-0042 AC-005 / BR-004: escape sequences never reach the terminal', () => {
    const evil = '\u001b]0;robo\u0007\u001b[2J\u009b31mhola\u202e\u0008';
    const p = project({ rows: ['⏳'], title: evil, log: `- [ ] AC-001: ${evil}` });
    const out = once(p);
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(out.replace(/\n/g, ''), /[\u0000-\u001f\u007f-\u009f\u202e]/);
    assert.match(out, /hola/);
  });

  test('FEAT-0042 AC-006: NO_COLOR and narrow terminals are respected', () => {
    const p = project({ rows: MIXED, title: '漢字 '.repeat(40) + 'x'.repeat(100), log: `- [ ] AC-001: ${'larga '.repeat(40)}` });
    const width = text => [...text].reduce((sum, char) => sum + (/[\u2e80-\ua4cf]/.test(char) ? 2 : 1), 0);
    const plain = render(readState(p.root, null), { width: 60, color: false });
    for (const line of plain.split('\n')) assert.ok(width(line) <= 60, `${width(line)}: ${line}`);
    const colored = render(readState(p.root, null), { width: 60, color: true });
    assert.match(colored, /\u001b\[/);
    assert.strictEqual(colored.replace(/\u001b\[\d+m/g, ''), plain, 'color only adds valid codes');

    const terminal = new FakeTerminal();
    terminal.columns = 60;
    startWatch(p.root, null, { stream: terminal, env: { NO_COLOR: '1' } })();
    assert.doesNotMatch(terminal.written, /\u001b\[\d+m/);
  });
});
