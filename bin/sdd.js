#!/usr/bin/env node

/**
 * SDD-GL CLI — a thin shell over the same core the MCP server uses.
 *
 * Exit codes (stable contract):
 *   0  everything is fine
 *   1  findings (incomplete contract, pending work, failing validation)
 *   2  usage error
 */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const wantsJson = args.includes('--json');
const wantsHelp = args.includes('--help') || args.includes('-h') || args.length === 0;

function flagValue(name) {
  const index = args.indexOf(name);
  return index !== -1 && args[index + 1] ? args[index + 1] : null;
}

const positional = args.filter((arg, index) => {
  if (arg.startsWith('-')) return false;
  const previous = args[index - 1];
  return previous !== '--root' && previous !== '--out';
});

const rootFlag = flagValue('--root');
const ROOT = rootFlag ? path.resolve(rootFlag) : process.cwd();

process.env.SDD_PROJECT_ROOT = ROOT;

const {
  handleToolCall,
  TOOLS,
  isContractText,
  looksLikeContract,
  readContractText,
  writeContractText,
  computeTraceability,
  findContractIds,
  declaredContractType,
  parseCompletionMap,
  rowOrigins
} = require('../mcp/server.js');

// CLI usage is real usage of the methodology: it is counted and attributed to the
// contract type it serves (feature/fix) when a contract is involved.
function inferContractType(contractId) {
  if (!contractId) return null;
  const source = readContract(contractId);
  if (!source) return /FIX/i.test(contractId) ? 'fix' : null;

  return declaredContractType(contractId, source.text, source.file);
}

function callTool(name, args, command, contractId) {
  return handleToolCall(name, args, {
    source: 'cli',
    command,
    type: inferContractType(contractId)
  });
}

const USAGE = `SDD-GL CLI

  sdd <comando> [opciones]

Comandos:
  init                   Prepara el proyecto (--with-agents: orquestadores y adaptadores; --update: actualizarlos)
  status                 Estado de todos los contratos y progreso del mapa
  new "<título>"         Crea un contrato nuevo (--type FEAT|FIX, --area UI, --gate EXPRESS|STRICT)
                         (--mini: solo intención y de 1 a 4 criterios, para cambios chicos)
  validate <ID>          Validación de Gate (checklist + contradicciones)
  next                   Qué hacer ahora (respeta dependencias)
  report <ID>            Informe de ejecución del contrato
  approve <ID>           Ficha para decidir en una pantalla; --yes aprueba y guarda la huella del spec
                         (--confirm-assumptions: confirma además los supuestos abiertos)
  loop <ID>              Reclama el próximo ítem (--item/--layer; --pass/--fail/--blocked para reportar)
  verify <ID>            Corre los comandos del proyecto y cierra los ítems que prueban
  watch [ID]             Panel de avance en la terminal (--once: lo imprime una vez)
  graph                  Orden de ejecución según depends_on
  split <ID>             Propone el corte de un contrato sobredimensionado (--write crea borradores)
  reconcile <ID>         Reinicia solo los ítems cuyo criterio cambió en el spec
  review                 Cobertura BR/AC por contrato (heatmap sobre el corpus de tests)
  dashboard              Genera el dashboard local (.sdd/dashboard.html)
  sync                   Verifica que cada agente exista en todas las plataformas
  doctor                 Diagnóstico de la instalación

Opciones:
  --json                 Salida JSON (para CI y scripts)
  --root <dir>           Proyecto a inspeccionar (por defecto: cwd)
  --out <archivo>        (report) escribe el informe en un archivo
  --help                 Esta ayuda

Códigos de salida: 0 sin hallazgos · 1 con hallazgos · 2 error de uso
`;

function fail(message) {
  if (wantsJson) {
    console.log(JSON.stringify({ error: message }, null, 2));
  } else {
    console.error(`sdd: ${message}`);
  }
  process.exit(2);
}

function readContract(contractId) {
  const contractsDir = path.join(ROOT, 'contracts');
  if (!fs.existsSync(contractsDir)) return null;

  const files = fs.readdirSync(contractsDir).filter(name => name.toLowerCase().endsWith('.md'));
  const exact = `${contractId}.md`;
  const candidate = files.includes(exact)
    ? exact
    : files.find(name => name.endsWith(`-${contractId}.md`) || name.startsWith(`${contractId}-`))
      || files.find(name => new RegExp(`^#\\s*ID:\\s*${contractId}\\s*$`, 'm').test(
        fs.readFileSync(path.join(contractsDir, name), 'utf8').slice(0, 600)
      ));

  if (!candidate) return null;
  const fullPath = path.join(contractsDir, candidate);
  return { file: candidate, path: fullPath, text: readContractText(fullPath) };
}

function parseMap(text) {
  const match = text.match(/##\s+Completion Map\n([\s\S]*?)(?=\n##\s|$)/);
  if (!match) return [];

  return match[1]
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('# ') && line.includes('|'))
    .slice(1)
    .map(line => {
      const parts = line.replace(/^#\s*/, '').split('|').map(part => part.trim());
      const status = parts[parts.length - 1];
      const hasLayer = parts.length >= 5;
      return {
        item: parts[0],
        layer: hasLayer ? parts[1] : 'functional',
        testId: hasLayer ? parts[2] : parts[1],
        agent: hasLayer ? parts[3] : parts[2],
        status
      };
    });
}

function readRunLogs(contractId) {
  const runsDir = path.join(ROOT, '.sdd', 'runs');
  if (!fs.existsSync(runsDir)) return { files: [], entries: [], audits: [] };

  const dir = path.join(runsDir, contractId);
  const files = [];

  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (fs.statSync(path.join(dir, name)).isFile()) files.push(name);
    }
  }

  // Structured ledger first (append-only NDJSON); markdown logs are the fallback.
  const eventsFile = path.join(dir, 'events.ndjson');
  let entries = [];

  if (fs.existsSync(eventsFile)) {
    entries = fs.readFileSync(eventsFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => {
        try {
          return JSON.parse(line);
        } catch (error) {
          return null;
        }
      })
      .filter(Boolean)
      .map(event => ({
        file: 'events.ndjson',
        event: event.event || 'RESULT',
        item: event.item || null,
        layer: event.layer || null,
        result: event.result || null,
        timestamp: event.ts || null
      }));
  } else if (files.length > 0) {
    for (const name of files) {
      if (name === 'events.ndjson') continue;
      const content = fs.readFileSync(path.join(dir, name), 'utf8');
      const pick = key => {
        const match = content.match(new RegExp(`^#\\s*${key}:\\s*(.*)$`, 'm'));
        return match ? match[1].trim() : null;
      };
      entries.push({
        file: name,
        event: pick('Event') || 'RESULT',
        item: pick('Item'),
        layer: pick('Layer'),
        result: pick('Result'),
        timestamp: pick('Timestamp')
      });
    }
  }

  const audits = fs.existsSync(runsDir)
    ? fs.readdirSync(runsDir).filter(name => name.startsWith(`${contractId}-`) && name.endsWith('.md'))
    : [];

  return { files, entries, audits };
}

function formatTable(rows, headers) {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map(row => String(row[index]).length))
  );
  const line = cells => cells.map((cell, index) => String(cell).padEnd(widths[index])).join('  ');
  return [line(headers), line(widths.map(width => '-'.repeat(width))), ...rows.map(line)].join('\n');
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

function commandStatus() {
  const status = callTool('sdd_get_status', {}, 'status', null);
  const contracts = status.contracts || [];

  if (wantsJson) {
    console.log(JSON.stringify(status, null, 2));
    return 0;
  }

  if (contracts.length === 0) {
    console.log('No hay contratos. Creá el primero con sdd new (o con el cliente MCP).');
    return 0;
  }

  const rows = contracts.map(contract => {
    const progress = contract.progress.total > 0
      ? `${contract.progress.done}/${contract.progress.total}`
      : '—';
    const title = contract.title.length > 52 ? `${contract.title.slice(0, 51)}…` : contract.title;
    const verified = contract.progress.done > 0 ? `${contract.progress.verified}/${contract.progress.done}` : '—';
    return [contract.id, contract.type, contract.status, contract.mode, progress, verified, title];
  });

  console.log(formatTable(rows, ['ID', 'Tipo', 'Estado', 'Modo', 'Mapa', 'Verif.', 'Título']));
  console.log('\nVerif.: ítems cerrados que comprobó sdd verify; el resto los declaró quien los reportó.');
  console.log(`\n${contracts.length} contrato(s). Proyecto: ${ROOT}`);
  return 0;
}

// FEAT-0039 AF-03: an option `sdd new` does not know is an error, never ignored.
const NEW_VALUE_OPTIONS = ['--type', '--area', '--gate', '--intent', '--root'];
const NEW_FLAGS = ['--mini', '--json'];

