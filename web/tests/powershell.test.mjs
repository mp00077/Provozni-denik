import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseEnv } from 'node:util';
const exec = promisify(execFile);

test(
  'Windows PowerShell passes UTF-8 setup secrets through stdin and protects an existing env file',
  { skip: process.platform !== 'win32', timeout: 30000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'denik-initialize-'));
    try {
      for (const dir of ['scripts', 'lib']) await mkdir(join(root, dir), { recursive: true });
      for (const name of ['powershell-common.ps1', 'launch-state.mjs', 'setup.mjs'])
        await cp(new URL(`../scripts/${name}`, import.meta.url), join(root, 'scripts', name));
      for (const name of ['passwords.mjs', 'errors.mjs'])
        await cp(new URL(`../lib/${name}`, import.meta.url), join(root, 'lib', name));
      const settings = {
        mode: 'existing',
        db: {
          host: '127.0.0.1',
          port: 5432,
          database: 'denik',
          user: 'denik',
          password: 'české-heslo-pg',
        },
        port: 3000,
        hostname: '127.0.0.1',
        origin: 'http://localhost:3000',
        username: 'správce',
        name: 'Žluťoučký správce',
        adminPassword: 'silné-české-heslo',
      };
      const command =
        '. ./scripts/powershell-common.ps1; [Console]::InputEncoding=New-Object System.Text.UTF8Encoding($false); $parsed=[Console]::In.ReadToEnd() | ConvertFrom-Json; $payload=@{}; $parsed.PSObject.Properties | ForEach-Object { $payload[$_.Name]=$_.Value }; Invoke-DenikSetup configure $payload';
      const configure = () =>
        new Promise((resolve, reject) => {
          const child = execFile(
            'powershell.exe',
            ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
            { cwd: root, timeout: 15000 },
            (error, stdout) => (error ? reject(error) : resolve(stdout)),
          );
          child.stdin.end(JSON.stringify(settings));
        });
      const output = await configure();
      assert.ok(!output.includes(settings.db.password));
      assert.ok(!output.includes(settings.adminPassword));
      const before = await readFile(join(root, '.env.local'), 'utf8');
      const env = parseEnv(before);
      assert.equal(JSON.parse(env.APP_USERS_JSON)[0].name, settings.name);
      assert.equal(decodeURIComponent(new URL(env.DATABASE_URL).password), settings.db.password);
      await assert.rejects(configure());
      assert.equal(await readFile(join(root, '.env.local'), 'utf8'), before);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test(
  'PowerShell production start builds only when needed and stops after failed build (fixture only)',
  { skip: process.platform !== 'win32', timeout: 90000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'denik-powershell-'));
    try {
      for (const dir of ['scripts', 'lib', 'app', 'node_modules/next'])
        await mkdir(join(root, dir), { recursive: true });
      await cp(new URL('../start.ps1', import.meta.url), join(root, 'start.ps1'));
      for (const name of ['powershell-common.ps1', 'launch-state.mjs', 'setup.mjs', 'dev.mjs'])
        await cp(new URL(`../scripts/${name}`, import.meta.url), join(root, 'scripts', name));
      for (const name of ['passwords.mjs', 'errors.mjs'])
        await cp(new URL(`../lib/${name}`, import.meta.url), join(root, 'lib', name));
      await writeFile(join(root, '.env.local'), "WEB_DATABASE_MODE='existing'\nPORT=3000\n");
      await writeFile(join(root, 'node_modules/next/package.json'), '{}');
      await writeFile(
        join(root, 'package.json'),
        JSON.stringify({
          type: 'module',
          scripts: {
            'db:migrate': 'node scripts/fixture.mjs migrate',
            build: 'node scripts/fixture.mjs build',
            start: 'node scripts/fixture.mjs start',
          },
        }),
      );
      await writeFile(join(root, 'package-lock.json'), '{}');
      await writeFile(join(root, 'app/page.jsx'), 'original');
      await writeFile(
        join(root, 'scripts/fixture.mjs'),
        `
      import {appendFile,mkdir,writeFile} from 'node:fs/promises';
      const action=process.argv[2];
      await appendFile('events.log', action+'\\n');
      if(action==='build') {
        if(process.env.FIXTURE_FAIL_BUILD) process.exit(7);
        for(const dir of ['.next/standalone','.next/static','generated']) await mkdir(dir,{recursive:true});
        for(const file of ['.next/BUILD_ID','.next/standalone/server.js','generated/build-info.json']) await writeFile(file,'fixture');
      }
    `,
      );
      await exec(process.execPath, ['scripts/launch-state.mjs', 'deps-mark'], { cwd: root });
      const run = (extra = [], env = process.env) =>
        exec(
          'powershell.exe',
          [
            '-NoProfile',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            join(root, 'start.ps1'),
            '-Mode',
            'Production',
            ...extra,
          ],
          { cwd: root, env, timeout: 25000 },
        );
      const events = async () =>
        (await readFile(join(root, 'events.log'), 'utf8')).trim().split(/\r?\n/);
      await run();
      assert.deepEqual(await events(), ['migrate', 'build', 'start']);
      await run();
      assert.deepEqual((await events()).slice(-2), ['migrate', 'start']);
      await writeFile(join(root, 'app/page.jsx'), 'changed');
      await run();
      assert.deepEqual((await events()).slice(-3), ['migrate', 'build', 'start']);
      await run(['-ForceBuild']);
      assert.deepEqual((await events()).slice(-3), ['migrate', 'build', 'start']);
      await assert.rejects(run(['-ForceBuild'], { ...process.env, FIXTURE_FAIL_BUILD: '1' }));
      assert.deepEqual((await events()).slice(-2), ['migrate', 'build']);
      await assert.rejects(readFile(join(root, '.next/denik-build.sha256')));
      await mkdir(join(root, 'node_modules/next/dist/bin'), { recursive: true });
      await writeFile(
        join(root, 'node_modules/next/dist/bin/next.js'),
        "require('node:fs').appendFileSync('events.log','dev:'+JSON.stringify(process.argv.slice(2))+'\\n');",
      );
      await writeFile(
        join(root, '.env.local'),
        "WEB_DATABASE_MODE='existing'\nPORT=3007\nHOSTNAME=0.0.0.0\n",
      );
      await exec(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          join(root, 'start.ps1'),
          '-Mode',
          'Development',
        ],
        { cwd: root, timeout: 25000 },
      );
      const last = (await events()).slice(-2);
      assert.equal(last[0], 'migrate');
      assert.equal(last[1], 'dev:["dev","--hostname","0.0.0.0","--port","3007"]');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
