import { getPool } from '../../../lib/db.mjs';
import { AppError } from '../../../lib/errors.mjs';
import { createJournal } from '../../../lib/journal.mjs';
import { checkOrigin, requireUser, login, cookie } from '../../../lib/auth.mjs';
import { exportCsv } from '../../../lib/csv.mjs';
import { buildInfo } from '../../../lib/build-info.mjs';
import { createAccounts } from '../../../lib/accounts.mjs';
import { authentik, authentikEnabled, authentikCallback } from '../../../lib/authentik.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const privateHeaders = { 'Cache-Control': 'no-store, private', Vary: 'Cookie' };
function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
}
async function body(request) {
  if (!request.headers.get('content-type')?.includes('application/json'))
    throw new AppError('Očekává se JSON.', 415);
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 16384) {
          await reader.cancel();
          throw new AppError('Požadavek je příliš velký.', 413);
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    const result = JSON.parse(raw);
    if (!result || Array.isArray(result) || typeof result !== 'object') throw new Error();
    return result;
  } catch {
    throw new AppError('Neplatný JSON.');
  }
}
async function handle(request) {
  try {
    const path = new URL(request.url).pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
    const method = request.method;
    if (method !== 'GET') checkOrigin(request);
    if (
      method === 'GET' &&
      authentikEnabled() &&
      ['authentik/start', 'authentik/callback'].includes(path)
    )
      return authentik(request, getPool());
    if (path === 'login' && method === 'POST') {
      const data = await body(request);
      // Reverzní proxy musí přepisovat X-Real-IP; Node naslouchá na loopbacku.
      const address = request.headers.get('x-real-ip');
      const result = await login(getPool(), data.username, data.password, address || 'unknown');
      return json({ user: result.user }, 200, { 'Set-Cookie': cookie(result.token) });
    }
    if (path === 'logout' && method === 'POST')
      return json({ ok: true }, 200, { 'Set-Cookie': cookie('', true) });
    if (path === 'session' && method === 'GET') {
      try {
        return json({ user: await requireUser(request), authentik: authentikEnabled() });
      } catch (error) {
        if (error.status === 401)
          return json({ error: error.message, authentik: authentikEnabled() }, 401);
        throw error;
      }
    }
    const user = await requireUser(request);
    const requireRole = (roles) => {
      if (!roles.includes(user.role)) throw new AppError('K této operaci nemáte oprávnění.', 403);
    };
    if (path === 'about' && method === 'GET') return json(await buildInfo());
    if (path === 'users') {
      requireRole(['admin']);
      const accounts = createAccounts(getPool());
      if (method === 'GET')
        return json({ users: await accounts.list(), callback: authentikCallback() });
      if (method === 'POST')
        return json({ user: await accounts.create(await body(request), user.username) }, 201);
    }
    const account = /^users\/([^/]+)$/.exec(path);
    if (account && ['DELETE', 'PATCH'].includes(method)) {
      requireRole(['admin']);
      let name;
      try {
        name = decodeURIComponent(account[1]);
      } catch {
        throw new AppError('Neplatné uživatelské jméno.');
      }
      if (method === 'PATCH')
        return json({
          user: await createAccounts(getPool()).setSubject(
            name,
            (await body(request)).authentik_sub,
            user.username,
          ),
        });
      await createAccounts(getPool()).remove(name, user.username);
      return json({ ok: true });
    }
    const journal = createJournal(getPool());
    if (path === 'visits' && method === 'GET') return json({ visits: await journal.list() });
    if (path === 'visits' && method === 'POST') {
      requireRole(['admin', 'operator']);
      return json({ visit: await journal.arrive(await body(request), user.username) }, 201);
    }
    const visit = /^visits\/([^/]+)\/(departure|correction|history)$/.exec(path);
    if (visit) {
      if (visit[2] === 'history' && method === 'GET')
        return json({ events: await journal.history(visit[1]) });
      requireRole(['admin', 'operator']);
      if (visit[2] === 'departure' && method === 'POST')
        return json({
          visit: await journal.depart(
            visit[1],
            user.username,
            request.body ? await body(request) : {},
          ),
        });
      if (visit[2] === 'correction' && method === 'PATCH')
        return json({ visit: await journal.correct(visit[1], await body(request), user.username) });
    }
    if (path === 'export' && method === 'GET')
      return new Response(exportCsv(await journal.list()), {
        headers: {
          ...privateHeaders,
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="provozni-denik.csv"',
        },
      });
    if (path === 'backup' && method === 'GET') {
      requireRole(['admin']);
      return new Response(JSON.stringify(await journal.backup(), null, 2), {
        headers: {
          ...privateHeaders,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="provozni-denik-zaloha.json"',
        },
      });
    }
    throw new AppError('Požadovaná operace neexistuje.', 404);
  } catch (error) {
    if (error instanceof AppError) return json({ error: error.message }, error.status);
    // Nezapisovat hesla, spojovací řetězce ani SQL parametry do logů.
    console.error('Operace evidence selhala.', { type: error?.name, code: error?.code });
    return json(
      {
        error:
          'Operace selhala. Zkontrolujte připojení a migrace databáze nebo kontaktujte správce.',
      },
      500,
    );
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
