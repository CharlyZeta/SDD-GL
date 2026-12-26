/**
 * sdd watch (FEAT-0042): the progress of one contract in the terminal, and whether it needs
 * the human. Strictly read-only: it never goes through the tool layer, which records usage.
 */
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { isContractText, readContractText, parseCompletionMap, extractSection, rowOrigins, readRunEvents } = require('../mcp/server.js');

const MAX_ATTEMPTS = 3;
const REFRESH_MS = 1000;
const LAYER_LABELS = { functional: 'Pruebas', static: 'Estático', security: 'Seguridad', arch: 'Arquitect.' };

// BR-004: contract titles and reasons are data; no control sequence may reach the terminal.
const INVISIBLE = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu; // control characters and text direction marks
const clean = value => stripVTControlCharacters(String(value).replace(/[\r\n\t]+/g, ' ')).replace(INVISIBLE, '').trim();

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f300}-\u{1faff}]/u;
const charWidth = char => (WIDE.test(char) ? 2 : 1);
const textWidth = text => [...text].reduce((sum, char) => sum + charWidth(char), 0);
function clip(text, width) {
  if (textWidth(text) <= width) return text;
  let used = 1; // the ellipsis
  let result = '';
  for (const char of text) {
    used += charWidth(char);
    if (used > width) break;
    result += char;
  }
  return `${result}…`;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const header = (text, key) => ((text.match(new RegExp(`^#[ \\t]*${key}:[ \\t]*(.+)$`, 'm')) || [])[1] || '').trim();

function readContracts(root) {
  const dir = path.join(root, 'contracts');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => name.toLowerCase().endsWith('.md')).flatMap(name => {
    const file = path.join(dir, name);
    const text = readContractText(file);
    if (!isContractText(text)) return [];
    const id = header(text, 'ID') || name.replace(/\.md$/i, '');
    const ambiguity = extractSection(text, 'ambiguityLog').split('\n').map(line => line.match(/^\s*-\s*\[ \](.+)$/)).find(Boolean);
    return [{ id, file, text, title: header(text, 'CONTRACT') || id, status: header(text, 'Status'), ambiguity: ambiguity ? ambiguity[1].trimStart() || ' ' : null }];
  });
}

function lastActivity(root, contract) {
  const times = [contract.file, path.join(root, '.sdd', 'runs', contract.id, 'events.ndjson')].map(file => {
    try {
      return fs.statSync(file).mtimeMs;
    } catch (error) {
      return 0;
    }
  });
  return Math.max(...times);
}

// A contract sent back to the Gate by an ambiguity is still "in progress" for the human.
function pickContract(root, contracts, wanted) {
  if (wanted) return contracts.find(contract => contract.id === wanted) || null;
  return contracts
    .filter(contract => contract.status === 'APPROVED' || (contract.status === 'DRAFT' && contract.ambiguity))
    .map(contract => ({ contract, at: lastActivity(root, contract) }))
    .sort((a, b) => b.at - a.at || a.contract.id.localeCompare(b.contract.id))
    .map(entry => entry.contract)[0] || null;
}

function countFails(events, row, since) {
  let fails = 0;
  for (const event of events) {
    if (event.event !== 'RESULT' || event.item !== row.name || event.test_id !== row.testId) continue;
    if (since && event.ts < since) continue;
    fails = event.result === 'PASS' ? 0 : fails + (event.result === 'FAIL' ? 1 : 0);
  }
  return fails;
}