function parseNewTitle() {
  const words = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (NEW_VALUE_OPTIONS.includes(arg)) {
      index += 1;
      if (args[index] === undefined || args[index].startsWith('--')) fail(`falta el valor de ${arg}`);
    } else if (arg.startsWith('-') && !NEW_FLAGS.includes(arg)) {
      fail(`opción desconocida para sdd new: ${arg} (opciones: ${[...NEW_VALUE_OPTIONS, ...NEW_FLAGS].join(', ')})`);
    } else if (!NEW_FLAGS.includes(arg)) {
      words.push(arg);
    }
  }
  return words[1]; // words[0] is the command itself
}

function commandNew() {
  const title = parseNewTitle();
  if (!title) fail('falta el título (sdd new "historia en una frase")');

  const type = (flagValue('--type') || 'FEAT').toUpperCase();
  const mini = args.includes('--mini');
  if (mini && args.includes('--gate')) fail('--mini ya define el Gate: usalo sin --gate');
  const gateMode = mini ? 'MINI' : flagValue('--gate') || (type === 'FIX' ? 'EXPRESS' : 'STRICT');

  const result = handleToolCall('sdd_create_contract', {
    title,
    type,
    area: flagValue('--area') || undefined,
    gate_mode: gateMode,
    intent: flagValue('--intent') || title
  }, {
    source: 'cli',
    command: 'new',
    type: type === 'FIX' ? 'fix' : 'feature'
  });

  if (result.error) fail(result.error);

  if (wantsJson) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  console.log(`✅ ${result.contract_id} creado en ${result.path}`);
  console.log(`   Gate: ${result.gate_mode} · siguiente paso: completar la spec y correr sdd validate ${result.contract_id}`);
  return 0;
}

function commandValidate() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd validate <ID>)');

  const result = callTool('sdd_validate_gate', { contract_id: contractId }, 'validate', contractId);
  if (result.error) fail(result.error);

  if (wantsJson) {
    console.log(JSON.stringify(result, null, 2));
    return result.status === 'READY_FOR_APPROVAL' ? 0 : 1;
  }

  const icon = result.status === 'READY_FOR_APPROVAL' ? '✅' : '⛔';
  console.log(`${icon} ${contractId} — ${result.status} (${result.type})`);

  if (result.missing && result.missing.length > 0) {
    console.log('\nFaltantes:');
    for (const issue of result.missing) console.log(`  - ${issue}`);
  }
  if (result.contradictions && result.contradictions.length > 0) {
    console.log('\nContradicciones:');
    for (const contradiction of result.contradictions) console.log(`  - ${contradiction.reason}`);
  }
  if (result.status === 'READY_FOR_APPROVAL') {
    console.log(`\nSiguiente paso: sdd approve ${contractId} muestra la ficha; con --yes se aprueba`);
  }

  return result.status === 'READY_FOR_APPROVAL' ? 0 : 1;
}

function commandNext() {
  const status = callTool('sdd_get_status', {}, 'next', null);
  const contracts = status.contracts || [];

  // Dependencies gate the suggestions: a contract is actionable only when every
  // dependency is RESOLVED (or the dependency does not exist, which is reported).
  const dependencyMap = new Map(contracts.map(contract => [contract.id, readDependencies(contract.id)]));
  const blockingDependencies = contract => (dependencyMap.get(contract.id) || []).filter(dependency => {
    const target = contracts.find(item => item.id === dependency);
    return !target || target.status !== 'RESOLVED';
  });

  const stalled = [];
  for (const contract of contracts) {
    const source = readContract(contract.id);
    if (!source) continue;
    const inProgress = parseMap(source.text).filter(item => item.status === '⏳');
    if (inProgress.length > 0) stalled.push({ contract, items: inProgress.map(item => item.item) });
  }

  const drafts = contracts.filter(contract => contract.status === 'DRAFT');
  const loops = contracts.filter(contract => contract.status === 'APPROVED');
  const resolved = contracts.filter(contract => contract.status === 'RESOLVED');

  const actionable = contract => blockingDependencies(contract).length === 0;
  const blocked = [...drafts, ...loops].filter(contract => !actionable(contract));

  const steps = [];

  if (stalled.length > 0) {
    for (const entry of stalled) {
      steps.push({
        action: `Reanudar ${entry.contract.id}`,
        command: `sdd loop ${entry.contract.id}`,
        why: `el ítem ${entry.items[0]} quedó en curso (⏳)`
      });
    }
  }

  for (const contract of drafts.filter(actionable)) {
    steps.push({
      action: `Validar y aprobar ${contract.id}`,
      command: `sdd validate ${contract.id}`,
      why: 'está en DRAFT/GATE'
    });
  }

  const stalledIds = new Set(stalled.map(entry => entry.contract.id));
  for (const contract of loops.filter(actionable).filter(item => !stalledIds.has(item.id))) {
    steps.push({
      action: `Ejecutar el Loop de ${contract.id}`,
      command: `sdd loop ${contract.id}`,
      why: `${contract.progress.done}/${contract.progress.total} ítems del mapa`
    });
  }

  for (const contract of blocked) {
    steps.push({
      action: `Esperar ${contract.id}`,
      command: `sdd graph`,
      why: `depende de ${blockingDependencies(contract).join(', ')}`
    });
  }

  if (steps.length === 0) {
    steps.push({
      action: 'Crear el próximo contrato',
      command: 'sdd new',
      why: resolved.length > 0 ? `${resolved.length} contrato(s) resueltos, nada pendiente` : 'no hay contratos'
    });
  }

  if (wantsJson) {
    console.log(JSON.stringify({ next: steps, summary: { drafts: drafts.length, loops: loops.length, resolved: resolved.length, blocked: blocked.length } }, null, 2));
    return 0;
  }

  console.log('Qué hacer ahora:\n');
  steps.forEach((step, index) => {
    console.log(`${index + 1}. ${step.action}`);
    console.log(`   por qué: ${step.why}`);
    console.log(`   comando: ${step.command}\n`);
  });
  return 0;
}

function commandReport() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd report <ID>)');

  const source = readContract(contractId);
  if (!source) fail(`contrato ${contractId} no encontrado en ${path.join(ROOT, 'contracts')}`);

  const text = source.text;
  const header = key => {
    const match = text.match(new RegExp(`^#\\s*${key}:\\s*(.+)$`, 'm'));
    return match ? match[1].trim() : '—';
  };

  const items = parseMap(text);
  const done = items.filter(item => item.status === '✅').length;
  const map = parseCompletionMap(text);
  const origins = map ? rowOrigins(contractId, map.rows) : [];
  const verified = origins.filter(origin => origin === 'verified').length;
  const originLabel = { verified: 'verificado', declared: 'declarado' };
  const runs = readRunLogs(contractId);
  const metrics = callTool('sdd_get_metrics', {}, 'report', contractId);

  const claims = runs.entries.filter(entry => entry.event === 'CLAIM').length;
  const passes = runs.entries.filter(entry => entry.result === 'PASS').length;
  const fails = runs.entries.filter(entry => entry.result === 'FAIL').length;

  const lines = [];
  lines.push(`# Informe de ejecución — ${contractId}`);
  lines.push('');
  lines.push(`- **Título:** ${header('CONTRACT')}`);
  lines.push(`- **Estado:** ${header('Status')} · ${header('Mode')}`);
  lines.push(`- **Tipo:** ${header('Gate-Mode')} · archivo \`${source.file}\``);
  lines.push(`- **Progreso:** ${done}/${items.length} ítems del Completion Map`);
  lines.push(`- **Origen:** ${verified} verificados · ${done - verified} declarados`);
  lines.push(`- **Generado:** ${new Date().toISOString()}`);
  lines.push('');

  lines.push('## Criterios');
  lines.push('');
  lines.push(formatTable(
    items.map((item, index) => [item.item, item.layer, item.agent, item.status, originLabel[origins[index]] || '—']),
    ['Ítem', 'Capa', 'Agente', 'Estado', 'Origen']
  ));
  lines.push('');

  lines.push('## Ejecuciones registradas');
  lines.push('');
  if (runs.entries.length === 0) {
    lines.push('_Sin logs por ítem en `.sdd/runs/`._');
  } else {
    lines.push(formatTable(
      runs.entries
        .slice(-20)
        .map(entry => [entry.item || '—', entry.event, entry.result || '—', entry.timestamp || '—']),
      ['Ítem', 'Evento', 'Resultado', 'Timestamp']
    ));
    lines.push('');
    lines.push(`Resumen: ${claims} claims · ${passes} pass · ${fails} fail · ${runs.files.length} archivo(s) de log.`);
  }
  lines.push('');

  if (runs.audits.length > 0) {
    lines.push('## Auditorías del contrato');
    lines.push('');
    for (const audit of runs.audits) lines.push(`- \`.sdd/runs/${audit}\``);
    lines.push('');
  }

  lines.push('## Métricas del proyecto');
  lines.push('');
  const rate = metrics.first_pass_quality_rate;
  lines.push(`- FPQR: ${rate === null ? 'sin datos (ningún ítem reclamado y después verificado)' : `${rate}%`} · pasos: ${metrics.by_origin.verified.steps} verificados, ${metrics.by_origin.declared.steps} declarados`);
  lines.push(`- Reintentos promedio por contrato: ${metrics.average_retries}`);
  lines.push('');

  const verdict = done === items.length && items.length > 0
    ? 'COMPLETO: todos los ítems del mapa están ✅.'
    : `PENDIENTE: faltan ${items.length - done} ítem(s).`;
  lines.push('## Veredicto');
  lines.push('');
  lines.push(verdict);

  const markdown = lines.join('\n');
  const outFile = flagValue('--out');

  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, `${markdown}\n`, 'utf8');
    if (wantsJson) {
      console.log(JSON.stringify({ contract_id: contractId, out: path.resolve(outFile), done, total: items.length }, null, 2));
    } else {
      console.log(`Informe escrito en ${path.resolve(outFile)} (${done}/${items.length} ítems).`);
    }
  } else {
    console.log(markdown);
  }

  return done === items.length && items.length > 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Init and doctor
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
  schema_version: 1,
  layers: ['functional', 'static', 'security', 'arch'],
  suite: null,
  suite_policy: 'on_resolve',
  timeout_seconds: 300,
  commands: {}
};

