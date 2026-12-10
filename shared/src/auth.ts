// Human users: password login, 15-minute httpOnly session cookie, CSRF token, role checks.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { checkPassword, hashPassword, randomToken, sha256 } from './crypto.ts';
import type { Db } from './db.ts';
import { HttpError, env, limit } from './http.ts';

export const SESSION_MINUTES = 15;

export const AUTH_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY, password_hash TEXT NOT NULL, display_name TEXT NOT NULL,
    role TEXT NOT NULL, scope TEXT NOT NULL, scope_label TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, kind TEXT NOT NULL, subject TEXT NOT NULL, role TEXT NOT NULL,
    scope TEXT NOT NULL, display_name TEXT NOT NULL, scope_label TEXT NOT NULL,
    csrf TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
`;

export type Session = {
  subject: string;
  role: string;
  scope: string;
  display_name: string;
  scope_label: string;
  csrf: string;
  expires_at: Date;
};

export type Account = { username: string; display_name: string; role: string; scope: string; scope_label: string };

export async function seedAccounts(db: Db, accounts: Account[]): Promise<void> {
  const password = hashPassword(env('DEMO_PASSWORD'));
  for (const a of accounts) {
    await db.query(
      `INSERT INTO users (username, password_hash, display_name, role, scope, scope_label)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (username) DO UPDATE SET password_hash=$2, display_name=$3, role=$4, scope=$5, scope_label=$6`,
      [a.username, password, a.display_name, a.role, a.scope, a.scope_label],
    );
  }
}

function readCookie(req: FastifyRequest, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}

/** One cookie per portal, so nurse, registrar and parent can be signed in side by side. */
export function sessionKit(db: Db, options: { kind: string; path: string }) {
  const cookie = `br_${options.kind}`;
  const setCookie = (reply: FastifyReply, value: string, maxAge: number) => {
    const secure = env('COOKIE_SECURE', 'false') === 'true' ? '; Secure' : '';
    reply.header('set-cookie', `${cookie}=${value}; Path=${options.path}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`);
  };

  return {
    async create(reply: FastifyReply, s: { subject: string; role: string; scope: string; display_name: string; scope_label: string }) {
      const token = randomToken();
      const csrf = randomToken(18);
      await db.query('DELETE FROM sessions WHERE expires_at < now()');
      await db.query(
        `INSERT INTO sessions (token_hash, kind, subject, role, scope, display_name, scope_label, csrf, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now() + make_interval(mins => $9))`,
        [sha256(token), options.kind, s.subject, s.role, s.scope, s.display_name, s.scope_label, csrf, SESSION_MINUTES],
      );
      setCookie(reply, token, SESSION_MINUTES * 60);
      return { ...s, csrf };
    },

    /** 401 if not signed in, 403 if the CSRF token is wrong on a state-changing request. */
    async require(req: FastifyRequest, role?: string): Promise<Session> {
      const token = readCookie(req, cookie);
      if (!token) throw new HttpError(401, 'please sign in');
      const { rows } = await db.query<Session>(
        'SELECT subject, role, scope, display_name, scope_label, csrf, expires_at FROM sessions WHERE token_hash=$1 AND kind=$2 AND expires_at > now()',
        [sha256(token), options.kind],
      );
      const session = rows[0];
      if (!session) throw new HttpError(401, 'session expired, please sign in again');
      if (role && session.role !== role) throw new HttpError(403, 'your role does not allow this');
      if (req.method !== 'GET' && req.headers['x-csrf-token'] !== session.csrf) throw new HttpError(403, 'missing or wrong CSRF token');
      return session;
    },

    async destroy(req: FastifyRequest, reply: FastifyReply) {
      const token = readCookie(req, cookie);
      if (token) await db.query('DELETE FROM sessions WHERE token_hash=$1', [sha256(token)]);
      setCookie(reply, '', 0);
    },
  };
}

// Checked when the username does not exist, so both failures take the same time.
const NO_SUCH_USER = hashPassword(randomToken());

const loginBody = z.strictObject({ username: z.string().min(1).max(40), password: z.string().min(1).max(100) });

/** Adds POST login, GET me, POST logout under the given prefix and returns the session kit. */
export function staffAuth(app: FastifyInstance, db: Db, options: {
  prefix: string;
  role: string;
  kind: string;
  scopeLabelKm?: (scope: string) => string;
}) {
  const kit = sessionKit(db, { kind: options.kind, path: options.prefix.split('/').slice(0, 3).join('/') });
  const withScopeLabel = <T extends { scope: string }>(session: T) => options.scopeLabelKm
    ? { ...session, scope_label_km: options.scopeLabelKm(session.scope) }
    : session;

  app.post(`${options.prefix}/login`, { preHandler: limit(20) }, async (req, reply) => {
    const { username, password } = loginBody.parse(req.body);
    const { rows } = await db.query('SELECT * FROM users WHERE username=$1', [username]);
    const user = rows[0];
    const passwordOk = checkPassword(password, user?.password_hash ?? NO_SUCH_USER);
    if (!user || user.role !== options.role || !passwordOk) {
      throw new HttpError(401, 'wrong username or password');
    }
    return withScopeLabel(await kit.create(reply, {
      subject: user.username,
      role: user.role,
      scope: user.scope,
      display_name: user.display_name,
      scope_label: user.scope_label,
    }));
  });
  app.get(`${options.prefix}/me`, async (req) => withScopeLabel(await kit.require(req, options.role)));
  app.post(`${options.prefix}/logout`, async (req, reply) => {
    await kit.require(req);
    await kit.destroy(req, reply);
    return { ok: true };
  });

  return { require: (req: FastifyRequest) => kit.require(req, options.role) };
}
