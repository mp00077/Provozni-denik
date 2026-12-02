import { createHash } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
function git(directory, args) {
  try {
    return execFileSync('git', args, {
      cwd: directory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}
export async function dependencyFingerprint(directory = root) {
  const hash = createHash('sha256').update(
    `${process.version}:${process.platform}:${process.arch}`,
  );
  for (const name of ['package.json', 'package-lock.json'])
    hash.update(await readFile(resolve(directory, name)));
  return hash.digest('hex');
}
export async function buildFingerprint(directory = root) {
  const hash = createHash('sha256').update(await dependencyFingerprint(directory));
  async function add(relative) {
    const path = resolve(directory, relative);
    if (!(await exists(path))) return;
    const { lstat } = await import('node:fs/promises');
    const stat = await lstat(path);
    if (stat.isSymbolicLink())
      throw new Error(`Build vstup nesmí být symbolický odkaz: ${relative}`);
    if (stat.isDirectory()) {
      for (const name of (await readdir(path)).sort()) await add(`${relative}/${name}`);
    } else {
      hash
        .update(relative)
        .update('\0')
        .update(await readFile(path));
    }
  }
  for (const name of ['app', 'components', 'lib', 'public', 'scripts', 'db/migrations'])
    await add(name);
  for (const name of (await readdir(directory)).sort()) {
    if (/^(?:next\.config\.|jsconfig\.|tsconfig\.|postcss\.config\.|\.env)/.test(name))
      await add(name);
  }
  hash.update(git(directory, ['rev-parse', 'HEAD']));
  hash.update(git(directory, ['describe', '--tags', '--abbrev=0', 'HEAD']));
  for (const [key, value] of Object.entries(process.env).sort()) {
    if (key.startsWith('NEXT_PUBLIC_') || key === 'NODE_ENV') hash.update(key).update(value || '');
  }
  return hash.digest('hex');
}
export async function needsBuild(directory = root) {
  for (const name of [
    '.next/BUILD_ID',
    '.next/standalone/server.js',
    '.next/static',
    'generated/build-info.json',
  ]) {
    if (!(await exists(resolve(directory, name)))) return true;
  }
  try {
    return (
      (await readFile(resolve(directory, '.next/denik-build.sha256'), 'utf8')).trim() !==
      (await buildFingerprint(directory))
    );
  } catch {
    return true;
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const command = process.argv[2];
  if (command === 'deps-check') {
    let previous = '';
    try {
      previous = (
        await readFile(resolve(root, 'node_modules/.denik-install.sha256'), 'utf8')
      ).trim();
    } catch {
      /* first install */
    }
    console.log(
      previous === (await dependencyFingerprint()) &&
        (await exists(resolve(root, 'node_modules/next/package.json')))
        ? 'ready'
        : 'install',
    );
  } else if (command === 'deps-mark') {
    await mkdir(resolve(root, 'node_modules'), { recursive: true });
    await writeFile(
      resolve(root, 'node_modules/.denik-install.sha256'),
      await dependencyFingerprint(),
    );
  } else if (command === 'build-check') console.log((await needsBuild()) ? 'build' : 'ready');
  else if (command === 'fingerprint') console.log(await buildFingerprint());
  else if (command === 'build-mark') {
    if ((await buildFingerprint()) !== process.argv[3])
      throw new Error('Zdroje se během buildu změnily. Spusťte start znovu.');
    await writeFile(resolve(root, '.next/denik-build.sha256'), process.argv[3]);
  } else throw new Error('Neznámý příkaz kontroly prostředí.');
}
