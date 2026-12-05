import { graphqlFetch } from '#/lib/graphql.ts';

import type { PasskeyListResponse } from './types.ts';

export function passkeyApi(token: string, path: string, init?: RequestInit) {
  return graphqlFetch(`/auth/passkeys${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
}

/** Why a passkey request didn't succeed: what the endpoint said, and its status. */
export class PasskeyRequestError extends Error {
  name = 'PasskeyRequestError';
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Throws the endpoint's `error`, or a general message, when it didn't succeed. */
async function check(response: Response) {
  if (response.status === 204) {
    return undefined;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    throw new PasskeyRequestError(
      data.error ?? 'Passkey request failed',
      response.ok ? 502 : response.status
    );
  }
  return data;
}

export async function listPasskeys(token: string): Promise<PasskeyListResponse> {
  return check(await passkeyApi(token, ''));
}

export async function deletePasskey(token: string, formData: FormData) {
  const credentialId = formData.get('credentialId');
  if (typeof credentialId !== 'string' || !credentialId) {
    throw new PasskeyRequestError('Passkey ID is required', 400);
  }
  await check(
    await passkeyApi(token, `/${encodeURIComponent(credentialId)}`, { method: 'DELETE' })
  );
}
