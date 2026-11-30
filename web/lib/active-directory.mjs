import { readFile } from 'node:fs/promises';
import { AppError } from './errors.mjs';

function errorDetail(error, password) {
  const parts = [error?.name, error?.code, error?.message];
  if (error?.cause && error.cause !== error) {
    parts.push(error.cause.code, error.cause.message);
  }
  let detail = parts
    .filter((value) => typeof value === 'string' || typeof value === 'number')
    .join(': ');
  for (const secret of [password, encodeURIComponent(password)].sort(
    (a, b) => b.length - a.length,
  )) {
    if (secret) detail = detail.split(secret).join('[skryto]');
  }
  return detail
    .replace(/(ldaps?:\/\/)[^\s/@]+@/gi, '$1[skryto]@')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .slice(0, 1200);
}

export async function authenticateAD(upn, password, createClient) {
  if (typeof password !== 'string' || !password || password.length > 1024) return false;
  let url;
  try {
    url = new URL(process.env.AD_LDAP_URL || '');
    if (
      !['ldap:', 'ldaps:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      !['', '/'].includes(url.pathname) ||
      url.search ||
      url.hash
    )
      throw new Error();
  } catch {
    throw new AppError(
      'Active Directory vyžaduje URL ldaps://dc.firma.cz:636 nebo ldap://dc.firma.cz:389.',
      503,
    );
  }
  let client;
  try {
    const options = {
      url: url.href,
      timeout: 8000,
      connectTimeout: 5000,
      strictDN: false,
      autoRebind: false,
    };
    if (url.protocol === 'ldaps:') {
      options.tlsOptions = {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        servername: url.hostname,
      };
      if (process.env.AD_CA_FILE) options.tlsOptions.ca = await readFile(process.env.AD_CA_FILE);
    }
    if (createClient) client = createClient(options);
    else {
      const { Client } = await import('ldapts');
      client = new Client(options);
    }
    await client.bind(upn, password);
    return true;
  } catch (error) {
    if (error.code === 49 || error.name === 'InvalidCredentialsError') return false;
    throw new AppError(
      `Ověření AD selhalo (${url.hostname}): ${errorDetail(error, password)}`,
      503,
    );
  } finally {
    if (client) await client.unbind().catch(() => {});
  }
}