const CONSTITUTION_TEMPLATE = `# Constitución del proyecto

## Principios Arquitectónicos
- [Reglas no negociables: capas, dependencias permitidas, límites.]

## Estándares de Seguridad
- [Manejo de secretos, datos personales y dependencias.]
`;

function commandInit() {
  const withAgents = args.includes('--with-agents') || args.includes('--with-orchestrators');

  // Updating touches the templates and their registry, nothing else in the project.
  if (args.includes('--update')) {
    if (!withAgents) fail('--update actualiza las plantillas: usá sdd init --with-agents --update');
    fs.mkdirSync(path.join(ROOT, '.sdd'), { recursive: true });
    printUpdate(updateTemplates());
    return 0;
  }

  const created = [];
  const skipped = [];

  const contractsDir = path.join(ROOT, 'contracts');
  if (!fs.existsSync(contractsDir)) {
    fs.mkdirSync(contractsDir, { recursive: true });
    created.push('contracts/');
  } else {
    skipped.push('contracts/');
  }

  const sddDir = path.join(ROOT, '.sdd');
  fs.mkdirSync(sddDir, { recursive: true });

  const configPath = path.join(sddDir, 'config.json');
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, 'utf8');
    created.push('.sdd/config.json');
  } else {
    skipped.push('.sdd/config.json');
  }

  const constitutionPath = path.join(ROOT, 'CONSTITUTION.md');
  if (!fs.existsSync(constitutionPath)) {
    fs.writeFileSync(constitutionPath, CONSTITUTION_TEMPLATE, 'utf8');
    created.push('CONSTITUTION.md');
  } else {
    skipped.push('CONSTITUTION.md');
  }

  if (args.includes('--private')) {
    const gitignorePath = path.join(ROOT, '.gitignore');
    const current = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, 'utf8') : '';
    const wanted = ['contracts/*', '!contracts/.gitkeep', '.sdd/'];
    const missing = wanted.filter(line => !current.split(/\r?\n/).map(l => l.trim()).includes(line));

    if (missing.length > 0) {
      const prefix = current === '' || current.endsWith('\n') ? '' : '\n';
      fs.writeFileSync(gitignorePath, `${current}${prefix}\n# Trabajo SDD-GL privado\n${missing.join('\n')}\n`, 'utf8');
      created.push(`.gitignore (+${missing.length})`);
    } else {
      skipped.push('.gitignore');
    }
  }

  if (withAgents) {
    scaffoldAgentAssets(created, skipped);
    writeRegistry();
  }

  if (wantsJson) {
    console.log(JSON.stringify({ root: ROOT, created, skipped }, null, 2));
    return 0;
  }

  console.log(`Proyecto inicializado en ${ROOT}`);
  if (created.length > 0) created.forEach(item => console.log(`  + ${item}`));
  if (skipped.length > 0) skipped.forEach(item => console.log(`  = ${item} (sin cambios)`));
  console.log('\nSiguiente paso: sdd new "tu primera historia"');
  return 0;
}

// Copies the orchestrators, the protocol and the platform adapters shipped with the
// package. Existing files are never overwritten: the project owns them.
const SCAFFOLD_ASSETS = [
  { path: 'AGENTS.md', kind: 'file' },
  { path: 'CLAUDE.md', kind: 'file' },
  { path: 'protocol', kind: 'dir' },
  { path: '.agents/skills', kind: 'dir' },
  { path: '.claude/agents', kind: 'dir' },
  { path: '.claude/commands', kind: 'dir' }
];

// Templates of published releases, so a project scaffolded before the registry
// existed can still tell an untouched file from a customised one (FEAT-0038).
const KNOWN_TEMPLATES = require('./template-hashes.json');
const PACKAGE_ROOT = path.resolve(__dirname, '..');

function templateHash(text) {
  return require('node:crypto').createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
}

function listTemplates() {
  const templates = [];
  const walk = relative => {
    const full = path.join(PACKAGE_ROOT, relative);
    if (!fs.existsSync(full)) return;
    if (fs.statSync(full).isDirectory()) {
      for (const entry of fs.readdirSync(full).sort()) walk(`${relative}/${entry}`);
    } else {
      templates.push(relative);
    }
  };
  for (const asset of SCAFFOLD_ASSETS) walk(asset.path);
  return templates;
}

function registryPath() {
  return path.join(ROOT, '.sdd', 'scaffold.json');
}

function readRegistry() {
  try {
    const registry = JSON.parse(fs.readFileSync(registryPath(), 'utf8'));
    return registry && registry.files ? registry : { files: {} };
  } catch (error) {
    // Missing or unreadable: unknown files count as customised, never as ours.
    return { files: {} };
  }
}

// current: same as the package · outdated: an untouched older template ·
// modified: matches no known release, so it belongs to the user · missing
function compareTemplates() {
  const registry = readRegistry();
  return listTemplates().map(relative => {
    const target = path.join(ROOT, relative);
    const source = fs.readFileSync(path.join(PACKAGE_ROOT, relative), 'utf8');
    const hash = templateHash(source);
    if (!fs.existsSync(target)) return { path: relative, status: 'missing', source, hash };

    const local = templateHash(fs.readFileSync(target, 'utf8'));
    if (local === hash) return { path: relative, status: 'current', source, hash };

    const recorded = registry.files[relative];
    const known = (recorded && recorded.hash === local) ||
      Object.values(KNOWN_TEMPLATES).some(files => files[relative] === local);
    return { path: relative, status: known ? 'outdated' : 'modified', source, hash };
  });
}

// Records the version and fingerprint of every template that matches the package.
function writeRegistry() {
  const version = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
  const registry = readRegistry();
  const files = { ...registry.files };
  for (const template of compareTemplates()) {
    const recorded = files[template.path];
    if (template.status !== 'current' || (recorded && recorded.hash === template.hash)) continue;
    files[template.path] = { version, hash: template.hash };
  }
  const next = `${JSON.stringify({ files }, null, 2)}\n`;
  if (!fs.existsSync(registryPath()) || fs.readFileSync(registryPath(), 'utf8') !== next) {
    fs.writeFileSync(registryPath(), next, 'utf8');
  }
}

function updateTemplates() {
  const report = { updated: [], added: [], modified: [], current: 0 };
  for (const template of compareTemplates()) {
    if (template.status === 'current') {
      report.current += 1;
      continue;
    }
    if (template.status === 'modified') {
      report.modified.push(template.path);
      continue;
    }
    const target = path.join(ROOT, template.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, template.source, 'utf8');
    report[template.status === 'missing' ? 'added' : 'updated'].push(template.path);
  }
  writeRegistry();
  return report;
}

function printUpdate(report) {
  if (wantsJson) {
    console.log(JSON.stringify({ root: ROOT, ...report }, null, 2));
    return;
  }
  report.updated.forEach(item => console.log(`  ↑ ${item}`));
  report.added.forEach(item => console.log(`  + ${item}`));
  if (report.updated.length + report.added.length === 0) console.log('Sin plantillas para actualizar.');
  else console.log(`\n${report.updated.length} actualizada(s) · ${report.added.length} agregada(s) · ${report.current} al día`);
  if (report.modified.length > 0) {
    console.log('\nCon cambios locales, sin tocar (revisar a mano):');
    report.modified.forEach(item => console.log(`  ! ${item}`));
  }
}

// Project-relative path with forward slashes, so the output reads the same on every OS.
function displayPath(target) {
  return path.relative(ROOT, target).split(path.sep).join('/');
}

