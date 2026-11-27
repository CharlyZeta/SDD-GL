/**
 * FIX-0003 — CRLF contracts behave exactly like LF contracts.
 *
 * On Windows a contract saved with CRLF made sdd_step_loop throw
 * ("Cannot read properties of undefined (reading 'split')") because the
 * parser assumed `\n`. Contracts are now parsed as LF and written back with
 * the line ending they already had. Runs in a throw-away SDD_PROJECT_ROOT.
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0003-'));
process.env.SDD_PROJECT_ROOT = tempRoot;

const { handleToolCall } = require('../mcp/server.js');

const contractsDir = path.join(tempRoot, 'contracts');
fs.mkdirSync(contractsDir, { recursive: true });

function spec(id, status, mode) {
  return `# CONTRACT: Fixture ${id}
# ID: ${id}
# Status: ${status}
# Mode: ${mode}
# Gate-Mode: EXPRESS

## Intent
Fixture.

## User Story
- Como: dev
- Quiero: probar el fin de línea
- Para: ver que no se rompe

## Reproduction Steps
1. uno
2. dos
3. tres

## Business Rules
- BR-001: monto > 0

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c

## Inferred Assumptions
- [x] Ninguno

## Ambiguity Log
- [x] Ninguno

## Completion Map
# (generado por el Loop al transicionar a Mode: LOOP)
`;
}

function write(id, status, mode, eol) {
  const file = path.join(contractsDir, `${id}.md`);
  const text = spec(id, status, mode);
  fs.writeFileSync(file, eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text, 'utf8');
  return file;
}

// Every line break of the file is CRLF: no bare LF anywhere.
function allCrlf(file) {
  const raw = fs.readFileSync(file, 'utf8');
  return raw.includes('\r\n') && !/[^\r]\n/.test(raw) && !raw.startsWith('\n');
}

after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

describe('FIX-0003 — CRLF contracts', () => {
  test('FIX-0003 AC-001 / BR-001: claiming an item of a CRLF contract builds the map and persists ⏳', () => {
    const file = write('FIX-9301', 'APPROVED', 'LOOP', '\r\n');

    const result = handleToolCall('sdd_step_loop', { contract_id: 'FIX-9301' });

    assert.strictEqual(result.item_status, 'IN_PROGRESS', JSON.stringify(result));
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, /^# Main Flow \| functional \|.*\| ⏳$/m);
  });

  test('FIX-0003 AC-002 / BR-002: reporting PASS marks ✅ and every line still ends in CRLF', () => {
    const file = path.join(contractsDir, 'FIX-9301.md');

    const result = handleToolCall('sdd_step_loop', {
      contract_id: 'FIX-9301',
      item_id: 'Main Flow',
      layer: 'functional',
      result: 'PASS',
      evidence: 'fixture'
    });

    assert.strictEqual(result.item_status, 'PASS', JSON.stringify(result));
    assert.strictEqual(result.new_status, '✅');
    assert.ok(allCrlf(file), 'the contract must keep CRLF on every line');
  });

  test('FIX-0003 AC-003 / BR-001: sdd_validate_gate gives the same verdict for CRLF and LF', () => {
    write('FIX-9302', 'DRAFT', 'GATE', '\r\n');
    write('FIX-9303', 'DRAFT', 'GATE', '\n');

    const crlf = handleToolCall('sdd_validate_gate', { contract_id: 'FIX-9302' });
    const lf = handleToolCall('sdd_validate_gate', { contract_id: 'FIX-9303' });

    assert.strictEqual(crlf.status, lf.status);
    assert.deepStrictEqual(crlf.missing, lf.missing);
    assert.strictEqual(lf.status, 'READY_FOR_APPROVAL', JSON.stringify(lf));
  });

  test('FIX-0003 AC-004 / BR-002: logging an ambiguity on a CRLF contract writes the log, returns to Gate and keeps CRLF', () => {
    const file = write('FIX-9304', 'APPROVED', 'LOOP', '\r\n');
    const claim = handleToolCall('sdd_step_loop', { contract_id: 'FIX-9304' });
    assert.strictEqual(claim.item_status, 'IN_PROGRESS');

    const result = handleToolCall('sdd_log_ambiguity', {
      contract_id: 'FIX-9304',
      item_id: 'auto',
      reason: 'falta una decisión'
    });

    assert.strictEqual(result.item_marked, true, JSON.stringify(result));
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    assert.match(text, /^- \[ \] Main Flow: falta una decisión$/m);
    assert.match(text, /^# Status: DRAFT$/m);
    assert.match(text, /^# Mode: GATE$/m);
    assert.ok(allCrlf(file));
  });
});
