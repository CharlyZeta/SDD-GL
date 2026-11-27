/**
 * FIX-0006 — `sdd loop --blocked` without `--item` blocks the item in progress.
 *
 * It used to send item_id "auto": no row matched, the claimed item stayed ⏳ and
 * the Ambiguity Log recorded "auto". Runs the real CLI in a throw-away project.
 */

const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CLI = path.join(__dirname, '..', 'bin', 'sdd.js');
const roots = [];

const MAP_HEADER = '# [item-id]|[layer]|[test-id]|[agente]|[status]';

function project(rows) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-fix-0006-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'contracts'), { recursive: true });
  const file = path.join(root, 'contracts', 'FIX-9601.md');
  fs.writeFileSync(file, `# CONTRACT: fixture
# ID: FIX-9601
# Status: APPROVED
# Mode: LOOP
# Gate-Mode: EXPRESS

## Ambiguity Log
- [x] Ninguno

## Completion Map
${MAP_HEADER}
${rows.join('\n')}
`, 'utf8');
  return { root, file };
}

function sdd(root, args) {
  const env = { ...process.env };
  delete env.SDD_PROJECT_ROOT;
  return spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8' });
}

function row(text, name, layer) {
  return text.split('\n').find(line => line.startsWith(`# ${name} | ${layer} |`));
}

after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

describe('FIX-0006 — blocking targets the real item', () => {
  test('FIX-0006 AC-001 / BR-001: without --item the item in progress goes to ❌ and is named in the log', () => {
    const { root, file } = project([
      '# Main Flow | functional | functional-tests:FIX-9601-main | tester | ✅',
      '# BR-001 | functional | unit-test:FIX-9601-br001 | tester | ⏳',
      '# AC-001 | functional | assertion:FIX-9601-ac001 | tester | ❌'
    ]);

    const result = sdd(root, ['loop', 'FIX-9601', '--blocked', 'falta una decisión']);
    assert.strictEqual(result.status, 0, result.stderr);

    const text = fs.readFileSync(file, 'utf8');
    assert.match(row(text, 'BR-001', 'functional'), /\| ❌$/);
    assert.match(text, /^- \[ \] BR-001: falta una decisión$/m);
    assert.doesNotMatch(text, /auto:/);
    assert.match(text, /^# Status: DRAFT$/m);
    assert.match(text, /^# Mode: GATE$/m);
  });

  test('FIX-0006 AC-002: without --item and nothing in progress the CLI exits with a usage error and leaves the file untouched', () => {
    const { root, file } = project([
      '# BR-001 | functional | unit-test:FIX-9601-br001 | tester | ❌'
    ]);
    const before = fs.readFileSync(file);

    const result = sdd(root, ['loop', 'FIX-9601', '--blocked', 'motivo']);

    assert.strictEqual(result.status, 2);
    assert.match(result.stderr, /--item/);
    assert.ok(fs.readFileSync(file).equals(before));
  });

  test('FIX-0006 AC-003 / BR-002: --item "Main Flow" --layer security blocks only that row', () => {
    const { root, file } = project([
      '# Main Flow | functional | functional-tests:FIX-9601-main | tester | ✅',
      '# Main Flow | static | static-analysis:FIX-9601-main | verifier | ✅',
      '# Main Flow | security | security-scan:FIX-9601-main | verifier | ⏳',
      '# Main Flow | arch | arch-guard:FIX-9601-main | verifier | ❌'
    ]);

    const result = sdd(root, ['loop', 'FIX-9601', '--blocked', 'escáner sin reglas', '--item', 'Main Flow', '--layer', 'security']);
    assert.strictEqual(result.status, 0, result.stderr);

    const text = fs.readFileSync(file, 'utf8');
    assert.match(row(text, 'Main Flow', 'functional'), /\| ✅$/);
    assert.match(row(text, 'Main Flow', 'static'), /\| ✅$/);
    assert.match(row(text, 'Main Flow', 'security'), /\| ❌$/);
    assert.match(row(text, 'Main Flow', 'arch'), /\| ❌$/);
  });
});
