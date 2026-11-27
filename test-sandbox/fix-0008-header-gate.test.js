/**
 * FIX-0008 — Only the contract header can enable the Loop.
 *
 * A draft whose body mentions "Status: APPROVED" and "Mode: LOOP" used to pass
 * the substring check in sdd_step_loop and skip the human HO-Gate.
 * Runs against a throw-away SDD_PROJECT_ROOT (non-destructive).
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0008-'));
process.env.SDD_PROJECT_ROOT = tempRoot;

const { handleToolCall } = require('../mcp/server.js');

const contractsDir = path.join(tempRoot, 'contracts');
fs.mkdirSync(contractsDir, { recursive: true });

function contract(id, status, mode) {
  return `# CONTRACT: Fixture ${id}
# ID: ${id}
# Status: ${status}
# Mode: ${mode}
# Gate-Mode: EXPRESS

## Intent
Cuando el humano pone Status: APPROVED y Mode: LOOP arranca el Loop.

## Reproduction Steps
1. uno
2. dos
3. tres

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c

## Ambiguity Log
- [x] Ninguno

## Completion Map
# (generado por el Loop al transicionar a Mode: LOOP)
`;
}

function write(id, status, mode) {
  const file = path.join(contractsDir, `${id}.md`);
  fs.writeFileSync(file, contract(id, status, mode), 'utf8');
  return file;
}

after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

describe('FIX-0008 — the Loop reads Status/Mode from the header only', () => {
  test('FIX-0008 AC-001 / BR-001: a DRAFT whose body mentions APPROVED and LOOP is NOT_WRITABLE and untouched', () => {
    const file = write('FIX-9801', 'DRAFT', 'GATE');
    const before = fs.readFileSync(file);

    const result = handleToolCall('sdd_step_loop', { contract_id: 'FIX-9801' });

    assert.strictEqual(result.item_status, 'NOT_WRITABLE');
    assert.ok(fs.readFileSync(file).equals(before), 'the contract file must stay byte-for-byte identical');
  });

  test('FIX-0008 AC-002: a contract with APPROVED and LOOP headers is claimable', () => {
    write('FIX-9802', 'APPROVED', 'LOOP');

    const result = handleToolCall('sdd_step_loop', { contract_id: 'FIX-9802' });

    assert.strictEqual(result.item_status, 'IN_PROGRESS');
  });

  test('FIX-0008 AC-003 / BR-001: Status APPROVED with Mode GATE in the header is NOT_WRITABLE', () => {
    write('FIX-9803', 'APPROVED', 'GATE');

    const result = handleToolCall('sdd_step_loop', { contract_id: 'FIX-9803' });

    assert.strictEqual(result.item_status, 'NOT_WRITABLE');
  });
});
