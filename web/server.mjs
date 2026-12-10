// Serves the built React app and forwards /api/<system>/... to that system.
// Only /api/ paths are forwarded: the exchange (/r1) and /internal routes are never reachable from a browser.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const required = (name) => {
  if (!process.env[name]) throw new Error(`missing environment variable ${name}`);
  return process.env[name];
};

const targets = {
  gateway: required('GATEWAY_URL'),
  hospital: required('HOSPITAL_URL'),
  registry: required('REGISTRY_URL'),
  nsaf: required('NSAF_URL'),
  immunization: required('IMMUNIZATION_URL'),
};

const dist = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' };
const security = {
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
};

// Demo convenience: with DEMO_MODE=true the sign-in forms are filled in with the shared demo password.
// With DEMO_MODE off (the default) the password is never sent to a browser.
const demoMode = process.env.DEMO_MODE === 'true';
const demoBody = JSON.stringify(demoMode ? { demo: true, password: process.env.DEMO_PASSWORD ?? '' } : { demo: false });

createServer((req, res) => {
  const url = new URL(req.url, 'http://web'); // resolves any ../ before we look at the path
  const match = url.pathname.match(/^\/api\/([a-z-]+)\//);

  if (url.pathname === '/demo.json') {
    return res.writeHead(200, { ...security, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(demoBody);
  }

  if (match) {
    const target = Object.hasOwn(targets, match[1]) ? targets[match[1]] : undefined;
    if (!target) return res.writeHead(404).end();
    const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress ?? '' };
    delete headers.host;
    // 60 s: a hospital submission makes three exchange calls, each tried up to 3 times if a system is slow to wake.
    const upstream = request(new URL(url.pathname + url.search, target), { method: req.method, headers, timeout: 60_000 }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, { ...reply.headers, ...security });
      reply.pipe(res);
    });
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: `${match[1]} is not reachable right now` }));
    });
    return req.pipe(upstream);
  }

  let file = normalize(join(dist, url.pathname));
  if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(dist, 'index.html');
  res.writeHead(200, {
    ...security,
    'content-type': types[extname(file)] ?? 'application/octet-stream',
    'cache-control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}).listen(Number(required('PORT')), process.env.HOST ?? '0.0.0.0', () => console.log('web ready'));
