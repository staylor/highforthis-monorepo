import { afterEach, describe, expect, it, vi } from 'vitest';

/** The environment as src/env.ts reads it, with these variables set */
async function readEnv(variables: Record<string, string>) {
  for (const [name, value] of Object.entries(variables)) {
    vi.stubEnv(name, value);
  }
  vi.resetModules();
  return (await import('#/env.ts')).default;
}

const key = '-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49\n-----END PRIVATE KEY-----\n';

describe('the private keys', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('have their line breaks, when a one-line variable writes them as \\n', async () => {
    const escaped = key.replaceAll('\n', '\\n');

    const env = await readEnv({ GCS_PRIVATE_KEY: escaped, APPLE_MUSIC_PRIVATE_KEY: escaped });

    expect(env.GCS_PRIVATE_KEY).toBe(key);
    expect(env.APPLE_MUSIC_PRIVATE_KEY).toBe(key);
  });

  it('are kept as they are with their line breaks', async () => {
    const env = await readEnv({ GCS_PRIVATE_KEY: key, APPLE_MUSIC_PRIVATE_KEY: key });

    expect(env.GCS_PRIVATE_KEY).toBe(key);
    expect(env.APPLE_MUSIC_PRIVATE_KEY).toBe(key);
  });
});