function copyMissing(source, target, created, skipped) {
  const stats = fs.statSync(source);

  if (stats.isDirectory()) {
    if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });
    for (const entry of fs.readdirSync(source)) {
      copyMissing(path.join(source, entry), path.join(target, entry), created, skipped);
    }
    return;
  }

  if (fs.existsSync(target)) {
    skipped.push(displayPath(target));
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
  created.push(displayPath(target));
}

function scaffoldAgentAssets(created, skipped) {
  const packageRoot = path.resolve(__dirname, '..');

  for (const asset of SCAFFOLD_ASSETS) {
    const source = path.join(packageRoot, asset.path);
    if (!fs.existsSync(source)) {
      skipped.push(`${asset.path} (no viene con el paquete)`);
      continue;
    }
    copyMissing(source, path.join(ROOT, asset.path), created, skipped);
  }
}

function commandDoctor() {
  const checks = [];
  const add = (name, status, detail) => checks.push({ name, status, detail });

  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 18) add('node', 'OK', `v${process.versions.node}`);
  else add('node', 'FAIL', `se requiere Node >= 18 (actual v${process.versions.node})`);

  const contractsDir = path.join(ROOT, 'contracts');
  if (fs.existsSync(contractsDir)) add('contracts', 'OK', contractsDir);
  else add('contracts', 'WARN', 'no existe contracts/ — creá el primero con sdd new');

  const configPath = path.join(ROOT, '.sdd', 'config.json');
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const layers = Array.isArray(config.layers) ? config.layers.join(', ') : 'default';
      add('config', 'OK', `capas: ${layers}`);
    } catch (error) {
      add('config', 'FAIL', `.sdd/config.json inválido: ${error.message}`);
    }
  } else {
    add('config', 'WARN', 'sin .sdd/config.json — se usan los valores por defecto (sdd init)');
  }

  const unreadable = [];
  const stalled = [];
  const ignored = [];
  let contracts = 0;

  if (fs.existsSync(contractsDir)) {
    for (const name of fs.readdirSync(contractsDir).filter(entry => entry.toLowerCase().endsWith('.md'))) {
      const text = readContractText(path.join(contractsDir, name));

      // `contracts/` may also hold a README or notes: only files with a contract
      // header are counted, and only a broken contract header is a failure.
      if (!isContractText(text)) {
        if (looksLikeContract(text)) unreadable.push(name);
        else ignored.push(name);
        continue;
      }

      contracts += 1;
      const claimed = line => line.startsWith('#') && /\|\s*⏳$/.test(line);
      if (text.split('\n').some(line => claimed(line.trim()))) stalled.push(name);
    }
  }

  if (unreadable.length > 0) add('contratos', 'FAIL', `encabezado ilegible: ${unreadable.join(', ')}`);
  else add('contratos', 'OK', `${contracts} contrato(s) legibles${ignored.length ? ` · ignorados: ${ignored.join(', ')}` : ''}`);

  if (stalled.length > 0) add('en curso', 'WARN', `ítems en ⏳ (reanudar): ${stalled.join(', ')}`);
  else add('en curso', 'OK', 'sin ítems interrumpidos');

  add('mcp', 'OK', `${TOOLS.length} herramientas disponibles`);

  // A stale orchestrator makes the next agent start with the wrong cycle.
  const packageVersion = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8')).version;
  const protocolPattern = /\*\*(?:Protocol version|Versión del protocolo): (\d+\.\d+\.\d+)\*\*/;
  const orchestrators = ['AGENTS.md', 'CLAUDE.md'].filter(name => fs.existsSync(path.join(ROOT, name)));

  if (orchestrators.length === 0) {
    add('orquestadores', 'WARN', 'sin AGENTS.md ni CLAUDE.md — sdd init --with-agents');
  } else {
    const outdated = orchestrators.filter(name => {
      const match = fs.readFileSync(path.join(ROOT, name), 'utf8').match(protocolPattern);
      return !match || match[1] !== packageVersion;
    });

    if (outdated.length > 0) {
      add('orquestadores', 'WARN', `${outdated.join(', ')} no declara ${packageVersion} — sdd init --with-agents --update`);
    } else {
      add('orquestadores', 'OK', `al día con el paquete (${packageVersion})`);
    }
  }

  const templates = compareTemplates();
  if (templates.some(template => template.status !== 'missing')) {
    const outdated = templates.filter(template => template.status === 'outdated').map(template => template.path);
    const modified = templates.filter(template => template.status === 'modified').map(template => template.path);
    const local = modified.length > 0 ? ` · con cambios locales: ${modified.join(', ')}` : '';
    if (outdated.length > 0) {
      add('plantillas', 'WARN', `desactualizadas: ${outdated.join(', ')} — sdd init --with-agents --update${local}`);
    } else {
      add('plantillas', 'OK', `sin plantillas desactualizadas${local}`);
    }
  }

  const agentsDir = path.join(ROOT, '.claude', 'agents');
  if (fs.existsSync(agentsDir)) {
    const withoutFrontMatter = fs.readdirSync(agentsDir)
      .filter(name => name.endsWith('.md'))
      .filter(name => !fs.readFileSync(path.join(agentsDir, name), 'utf8').startsWith('---'));

    if (withoutFrontMatter.length > 0) {
      add('agentes', 'WARN', `sin frontmatter: ${withoutFrontMatter.join(', ')}`);
    } else {
      add('agentes', 'OK', 'frontmatter completo');
    }
  }

  const hasFailure = checks.some(check => check.status === 'FAIL');

  if (wantsJson) {
    console.log(JSON.stringify({ root: ROOT, checks, ok: !hasFailure }, null, 2));
    return hasFailure ? 1 : 0;
  }

  for (const check of checks) {
    const icon = check.status === 'OK' ? '✓' : check.status === 'WARN' ? '!' : '✗';
    console.log(`[${icon}] ${check.name.padEnd(10)} ${check.detail}`);
  }
  console.log(hasFailure ? '\nHay fallas que impiden el flujo normal.' : '\nDiagnóstico sin fallas.');
  return hasFailure ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Approve (HO-Gate from the terminal)
// ---------------------------------------------------------------------------

// FEAT-0044: the approval sheet. Criteria are shortened only as much as one screen needs;
// open assumptions and problems are never shortened.
const SHEET_LINES = 40;

function wrapText(value, width, maxLines = Infinity) {
  const lines = [''];
  for (const word of value.split(' ')) {
    const last = lines.length - 1;
    if (lines[last] && lines[last].length + 1 + word.length > width) lines.push(word);
    else lines[last] += (lines[last] ? ' ' : '') + word;
  }
  if (lines.length <= maxLines && lines.every(line => line.length <= width || maxLines === Infinity)) return lines;
  const kept = lines.slice(0, maxLines);
  kept[kept.length - 1] = `${kept[kept.length - 1].slice(0, width - 1)}…`;
  return kept.map(line => (line.length > width ? `${line.slice(0, width - 1)}…` : line));
}

function renderSheet(summary, problems) {
  const width = Math.max(60, Math.min(process.stdout.columns || 100, 120));
  const draw = ([perCriterion, perItem]) => {
    const out = [`${summary.contract_id} · ${summary.title}`];
    const block = (label, value, limit) => {
      if (!value) return;
      wrapText(value, width - label.length - 1, limit).forEach((line, index) => out.push(`${index ? ' '.repeat(label.length) : label} ${line}`));
    };
    if (problems.length > 0) {
      out.push('', `⛔ Falta resolver (${problems.length})`);
      for (const problem of problems) block('  -', problem);
    }
    if (summary.open_assumptions.length > 0) {
      out.push('', `⚠️  Supuestos por confirmar (${summary.open_assumptions.length})`);
      for (const assumption of summary.open_assumptions) block('  -', assumption);
    }
    out.push('');
    block('Problema:', summary.intent, perItem);
    block('Quiero:', summary.goal, perItem);
    block('Para:', summary.benefit, perItem);
    for (const [label, list, limit] of [
      ['Va a cumplir', summary.acceptance_criteria, perCriterion],
      ['Reglas', summary.business_rules, perItem],
      ['Casos alternativos', summary.alternative_flows, perItem]
    ]) {
      if (list.length === 0) continue;
      out.push('', `${label} (${list.length})`);
      for (const item of list) block(`  ${item.id}`, item.text, limit);
    }
    out.push('', `${summary.items_to_verify} ítems a verificar · ${summary.resolved_assumptions} supuestos ya resueltos · texto completo: ${summary.file}`);
    return out;
  };
  // Criteria are shortened last: their result comes at the end. Two lines are kept for the
  // closing command.
  const steps = [[4, 4], [4, 2], [3, 1], [2, 1], [1, 1]].map(draw);
  return (steps.find(lines => lines.length <= SHEET_LINES - 2) || steps[steps.length - 1]).join('\n');
}

