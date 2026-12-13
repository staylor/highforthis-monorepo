import jsonwebtoken from 'jsonwebtoken';
import { ilike, lt, sql } from 'remix/data-table';
import type { Middleware } from 'remix/router';
import { z } from 'zod';

import { createRateLimiter } from '@highforthis/shared/rate-limit';

import type { UserWithRoles } from '#/context.ts';
import db from '#/database/db.ts';
import { matching } from '#/database/search.ts';
import { newId, sessions, sessionUser, userRoles, users } from '#/database/tables.ts';
import env from '#/env.ts';
import { AuthUser } from '#/http.ts';
import { passwordMatches } from '#/passwords.ts';

type JWTPayload = {
  userId: string;
  // The session the token belongs to. Tokens from before sessions were kept have none.
  sid?: string;
};

const SESSION_HOURS = 12;

/** Signs a token for a session that's already saved. */
export function signToken(userId: string, sessionId: string): string {
  return jsonwebtoken.sign({ userId, sid: sessionId }, env.TOKEN_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${SESSION_HOURS}h`,
  });
}

/**
 * Starts a session for the user and answers its token, which lasts 12 hours, or until they sign
 * out or their password changes.
 */
export function issueToken(user: Pick<UserWithRoles, 'id' | 'hash'>): Promise<string | null> {
  return db.transaction(async (tx) => {
    // A password or role change either commits before this check or revokes this session afterward.
    const { rows } = await tx.exec(sql`select hash from "User" where id = ${user.id} for share`);
    if (rows?.[0]?.hash !== user.hash) return null;
    if (!(await tx.count(userRoles, { where: { userId: user.id, name: 'admin' } }))) return null;

    const now = new Date();
    await tx.deleteMany(sessions, { where: lt('expiresAt', now) });
    const id = newId();
    await tx.create(sessions, {
      id,
      userId: user.id,
      expiresAt: new Date(now.getTime() + SESSION_HOURS * 60 * 60 * 1000),
    });
    return signToken(user.id, id);
  });
}

function verifiedPayload(token: string): JWTPayload | null {
  try {
    return jsonwebtoken.verify(token, env.TOKEN_SECRET, { algorithms: ['HS256'] }) as JWTPayload;
  } catch {
    // Invalid or expired
    return null;
  }
}

const authBodySchema = z.object({
  // Without the spaces a keyboard's autocomplete can leave around it
  email: z.string().trim().min(1),
  password: z.string().min(1),
});

// Sign-ins per email: 5 in 15 minutes, wherever they come from. Each is counted as it starts, and
// a success forgets the count, so it's failures that use them up.
const signIns = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });

// A password check holds the event loop while it runs, so they take turns, and only this many are
// in line at once: sign-ins with made-up emails can't start more. Nothing is counted across
// emails, which would let anyone use up every admin's sign-ins.
const MAXIMUM_PASSWORD_CHECKS = 10;
let passwordChecks = 0;
let lastPasswordCheck: Promise<unknown> = Promise.resolve();

/** Runs a password check once the ones before it are done. */
function inTurn<T>(check: () => Promise<T>): Promise<T> {
  passwordChecks += 1;
  const result = lastPasswordCheck.then(check).finally(() => {
    passwordChecks -= 1;
  });
  lastPasswordCheck = result.catch(() => {});
  return result;
}

function extractBearerToken(headers: Headers): string | null {
  const header = headers.get('authorization');
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

async function tokenUser(headers: Headers): Promise<UserWithRoles | null> {
  const token = extractBearerToken(headers);
  const payload = token ? verifiedPayload(token) : null;
  // A token is good only while its session is: signing out or a new password deletes it
  if (!payload?.userId || !payload.sid) {
    return null;
  }
  const session = await db.find(sessions, payload.sid, { with: { user: sessionUser } });
  if (!session?.user || session.userId !== payload.userId || session.expiresAt <= new Date()) {
    return null;
  }
  return session.user;
}

/** Puts the user the request's bearer token belongs to, if any, on `context.authUser`. */
export function jwt(): Middleware<{
  key: typeof AuthUser;
  value: UserWithRoles | null;
  property: 'authUser';
}> {
  return async (context, next) => {
    context.set(AuthUser, await tokenUser(context.headers), { property: 'authUser' });
    return next();
  };
}

/** `GET /auth/session`: the admin the request's token belongs to, behind `adminOnly()` */
export function sessionHandler({ admin }: { admin: UserWithRoles }): Response {
  return Response.json({ user: { id: admin.id, email: admin.email, name: admin.name } });
}

/** `POST /auth/signout`: ends the session the request's token belongs to, and only that one. */
export async function signOutHandler({
  authUser,
  headers,
}: {
  authUser: UserWithRoles | null;
  headers: Headers;
}): Promise<Response> {
  const token = extractBearerToken(headers);
  const sessionId = token ? verifiedPayload(token)?.sid : undefined;
  if (!authUser || !sessionId) {
    return Response.json({ error: 'Authentication required' }, { status: 401 });
  }
  await db.deleteMany(sessions, { where: { id: sessionId, userId: authUser.id } });
  return new Response(null, { status: 204 });
}

/**
 * `POST /auth`: a token for the right email and password. Every failure gets the same answer and
 * takes about as long, and an email with too many failures is turned away for a while.
 */
export async function authHandler({ body }: { body: unknown }): Promise<Response> {
  if (!env.PASSWORD_LOGIN_ENABLED) {
    return Response.json({ error: 'Password login is disabled' }, { status: 403 });
  }

  const parsed = authBodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Email and password are required' }, { status: 400 });
  }
  const { email, password } = parsed.data;

  // Turned away before it's counted, so a full line doesn't use up the email's sign-ins
  if (passwordChecks >= MAXIMUM_PASSWORD_CHECKS) {
    return Response.json(
      { error: 'Too many sign-ins at once. Try again in a moment.' },
      { status: 429, headers: { 'Retry-After': '1' } }
    );
  }

  // Sign-ins are counted by the email in lowercase, before the password is checked: counted
  // after, many sent at once would all be checked while the first waited for its answer
  const key = email.toLowerCase();
  if (!signIns.attempt(key)) {
    return Response.json(
      { error: 'Too many failed sign-ins. Try again later.' },
      { status: 429, headers: { 'Retry-After': String(signIns.retryAfter(key)) } }
    );
  }

  const user = await inTurn(async () => {
    // An email is a user's whatever its case, as mail is delivered. Postgres finds those, and also
    // takes a few letters for others, such as İ for i, where lowercase here keeps them apart. So
    // the email has to be the same in lowercase here too, which is what sign-ins are counted by:
    // otherwise typing İ for i would get an email five more tries. No two users' emails differ
    // only in case (see User.ts), and the oldest account would win if they did.
    const found = await db.findMany(users, {
      where: ilike('email', matching(email)),
      orderBy: ['createdAt', 'asc'],
    });
    const user = found.find((candidate) => candidate.email.toLowerCase() === key);
    // The whole password, however long: bcrypt reads its first 72 bytes, as it did when a longer
    // one was set, before new passwords had to fit in them (see validations.ts)
    const matches = await passwordMatches(password, user?.hash);
    return matches ? user : null;
  });
  const token = user && (await issueToken(user));
  if (!token) {
    return Response.json({ error: 'Wrong email or password' }, { status: 401 });
  }

  signIns.reset(key);
  return Response.json({ token });
}
