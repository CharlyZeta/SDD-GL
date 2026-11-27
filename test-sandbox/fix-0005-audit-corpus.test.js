/**
 * FIX-0005 — sdd_audit_traceability reads the user's project, not this repo.
 *
 * The MCP audit used to scan only `mcp/` and `test-sandbox/`, so in any other
 * project every criterion was orphaned. It now shares the corpus and the
 * coverage rule of `sdd review`. Each test builds a throw-away user project.
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'mcp', 'server.js');
const CLI = path.join(__dirname, '..', 'bin', 'sdd.js');
const roots = [];

const CONTRACT = `# CONTRACT: Fixture de trazabilidad
# ID: FEAT-9501
# Status: APPROVED
# Mode: LOOP

## Business Rules
- BR-001: regla uno
- BR-002: regla dos

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c

## Entities Affected
- Pedido: pedido.js
`;

function project({ testDir = 'tests', config = null, testTitles = ['FEAT-9501 BR-001 covered', 'FEAT-9501 AC-001 covered'], source = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0005-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'contracts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'contracts', 'FEAT-9501.md'), CONTRACT, 'utf8');

  const nested = path.join(root, testDir, 'unit');
  fs.mkdirSync(nested, { recursive: true });
  const body = testTitles.map(title => `test('${title}', () => {});`).join('\n');
  fs.writeFileSync(path.join(nested, 'pedido.test.js'), `// FEAT-9501\n${body}\n`, 'utf8');

  if (config) {
    fs.mkdirSync(path.join(root, '.sdd'), { recursive: true });
    fs.writeFileSync(path.join(root, '.sdd', 'config.json'), JSON.stringify(config), 'utf8');
  }
  if (source) {
    for (const [relative, content] of Object.entries(source)) {
      fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
      fs.writeFileSync(path.join(root, relative), content, 'utf8');
    }
  }
  return root;
}

// Each project needs its own module instance: the server reads its root at load time.
function audit(root) {
  const script = `process.env.SDD_PROJECT_ROOT = ${JSON.stringify(root)};
const { handleToolCall } = require(${JSON.stringify(SERVER)});
process.stdout.write(JSON.stringify(handleToolCall('sdd_audit_traceability', {})));`;
  const result = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function review(root) {
  const env = { ...process.env };
  delete env.SDD_PROJECT_ROOT;
  const result = spawnSync(process.execPath, [CLI, 'review', '--json'], { cwd: root, env, encoding: 'utf8' });
  return JSON.parse(result.stdout);
}

after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe('FIX-0005 — the MCP audit measures the user project', () => {
  test('FIX-0005 AC-001 / BR-001: tests under tests/ that name the contract cover its criteria', () => {
    const root = project({ testTitles: ['FEAT-9501 BR-001 ok', 'FEAT-9501 BR-002 ok', 'FEAT-9501 AC-001 ok'] });

    const result = audit(root);

    assert.strictEqual(result.covered_criteria, 3, JSON.stringify(result));
    assert.deepStrictEqual(result.orphan_specs, []);
    assert.strictEqual(result.status, 'PASSED');
  });

  test('FIX-0005 AC-002 / BR-001: test_dirs ["spec"] restricts the corpus to spec/ and its subfolders', () => {
    const root = project({ testDir: 'spec', config: { test_dirs: ['spec'] } });
    // A decoy under tests/ must be ignored when test_dirs is configured.
    fs.mkdirSync(path.join(root, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(root, 'tests', 'decoy.test.js'), "// FEAT-9501\ntest('FEAT-9501 BR-002 decoy', () => {});\n", 'utf8');

    const result = audit(root);

    assert.deepStrictEqual(result.test_dirs, ['spec']);
    assert.strictEqual(result.corpus_files, 1);
    assert.deepStrictEqual(result.orphan_specs, ['FEAT-9501:BR-002']);
  });

  test('FIX-0005 AC-003 / BR-002: the audit and sdd review agree on totals, covered and orphans', () => {
    const root = project();

    const mcp = audit(root);
    const cli = review(root);

    assert.strictEqual(mcp.total_criteria, cli.summary.criteria);
    assert.strictEqual(mcp.covered_criteria, cli.summary.covered);
    assert.deepStrictEqual(mcp.orphan_specs, cli.orphan_specs);
    assert.deepStrictEqual(mcp.orphan_specs, ['FEAT-9501:BR-002']);
  });

  test('FIX-0005 BR-002: a test that does not name the contract does not cover its criteria', () => {
    const root = project();
    fs.writeFileSync(path.join(root, 'tests', 'unit', 'pedido.test.js'), "test('BR-001 sin contrato', () => {});\n", 'utf8');

    const result = audit(root);

    assert.strictEqual(result.covered_criteria, 0);
  });

  test('FIX-0005 AC-004 / BR-003: without source_dirs untracked_domain_files is empty and flagged', () => {
    const root = project();

    const result = audit(root);

    assert.deepStrictEqual(result.untracked_domain_files, []);
    assert.strictEqual(result.source_dirs_configured, false);
  });

  test('FIX-0005 BR-003: with source_dirs only undeclared source files are reported', () => {
    const root = project({
      config: { source_dirs: ['src'] },
      source: { 'src/pedido.js': 'module.exports = {};\n', 'src/factura.js': 'module.exports = {};\n' }
    });

    const result = audit(root);

    assert.strictEqual(result.source_dirs_configured, true);
    assert.deepStrictEqual(result.untracked_domain_files, [path.join('src', 'factura.js')]);
  });
});
