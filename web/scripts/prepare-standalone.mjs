import { cp, mkdir } from 'node:fs/promises';
await mkdir('.next/standalone/.next', { recursive: true });
await cp('public', '.next/standalone/public', { recursive: true });
await cp('.next/static', '.next/standalone/.next/static', { recursive: true });
await mkdir('.next/standalone/generated', { recursive: true });
await cp('generated/build-info.json', '.next/standalone/generated/build-info.json');
console.log('Standalone adresář je připraven pro Node.js server.');
