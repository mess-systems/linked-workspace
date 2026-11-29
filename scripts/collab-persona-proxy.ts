// SPDX-License-Identifier: AGPL-3.0-only
type PersonaType = 'human' | 'agent';

type Options = {
  role: string;
  id: string;
  type: PersonaType;
  port: number;
  editorBase: string;
  syncHttpBase: string;
  syncWsBase: string;
};

function parseArgs(argv: string[]): Options {
  const args = [...argv];
  if (args[0] === '--') args.shift();

  const opts: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (!key?.startsWith('--')) continue;
    const val = args[i + 1];
    if (!val || val.startsWith('--')) {
      throw new Error(`Missing value for ${key}`);
    }
    opts[key.slice(2)] = val;
    i++;
  }

  const role = opts.role ?? 'viewer';
  const id = opts.id ?? `${role}-user`;
  const typeRaw = opts.type ?? 'human';
  const type: PersonaType = typeRaw === 'agent' ? 'agent' : 'human';
  const port = Number(opts.port ?? 6179);
  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid --port value: ${String(opts.port ?? '')}`);
  }
  // Unified workspace serves HTTP + WebSocket on one port.
  const editorBase = opts.editorBase ?? 'http://127.0.0.1:8080';
  const syncHttpBase = opts.syncHttpBase ?? 'http://127.0.0.1:8080';
  const syncWsBase = opts.syncWsBase ?? 'ws://127.0.0.1:8080';

  return { role, id, type, port, editorBase, syncHttpBase, syncWsBase };
}

const options = parseArgs(process.argv.slice(2));

const personaHeaders = {
  'x-principal-id': options.id,
  'x-principal-role': options.role,
  'x-principal-type': options.type,
};

type WsData = {
  upstream?: WebSocket;
  pathWithQuery: string;
};

const server = Bun.serve<WsData>({
  hostname: '0.0.0.0',
  port: options.port,
  async fetch(req, srv) {
    const url = new URL(req.url);

    if (req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const upgraded = srv.upgrade(req, {
        data: { pathWithQuery: `${url.pathname}${url.search}` },
      });
      if (upgraded) return;
      return new Response('WebSocket upgrade failed', { status: 500 });
    }

    const upstreamBase =
      url.pathname.startsWith('/snapshot/') || url.pathname.startsWith('/whoami/')
        ? options.syncHttpBase
        : options.editorBase;
    const upstreamPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const upstream = new URL(`${upstreamPath}${url.search}`, upstreamBase);
    const headers = new Headers(req.headers);
    for (const [k, v] of Object.entries(personaHeaders)) headers.set(k, v);

    try {
      const res = await fetch(upstream, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body,
      });
      return new Response(res.body, {
        status: res.status,
        headers: res.headers,
      });
    } catch (err) {
      console.error('[persona-proxy] upstream HTTP proxy failed:', err);
      return new Response(JSON.stringify({ error: 'Proxy upstream unavailable' }), {
        status: 502,
        headers: { 'content-type': 'application/json' },
      });
    }
  },
  websocket: {
    open(ws) {
      const pathWithQuery = ws.data.pathWithQuery || '/arch-diagram-default';
      const upstreamUrl = new URL(pathWithQuery, options.syncWsBase);
      const upstream = new WebSocket(upstreamUrl, {
        headers: personaHeaders,
      });
      ws.data.upstream = upstream;

      upstream.binaryType = 'arraybuffer';
      upstream.onopen = () => {
        /* ready */
      };
      upstream.onmessage = (event) => {
        ws.send(event.data);
      };
      upstream.onclose = (event) => {
        ws.close(event.code, event.reason);
      };
      upstream.onerror = () => {
        ws.close(1011, 'Upstream websocket proxy error');
      };
    },
    message(ws, message) {
      const upstream = ws.data.upstream;
      if (!upstream || upstream.readyState !== WebSocket.OPEN) return;
      upstream.send(message);
    },
    close(ws) {
      const upstream = ws.data.upstream;
      if (!upstream) return;
      if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
        upstream.close(1000, 'Client disconnected');
      }
    },
  },
});

const openUrl = `http://127.0.0.1:${server.port}/?ws=ws://127.0.0.1:${server.port}`;
console.log(`[persona-proxy] listening on http://127.0.0.1:${server.port}`);
console.log(`[persona-proxy] principal=${options.type}:${options.id} role=${options.role}`);
console.log(`[persona-proxy] open: ${openUrl}`);
