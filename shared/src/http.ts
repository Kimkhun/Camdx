import Fastify from 'fastify';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { log } from './mask.ts';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody: string;
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`missing environment variable ${name}`);
  return value;
}

export const demoMode = (): boolean => env('DEMO_MODE', 'false') === 'true';

/** Fixed-window limiter, kept in memory (one instance per service in this prototype). */
export function rateLimiter(max: number, windowMs = 60_000) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string): void => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    let slot = hits.get(key);
    if (!slot || slot.reset < now) hits.set(key, (slot = { count: 0, reset: now + windowMs }));
    if (++slot.count > max) throw new HttpError(429, 'too many requests, slow down');
  };
}

export const limit = (max: number) => {
  const check = rateLimiter(max);
  return async (req: FastifyRequest) => check(req.ip);
};

const healthChecks: (() => Promise<unknown>)[] = [];
/** Adds something /health must reach before it says "ok" (connectDb adds the database). */
export const addHealthCheck = (check: () => Promise<unknown>): void => {
  healthChecks.push(check);
};

export function createApp(name: string): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 32 * 1024, trustProxy: true });

  app.decorateRequest('rawBody', '');
  app.removeAllContentTypeParsers();
  // Only JSON is accepted. Cross-site HTML forms cannot send it, and the raw text is kept for signatures.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.rawBody = body as string;
    if (!body) return done(null, {});
    try {
      done(null, JSON.parse(body as string));
    } catch {
      done(new HttpError(400, 'invalid JSON'), undefined);
    }
  });

  const general = rateLimiter(1200);
  app.addHook('onRequest', async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-content-type-options', 'nosniff');
    if (req.url.startsWith('/api/')) general(req.ip);
  });

  app.addHook('onResponse', async (req, reply) => {
    if (reply.statusCode >= 400) log(name, `${req.method} ${req.url} -> ${reply.statusCode}`);
  });

  app.setErrorHandler((error: Error & { status?: number; statusCode?: number }, _req, reply: FastifyReply) => {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return reply.code(400).send({ error: `${issue.path.join('.') || 'body'}: ${issue.message}` });
    }
    const status = error.status ?? error.statusCode ?? 500;
    if (status >= 500) log(name, `error: ${error.stack ?? error.message}`);
    return reply.code(status).send({ error: status >= 500 ? 'internal error' : error.message });
  });

  // Also used to wake a service up: it answers only once its database answers too.
  app.get('/health', async (_req, reply) => {
    try {
      await Promise.all(healthChecks.map((check) => check()));
      return { ok: true };
    } catch {
      return reply.code(503).send({ ok: false });
    }
  });
  return app;
}

export async function start(app: FastifyInstance, name: string): Promise<void> {
  const port = Number(env('PORT'));
  await app.listen({ port, host: env('HOST', '0.0.0.0') });
  log(name, `listening on port ${port}`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0));
}

export const uuidParam = z.strictObject({ id: z.uuid() });
