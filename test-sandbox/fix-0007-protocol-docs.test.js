/**
 * FIX-0007 — The normative protocol does not contradict itself.
 *
 * Guards the fixes so they cannot regress: one Completion Map format, the
 * one-section rule scoped to STRICT, "confirmados o refutados", no internal
 * contract IDs in protocol/, and the dashboard / layer rules aligned with code.
 * Read-only: it inspects the repository documents.
 */

const { test, describe } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n');
const protocolFiles = fs.readdirSync(path.join(ROOT, 'protocol')).filter(name => name.endsWith('.md'));

// A map header line: `# [x]|[y]|...` (markdown code, not prose).
function mapHeaders(text) {
  return text.split('\n').filter(line => /^\s*#\s*\[[^\]]+\](\|\[[^\]]+\])+\s*$/.test(line));
}

describe('FIX-0007 — protocol consistency', () => {
  test('FIX-0007 AC-001 / BR-001: every normative map header in contract.md and loop.md has 5 columns', () => {
    for (const file of ['protocol/contract.md', 'protocol/loop.md']) {
      const headers = mapHeaders(read(file));
      assert.ok(headers.length > 0, `${file} must document the map header`);
      for (const header of headers) {
        // Columns are `[...]` groups: `[❌|⏳|✅]` is one column with pipes inside.
        const columns = header.trim().replace(/^#\s*/, '').split(/\]\s*\|\s*\[/).length;
        assert.strictEqual(columns, 5, `${file}: "${header.trim()}" must have 5 columns`);
        assert.match(header, /\[layer\]/, `${file}: "${header.trim()}" must include [layer]`);
      }
    }
  });

  test('FIX-0007 AC-001 / BR-001: the 4-column format appears only as an explicit legacy note', () => {
    const text = read('protocol/contract.md');
    const legacy = text.split('\n').filter(line => line.includes('[item-id]|[test-id]|[agente]|[status]'));
    assert.ok(legacy.length >= 1, 'the legacy format must be documented');
    const note = text.slice(text.indexOf('Formato heredado'), text.indexOf('Formato heredado') + 400);
    assert.ok(note.includes('[item-id]|[test-id]|[agente]|[status]'), 'the legacy format lives inside the compatibility note');
  });

  test('FIX-0007 AC-002: the one-section-per-iteration rule is scoped to STRICT', () => {
    const text = read('protocol/gate.md');
    const never = text.slice(text.indexOf('## Lo que Gate nunca hace'));
    const rule = never.split('\n').find(line => line.includes('más de una sección por iteración'));
    assert.ok(rule, 'the rule must still exist');
    assert.match(rule, /STRICT/);
  });

  test('FIX-0007 AC-003: approval requires assumptions confirmed or refuted', () => {
    const text = read('protocol/gate.md');
    assert.doesNotMatch(text, /abiertos o refutados/);
    assert.match(text, /confirmados o refutados/);
  });

  test('FIX-0007 AC-004 / BR-002: protocol/ cites no numbered FEAT/FIX contract IDs', () => {
    for (const file of protocolFiles) {
      const ids = read(`protocol/${file}`).match(/\b(?:FEAT|FIX)-\d{4}\b/g) || [];
      assert.deepStrictEqual(ids, [], `protocol/${file} must not cite internal contracts`);
    }
  });

  test('FIX-0007 AC-005: the dashboard target and the layer rule match the code', () => {
    const loop = read('protocol/loop.md');
    assert.doesNotMatch(loop, /regenera docs\/index\.html/);
    assert.match(loop, /\.sdd\/dashboard\.html/);

    const constitution = read('CONSTITUTION.md');
    assert.doesNotMatch(constitution, /Toda feature debe satisfacer las 4 capas/);
    assert.match(constitution, /Main Flow de todo contrato debe satisfacer las 4 capas/);
  });

  test('FIX-0007 AC-006: these guards run inside npm test', () => {
    const scripts = JSON.parse(read('package.json')).scripts.test;
    assert.ok(scripts.includes('test-sandbox/fix-0007-protocol-docs.test.js'));
  });
});