function commandReviewSheet(contractId, source, validation, onlyAssumptions) {
  const { specSummary, OPEN_ASSUMPTIONS_ISSUE } = require('../mcp/server.js');
  const summary = specSummary(source.text, contractId, source.file);
  const header = field => (source.text.match(new RegExp(`^#[ \\t]*${field}:[ \\t]*(\\S.*)$`, 'm')) || [])[1] || null;
  const status = (header('Status') || '').trim();
  const ready = validation.status === 'READY_FOR_APPROVAL';

  if (status !== 'DRAFT') {
    const by = header('Approved-By');
    const when = header('Approved-At');
    if (wantsJson) console.log(JSON.stringify({ contract_id: contractId, approved: false, reason: `already ${status}`, approved_by: by, approved_at: when, summary }, null, 2));
    else console.log(`${contractId} ya está en ${status}${by ? `: lo aprobó ${by}${when ? ` el ${when}` : ''}` : ' (sin registro de quién lo aprobó)'}.`);
    return 0;
  }

  if (wantsJson) {
    console.log(JSON.stringify({
      contract_id: contractId,
      approved: false,
      ...(ready ? { reason: 'confirmation required (--yes)' } : { validation }),
      summary
    }, null, 2));
    return ready ? 2 : 1;
  }

  const problems = [
    ...(validation.missing || []).filter(issue => issue !== OPEN_ASSUMPTIONS_ISSUE),
    ...(validation.contradictions || []).map(item => item.reason)
  ];
  console.log(renderSheet(summary, problems));
  if (ready) console.log(`\nPara aprobar: sdd approve ${contractId} --yes`);
  else if (onlyAssumptions) console.log(`\nPara aprobar y confirmar esos supuestos: sdd approve ${contractId} --yes --confirm-assumptions`);
  else console.log('\nTodavía no se puede aprobar.');
  return ready ? 2 : 1;
}

