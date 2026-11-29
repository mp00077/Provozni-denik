import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { prepareStandalone } from '../scripts/prepare-standalone.mjs';

const exec = promisify(execFile);

test('Standalone preparation reports a missing manual build', async () => {
  const root = await mkdtemp(join(tmpdir(), 'denik-start-'));
  try {
    await assert.rejects(prepareStandalone(root), /npm run build/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Production launcher loads configuration and prepares assets before starting server', async () => {
  const root = await mkdtemp(join(tmpdir(), 'denik-start-'));
  try {
    for (const dir of ['scripts', 'public', 'generated', '.next/static', '.next/standalone']) {
      await mkdir(join(root, dir), { recursive: true });
    }
    for (const name of ['start.mjs', 'prepare-standalone.mjs']) {
      await cp(new URL(`../scripts/${name}`, import.meta.url), join(root, 'scripts', name));
    }
    await writeFile(join(root, 'public/icon.txt'), 'icon');
    await writeFile(join(root, '.next/static/style.css'), 'body{}');
    await writeFile(join(root, 'generated/build-info.json'), '{"gitTag":"test"}');
    await writeFile(join(root, '.env.local'), 'HOSTNAME=127.0.0.1\nPORT=4321\n');
    await writeFile(
      join(root, '.next/standalone/server.js'),
      'console.log(JSON.stringify({host:process.env.HOSTNAME,port:process.env.PORT,mode:process.env.NODE_ENV}));',
    );
    const env = { ...process.env };
    delete env.HOSTNAME;
    delete env.PORT;
    const { stdout } = await exec(
      process.execPath,
      ['--env-file-if-exists=.env.local', 'scripts/start.mjs'],
      { cwd: root, env },
    );
    assert.deepEqual(JSON.parse(stdout), {
      host: '127.0.0.1',
      port: '4321',
      mode: 'production',
    });
    assert.equal(await readFile(join(root, '.next/standalone/public/icon.txt'), 'utf8'), 'icon');
    assert.equal(
      await readFile(join(root, '.next/standalone/.next/static/style.css'), 'utf8'),
      'body{}',
    );
    assert.equal(
      await readFile(join(root, '.next/standalone/generated/build-info.json'), 'utf8'),
      '{"gitTag":"test"}',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
