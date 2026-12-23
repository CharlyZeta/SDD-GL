/** FIX-0012 — the dashboard works from any project and has one local path. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

function filesUnder(root, relative) {
  const full = path.join(root, relative);
  if (fs.statSync(full).isFile()) return [relative];
  return fs.readdirSync(full).flatMap(entry => filesUnder(root, `${relative}/${entry}`));
}

after(cleanup);

describe('FIX-0012 — sdd dashboard', () => {
  test('FIX-0012 AC-001 / BR-002 / Main Flow: writes .sdd/dashboard.html and never creates docs/', () => {
    const project = tempProject();
    project.run('init', '--with-agents');
    const result = project.run('dashboard');
    assert.strictEqual(result.code, 0, result.out);
    assert.ok(project.exists('.sdd/dashboard.html'));
    assert.ok(!project.exists('docs'));
  });

  test('FIX-0012 AC-002 / BR-001: --json prints only JSON, with the path', () => {
    const project = tempProject();
    const elsewhere = tempProject();
    const payload = JSON.parse(elsewhere.run('dashboard', '--json', '--root', project.root).stdout);
    assert.strictEqual(path.resolve(payload.path), path.resolve(project.file('.sdd/dashboard.html')));
    assert.ok(project.exists('.sdd/dashboard.html'));
  });

  test('FIX-0012 AC-003 / BR-004: scaffolded files cite nothing the project lacks', () => {
    const project = tempProject();
    project.run('init', '--with-agents');
    for (const asset of ['AGENTS.md', 'CLAUDE.md', 'protocol', '.agents', '.claude']) {
      for (const file of filesUnder(project.root, asset)) {
        assert.doesNotMatch(project.read(file), /dashboard-gen|docs\/index\.html|\bmcp\/\w/, file);
      }
    }
  });

  test('FIX-0012 AC-004 / BR-003: every local description names .sdd/dashboard.html', () => {
    const { TOOLS } = require('../mcp/server.js');
    const tool = TOOLS.find(entry => entry.name === 'sdd_generate_dashboard');
    for (const [name, text] of [['tool', tool.description], ['plugin.json', readRepo('plugin.json')]]) {
      assert.match(text, /\.sdd\/dashboard\.html/, name);
      assert.doesNotMatch(text, /docs\/index\.html/, name);
    }
    for (const file of ['mcp/sdd-gl-mcp-spec.md', 'README.md', 'README.es.md']) {
      const text = readRepo(file);
      assert.match(text, /\.sdd\/dashboard\.html/, file);
      for (const paragraph of text.split(/\n\s*\n/).filter(part => part.includes('docs/index.html'))) {
        assert.match(paragraph, /public/i, `${file}: docs/index.html is only the public showcase`);
      }
    }
  });

  test('FIX-0012 AC-005: --public still writes docs/index.html', () => {
    const project = tempProject();
    project.write('contracts/.gitkeep', '');
    const env = { ...process.env, SDD_PROJECT_ROOT: project.root };
    const result = spawnSync(process.execPath, [path.join(REPO, 'mcp', 'dashboard-gen.js'), '--public'], { cwd: project.root, env, encoding: 'utf8' });
    assert.strictEqual(result.status, 0, result.stderr);
    assert.ok(project.exists('docs/index.html'));
    assert.ok(!project.exists('.sdd/dashboard.html'));
  });

  test('FIX-0012 AC-006 / BR-005: the dashboard texts pin no product version', () => {
    for (const file of ['.claude/commands/sdd-dashboard.md', '.agents/skills/sdd-dashboard/SKILL.md']) {
      assert.doesNotMatch(readRepo(file), /v0\.\d/, file);
    }
  });
});
