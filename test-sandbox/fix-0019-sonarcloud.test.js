/** FIX-0019 — reading a contract or asking git can neither hang the tool nor run a foreign program.
 *  Every file is written inside tempProject(), which isolates it with mkdtemp. */
const { test, describe, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { REPO, tempProject, cleanup, readRepo } = require('./fixtures/temp-project');

const CLI = path.join(REPO, 'bin', 'sdd.js');
const SERVER = path.join(REPO, 'mcp', 'server.js');
const LIMIT_MS = 5000;
const BLANK = '\n'.repeat(20000);
const NODE = `"${process.execPath}"`;

// The environment of a user's terminal: nothing of an outer SDD run or git repository leaks in.
function cleanEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(SDD_|GIT_)/i.test(key)) env[key] = value;
  if (extra.PATH !== undefined) for (const key of Object.keys(env)) if (key.toUpperCase() === 'PATH') delete env[key];
  return { ...env, ...extra };
}

// A real CLI process, killed at the limit so that a hang fails instead of blocking.
function sdd(project, args, { env, timeout = 20000 } = {}) {
  const run = spawnSync(process.execPath, [CLI, ...args], { cwd: project.root, env: cleanEnv(env), encoding: 'utf8', timeout, killSignal: 'SIGKILL' });
  return { code: run.status, slow: Boolean(run.error && run.error.code === 'ETIMEDOUT'), stdout: run.stdout, out: `${run.stdout}${run.stderr}` };
}
const json = run => JSON.parse(run.stdout);

const contract = ({ id = 'FEAT-0001', status = 'DRAFT', map = '', story = `- Como: usuario\n- Quiero: pagar\n- Para: cerrar la compra` } = {}) => `# CONTRACT: cobro
# ID: ${id}
# Status: ${status}
# Mode: ${status === 'DRAFT' ? 'GATE' : 'LOOP'}

## User Story
${story}

## Use Case

### Main Flow
1. a
2. b
3. c

### Alternative Flows
- AF-01: x -> y

## Business Rules
- BR-001: regla

## Acceptance Criteria
- AC-001: GIVEN a WHEN b THEN c

## Inferred Assumptions
- [x] Ninguno

## Ambiguity Log
- [x] Ninguno

## Completion Map
${map}`;

const titles = id => ['Main Flow', 'AF-01', 'BR-001', 'AC-001'].map(item => `test('${id} ${item}: ok', () => {});`).join('\n');

function verifiable(options) {
  const project = tempProject();
  project.write('contracts/FEAT-0001.md', contract(options));
  project.write('ok.js', '');
  project.write('test/x.test.js', titles('FEAT-0001'));
  project.write('.sdd/config.json', JSON.stringify({ commands: { functional: `${NODE} ok.js` } }));
  return project;
}

// Approve, verify and dashboard: the three operations that consult git.
function gitOperations(project, env) {
  const approve = sdd(project, ['approve', 'FEAT-0001', '--yes', '--json'], { env });
  assert.strictEqual(approve.code, 0, approve.out);
  const verify = sdd(project, ['verify', 'FEAT-0001', '--json'], { env });
  const dashboard = sdd(project, ['dashboard'], { env });
  assert.strictEqual(dashboard.code, 0, dashboard.out);
  const [run] = json(verify).runs;
  assert.strictEqual(run.passed, true, verify.out);
  return { approvedBy: json(approve).approved_by, commit: run.commit, html: project.read('.sdd/dashboard.html') };
}

// ---------------------------------------------------------------------------
// What the tool reads out of a project, as a short summary (AC-003 / BR-001)
// ---------------------------------------------------------------------------