function readState(root, wanted) {
  const contracts = readContracts(root);
  const contract = pickContract(root, contracts, wanted);
  if (!contract) {
    const draft = contracts.find(item => item.status === 'DRAFT');
    return {
      contract: null,
      needs: draft ? { kind: 'approval', text: `revisar y aprobar ${draft.id}: sdd validate ${draft.id}` } : { kind: 'none', text: 'nada de vos · próximo paso: sdd new "título"' }
    };
  }

  const map = parseCompletionMap(contract.text);
  const rows = map ? map.rows : [];
  const origins = rowOrigins(contract.id, rows, path.join(root, '.sdd', 'runs'));
  const events = readRunEvents(contract.id, path.join(root, '.sdd', 'runs'));
  const since = header(contract.text, 'Approved-At');
  const items = rows.map((row, index) => ({ item: row.name, layer: row.layer, status: row.status, origin: origins[index], fails: countFails(events, row, since) }));
  const count = list => ({
    total: list.length,
    verified: list.filter(item => item.origin === 'verified').length,
    declared: list.filter(item => item.origin === 'declared').length
  });

  const current = items.find(item => item.status === '⏳') || null;
  const exhausted = items.find(item => item.status !== '✅' && item.fails >= MAX_ATTEMPTS);
  const done = items.length > 0 && items.every(item => item.status === '✅');

  // BR-001: one action, the most urgent.
  let needs = { kind: 'none', text: done ? 'nada de vos · mapa completo' : 'nada de vos' };
  if (contract.ambiguity) needs = { kind: 'ambiguity', text: `resolver ${contract.ambiguity}` };
  else if (exhausted) needs = { kind: 'third-failure', text: `revisar ${exhausted.item}: falló ${exhausted.fails} veces` };
  else if (contract.status === 'DRAFT') needs = { kind: 'approval', text: `revisar y aprobar: sdd validate ${contract.id}` };

  return {
    contract: { id: contract.id, title: contract.title, status: contract.status },
    totals: count(items),
    layers: [...new Set(items.map(item => item.layer))].map(layer => ({ layer, ...count(items.filter(item => item.layer === layer)) })),
    current: current ? { item: current.item, layer: current.layer, attempt: Math.min(current.fails + 1, MAX_ATTEMPTS), max_attempts: MAX_ATTEMPTS } : null,
    needs
  };
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render(state, { width = 80, color = false } = {}) {
  const paint = (code, text) => (color && code && text ? `\u001b[${code}m${text}\u001b[0m` : text);
  const field = (label, value, code) => `${label.padEnd(11)}${paint(code, clip(clean(value), width - 11))}`;
  const needs = field('Necesita', state.needs.text, state.needs.kind === 'none' ? 32 : 33);

  if (!state.contract) return [clip('No hay contrato en Loop', width), needs].join('\n');

  const barWidth = Math.max(8, Math.min(24, width - 30));
  // BR-002: three glyphs, so the parts are told apart without color.
  const bar = ({ total, verified, declared }) => {
    const upTo = value => (total > 0 ? Math.round((value / total) * barWidth) : 0);
    const solid = upTo(verified);
    const done = upTo(verified + declared);
    return paint(32, '█'.repeat(solid)) + paint(33, '▓'.repeat(done - solid)) + paint(90, '░'.repeat(barWidth - done));
  };
  const progress = (label, counts) => {
    const done = counts.verified + counts.declared;
    const percent = counts.total > 0 ? Math.floor((done / counts.total) * 100) : 0;
    return `${clip(clean(label), 10).padEnd(11)}${bar(counts)} ${String(percent).padStart(3)}%  ${done}/${counts.total}`;
  };

  const { contract, totals, layers, current } = state;
  const phase = { APPROVED: 'Loop', DRAFT: 'Gate', RESOLVED: 'Resuelto' }[contract.status] || contract.status || '?';
  const pending = totals.total - totals.verified - totals.declared;
  const lines = [paint(1, clip(`${clean(contract.id)}  ${clean(contract.title)}`, width - textWidth(phase) - 3)) + ` · ${phase}`, ''];
  if (totals.total === 0) lines.push(clip('Sin Completion Map: se crea con el primer sdd loop', width));
  else {
    lines.push(progress('Avance', totals));
    if (layers.length > 1) for (const layer of layers) lines.push(progress(LAYER_LABELS[layer.layer] || layer.layer, layer));
    lines.push(clip(`${' '.repeat(11)}█ ${totals.verified} verificados  ▓ ${totals.declared} declarados  ░ ${pending} abiertos`, width));
  }
  lines.push('', field('Ahora', current ? `${current.item} (${LAYER_LABELS[current.layer] || current.layer}) · intento ${current.attempt} de ${current.max_attempts}` : 'sin ítem en curso'), needs);
  return lines.join('\n');
}

const wantsColor = (stream, env) => Boolean(stream.isTTY) && env.NO_COLOR === undefined && env.TERM !== 'dumb';
const widthOf = (stream, env) => Math.max(40, stream.columns || Number(env.COLUMNS) || 80);

// Draws until the returned function is called. The alternate screen leaves the user's scrollback untouched.
function startWatch(root, wanted, { stream = process.stdout, env = process.env, interval = REFRESH_MS } = {}) {
  let previous = null;
  let stopped = false;
  const draw = () => {
    let frame;
    try {
      frame = render(readState(root, wanted), { width: widthOf(stream, env), color: wantsColor(stream, env) });
    } catch (error) {
      return; // a file caught mid-write: keep the last frame and retry
    }
    if (frame === previous) return;
    previous = frame;
    stream.write(`\u001b[H\u001b[2J${frame}\n\n${clip('Ctrl+C para salir', widthOf(stream, env))}`);
  };
  stream.write('\u001b[?1049h\u001b[?25l');
  draw();
  const timer = setInterval(draw, interval);
  if (stream.on) stream.on('resize', draw);
  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (stream.off) stream.off('resize', draw);
    stream.write('\u001b[?25h\u001b[?1049l');
  };
}

module.exports = { readState, render, startWatch, wantsColor, widthOf };
