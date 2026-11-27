/**
 * FIX-0009 — `sdd new` never reissues an ID that is already in use.
 *
 * IDs used to be read only from file names shaped exactly `FIX-NNNN.md`, so
 * `02-FIX-0002-slug.md` was invisible and FIX-0002 was emitted twice.
 * Each test runs the real CLI inside a throw-away project.
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'bin', 'sdd.js');
const roots = [];

function project(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0009-'));
  roots.push(root);
  for (const [relative, id] of Object.entries(files)) {
    const full = path.join(root, 'contracts', relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, `# CONTRACT: fixture\n# ID: ${id}\n# Status: RESOLVED\n# Mode: LOOP\n`, 'utf8');
  }
  return root;
}

function sddNew(root, type) {
  const env = { ...process.env };
  delete env.SDD_PROJECT_ROOT;
  const result = spawnSync(process.execPath, [CLI, 'new', 'fixture', '--type', type, '--json'], {
    cwd: root,
    env,
    encoding: 'utf8'
  });
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout).contract_id;
}

after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe('FIX-0009 — next contract ID accounts for every ID in use', () => {
  test('FIX-0009 AC-001 / BR-001: a header ID inside a slugged file name is not reissued', () => {
    const root = project({
      'FIX-0001.md': 'FIX-0001',
      '02-FIX-0002-sdd-gl-ci-verde.md': 'FIX-0002'
    });

    assert.strictEqual(sddNew(root, 'FIX'), 'FIX-0003');
  });

  test('FIX-0009 AC-002 / BR-001: IDs in subfolders (discarded contracts) are never reused', () => {
    const root = project({
      'FEAT-0016.md': 'FEAT-0016',
      '_descartados/FEAT-0036.md': 'FEAT-0036'
    });

    assert.strictEqual(sddNew(root, 'FEAT'), 'FEAT-0037');
  });

  test('FIX-0009 AC-003 / BR-002: reserved example IDs (9000+) still do not count', () => {
    const root = project({ 'FEAT-9999.md': 'FEAT-9999' });

    assert.strictEqual(sddNew(root, 'FEAT'), 'FEAT-0001');
  });

  test('FIX-0009 BR-001: a header ID that differs from the file name is counted too', () => {
    const root = project({ 'notas-viejas.md': 'FIX-0041' });

    assert.strictEqual(sddNew(root, 'FIX'), 'FIX-0042');
  });
});
