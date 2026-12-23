/** FIX-0014 — the dashboard shows project text as text and needs nothing from the network. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup } = require('./fixtures/temp-project');

const ATTACK = '<img src=x onerror=alert(1)>';
const ESCAPED = '&lt;img src=x onerror=alert(1)&gt;';
const contract = text => `# CONTRACT: ${text}\n# ID: FEAT-0001\n# Status: APPROVED\n# Mode: LOOP\n# Gate-Mode: STRICT\n\n## Intent\n${text} "comillas" & más\n\n## Use Case\nx\n\n## Completion Map\n# Main Flow | functional | t | tester | ✅\n# AC-001 | functional | t | tester | ❌\n`;
const usage = tool => JSON.stringify({
  schema_version: 1, totals: { calls: 7, errors: tool }, tools: { [tool]: 5, sdd_get_status: 2 }, clients: { [tool]: 7 },
  sources: { mcp: 7, cli: 1 }, by_type: { feature: 7 }, cli_commands: { [tool]: 1 }, sessions: 1,
  session_log: [{ started_at: new Date().toISOString(), calls: tool }], last_updated: tool
});
const metrics = value => JSON.stringify({
  schema_version: 1, last_updated: '2026-01-01', first_pass_quality_rate: value, average_retries: value,
  ambiguity_escalation_rate: value, layer_success_rates: { functional: value, static: 100, security: 50, arch: 25 }
});

function render(text) {
  const project = tempProject();
  project.write('contracts/FEAT-0001.md', contract(text));
  project.write('.sdd/usage.json', usage(text));
  project.write('.sdd/metrics.json', metrics(text));
  project.write('package.json', JSON.stringify({ name: text, version: text }));
  const result = project.run('dashboard');
  assert.strictEqual(result.code, 0, result.out);
  return project.read('.sdd/dashboard.html');
}

function renderPublic(text) {
  const project = tempProject();
  project.write('examples/contracts/FEAT-0001.md', contract(text));
  const env = { ...process.env, SDD_PROJECT_ROOT: project.root };
  const result = spawnSync(process.execPath, [path.join(REPO, 'mcp', 'dashboard-gen.js'), '--public'], { cwd: project.root, env, encoding: 'utf8' });
  assert.strictEqual(result.status, 0, result.stderr);
  return project.read('docs/index.html');
}

// Tag names in document order: injected markup changes this list.
const tags = html => [...html.matchAll(/<\/?([a-z][\w-]*)/gi)].map(match => match[1].toLowerCase());

function assertNoRemoteResource(html) {
  assert.doesNotMatch(html, /\bsrc\s*=\s*["']?\s*(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /<link[^>]*href\s*=\s*["']?\s*(?:https?:)?\/\//i);
  assert.doesNotMatch(html, /@import|url\(/i);
}

after(cleanup);

describe('FIX-0014 — safe, self-contained dashboard', () => {
  test('FIX-0014 AC-001 / BR-001 / Main Flow: HTML in any project value is shown as text', () => {
    const html = render(ATTACK);
    assert.ok(html.includes(ESCAPED));
    assert.ok(!html.includes(ATTACK));
    assert.deepStrictEqual(tags(html), tags(render('texto normal')));
    assert.ok(html.includes('&quot;comillas&quot; &amp; más'), 'escaped exactly once');
  });

  test('FIX-0014 AC-002 / BR-002: a tool name cannot open or close a script block', () => {
    const count = html => (html.match(/<script/gi) || []).length;
    const html = render('</script><script>alert(1)</script>');
    assert.strictEqual(count(html), count(render('normal')));
    assert.strictEqual(count(html), 0, 'the page carries no script at all');
    assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  });

  test('FIX-0014 AC-003 / BR-003: no resource comes from another server', () => {
    assertNoRemoteResource(render('normal'));
  });

  test('FIX-0014 AC-004: styles, icons and charts are inside the file', () => {
    const html = render('normal');
    const css = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\\/g, '');
    const classes = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap(match => match[1].split(/\s+/)).filter(Boolean));
    const missing = [...classes].filter(name => name !== 'dark' && !css.includes(`.${name}`));
    assert.deepStrictEqual(missing, [], 'every class has a rule');
    assert.doesNotMatch(html, /data-lucide|<canvas/);
    assert.ok((html.match(/<svg/g) || []).length > 15, 'icons are inline');
    assert.match(html, /data-values="0,100,50,25"/);
    assert.match(html, /data-values="5,2"/);
    assert.doesNotMatch(html, /undefined|NaN|\[object/);
  });

  test('FIX-0014 AC-005: the public showcase follows the same rules', () => {
    const html = renderPublic(ATTACK);
    assert.ok(html.includes(ESCAPED) && !html.includes(ATTACK));
    assertNoRemoteResource(html);
    assert.doesNotMatch(html, /<script/i);
  });
});
