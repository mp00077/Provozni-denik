import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
function git(...args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    }).trim();
  } catch {
    return null;
  }
}
export async function buildInfo() {
  try {
    return JSON.parse(await readFile(resolve(process.cwd(), 'generated/build-info.json'), 'utf8'));
  } catch {
    const built = process.env.NODE_ENV === 'production';
    return {
      author: 'Miroslav Pospíšil',
      website: 'https://mp00077.github.io',
      builtAt: null,
      gitTag: built ? null : git('describe', '--tags', '--abbrev=0', 'HEAD'),
      gitCommit: process.env.VERCEL_GIT_COMMIT_SHA || (built ? null : git('rev-parse', 'HEAD')),
      nodeVersion: process.version,
      version: '0.1.0',
    };
  }
}