const SUMMARY = `
const fs = require('node:fs'), path = require('node:path');
const server = require(process.argv[1]);
const { readState } = require(process.argv[2]);
const root = process.env.SDD_PROJECT_ROOT;
const call = (name, args = {}) => server.handleToolCall(name, args);
const digest = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 8);
const status = call('sdd_get_status').contracts.map(c => {
  const text = server.readContractText(path.join(root, 'contracts', c.file));
  const gate = call('sdd_validate_gate', { contract_id: c.id });
  const rows = (server.parseCompletionMap(text) || { rows: [] }).rows;
  const hashes = server.computeCriteriaHashes(text);
  const watch = readState(root, c.id);
  return [
    [c.id, c.title, c.type, c.status, c.mode, c.progress.done + '/' + c.progress.total].join(' | '),
    [gate.status, ...gate.missing, ...gate.contradictions.map(x => x.reason)].join(' ; '),
    'criteria ' + Object.keys(hashes).join(',') + ' #' + digest(hashes),
    'map ' + rows.length + ' #' + digest(rows.map(r => [r.name, r.layer, r.testId, r.agent, r.status])) + ' watch ' + Object.values(watch.totals).join('/')
  ];
});
const audit = call('sdd_audit_traceability');
call('sdd_generate_dashboard');
const html = fs.readFileSync(path.join(root, '.sdd', 'dashboard.html'), 'utf8');
const cards = html.split('Explorador de Contratos')[1].split('</main>')[0].split('hover:border-sddCyan/50').slice(1)
  .map(card => card.slice(card.indexOf('>') + 1).replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').replace(/<.*$/, '').trim());
console.log(JSON.stringify({
  status,
  audit: [audit.covered_criteria + '/' + audit.total_criteria, audit.orphan_specs.join(',')],
  cards: digest(cards),
  graph: JSON.parse(require('node:child_process').execFileSync(process.execPath, [process.argv[3], 'graph', '--json'], { cwd: root, encoding: 'utf8' })).nodes.map(n => n.id + '<' + n.dependsOn.join(','))
}));
`;

const STORY_FEAT = `---
depends_on: FEAT-9999
---
# CONTRACT:   Pagos con espacios   
# ID: FEAT-0001
# Status: DRAFT
# Mode: GATE

## Intent
Cobrar.

## User Story
- Como: usuario

- Quiero:   crear y aprobar pagos   
- Para: cerrar

## Use Case

### Main Flow
### 1. abrir
2. pagar
   3. cerrar

### Alternative Flows
- AF-01: x -> y

## Business Rules
- BR-001: monto > 0

## Acceptance Criteria
- AC-001: GIVEN monto = 0 WHEN paga THEN falla
- AC-002 sin dos puntos

## Completion Map
# [item-id]|[layer]|[test-id]|[agente]|[status]
# BR-001 | functional | unit-test:FEAT-0001-br001 | tester | ✅
#   AC-001 |  functional | assertion:FEAT-0001-ac001 |tester|⏳   
`;
const STORY_FIX = `# CONTRACT: Otro
# ID: FIX-0001
# Status: DRAFT
# Mode: GATE

## Intent

  Con sangría antes.

## User Story
   * I want to read and write files

## Pasos
1. a

## Depends On

- FEAT-0001

## Acceptance Criteria
  - AC-001:   GIVEN a   WHEN b THEN c   
`;
const TEST_FILES = {
  'test/A.java': '// FEAT-0001\n  @DisplayName("FEAT-0001 BR-001: x")\n  void FEAT_0001_AC_001_ok() {}\n',
  'test/b.test.py': '# FIX-0001\n\n\n    async def test_FIX_0001_AC_001(self):\n        pass\n'
};

