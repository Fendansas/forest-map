/*
 * Cloudflare Worker — мини-база данных для «Мастер леса».
 *
 * Настройка в дашборде Cloudflare:
 *   1. Storage & Databases -> KV -> создать namespace (например, forest-db).
 *   2. Workers & Pages -> создать Worker -> Edit code -> вставить этот файл -> Deploy.
 *   3. Settings -> Bindings -> Add -> KV namespace, Variable name: DB, выбрать namespace.
 *   4. (Необязательно) Settings -> Variables and Secrets -> Secret API_TOKEN.
 *
 * API:
 *   GET /db  -> вернуть сохранённый JSON (или "{}")
 *   PUT /db  -> сохранить JSON (тело запроса)
 */
export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (env.API_TOKEN && request.headers.get('Authorization') !== 'Bearer ' + env.API_TOKEN) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...cors, 'Content-Type': 'application/json' }
      });
    }

    if (!env.DB) {
      return new Response(JSON.stringify({ error: 'KV namespace "DB" is not bound' }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' }
      });
    }

    const url = new URL(request.url);

    if (url.pathname === '/db' && request.method === 'GET') {
      const data = await env.DB.get('state');
      return new Response(data || '{}', {
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }

    if (url.pathname === '/db' && request.method === 'PUT') {
      const body = await request.text();
      if (body.length > 10 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'Payload too large' }), {
          status: 413,
          headers: { ...cors, 'Content-Type': 'application/json' }
        });
      }
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch (e) {
        return new Response(JSON.stringify({ error: 'Invalid JSON' }), {
          status: 400,
          headers: { ...cors, 'Content-Type': 'application/json' }
        });
      }
      if (!parsed || !Array.isArray(parsed.plots)) {
        return new Response(JSON.stringify({ error: 'Expected object with plots array' }), {
          status: 400,
          headers: { ...cors, 'Content-Type': 'application/json' }
        });
      }
      await env.DB.put('state', JSON.stringify(parsed));
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...cors, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ ok: true, hint: 'Use GET/PUT /db' }), {
      status: url.pathname === '/' ? 200 : 404,
      headers: { ...cors, 'Content-Type': 'application/json' }
    });
  }
};
