/**
 * FIX-0004 — A contract whose spec changed after approval cannot run the Loop.
 *
 * `sdd approve` recorded Approved-Hash but nothing checked it, so a spec edited
 * after approval kept running. The Loop now compares the spec fingerprint and
 * sends the contract back to the Gate. Runs the real CLI in throw-away projects.
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'bin', 'sdd.js');
const roots = [];

const SPEC = `# CONTRACT: Fixture de aprobación
# ID: FIX-9401
# Status: DRAFT
# Mode: GATE
# Gate-Mode: EXPRESS

## Intent
Fixture para verificar la huella de aprobación.

## User Story
- Como: responsable del Gate
- Quiero: detectar cambios después de aprobar
- Para: no implementar specs no aprobadas

## Reproduction Steps
1. uno
2. dos
3. tres

## Business Rules
- BR-001: el saldo nunca es negativo

## Acceptance Criteria
- AC-001: GIVEN un saldo WHEN se debita THEN el saldo resultante se informa

## Inferred Assumptions
- [x] Ninguno

## Ambiguity Log
- [x] Ninguno

## Completion Map
# (generado por el Loop al transicionar a Mode: LOOP)
`;

function project(text = SPEC) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0004-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'contracts'), { recursive: true });
  const file = path.join(root, 'contracts', 'FIX-9401.md');
  fs.writeFileSync(file, text, 'utf8');
  return { root, file };
}

function sdd(root, args) {
  const env = { ...process.env };
  delete env.SDD_PROJECT_ROOT;
  const result = spawnSync(process.execPath, [CLI, ...args, '--json'], { cwd: root, env, encoding: 'utf8' });
  let data = null;
  try {
    data = JSON.parse(result.stdout);
  } catch (error) {
    // Non-JSON output: leave data null so the assertion message shows stdout.
  }
  return { status: result.status, data, stdout: result.stdout, stderr: result.stderr };
}

function claimAndPass(root, item, layer = 'functional') {
  const claim = sdd(root, ['loop', 'FIX-9401', '--item', item, '--layer', layer]);
  assert.strictEqual(claim.data && claim.data.item_status, 'IN_PROGRESS', claim.stdout);
  const pass = sdd(root, ['loop', 'FIX-9401', '--item', item, '--layer', layer, '--pass', '--evidence', 'fixture']);
  assert.strictEqual(pass.data && pass.data.item_status, 'PASS', pass.stdout);
}

function row(file, name, layer = 'functional') {
  return fs.readFileSync(file, 'utf8').split('\n').find(line => line.startsWith(`# ${name} | ${layer} |`));
}

after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe('FIX-0004 — approval fingerprint is enforced by the Loop', () => {
  test('FIX-0004 AC-001 / BR-001 / BR-002: an unchanged approved spec never trips the fingerprint while the Loop writes the map and the log', () => {
    const { root, file } = project();
    const approved = sdd(root, ['approve', 'FIX-9401', '--yes']);
    assert.strictEqual(approved.status, 0, approved.stdout);
    assert.match(fs.readFileSync(file, 'utf8'), /^# Approved-Hash-Format: 2$/m);

    claimAndPass(root, 'Main Flow');
    claimAndPass(root, 'BR-001');
    claimAndPass(root, 'AC-001');

    const next = sdd(root, ['loop', 'FIX-9401']);
    assert.notStrictEqual(next.data && next.data.item_status, 'NOT_WRITABLE', next.stdout);
    assert.match(fs.readFileSync(file, 'utf8'), /^# Status: APPROVED$/m);
  });

  test('FIX-0004 AC-002 / AC-003: an edited BR sends the contract to the Gate; after re-approval only that item reopens', () => {
    const { root, file } = project();
    sdd(root, ['approve', 'FIX-9401', '--yes']);
    claimAndPass(root, 'Main Flow');
    claimAndPass(root, 'BR-001');
    claimAndPass(root, 'AC-001');

    // AC-002: the spec changes after approval.
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(
      '- BR-001: el saldo nunca es negativo',
      '- BR-001: el saldo nunca baja del mínimo configurado'
    ), 'utf8');

    const blocked = sdd(root, ['loop', 'FIX-9401']);
    assert.strictEqual(blocked.data && blocked.data.item_status, 'NOT_WRITABLE', blocked.stdout);
    let text = fs.readFileSync(file, 'utf8');
    assert.match(text, /^# Status: DRAFT$/m);
    assert.match(text, /^# Mode: GATE$/m);
    assert.match(text, /^- \[ \] SPEC: La spec cambió después de aprobarse/m);

    // AC-003: the human resolves the log entry and approves again.
    fs.writeFileSync(file, text.replace('- [ ] SPEC:', '- [x] SPEC:'), 'utf8');
    const reapproved = sdd(root, ['approve', 'FIX-9401', '--yes']);
    assert.strictEqual(reapproved.status, 0, reapproved.stdout);

    // The claim reconciles first: only the edited BR-001 goes back to ❌.
    const claim = sdd(root, ['loop', 'FIX-9401']);
    assert.strictEqual(claim.data && claim.data.item_status, 'IN_PROGRESS', claim.stdout);
    assert.match(row(file, 'BR-001'), /\| ❌$/);
    assert.match(row(file, 'AC-001'), /\| ✅$/);
    assert.match(row(file, 'Main Flow'), /\| ✅$/);
  });

  test('FIX-0004 AC-004 / BR-003: a contract approved by editing the header (no Approved-Hash) runs as before', () => {
    const { root, file } = project(SPEC
      .replace('# Status: DRAFT', '# Status: APPROVED')
      .replace('# Mode: GATE', '# Mode: LOOP'));
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('nunca es negativo', 'cambió a mano'), 'utf8');

    const claim = sdd(root, ['loop', 'FIX-9401']);
    assert.strictEqual(claim.data && claim.data.item_status, 'IN_PROGRESS', claim.stdout);
  });

  test('FIX-0004 BR-003: a contract approved with the previous fingerprint format is not blocked', () => {
    const { root, file } = project(SPEC
      .replace('# Status: DRAFT', '# Status: APPROVED')
      .replace('# Mode: GATE', '# Mode: LOOP\n# Approved-Hash: 0123456789ab'));

    const claim = sdd(root, ['loop', 'FIX-9401']);
    assert.strictEqual(claim.data && claim.data.item_status, 'IN_PROGRESS', claim.stdout);
    assert.match(fs.readFileSync(file, 'utf8'), /^# Status: APPROVED$/m);
  });
});
