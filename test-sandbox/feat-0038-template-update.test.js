/** FEAT-0038 — refresh the templates of an initialised project, never the user's edits. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { REPO, tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

const KNOWN = require('../bin/template-hashes.json')['0.6.5'];
const REGISTRY = '.sdd/scaffold.json';
const sha = text => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

// An untouched 0.6.5 template, kept as a fixture so the test does not need the npm registry.
const OLD_FILE = '.claude/commands/sdd-status.md';
const OLD_TEXT = fs.readFileSync(path.join(__dirname, 'fixtures', 'sdd-status-0.6.5.md'), 'utf8').replace(/\r\n/g, '\n');

function initialised() {
  const project = tempProject();
  assert.strictEqual(project.run('init', '--with-agents').code, 0);
  return project;
}
function legacy(text = OLD_TEXT) {
  const project = initialised();
  fs.rmSync(project.file(REGISTRY));
  project.write(OLD_FILE, text);
  return project;
}
const update = project => {
  const result = project.run('init', '--with-agents', '--update', '--json');
  assert.strictEqual(result.code, 0, result.out);
  return JSON.parse(result.stdout);
};

after(cleanup);

describe('FEAT-0038 — init --with-agents --update', () => {
  test('FEAT-0038 AC-001 / AF-02 / Main Flow: an untouched 0.6.5 template is replaced without a registry', () => {
    assert.strictEqual(sha(OLD_TEXT), KNOWN[OLD_FILE], 'the fixture is the published file');
    const project = legacy();
    fs.rmSync(project.file('protocol/loop.md'));
    const report = update(project);
    assert.deepStrictEqual(report.updated, [OLD_FILE]);
    assert.deepStrictEqual(report.added, ['protocol/loop.md']);
    for (const file of Object.keys(KNOWN)) assert.strictEqual(sha(project.read(file)), sha(readRepo(file)), file);
  });

  test('FEAT-0038 AC-002 / AF-01 / BR-001: an edited template is listed and left identical', () => {
    const project = legacy(`${OLD_TEXT}\nnota mía\n`);
    const report = update(project);
    assert.deepStrictEqual(report.modified, [OLD_FILE]);
    assert.strictEqual(project.read(OLD_FILE), `${OLD_TEXT}\nnota mía\n`);
    assert.match(project.run('init', '--with-agents', '--update').out, /cambios locales[\s\S]*sdd-status\.md/);
  });

  test('FEAT-0038 AC-003 / BR-003: a CRLF copy counts as untouched', () => {
    assert.deepStrictEqual(update(legacy(OLD_TEXT.replace(/\n/g, '\r\n'))).updated, [OLD_FILE]);
  });

  test('FEAT-0038 AC-004 / AF-03: a second run writes nothing', () => {
    const project = legacy();
    update(project);
    const before = [...Object.keys(KNOWN), REGISTRY].map(file => fs.statSync(project.file(file)).mtimeMs);
    const report = update(project);
    assert.strictEqual(report.updated.length + report.added.length, 0);
    assert.deepStrictEqual([...Object.keys(KNOWN), REGISTRY].map(file => fs.statSync(project.file(file)).mtimeMs), before);
  });

  test('FEAT-0038 AC-005 / BR-005: doctor names the outdated template and writes no template', () => {
    const project = legacy();
    const result = project.run('doctor');
    assert.match(result.out, /\[!\] plantillas.*sdd-status\.md.*sdd init --with-agents --update/);
    assert.strictEqual(project.read(OLD_FILE), OLD_TEXT);
    assert.ok(!project.exists(REGISTRY));
  });

  test('FEAT-0038 AC-006 / BR-004: without --update nothing is overwritten', () => {
    const project = legacy();
    project.run('init', '--with-agents');
    assert.strictEqual(project.read(OLD_FILE), OLD_TEXT);
    assert.strictEqual(project.run('init', '--update').code, 2, '--update alone is a usage error');
  });

  test('FEAT-0038 AC-007 / BR-006: contracts, constitution, stack and config stay identical', () => {
    const project = legacy();
    const own = { 'contracts/FEAT-0001.md': '# mío\n', 'CONSTITUTION.md': 'mía\n', 'stack.md': 'mío\n', '.sdd/config.json': '{"layers":["functional"]}\n' };
    for (const [file, text] of Object.entries(own)) project.write(file, text);
    update(project);
    for (const [file, text] of Object.entries(own)) assert.strictEqual(project.read(file), text, file);
  });

  test('FEAT-0038 BR-002: the registry stores version and fingerprint, and identifies later releases', () => {
    const project = initialised();
    const registry = JSON.parse(project.read(REGISTRY));
    assert.deepStrictEqual(registry.files[OLD_FILE], { version: JSON.parse(readRepo('package.json')).version, hash: sha(readRepo(OLD_FILE)) });

    // A template from a release this package does not know, installed by that release.
    project.write(OLD_FILE, 'de otra versión\n');
    registry.files[OLD_FILE] = { version: '9.9.9', hash: sha('de otra versión\n') };
    project.write(REGISTRY, JSON.stringify(registry));
    assert.deepStrictEqual(update(project).updated, [OLD_FILE]);
  });
});
