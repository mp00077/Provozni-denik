import { pathToFileURL } from 'node:url';
import { prepareStandalone } from './prepare-standalone.mjs';

try {
  const server = await prepareStandalone();
  process.env.NODE_ENV = 'production';
  process.env.HOSTNAME ||= '127.0.0.1';
  process.env.PORT ||= '3000';
  await import(pathToFileURL(server).href);
} catch (error) {
  console.error(`Spuštění aplikace selhalo: ${error.message}`);
  process.exitCode = 1;
}
