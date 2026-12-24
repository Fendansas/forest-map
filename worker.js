/*
 * Worker «forest-map»: статика сайта + вход по паролю + мини-БД в Cloudflare KV.
 *
 * Секреты (Settings -> Variables and secrets):
 *   APP_PASSWORD — пароль для входа (обязательно).
 * Привязки (wrangler.jsonc):
 *   ASSETS — папка ./public со статикой сайта;
 *   DB     — KV namespace для JSON-базы.
 */

const COOKIE_NAME = 'forest_auth';
const SESSION_TTL = 60 * 60 * 24 * 30; // 30 дней
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const encoder = new TextEncoder();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function safeEqualStrings(a, b) {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(a))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(b)))
  ]);
  return timingSafeEqualStr(toHex(ha), toHex(hb));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return toHex(sig);
}

async function makeSession(secret) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const sig = await sign('forest-auth:' + exp, secret);
  return exp + '.' + sig;
}

async function verifySession(value, secret) {
  if (!value) return false;
  const idx = value.indexOf('.');
  if (idx < 1) return false;
  const exp = value.slice(0, idx);
  const sig = value.slice(idx + 1);
  if (!/^\d+$/.test(exp)) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  const expected = await sign('forest-auth:' + exp, secret);
  return timingSafeEqualStr(sig, expected);
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch (e) {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

function loginPage(hasError) {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>Вход — Мастер леса</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      background: linear-gradient(135deg, #234a28 0%, #3a6a3a 100%);
      color: #1f2d1f; padding: 16px;
    }
    .card {
      width: 100%; max-width: 380px; background: #fff; border-radius: 12px;
      padding: 28px 24px; box-shadow: 0 10px 30px rgba(0,0,0,.25);
    }
    h1 { margin: 0 0 4px; font-size: 24px; color: #234a28; }
    p.sub { margin: 0 0 20px; color: #5f6f5f; font-size: 14px; }
    label { display: block; font-size: 13px; color: #3d4f3d; font-weight: 600; margin-bottom: 6px; }
    input[type=password] {
      width: 100%; padding: 10px 12px; font-size: 16px; border: 1px solid #cfdccc;
      border-radius: 8px; margin-bottom: 14px;
    }
    input[type=password]:focus { outline: none; border-color: #6fa46f; box-shadow: 0 0 0 3px rgba(47,125,50,.12); }
    button {
      width: 100%; padding: 11px 14px; font-size: 15px; font-weight: 600; cursor: pointer;
      background: #2f7d32; color: #fff; border: none; border-radius: 8px;
    }
    button:hover { background: #1f5d22; }
    .error {
      margin: 0 0 14px; padding: 9px 12px; border-radius: 8px; font-size: 13px;
      background: #fdebea; color: #b83d2b; border: 1px solid #efc9c3;
    }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/api/login">
    <h1>Мастер леса</h1>
    <p class="sub">Планирование участков и схема насаждений</p>
    ${hasError ? '<p class="error">Неверный пароль. Попробуйте ещё раз.</p>' : ''}
    <label for="password">Пароль</label>
    <input type="password" id="password" name="password" autocomplete="current-password" placeholder="Введите пароль" required autofocus>
    <button type="submit">Войти</button>
  </form>
</body>
</html>`;
}

function html(text, status = 200) {
  return new Response(text, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

async function handleLogin(request, secret) {
  let submitted = '';
  const contentType = request.headers.get('Content-Type') || '';
  try {
    if (contentType.includes('application/json')) {
      const data = await request.json();
      submitted = String((data && data.password) || '');
    } else {
      const form = await request.formData();
      submitted = String(form.get('password') || '');
    }
  } catch (e) {
    submitted = '';
  }

  const ok = await safeEqualStrings(submitted, secret);
  if (!ok) {
    return html(loginPage(true), 401);
  }

  const token = await makeSession(secret);
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/',
      'Set-Cookie': COOKIE_NAME + '=' + token + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' + SESSION_TTL,
      'Cache-Control': 'no-store'
    }
  });
}

async function handleDb(request, env) {
  if (!env.DB) return json({ error: 'KV namespace "DB" is not bound' }, 500);

  if (request.method === 'GET') {
    const data = await env.DB.get('state');
    return new Response(data || '{}', {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }

  if (request.method === 'PUT') {
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return json({ error: 'Payload too large' }, 413);
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      return json({ error: 'Invalid JSON' }, 400);
    }
    if (!parsed || !Array.isArray(parsed.plots)) {
      return json({ error: 'Expected object with plots array' }, 400);
    }
    await env.DB.put('state', JSON.stringify(parsed));
    return json({ ok: true });
  }

  return json({ error: 'Method not allowed' }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const secret = env.APP_PASSWORD;

    if (!secret) {
      return new Response('Ошибка настройки: секрет APP_PASSWORD не задан в Variables and secrets воркера.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }

    if (path === '/api/login' && request.method === 'POST') {
      return handleLogin(request, secret);
    }

    const authed = await verifySession(getCookie(request, COOKIE_NAME), secret);

    if (!authed) {
      if (path.startsWith('/api/')) {
        return json({ error: 'Unauthorized' }, 401);
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        return html(loginPage(false), 200);
      }
      return new Response('Unauthorized', { status: 401 });
    }

    if (path === '/api/logout') {
      return new Response(null, {
        status: 303,
        headers: {
          Location: '/',
          'Set-Cookie': COOKIE_NAME + '=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
          'Cache-Control': 'no-store'
        }
      });
    }

    if (path === '/api/db') {
      return handleDb(request, env);
    }

    if (path.startsWith('/api/')) {
      return json({ error: 'Not found' }, 404);
    }

    if (!env.ASSETS) {
      return new Response('ASSETS binding is not configured', { status: 500 });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    // Статику не кэшируем агрессивно, чтобы обновления подхватывались сразу
    const headers = new Headers(assetResponse.headers);
    headers.set('Cache-Control', 'no-cache');
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers
    });
  }
};
