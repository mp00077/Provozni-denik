import { createInterface } from 'node:readline';
import { hashPassword } from '../lib/auth.mjs';

if (!process.stdin.isTTY) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  console.log(await hashPassword(input.replace(/\r?\n$/, '')));
} else {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  process.stdout.write('Heslo (nejméně 12 znaků): ');
  // Readline čte vstup bez uložení hesla do historie shellu a bez jeho vykreslení.
  prompt._writeToOutput = () => {};
  const password = await new Promise((resolve) => prompt.once('line', resolve));
  prompt.close();
  console.log('\n' + (await hashPassword(password)));
}
