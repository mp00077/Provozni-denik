import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const nextPath = require.resolve('next/dist/bin/next');
process.argv = [
  process.execPath,
  nextPath,
  'dev',
  '--hostname',
  process.env.HOSTNAME || '127.0.0.1',
  '--port',
  process.env.PORT || '3000',
  ...process.argv.slice(2),
];
await import(pathToFileURL(nextPath).href);
