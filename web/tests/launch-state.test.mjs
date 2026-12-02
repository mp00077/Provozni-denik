import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildFingerprint, needsBuild, dependencyFingerprint } from '../scripts/launch-state.mjs';

test('Build freshness detects changed/deleted inputs, configuration and missing artifacts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'denik-state-'));
  try {
    for (const dir of ['app', 'public', '.next/standalone', '.next/static', 'generated'])
      await mkdir(join(root, dir), { recursive: true });
    await writeFile(join(root, 'package.json'), '{}');
    await writeFile(join(root, 'package-lock.json'), '{}');
    await writeFile(join(root, 'app/page.jsx'), 'original');
    await writeFile(join(root, '.env.local'), 'PORT=3000');
    assert.equal(await needsBuild(root), true);
    for (const name of [
      '.next/BUILD_ID',
      '.next/standalone/server.js',
      'generated/build-info.json',
    ])
      await writeFile(join(root, name), 'fixture');
    const stamp = async () =>
      writeFile(join(root, '.next/denik-build.sha256'), await buildFingerprint(root));
    await stamp();
    assert.equal(await needsBuild(root), false);
    await writeFile(join(root, 'README.md'), 'Documentation does not require rebuild');
    assert.equal(await needsBuild(root), false);
    await writeFile(join(root, 'app/page.jsx'), 'changed');
    assert.equal(await needsBuild(root), true);
    await stamp();
    await rm(join(root, 'app/page.jsx'));
    assert.equal(await needsBuild(root), true);
    await stamp();
    await writeFile(join(root, '.env.local'), 'PORT=3001');
    assert.equal(await needsBuild(root), true);
    await stamp();
    const deps = await dependencyFingerprint(root);
    await writeFile(join(root, 'package-lock.json'), '{"updated":true}');
    assert.notEqual(await dependencyFingerprint(root), deps);
    assert.equal(await needsBuild(root), true);
    await stamp();
    await rm(join(root, '.next/standalone/server.js'));
    assert.equal(await needsBuild(root), true);
    assert.match(await readFile(join(root, '.next/denik-build.sha256'), 'utf8'), /^[a-f0-9]{64}$/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
