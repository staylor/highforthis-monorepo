import { afterEach, describe, expect, it, vi } from 'vitest';

describe('getBucket', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Without one, the client looks for the project it's running in, and fails outside Google Cloud
  it("gives the client its project's ID, from the service account's address", async () => {
    vi.stubEnv('GCS_CLIENT_EMAIL', 'uploads@my-project.iam.gserviceaccount.com');
    vi.resetModules();
    const { getBucket } = await import('../adapter.ts');

    const bucket = await getBucket();

    expect(bucket.name).toBe('test');
    expect(bucket.storage.projectId).toBe('my-project');
  });
});
