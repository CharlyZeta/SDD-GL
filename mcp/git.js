/**
 * Runs git without letting the project choose which program that is (FIX-0019):
 * only absolute PATH folders outside the project are searched, and there is no shell.
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const WINDOWS = process.platform === 'win32';

function realPath(target) {
  try {
    return fs.realpathSync(target);
  } catch (error) {
    return null;
  }
}

function isInside(root, target) {
  const relative = path.relative(root, target);
  return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..';
}

// Absolute path of the git executable, or null when there is none to trust.
function findGit(root, env = process.env) {
  const project = path.resolve(root);
  const realProject = realPath(project) || project;
  const outside = target => !isInside(project, target) && !isInside(realProject, target);
  const key = WINDOWS ? Object.keys(env).find(name => name.toUpperCase() === 'PATH') : 'PATH';

  for (const entry of String(env[key] || '').split(path.delimiter)) {
    const folder = WINDOWS ? entry.replace(/"/g, '') : entry;
    if (!path.isAbsolute(folder) || !outside(path.resolve(folder))) continue;

    const realFolder = realPath(folder);
    if (!realFolder || !outside(realFolder)) continue;

    const candidate = path.join(realFolder, WINDOWS ? 'git.exe' : 'git');
    const executable = realPath(candidate);
    if (!executable || !outside(executable)) continue;

    try {
      if (!fs.statSync(executable).isFile()) continue;
      fs.accessSync(executable, fs.constants.X_OK);
      return candidate;
    } catch (error) {
      // Not runnable: keep looking.
    }
  }

  return null;
}

// Trimmed output of `git <args>` in the project; throws when git cannot answer.
function runGit(root, args, options = {}) {
  const git = findGit(root);
  if (!git) throw new Error('git no está en el PATH');
  return execFileSync(git, args, {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, ...options
  }).trim();
}

module.exports = { findGit, runGit };