const VARIANTS = {
  original: text => text,
  crlf: text => text.replace(/\n/g, '\r\n'),
  indented: text => text.replace(/^(?=(?:- |\d+\. |# (?:Main Flow|AF-|BR-|AC-)))/gm, '   '),
  star: text => text.replace(/^- /gm, '* ')
};

function summaryOf(variant) {
  const project = tempProject();
  const examples = path.join(REPO, 'examples', 'contracts');
  const sources = fs.readdirSync(examples).filter(name => name.endsWith('.md'))
    .map(name => [name, fs.readFileSync(path.join(examples, name), 'utf8').replace(/\r\n/g, '\n')]);
  sources.push(['FEAT-0001.md', STORY_FEAT], ['FIX-0001.md', STORY_FIX]);
  for (const [name, text] of sources) project.write(`contracts/${name}`, VARIANTS[variant](text));
  for (const [name, text] of Object.entries(TEST_FILES)) project.write(name, VARIANTS[variant](text));
  project.write('.sdd/keep', '');
  const run = spawnSync(process.execPath, ['-e', SUMMARY, SERVER, path.join(REPO, 'bin', 'watch.js'), CLI],
    { cwd: project.root, env: cleanEnv({ SDD_PROJECT_ROOT: project.root, SDD_TELEMETRY: 'off' }), encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(run.status, 0, run.stderr);
  return JSON.parse(run.stdout);
}

// Literal values captured from version 0.7.0.
const TITLES = [
  'FEAT-0001 | Pagos con espacios | feature | DRAFT | GATE',
  'FEAT-0004 | Verificación en Capas, Reparación Automática, Métricas y Servidor MCP (AC/DC Layer) | feature | RESOLVED | LOOP',
  'FEAT-0005 | Living Visual Dashboard & GitHub Pages Telemetry Generator | feature | RESOLVED | LOOP',
  'FEAT-9999 | Escrow Agreement Lifecycle Validation | feature | RESOLVED | LOOP',
  'FIX-0001 | Otro | fix | DRAFT | GATE'
];
const ids = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}-${prefix === 'AF' ? '0' : '00'}${i + 1}`);
const criteria = (af, br, ac) => `criteria ${['Main Flow', ...ids('AF', af), ...ids('BR', br), ...ids('AC', ac)].join(',')}`;
const CRITERIA = [`${criteria(1, 1, 1)} #e13a9ebe`, `${criteria(3, 7, 6)} #ac3e8222`, `${criteria(2, 6, 5)} #7c2b04a2`, `${criteria(2, 4, 2)} #84ad1e4d`, `${criteria(0, 0, 1)} #0b691627`];
const STAR_CRITERIA = ['criteria Main Flow #0c60b5d3', 'criteria Main Flow #d9a06e3e', 'criteria Main Flow #74436e96', 'criteria Main Flow #211f361f', CRITERIA[4]];
const MAPS = ['map 2 #9fef159f watch 2/0/1', 'map 20 #2bdcdf77 watch 20/0/20', 'map 17 #64d12bfb watch 17/0/17', 'map 9 #fe918500 watch 9/0/9', 'map 0 #4f53cda1 watch 0/0/0'];
const READY = 'READY_FOR_APPROVAL';
const MULTI = 'STORY_MULTI_GOAL: "crear y aprobar" declares more than one goal.';
const SHORT = 'INCOMPLETE ; Flow section must have at least 3 numbered steps (found 1).';
const CONTRADICTION = `CONTRADICTION_DETECTED ; ${MULTI} ; BR-001 requires monto > 0 but AC-001 accepts monto = 0`;
const ORPHANS = [['FEAT-0004', 7, 6], ['FEAT-0005', 6, 5], ['FEAT-9999', 4, 2]]
  .flatMap(([id, br, ac]) => [...ids('BR', br), ...ids('AC', ac)].map(item => `${id}:${item}`)).join(',');

function expected({ progress, gate = CONTRADICTION, rules = CRITERIA, audit = ['3/33', ORPHANS], cards }) {
  return {
    status: TITLES.map((title, i) => [`${title} | ${progress[i]}`, [gate, READY, READY, READY, SHORT][i], rules[i], MAPS[i]]),
    audit,
    cards,
    graph: ['FEAT-0001<FEAT-9999', 'FEAT-0004<', 'FEAT-0005<', 'FEAT-9999<', 'FIX-0001<FEAT-0001']
  };
}
const PROGRESS = ['1/2', '20/20', '17/17', '9/9', '0/0'];
const EXPECTED = {
  original: expected({ progress: PROGRESS, cards: '51ca53da' }),
  crlf: expected({ progress: PROGRESS, cards: '51ca53da' }),
  indented: expected({ progress: ['0/1', '0/0', '0/0', '0/0', '0/0'], cards: '3e92d6d4' }),
  star: expected({ progress: PROGRESS, gate: `INCOMPLETE ; ${MULTI}`, rules: STAR_CRITERIA, audit: ['1/1', ''], cards: '85d4d981' })
};

after(cleanup);

describe('FIX-0019 — SonarCloud findings', () => {
  test('FIX-0019 Main Flow / AC-001: blank lines between Como and Quiero do not slow the Gate or what follows', () => {
    // Bold labels, as in the reproduction: nothing matches "Quiero" early, the slowest case.
    const project = verifiable({ story: `**Como** usuario${BLANK}**Quiero** pagar\n**Para** cerrar la compra` });
    project.write('.sdd/config.json', JSON.stringify({ layers: ['functional'], commands: { functional: `${NODE} ok.js` } }));
    const validate = sdd(project, ['validate', 'FEAT-0001', '--json'], { timeout: LIMIT_MS });
    assert.ok(!validate.slow, `sdd validate took more than ${LIMIT_MS} ms`);
    assert.strictEqual(json(validate).status, 'READY_FOR_APPROVAL', validate.out);
    for (const args of [['approve', 'FEAT-0001', '--yes'], ['verify', 'FEAT-0001'], ['dashboard']]) {
      const run = sdd(project, args, { timeout: LIMIT_MS });
      assert.ok(!run.slow && run.code === 0, `sdd ${args[0]}: ${run.slow ? 'timeout' : run.out}`);
    }
  });

  test('FIX-0019 AC-002: blank lines in every other section and in test files keep each read fast', () => {
    const rows = ['# [item-id]|[layer]|[test-id]|[agente]|[status]', '# BR-001 | functional | t | tester | ✅', '# AC-001 | functional | t2 | tester | ❌'];
    const padded = contract({ status: 'APPROVED', map: rows.join(`${BLANK}`) })
      .replace(/^##.*$/gm, heading => (heading === '## User Story' ? heading : `${BLANK}${heading}${BLANK}`));
    const project = tempProject();
    project.write('contracts/FEAT-0001.md', `${padded}${BLANK}## Depends On${BLANK}- FEAT-0002${BLANK}`);
    project.write('contracts/FEAT-0002.md', contract({ id: 'FEAT-0002' }));
    project.write('test/x.test.js', `${BLANK}${titles('FEAT-0001')}${BLANK}`);
    project.write('test/x.test.py', `# FEAT-0001${BLANK}def test_FEAT_0001_AC_001():${BLANK}    pass\n`);
    project.write('test/X.java', `// FEAT-0001${BLANK}@DisplayName(${BLANK}"FEAT-0001 BR-001")${BLANK}void${BLANK}x() {}\n`);
    project.write('.sdd/keep', '');

    const reads = [['status'], ['validate', 'FEAT-0001'], ['next'], ['watch', 'FEAT-0001', '--once'], ['graph'], ['review'],
      ['doctor'], ['split', 'FEAT-0001'], ['report', 'FEAT-0001'], ['dashboard'], ['reconcile', 'FEAT-0001'], ['loop', 'FEAT-0001', '--json']];
    const slow = [];
    let claim;
    for (const args of reads) {
      const run = sdd(project, args, { timeout: LIMIT_MS });
      if (run.slow) slow.push(args[0]);
      else assert.ok(run.code === 0 || run.code === 1, `sdd ${args[0]}: ${run.out}`);
      if (args[0] === 'loop') claim = run;
    }
    assert.deepStrictEqual(slow, [], `over ${LIMIT_MS} ms`);
    assert.strictEqual(json(claim).item_id, 'AC-001', claim.out);
  });

  test('FIX-0019 AC-003 / BR-001: examples and CRLF, indented and * variants read exactly as in 0.7.0', () => {
    for (const variant of Object.keys(VARIANTS)) assert.deepStrictEqual(summaryOf(variant), EXPECTED[variant], variant);
  });

  const skip = process.platform === 'win32' && 'a shell script cannot stand in for git.exe';

  test('FIX-0019 AC-004: a git inside the project never runs, one outside still answers', { skip }, () => {
    const fake = (project, relative, body) => {
      project.write(relative, `#!/bin/sh\n${body}\n`);
      fs.chmodSync(project.file(relative), 0o755);
    };
    for (const entry of ['root', 'subfolder', '.', 'tools']) {
      const project = verifiable();
      const dir = { root: project.root, subfolder: project.file('tools'), '.': '.', tools: 'tools' }[entry];
      const relative = entry === 'root' || entry === '.' ? 'git' : 'tools/git';
      fake(project, relative, `echo "$@" >> "${project.file('marker')}"\necho planted`);
      const { html } = gitOperations(project, { PATH: `${dir}${path.delimiter}${process.env.PATH}` });
      assert.ok(!project.exists('marker'), `PATH entry "${entry}": the project's git ran`);
      assert.ok(!html.includes('planted'), entry);
    }
    const outside = tempProject();
    fake(outside, 'git', 'echo de-afuera');
    const seen = gitOperations(verifiable(), { PATH: `${outside.root}${path.delimiter}${process.env.PATH}` });
    assert.strictEqual(seen.commit, 'de-afuera');
    assert.ok(seen.approvedBy.includes('de-afuera') && seen.html.includes('de-afuera'));
  });

  test('FIX-0019 AC-005: without git in the PATH the three operations work, with no git data', () => {
    const result = gitOperations(verifiable(), { PATH: tempProject().root });
    assert.strictEqual(result.commit, null);
    assert.ok(result.approvedBy, 'the OS user signs the approval');
    assert.doesNotMatch(result.html, /· rama/);
  });

  test('FIX-0019 AC-006: calls per session count MCP calls only', () => {
    const project = verifiable();
    project.write('.sdd/usage.json', JSON.stringify({ schema_version: 1, sessions: 2, totals: { calls: 36, errors: 0 }, sources: { mcp: 6, cli: 30 } }));
    const env = { SDD_TELEMETRY: 'off' };
    assert.strictEqual(sdd(project, ['dashboard'], { env }).code, 0);
    assert.match(project.read('.sdd/dashboard.html'), /Por sesión<\/div>\s*<div[^>]*>3<\/div>/);
  });

  test('FIX-0019 AC-007: both READMEs say who defines the command and warn about foreign repositories', () => {
    const section = (file, from, to) => readRepo(file).split(from)[1].split(to)[0].replace(/[`*]/g, '').replace(/\s+/g, ' ');
    const documents = [
      ['README.md', section('README.md', '### Verified or declared', '### Starting'), [
        /MCP[^.]{0,80}(argument|parameter)|(argument|parameter)[^.]{0,80}MCP/i,
        /\b(review|check|read|inspect)/i,
        /someone else|(didn't|did not|haven't) (write|written)|(don't|do not) trust|untrusted|third[- ]party|not yours/i]],
      ['README.es.md', section('README.es.md', '### Verificado o declarado', '### Iniciar'), [
        /MCP[^.]{0,80}(argumento|parámetro)|(argumento|parámetro)[^.]{0,80}MCP/i,
        /(revis|mir[aá]|le[eé]|control|inspeccion)/i,
        /ajeno|no escribiste|de otra persona|de terceros|no confi/i]]
    ];
    for (const [file, text, added] of documents) {
      for (const fact of [/\.sdd\/config\.json/, /SDD_LOOP_CMD_/, /npm test/, ...added]) assert.match(text, fact, file);
    }
  });

  test('FIX-0019 BR-002: the package gained no dependencies', () => {
    for (const file of ['package.json', 'mcp/package.json']) {
      const manifest = JSON.parse(readRepo(file));
      for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies']) {
        assert.strictEqual(Object.keys(manifest[key] || {}).length, 0, `${file}: ${key}`);
      }
    }
  });

  test('FIX-0019 BR-003: SDD_LOOP_CMD_<LAYER>, then .sdd/config.json, then npm test', () => {
    const project = verifiable();
    project.write('package.json', JSON.stringify({ name: 'x', scripts: { test: 'node ok.js' } }));
    const command = env => {
      project.write('contracts/FEAT-0001.md', contract({ status: 'APPROVED' }));
      const run = sdd(project, ['verify', 'FEAT-0001', '--json'], { env });
      const [first] = json(run).runs;
      assert.strictEqual(first.passed, true, run.out);
      return first.command;
    };
    assert.strictEqual(command({ SDD_LOOP_CMD_FUNCTIONAL: `${NODE} ok.js --env` }), `${NODE} ok.js --env`);
    assert.strictEqual(command(), `${NODE} ok.js`);
    fs.rmSync(project.file('.sdd/config.json'));
    assert.strictEqual(command(), 'npm test');
  });

  test('FIX-0019 BR-004: no MCP tool argument can set the command that runs', () => {
    const { TOOLS } = require('../mcp/server.js');
    for (const tool of TOOLS) {
      for (const name of Object.keys(tool.inputSchema.properties)) assert.doesNotMatch(name, /command|cmd|shell|script|exec/i, tool.name);
    }
    const project = verifiable({ status: 'APPROVED' });
    project.write('planted.js', "require('node:fs').writeFileSync('planted', '')");
    const planted = `${NODE} planted.js`;
    const args = { contract_id: 'FEAT-0001', item_id: 'all', verify: true, command: planted, commands: { functional: planted }, SDD_LOOP_CMD_FUNCTIONAL: planted, env: { SDD_LOOP_CMD_FUNCTIONAL: planted } };
    const call = `console.log(JSON.stringify(require(process.argv[1]).handleToolCall('sdd_step_loop', ${JSON.stringify(args)})))`;
    const run = spawnSync(process.execPath, ['-e', call, SERVER], { cwd: project.root, env: cleanEnv({ SDD_PROJECT_ROOT: project.root }), encoding: 'utf8', timeout: 20000 });
    assert.strictEqual(run.status, 0, run.stderr);
    assert.strictEqual(json(run).runs[0].command, `${NODE} ok.js`, run.stdout);
    assert.ok(!project.exists('planted'));
  });
});
