import { createHmac } from 'node:crypto';
import * as oidc from 'openid-client';
import { getAccount } from './accounts.mjs';
import { cookie, createSession } from './auth.mjs';

const flowCookie = '__Host-denik_oidc';
const callback = '/api/authentik/callback';
export function authentikEnabled() {
  return Boolean(process.env.AUTHENTIK_ISSUER);
}

export function mappedUsername(subject, mapping) {
  if (
    !subject ||
    typeof subject !== 'string' ||
    !mapping ||
    Array.isArray(mapping) ||
    !Object.hasOwn(mapping, subject) ||
    typeof mapping[subject] !== 'string'
  )
    return null;
  return mapping[subject];
}

function redirect(location, verifier = '', session) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  headers.append(
    'Set-Cookie',
    `${flowCookie}=${verifier}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${verifier ? 300 : 0}`,
  );
  if (session) headers.append('Set-Cookie', cookie(session));
  return new Response(null, { status: 303, headers });
}

export async function authentik(request, pool, client = oidc) {
  const incoming = new URL(request.url);
  try {
    const {
      APP_ORIGIN,
      AUTHENTIK_ISSUER,
      AUTHENTIK_CLIENT_ID,
      AUTHENTIK_CLIENT_SECRET,
      AUTHENTIK_USERS_JSON,
    } = process.env;
    const issuer = new URL(AUTHENTIK_ISSUER);
    const origin = new URL(APP_ORIGIN);
    if (
      origin.protocol !== 'https:' ||
      issuer.protocol !== 'https:' ||
      !AUTHENTIK_CLIENT_ID ||
      !AUTHENTIK_CLIENT_SECRET
    )
      throw new Error();
    const mapping = JSON.parse(AUTHENTIK_USERS_JSON);
    const returning = incoming.pathname === callback;
    const verifier = returning
      ? (request.headers.get('cookie') || '')
          .split(';')
          .map((x) => x.trim())
          .find((x) => x.startsWith(flowCookie + '='))
          ?.slice(flowCookie.length + 1)
      : client.randomPKCECodeVerifier();
    if (!verifier || !/^[\w-]{43,128}$/.test(verifier)) return redirect('/?sso=failed');
    const derive = (label) => createHmac('sha256', verifier).update(label).digest('base64url');
    const state = derive('state'),
      nonce = derive('nonce');
    const target = new URL(callback, origin);
    if (returning) {
      if (incoming.searchParams.get('state') !== state) return redirect('/?sso=failed');
      if (incoming.searchParams.has('error')) return redirect('/?sso=manual');
    }
    const config = await client.discovery(issuer, AUTHENTIK_CLIENT_ID, AUTHENTIK_CLIENT_SECRET);
    client.enableNonRepudiationChecks(config);
    if (!returning) {
      const url = client.buildAuthorizationUrl(config, {
        redirect_uri: target.href,
        scope: 'openid',
        response_type: 'code',
        state,
        nonce,
        code_challenge: await client.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        ...(incoming.searchParams.get('silent') === '1' ? { prompt: 'none' } : {}),
      });
      return redirect(url.href, verifier);
    }
    target.search = incoming.search;
    const tokens = await client.authorizationCodeGrant(config, target, {
      pkceCodeVerifier: verifier,
      expectedState: state,
      expectedNonce: nonce,
      idTokenExpected: true,
    });
    const username = mappedUsername(tokens.claims()?.sub, mapping);
    const account = username && (await getAccount(pool, username));
    if (!account) return redirect('/?sso=denied');
    return redirect('/?sso=success', '', createSession(account));
  } catch {
    return redirect('/?sso=failed');
  }
}
