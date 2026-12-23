/** Throw-away projects driven through the real CLI (never the repository itself). */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const CLI = path.join(REPO, 'bin', 'sdd.js');
const roots = [];

function tempProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-tmp-'));
  roots.push(root);
  const file = relative => path.join(root, relative);
  return {
    root,
    file,
    exists: relative => fs.existsSync(file(relative)),
    read: relative => fs.readFileSync(file(relative), 'utf8'),
    write(relative, text) {
      fs.mkdirSync(path.dirname(file(relative)), { recursive: true });
      fs.writeFileSync(file(relative), text, 'utf8');
    },
    run(...args) {
      const env = { ...process.env };
      delete env.SDD_PROJECT_ROOT;
      const result = spawnSync(process.execPath, [CLI, ...args], { cwd: root, env, encoding: 'utf8' });
      return { code: result.status, stdout: result.stdout, out: `${result.stdout}${result.stderr}` };
    }
  };
}

function cleanup() {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
}

const readRepo = relative => fs.readFileSync(path.join(REPO, relative), 'utf8').replace(/\r\n/g, '\n');

module.exports = { REPO, tempProject, cleanup, readRepo };
