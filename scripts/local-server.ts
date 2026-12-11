// Local API server for development (port 8888). The Vite dev server (port 5173) forwards /api here.
//   npm run dev        -> uses real AWS, reads secrets from .env
//   npm run dev:mock   -> no AWS at all: in-memory database, fake S3, fake AI
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mock = process.argv.includes('--mock');

// Tiny .env loader (KEY=VALUE per line, # comments). No extra package needed.
const envPath = resolve(process.cwd(), '.env');
if (!mock && existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
if (mock) {
  process.env.PARAKH_MOCK = '1';
  process.env.PROBE_KEY ||= 'local-probe-key';
  process.env.BOT_KEY ||= 'local-bot-key';
  process.env.BOT_WHATSAPP_NUMBER ||= '923000000000';
}
process.env.PUBLIC_SITE_URL ||= 'http://localhost:5173';

const { handle } = await import('../server/router');

const PORT = 8888;
createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
      else if (Array.isArray(v)) headers.set(k, v.join(', '));
    }
    const request = new Request(`http://localhost:${PORT}${req.url}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
    });
    const response = await handle(request);
    res.statusCode = response.status;
    response.headers.forEach((v, k) => res.setHeader(k, v));
    res.end(Buffer.from(await response.arrayBuffer()));
    console.log(`${req.method} ${req.url} -> ${response.status}`);
  } catch (err) {
    console.error(err);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: String(err) }));
  }
}).listen(PORT, () => {
  console.log(`Parakh API on http://localhost:${PORT}  (${mock ? 'MOCK mode: no AWS' : 'real AWS from .env'})`);
});
