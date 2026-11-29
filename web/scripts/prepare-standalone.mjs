import { access, cp, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const webRoot = fileURLToPath(new URL('../', import.meta.url));

export async function prepareStandalone(root = webRoot) {
  const server = resolve(root, '.next/standalone/server.js');
  try {
    await access(server);
  } catch {
    throw new Error('Chybí standalone server. Nejprve ručně spusťte npm run build.');
  }
  await mkdir(resolve(root, '.next/standalone/.next'), { recursive: true });
  await cp(resolve(root, 'public'), resolve(root, '.next/standalone/public'), {
    recursive: true,
  });
  await cp(resolve(root, '.next/static'), resolve(root, '.next/standalone/.next/static'), {
    recursive: true,
  });
  await mkdir(resolve(root, '.next/standalone/generated'), { recursive: true });
  await cp(
    resolve(root, 'generated/build-info.json'),
    resolve(root, '.next/standalone/generated/build-info.json'),
  );
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await prepareStandalone();
  console.log('Standalone adresář je připraven pro Node.js server.');
}
