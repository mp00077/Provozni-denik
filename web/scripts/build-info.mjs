import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
function git(...args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}
const gitTag = git('describe', '--tags', '--abbrev=0', 'HEAD');
await mkdir(new URL('../generated/', import.meta.url), { recursive: true });
await writeFile(
  new URL('../generated/build-info.json', import.meta.url),
  JSON.stringify(
    {
      author: 'Miroslav Pospíšil',
      website: 'https://mp00077.github.io',
      builtAt: new Date().toISOString(),
      gitTag,
      gitCommit: process.env.VERCEL_GIT_COMMIT_SHA || git('rev-parse', 'HEAD'),
      nodeVersion: process.version,
      version: gitTag || 'bez verze',
    },
    null,
    2,
  ),
);