function commandApprove() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd approve <ID>)');

  const source = readContract(contractId);
  if (!source) fail(`contrato ${contractId} no encontrado`);

  const validation = callTool('sdd_validate_gate', { contract_id: contractId }, 'approve', contractId);
  const { confirmAssumptions, OPEN_ASSUMPTIONS_ISSUE } = require('../mcp/server.js');
  const onlyAssumptions = validation.status === 'INCOMPLETE' && validation.missing.every(issue => issue === OPEN_ASSUMPTIONS_ISSUE);

  // Without --yes nothing is ever written: the CLI shows what would be approved.
  if (!args.includes('--yes')) return commandReviewSheet(contractId, source, validation, onlyAssumptions);

  // FEAT-0044 BR-004: one yes covers the assumptions too, only when nothing else is missing.
  const confirming = onlyAssumptions && args.includes('--confirm-assumptions');
  if (confirming) source.text = confirmAssumptions(source.text);

  if (validation.status !== 'READY_FOR_APPROVAL' && !confirming) {
    if (!wantsJson) {
      console.log(`⛔ ${contractId} no está listo para aprobar (${validation.status}).`);
      for (const issue of validation.missing || []) console.log(`  - ${issue}`);
      if (onlyAssumptions) console.log('   si el humano los confirma: --yes --confirm-assumptions');
    } else {
      console.log(JSON.stringify({ contract_id: contractId, approved: false, validation }, null, 2));
    }
    return 1;
  }

  // The same fingerprint the Loop checks before every step (FIX-0004 BR-001):
  // spec only, so re-approving the same content produces the same value.
  const { computeSpecFingerprint, APPROVAL_HASH_FORMAT } = require('../mcp/server.js');
  const hash = computeSpecFingerprint(source.text);
  const approvedBy = (() => {
    try {
      const { runGit } = require('../mcp/git.js');
      const name = runGit(ROOT, ['config', 'user.name']);
      const email = runGit(ROOT, ['config', 'user.email']);
      if (name) return email ? `${name} <${email}>` : name;
    } catch (error) {
      // Not a git repository: fall back to the OS user below.
    }

    try {
      return require('node:os').userInfo().username;
    } catch (error) {
      return 'desconocido';
    }
  })();

  let text = source.text
    // `[ \t]*$`, not `\s*$`: the latter also eats the blank line below and changes
    // the fingerprint of a spec nobody edited (FIX-0010).
    .replace(/^#[ \t]*Status:[ \t]*DRAFT[ \t]*$/m, '# Status: APPROVED')
    .replace(/^#[ \t]*Mode:[ \t]*GATE[ \t]*$/m, '# Mode: LOOP')
    .replace(/^#\s*Approved-(By|At|Hash|Hash-Format):.*$\r?\n?/gm, '');

  const header = [
    `# Approved-By: ${approvedBy}`,
    `# Approved-At: ${new Date().toISOString()}`,
    `# Approved-Hash: ${hash}`,
    `# Approved-Hash-Format: ${APPROVAL_HASH_FORMAT}`
  ].join('\n');
  // Anchor after Gate-Mode, or after Mode when the contract has no Gate-Mode line,
  // so the approval is never silently dropped.
  const anchor = /^#\s*Gate-Mode:.*$/m.test(text) ? /^(#\s*Gate-Mode:.*)$/m : /^(#\s*Mode:.*)$/m;
  text = text.replace(anchor, `$1\n${header}`);

  writeContractText(source.path, text);

  if (wantsJson) {
    console.log(JSON.stringify({ contract_id: contractId, approved: true, approved_by: approvedBy, hash }, null, 2));
    return 0;
  }

  console.log(`✅ ${contractId} aprobado — Status: APPROVED · Mode: LOOP`);
  console.log(`   por: ${approvedBy}`);
  console.log(`   hash del spec: ${hash}`);
  console.log(`\nSiguiente paso: sdd loop ${contractId}`);
  return 0;
}

// ---------------------------------------------------------------------------
// Sync check: the same agents must exist for every platform adapter
// ---------------------------------------------------------------------------

function commandSync() {
  const skillsDir = path.join(ROOT, '.agents', 'skills');
  const agentsDir = path.join(ROOT, '.claude', 'agents');
  const issues = [];
  const pairs = [];

  const skillDirs = fs.existsSync(skillsDir)
    ? fs.readdirSync(skillsDir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
    : [];

  const agentFiles = fs.existsSync(agentsDir)
    ? fs.readdirSync(agentsDir).filter(name => name.endsWith('.md'))
    : [];

  // Only agent skills have a Claude Code counterpart; orchestrator skills do not.
  const agentSkills = skillDirs.filter(name => /^sdd-.*-agent$/.test(name));

  for (const skill of agentSkills) {
    const expected = `${skill.replace(/^sdd-/, '')}.md`;
    if (!agentFiles.includes(expected)) {
      issues.push(`falta .claude/agents/${expected} para .agents/skills/${skill}`);
    } else {
      pairs.push({ skill, agent: expected });
    }
  }

  for (const agent of agentFiles) {
    const expectedSkill = `sdd-${agent.replace(/\.md$/, '')}`;
    if (!skillDirs.includes(expectedSkill)) {
      issues.push(`falta .agents/skills/${expectedSkill} para .claude/agents/${agent}`);
    }
  }

  const payload = { root: ROOT, pairs: pairs.length, issues };

  if (wantsJson) {
    console.log(JSON.stringify(payload, null, 2));
    return issues.length === 0 ? 0 : 1;
  }

  if (issues.length === 0) {
    console.log(`✅ ${pairs.length} par(es) de agente sincronizados entre .agents/skills y .claude/agents.`);
  } else {
    console.log('⛔ Diferencias entre plataformas:');
    for (const issue of issues) console.log(`  - ${issue}`);
  }

  return issues.length === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Loop from the terminal and dependency graph
// ---------------------------------------------------------------------------

function dependencyIds(text) {
  return [...new Set(findContractIds(text).map(found => found.id))];
}

function readDependencies(contractId) {
  const source = readContract(contractId);
  if (!source) return [];

  const frontMatter = source.text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (frontMatter) {
    const line = frontMatter[1].match(/^[^\S\n\r\u2028\u2029]*depends_on\s*:\s*(\S.*)$/im);
    if (line) return dependencyIds(line[1]);
  }

  // The section starts after the last line break that follows the heading.
  for (const heading of source.text.matchAll(/^##\s*(?:Depends On|Depende de)(\s*)/gim)) {
    const newline = heading[1].lastIndexOf('\n');
    if (newline === -1) continue;
    const body = source.text.slice(heading.index + heading[0].length - heading[1].length + newline + 1);
    const end = body.search(/\n##\s/);
    return dependencyIds(end === -1 ? body : body.slice(0, end));
  }

  return [];
}

function buildDependencyGraph() {
  const status = callTool('sdd_get_status', {}, 'graph', null);
  const contracts = status.contracts || [];
  const byId = new Map(contracts.map(contract => [contract.id, contract]));

  const nodes = contracts.map(contract => ({
    id: contract.id,
    status: contract.status,
    title: contract.title,
    dependsOn: readDependencies(contract.id)
  }));

  const missing = [];
  for (const node of nodes) {
    node.dependsOn = node.dependsOn.filter(dependency => {
      if (!byId.has(dependency)) {
        missing.push(`${node.id} -> ${dependency}`);
        return false;
      }
      return true;
    });
  }

  // Kahn topological order; whatever remains belongs to a cycle.
  const indegree = new Map(nodes.map(node => [node.id, node.dependsOn.length]));
  const dependents = new Map(nodes.map(node => [node.id, []]));
  for (const node of nodes) {
    for (const dependency of node.dependsOn) dependents.get(dependency).push(node.id);
  }

  const queue = nodes.filter(node => indegree.get(node.id) === 0).map(node => node.id).sort();
  const order = [];

  while (queue.length > 0) {
    const id = queue.shift();
    order.push(id);
    for (const dependent of dependents.get(id)) {
      indegree.set(dependent, indegree.get(dependent) - 1);
      if (indegree.get(dependent) === 0) queue.push(dependent);
    }
  }

  const cyclic = nodes.map(node => node.id).filter(id => !order.includes(id));
  const ready = nodes
    .filter(node => node.status !== 'RESOLVED')
    .filter(node => node.dependsOn.every(dependency => byId.get(dependency).status === 'RESOLVED'))
    .map(node => node.id);

  return { nodes, order, cyclic, missing, ready, byId };
}

function commandGraph() {
  const graph = buildDependencyGraph();

  if (wantsJson) {
    console.log(JSON.stringify({
      order: graph.order,
      ready: graph.ready,
      cyclic: graph.cyclic,
      missing: graph.missing,
      nodes: graph.nodes
    }, null, 2));
    return graph.cyclic.length > 0 || graph.missing.length > 0 ? 1 : 0;
  }

  console.log('Orden sugerido (dependencias primero):\n');
  for (const id of graph.order) {
    const node = graph.nodes.find(item => item.id === id);
    const deps = node.dependsOn.length > 0 ? ` <- ${node.dependsOn.join(', ')}` : '';
    console.log(`  ${id.padEnd(11)} ${node.status.padEnd(9)}${deps}`);
  }

  if (graph.ready.length > 0) console.log(`\nListos para avanzar: ${graph.ready.join(', ')}`);
  if (graph.cyclic.length > 0) console.log(`\nCiclo de dependencias: ${graph.cyclic.join(', ')}`);
  if (graph.missing.length > 0) console.log(`\nDependencias inexistentes: ${graph.missing.join(', ')}`);
  if (graph.ready.length === 0 && graph.cyclic.length === 0) {
    console.log('\nNada listo: todo depende de trabajo pendiente o está resuelto.');
  }

  return graph.cyclic.length > 0 || graph.missing.length > 0 ? 1 : 0;
}

function commandLoop() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd loop <ID>)');

  const wantsPass = args.includes('--pass');
  const wantsFail = args.includes('--fail');
  const blockedReason = flagValue('--blocked');
  const evidence = flagValue('--evidence') || '';

  if (blockedReason) {
    const result = callTool('sdd_log_ambiguity', {
      contract_id: contractId,
      item_id: flagValue('--item') || 'auto',
      layer: flagValue('--layer') || undefined,
      reason: blockedReason
    }, 'loop', contractId);

    if (result.error) fail(result.error);
    if (wantsJson) {
      console.log(JSON.stringify(result, null, 2));
      return 0;
    }
    const where = result.layer ? `${result.item_id} (${result.layer})` : result.item_id;
    console.log(`Ambiguedad registrada en ${contractId} para ${where}. El contrato volvio a DRAFT/GATE.`);
    console.log(`   motivo: ${blockedReason}`);
    return 0;
  }

  if (wantsPass || wantsFail) {
    // FEAT-0037: a PASS without evidence is a usage error and never reaches the core.
    if (wantsPass && !evidence.trim()) {
      fail('--pass requiere --evidence con la salida real (test, comando o inspección)');
    }

    const result = callTool('sdd_step_loop', {
      contract_id: contractId,
      item_id: flagValue('--item') || 'auto',
      result: wantsPass ? 'PASS' : 'FAIL',
      evidence,
      layer: flagValue('--layer') || undefined
    }, 'loop', contractId);

    if (result.error) fail(result.error);

    if (wantsJson) {
      console.log(JSON.stringify(result, null, 2));
      return result.item_status === 'PASS' ? 0 : 1;
    }

    const icon = result.item_status === 'PASS' ? 'OK' : 'FALLA';
    console.log(`[${icon}] ${result.item_id}: ${result.previous_status} -> ${result.new_status} (${result.item_status})`);
    console.log(`   evidencia: ${evidence || '-'}`);
    console.log(`   log: ${result.audit_log_path || '-'}`);
    return result.item_status === 'PASS' ? 0 : 1;
  }

  // Default: claim the next item and hand its context to the agent.
  const claim = callTool('sdd_step_loop', {
    contract_id: contractId,
    item_id: flagValue('--item') || 'auto',
    layer: flagValue('--layer') || undefined
  }, 'loop', contractId);

  if (claim.error) fail(claim.error);

  if (claim.item_status !== 'IN_PROGRESS') {
    if (wantsJson) {
      console.log(JSON.stringify(claim, null, 2));
      return 1;
    }
    console.log(`No se pudo reclamar un item: ${claim.reason || claim.item_status}`);
    return 1;
  }

  if (wantsJson) {
    console.log(JSON.stringify(claim, null, 2));
    return 0;
  }

  console.log(`>> ${contractId} - item reclamado: ${claim.item_id} (${claim.layer})`);
  console.log(`   criterio: ${claim.criterion || '(ver el contrato)'}`);
  console.log(`   agente: ${claim.agent} - test: ${claim.test_id}`);
  console.log(`\n   ${claim.next_action}`);
  console.log(`\n----- contexto para el agente -----\n${claim.context}\n----- fin del contexto -----`);
  console.log(`\n   Al terminar:  sdd loop ${contractId} --pass --evidence "resultado"`);
  console.log(`   Si falla:     sdd loop ${contractId} --fail --evidence "salida"`);
  console.log(`   Si bloquea:   sdd loop ${contractId} --blocked "que decision falta"`);
  return 0;
}

// ---------------------------------------------------------------------------
// Split: propose the cut of an oversized contract
// ---------------------------------------------------------------------------

const SPLIT_BUDGET = { businessRules: 7, acceptanceCriteria: 8, alternativeFlows: 5 };

function readCriteria(text) {
  const lines = text.split(/\r?\n/);

  const section = names => {
    // The template nests the alternative flows under the use case, as a level 3 heading.
    const start = lines.findIndex(line =>
      names.some(name => ['## ', '### '].some(mark => line.trim().toLowerCase() === (mark + name).toLowerCase()))
    );
    if (start === -1) return [];
    const end = lines[start].trim().startsWith('### ') ? /^#{2,3} / : /^## /;
    const out = [];
    for (let index = start + 1; index < lines.length && !end.test(lines[index]); index += 1) {
      out.push(lines[index]);
    }
    return out;
  };

  const collect = (names, prefix) => {
    const items = [];
    let current = null;
    for (const line of section(names)) {
      const id = line.trim().match(new RegExp('^- (' + prefix + '-\\d+):'));
      if (id) {
        current = { id: id[1], line: line.trim() };
        items.push(current);
      } else if (current && /^\s+\S/.test(line)) {
        current.line += '\n' + line.trimEnd(); // a criterion may continue on indented lines
      } else {
        current = null;
      }
    }
    return items;
  };

  const entities = section(['Entities Affected', 'Entidades Afectadas'])
    .map(line => line.trim())
    .filter(line => line.startsWith('- '))
    .map(line => line.slice(2));

  return {
    businessRules: collect(['Business Rules', 'Reglas de Negocio'], 'BR'),
    acceptanceCriteria: collect(['Acceptance Criteria', 'Criterios de Aceptación'], 'AC'),
    alternativeFlows: collect(['Alternative Flows', 'Flujos Alternativos'], 'AF'),
    entities
  };
}

function entityForCriterion(line, entities) {
  const haystack = line.toLowerCase();
  const matches = entities.filter(entity => {
    const raw = entity.split(':')[0].replace(/[`*]/g, '').trim();
    const name = path.basename(raw).replace(/\.[a-z]+$/, '').toLowerCase();
    return name.length >= 4 && haystack.includes(name);
  });

  return matches.length === 1 ? matches[0] : null;
}

function splitByEntity(criteria) {
  const groups = new Map();
  const shared = [];

  const buckets = {
    businessRules: criteria.businessRules,
    acceptanceCriteria: criteria.acceptanceCriteria,
    alternativeFlows: criteria.alternativeFlows
  };

  for (const [kind, list] of Object.entries(buckets)) {
    for (const item of list) {
      const entity = entityForCriterion(item.line, criteria.entities);
      if (!entity) {
        shared.push({ kind, item });
        continue;
      }
      if (!groups.has(entity)) {
        groups.set(entity, { entity, businessRules: [], acceptanceCriteria: [], alternativeFlows: [] });
      }
      groups.get(entity)[kind].push(item);
    }
  }

  return { groups: [...groups.values()], shared };
}

function chunkByBudget(criteria) {
  const total = criteria.businessRules.length + criteria.acceptanceCriteria.length + criteria.alternativeFlows.length;
  if (total === 0) return [];

  const parts = Math.max(
    Math.ceil(criteria.businessRules.length / SPLIT_BUDGET.businessRules),
    Math.ceil(criteria.acceptanceCriteria.length / SPLIT_BUDGET.acceptanceCriteria),
    Math.ceil(criteria.alternativeFlows.length / SPLIT_BUDGET.alternativeFlows),
    2
  );

  // Contiguous slices keep related rules together, unlike round-robin.
  const sliceInto = (list, count) => {
    const size = Math.ceil(list.length / count) || 1;
    return Array.from({ length: count }, (_, index) => list.slice(index * size, (index + 1) * size));
  };

  const brChunks = sliceInto(criteria.businessRules, parts);
  const acChunks = sliceInto(criteria.acceptanceCriteria, parts);
  const afChunks = sliceInto(criteria.alternativeFlows, parts);

  return Array.from({ length: parts }, (_, index) => ({
    businessRules: brChunks[index] || [],
    acceptanceCriteria: acChunks[index] || [],
    alternativeFlows: afChunks[index] || []
  })).filter(chunk =>
    chunk.businessRules.length + chunk.acceptanceCriteria.length + chunk.alternativeFlows.length > 0
  );
}

function buildSplitPlan(contractId) {
  const source = readContract(contractId);
  if (!source) return null;

  const text = source.text;
  const criteria = readCriteria(text);
  const overBudget =
    criteria.businessRules.length > SPLIT_BUDGET.businessRules ||
    criteria.acceptanceCriteria.length > SPLIT_BUDGET.acceptanceCriteria ||
    criteria.alternativeFlows.length > SPLIT_BUDGET.alternativeFlows;

  const byEntity = splitByEntity(criteria);
  let reason = null;
  let parts = [];

  if (byEntity.groups.length >= 2) {
    reason = 'multi-component';
    parts = byEntity.groups.map(group => ({ ...group }));
    // Shared criteria travel with the first part so nothing is lost.
    for (const entry of byEntity.shared) parts[0][entry.kind].push(entry.item);
  } else if (overBudget) {
    reason = 'budget';
    parts = chunkByBudget(criteria).map(chunk => ({ entity: null, ...chunk }));
  }

  return {
    contract_id: contractId,
    file: source.file,
    status: (text.match(/^#\s*Status:\s*(\w+)/m) || [])[1] || 'UNKNOWN',
    counts: {
      businessRules: criteria.businessRules.length,
      acceptanceCriteria: criteria.acceptanceCriteria.length,
      alternativeFlows: criteria.alternativeFlows.length,
      entities: criteria.entities.length
    },
    overBudget,
    reason,
    parts
  };
}

function nextIds(type, area, count) {
  const { computeNextContractId, collectUsedContractIds } = require('../mcp/server.js');
  const used = collectUsedContractIds(path.join(ROOT, 'contracts'));

  const ids = [];
  for (let index = 0; index < count; index += 1) {
    ids.push(computeNextContractId([...used, ...ids], type, area));
  }
  return ids;
}

function renderSplitPlan(plan, ids) {
  const lines = [];
  lines.push(`${plan.contract_id} — ${plan.counts.businessRules} BR · ${plan.counts.acceptanceCriteria} AC · ${plan.counts.alternativeFlows} AF · ${plan.counts.entities} entidad(es)`);
  lines.push(`Motivo: ${plan.reason === 'multi-component' ? 'toca varios componentes' : 'excede el presupuesto'}${plan.overBudget ? ' (sobre presupuesto)' : ''}`);
  lines.push('');
  lines.push(`Propuesta: ${plan.parts.length} contrato(s)`);

  plan.parts.forEach((part, index) => {
    const label = part.entity ? part.entity.split(':')[0].replace(/[`*]/g, '').trim() : `parte ${index + 1}`;
    lines.push('');
    lines.push(`  ${ids[index]}  ${label}`);
    if (part.businessRules.length) lines.push(`    BR: ${part.businessRules.map(item => item.id).join(', ')}`);
    if (part.acceptanceCriteria.length) lines.push(`    AC: ${part.acceptanceCriteria.map(item => item.id).join(', ')}`);
    if (part.alternativeFlows.length) lines.push(`    AF: ${part.alternativeFlows.map(item => item.id).join(', ')}`);
  });

  lines.push('');
  lines.push('Cada parte conserva Como y Para del padre; su objetivo (Quiero) hay que definirlo antes de aprobarla.');
  lines.push('Agregá --write para crear los borradores.');
  return lines.join('\n');
}

function commandSplit() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd split <ID>)');

  const plan = buildSplitPlan(contractId);
  if (!plan) fail(`contrato ${contractId} no encontrado`);

  if (!plan.reason) {
    if (wantsJson) {
      console.log(JSON.stringify({ contract_id: contractId, needs_split: false, counts: plan.counts }, null, 2));
    } else {
      console.log(`✅ ${contractId} ya es atómico: ${plan.counts.businessRules} BR, ${plan.counts.acceptanceCriteria} AC, ${plan.counts.alternativeFlows} AF, ${plan.counts.entities} entidad(es).`);
    }
    return;
  }

  const [source] = findContractIds(contractId);
  if (!source) fail(`${contractId} no es un ID de contrato válido (FEAT-0001, FIX-UI-001)`);
  const ids = nextIds(source.type, source.area, plan.parts.length);

  if (wantsJson) {
    console.log(JSON.stringify({ ...plan, needs_split: true, proposed_ids: ids }, null, 2));
  } else {
    console.log(renderSplitPlan(plan, ids));
  }

  if (!args.includes('--write')) return;

  const parent = readContract(contractId);
  const isFix = source.type === 'FIX';
  const parentMode = (parent.text.match(/^#\s*Gate-Mode:\s*(\w+)/m) || [])[1] || 'STRICT';
  const gateMode = parentMode !== 'MINI' ? parentMode : isFix ? 'EXPRESS' : 'STRICT'; // the parts are full contracts

  const { extractSection } = require('../mcp/server.js');
  const storyLine = name => {
    const match = extractSection(parent.text, 'userStory').match(new RegExp(`^-[ \\t]*(?:${name})\\b[ \\t]*:?[ \\t]*(\\S.*)$`, 'm'));
    return match ? match[1].trim() : null;
  };
  const goal = storyLine('Quiero|I want');
  const story = `- Como: ${storyLine('Como|As an?') || '[completar]'}
- Quiero: [completar: el objetivo de esta parte${goal ? `; el del padre es: ${goal}` : ''}]
- Para: ${storyLine('Para|So that') || '[completar]'}`;

  plan.parts.forEach((part, index) => {
    const id = ids[index];
    const label = part.entity ? part.entity.split(':')[0].replace(/[`*]/g, '').trim() : `parte ${index + 1} de ${plan.parts.length}`;
    const lines = list => list.map(item => item.line).join('\n');
    const copied = (heading, key = heading) => `## ${heading}\n${extractSection(parent.text, key).trim() || '[completar]'}`;
    // FIX-0022: a part keeps the structure of its type; a bug is the same one in every part.
    const flow = isFix
      ? [copied('Reproduction Steps', 'flow'), copied('Current Behavior'), copied('Expected Behavior'),
          ...(part.alternativeFlows.length ? [`## Alternative Flows\n${lines(part.alternativeFlows)}`] : [])].join('\n\n')
      : `## Use Case
**Actor:** [completar]
**Goal:** ${label}

### Main Flow
1. [completar el flujo de esta parte]
2. [completar]
3. [completar]

### Alternative Flows
${lines(part.alternativeFlows) || '- AF-01: [completar: condición -> resultado]'}`;
    const body = `# CONTRACT: ${label}
# ID: ${id}
# Status: DRAFT
# Mode: GATE
# Gate-Mode: ${gateMode}
# Split-From: ${contractId}

## Intent
Parte ${index + 1} de ${plan.parts.length} del contrato ${contractId}: ${label}.

## User Story
${story}

${flow}

## Business Rules
${lines(part.businessRules) || (isFix ? '- (ninguna)' : '- BR-001: [completar: invariante verificable]')}

## Acceptance Criteria
${part.acceptanceCriteria.length ? part.acceptanceCriteria.map(item => item.line).join('\n') : '- AC-001: GIVEN [contexto] WHEN [acción] THEN [resultado esperado]'}

## Entities Affected
${part.entity ? `- ${part.entity}` : '- [entidad]'}

## Ambiguity Log
- [x] Ninguno
`;
    fs.writeFileSync(path.join(ROOT, 'contracts', `${id}.md`), body, 'utf8');
  });

  // The parent keeps a trace of the split instead of silently losing the criteria.
  const splitSection = `\n## Splits\n${ids.map((id, index) => `- ${id}: ${plan.parts[index].entity || `parte ${index + 1}`}`).join('\n')}\n`;
  const parentText = parent.text.includes('\n## Splits')
    ? parent.text.replace(/\n## Splits[\s\S]*$/, splitSection)
    : `${parent.text.trimEnd()}\n${splitSection}`;
  writeContractText(parent.path, parentText);

  if (!wantsJson) console.log(`\nBorradores creados: ${ids.join(', ')}`);
}

function commandReconcile() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd reconcile <ID>)');

  const { reconcileContract } = require('../mcp/server.js');
  const result = reconcileContract(contractId);
  if (result.error) fail(result.error);

  if (wantsJson) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (!result.changed) {
    console.log(`${contractId}: sin cambios — el mapa coincide con el spec.`);
    return 0;
  }

  console.log(`${contractId}: ${result.modified} modificado(s) · ${result.added} agregado(s) · ${result.removed} eliminado(s)`);
  for (const change of result.changes) {
    console.log(`  ${change.item}${change.layer ? ` (${change.layer})` : ''}: ${change.change}`);
  }
  console.log('\nLos ítems reiniciados vuelven a ❌ y se re-ejecutan en el próximo Loop.');
  return 0;
}

// ---------------------------------------------------------------------------
// Review: coverage heatmap across contracts
// ---------------------------------------------------------------------------

function coverageBar(ratio, width = 14) {
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function commandReview() {
  const contractsDir = path.join(ROOT, 'contracts');
  if (!fs.existsSync(contractsDir)) fail(`no existe ${contractsDir}`);

  // FIX-0005: the same corpus and coverage rule the MCP audit uses.
  const trace = computeTraceability(ROOT);
  const rows = trace.rows;
  const totalCriteria = trace.summary.criteria;
  const totalCovered = trace.summary.covered;
  const orphanCriteria = trace.orphanSpecs;

  const payload = {
    root: ROOT,
    corpus: { dirs: trace.testDirs, files: trace.corpusFiles },
    summary: trace.summary,
    contracts: rows,
    orphan_specs: orphanCriteria
  };

  if (wantsJson) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    if (rows.length === 0) {
      console.log('No hay contratos con criterios BR/AC.');
      return 0;
    }

    console.log(`Cobertura por contrato · corpus: ${trace.corpusFiles} archivo(s) en ${trace.testDirs.join(', ')}\n`);
    for (const row of rows) {
      const ratio = row.covered / row.total;
      const percent = String(Math.round(ratio * 100)).padStart(3);
      const marker = row.scoped ? '' : '  (sin tests que nombren el contrato)';
      console.log(
        `  ${row.id.padEnd(11)} ${coverageBar(ratio)} ${percent}%  ${String(row.covered).padStart(3)}/${String(row.total).padEnd(3)}` +
        `  BR ${row.brCovered}/${row.brTotal} · AC ${row.acCovered}/${row.acTotal}${marker}`
      );
    }

    const percent = payload.summary.coverage;
    console.log(`\nResumen: ${totalCovered}/${totalCriteria} criterios cubiertos (${percent}%) · ${payload.summary.orphans} huérfanos · ${payload.summary.unscoped} contrato(s) sin tests propios`);

    if (orphanCriteria.length > 0) {
      const shown = orphanCriteria.slice(0, 12);
      console.log(`\nHuérfanos: ${shown.join(', ')}${orphanCriteria.length > shown.length ? ` … y ${orphanCriteria.length - shown.length} más` : ''}`);
    }

    console.log('\nUn criterio cuenta como cubierto solo si un test que nombra el contrato lo cita en su título.');
  }

  return payload.summary.orphans === 0 ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Verify: the project's own commands decide, not the reporter (FEAT-0040)
// ---------------------------------------------------------------------------

function commandVerify() {
  const contractId = positional[1];
  if (!contractId) fail('falta el ID del contrato (sdd verify <ID>)');

  const result = callTool('sdd_step_loop', { contract_id: contractId, item_id: 'all', verify: true }, 'verify', contractId);
  if (result.error) fail(result.error);
  const code = result.item_status === 'PASS' ? 0 : 1;

  if (wantsJson) {
    console.log(JSON.stringify(result, null, 2));
    return code;
  }
  if (!result.runs) {
    console.log(`No se pudo verificar ${contractId}: ${result.reason}`);
    return code;
  }
  if (result.items.length === 0) {
    console.log(`${contractId}: no hay ítems abiertos (${result.progress.done}/${result.progress.total}).`);
    return code;
  }

  for (const run of result.runs) {
    if (!run.command) {
      console.log(`– ${run.layer}: sin comando configurado\n   agregalo en .sdd/config.json: "commands": { "${run.layer}": "tu comando" }`);
      continue;
    }
    const revision = run.commit ? ` · commit ${run.commit}${run.dirty ? ' con cambios sin commitear' : ''}` : '';
    console.log(`${run.passed ? '✅' : '❌'} ${run.layer}: ${run.command} · salida ${run.exit_code} · ${(run.duration_ms / 1000).toFixed(1)} s${revision}`);
    if (!run.passed) console.log(run.output.split('\n').slice(-15).map(line => `   | ${line}`).join('\n'));
  }

  const name = item => (item.item === 'Main Flow' ? `Main Flow (${item.layer})` : item.item);
  const closed = result.items.filter(item => item.status === '✅').map(name);
  if (closed.length > 0) console.log(`\nCerrados (${closed.length}): ${closed.join(', ')}`);

  const ran = new Set(result.runs.filter(run => run.passed).map(run => run.layer));
  const unnamed = result.items.filter(item => item.status !== '✅' && ran.has(item.layer)).map(item => item.item);
  if (unnamed.length > 0) {
    console.log(`\nSiguen abiertos porque ningún título de test los nombra: ${unnamed.join(', ')}`);
    console.log(`   el título tiene que incluir ${contractId} y el criterio, por ejemplo: "${contractId} ${unnamed.find(item => item !== 'Main Flow') || 'AC-001'}: …"`);
  }
  console.log(`\nAvance: ${result.progress.done}/${result.progress.total}`);
  return code;
}

// ---------------------------------------------------------------------------
// Watch: read-only progress panel (FEAT-0042)
// ---------------------------------------------------------------------------

function commandWatch() {
  const { readState, render, startWatch, wantsColor, widthOf } = require('./watch.js');
  const contractId = positional[1] || null;
  if (contractId && !readContract(contractId)) fail(`contrato ${contractId} no encontrado en ${path.join(ROOT, 'contracts')}`);

  if (wantsJson) {
    console.log(JSON.stringify(readState(ROOT, contractId), null, 2));
    return 0;
  }
  if (args.includes('--once') || !process.stdout.isTTY) {
    console.log(render(readState(ROOT, contractId), { width: widthOf(process.stdout, process.env), color: wantsColor(process.stdout, process.env) }));
    return 0;
  }

  const stop = startWatch(ROOT, contractId);
  process.on('exit', stop);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
  return undefined; // keeps running until a signal arrives
}

// ---------------------------------------------------------------------------
// Dashboard: the same generator as the MCP tool
// ---------------------------------------------------------------------------

function commandDashboard() {
  const result = callTool('sdd_generate_dashboard', {}, 'dashboard');
  if (result.error) fail(result.error);

  if (wantsJson) console.log(JSON.stringify(result, null, 2));
  else console.log(`✅ Dashboard generado en ${displayPath(result.path)}`);
  return 0;
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

if (wantsHelp) {
  console.log(USAGE);
  process.exit(0);
}

const command = positional[0];

const commands = {
  status: commandStatus,
  new: commandNew,
  validate: commandValidate,
  next: commandNext,
  report: commandReport,
  approve: commandApprove,
  sync: commandSync,
  loop: commandLoop,
  verify: commandVerify,
  watch: commandWatch,
  graph: commandGraph,
  split: () => {
    commandSplit();
    return 0;
  },
  reconcile: commandReconcile,
  review: commandReview,
  dashboard: commandDashboard,
  init: commandInit,
  doctor: commandDoctor,
  tools: () => {
    if (wantsJson) {
      console.log(JSON.stringify(TOOLS.map(tool => tool.name), null, 2));
    } else {
      console.log(TOOLS.map(tool => tool.name).join('\n'));
    }
    return 0;
  }
};

if (!command) {
  console.log(USAGE);
  process.exit(0);
}

if (!Object.prototype.hasOwnProperty.call(commands, command)) {
  fail(`comando desconocido: ${command}\n\n${USAGE}`);
}

let exitCode;
try {
  exitCode = commands[command]();
} catch (error) {
  if (error.code !== 'SDD_NOT_SAVED') throw error;
  fail(error.message);
}
if (exitCode !== undefined) process.exit(exitCode);
