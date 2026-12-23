/** FIX-0011 — one source of contract templates, and it passes the Gate. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const { tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

const CREATORS = [
  '.claude/commands/sdd-feature.md', '.claude/commands/sdd-fix.md',
  '.agents/skills/sdd-feature/SKILL.md', '.agents/skills/sdd-fix/SKILL.md'
];

function created(type) {
  const project = tempProject();
  const result = project.run('new', 'un bug', '--type', type);
  assert.strictEqual(result.code, 0, result.out);
  return { project, file: `contracts/${type}-0001.md`, id: `${type}-0001` };
}

after(cleanup);

describe('FIX-0011 — templates', () => {
  test('FIX-0011 AC-001 / BR-001: sdd new --type FIX has its own sections and no Use Case', () => {
    const { project, file } = created('FIX');
    const text = project.read(file);
    for (const section of ['User Story', 'Reproduction Steps', 'Current Behavior', 'Expected Behavior', 'Acceptance Criteria']) {
      assert.match(text, new RegExp(`^## ${section}$`, 'm'));
    }
    assert.doesNotMatch(text, /^## Use Case|^### Main Flow/m);
  });

  test('FIX-0011 AC-002 / Main Flow: the completed FIX template is READY_FOR_APPROVAL', () => {
    const { project, file, id } = created('FIX');
    project.write(file, project.read(file).replace(/\[(?!x\])[^\]\n]+\]/g, 'dato concreto'));
    const result = project.run('validate', id);
    assert.strictEqual(result.code, 0, result.out);
    assert.match(result.out, /READY_FOR_APPROVAL/);
  });

  test('FIX-0011 AC-003 / BR-003: an untouched template is never approvable', () => {
    for (const type of ['FIX', 'FEAT']) {
      const { project, id } = created(type);
      const result = project.run('validate', id);
      assert.strictEqual(result.code, 1);
      assert.match(result.out, /INCOMPLETE/);
    }
  });

  test('FIX-0011 AC-004 / BR-002: commands and skills create through the core', () => {
    for (const file of CREATORS) {
      const text = readRepo(file);
      assert.match(text, /sdd new "/, file);
      assert.match(text, /sdd_create_contract/, file);
      assert.doesNotMatch(text, /^# ID:|^# CONTRACT:/m, `${file} must not carry a template`);
      assert.doesNotMatch(text, /contar archivos|Count existing/i, file);
    }
  });

  test('FIX-0011 AC-005 / BR-004: approval texts recommend sdd approve', () => {
    for (const file of [...CREATORS, 'protocol/gate.md', 'README.md', 'README.es.md']) {
      const text = readRepo(file);
      assert.match(text, /sdd approve \S+ --yes/, file);
      assert.doesNotMatch(text, /(?:cambi[aá]|change) Status(?::| to) APPROVED/i, file);
    }
    for (const file of [...CREATORS, 'protocol/gate.md']) {
      assert.match(readRepo(file).replace(/\s+/g, ' '), /sí explícito del humano|explicit yes from the human/, file);
    }
  });

  test('FIX-0011 AC-006 / BR-005: sdd-status relies on the core', () => {
    for (const file of ['.claude/commands/sdd-status.md', '.agents/skills/sdd-status/SKILL.md']) {
      const text = readRepo(file);
      assert.match(text, /sdd status/, file);
      assert.doesNotMatch(text, /Leer todos los archivos|Reads? all `?\.md/, file);
    }
  });

  test('FIX-0011 AC-007: FEAT keeps its sections', () => {
    const { project, file } = created('FEAT');
    const headings = project.read(file).split(/\r?\n/).filter(line => /^##/.test(line));
    assert.deepStrictEqual(headings, [
      '## Intent', '## User Story', '## Use Case', '### Main Flow', '### Alternative Flows', '## Business Rules',
      '## Acceptance Criteria', '## Entities Affected', '## Inferred Assumptions', '## Ambiguity Log', '## Completion Map'
    ]);
  });
});
