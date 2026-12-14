import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestProviderHostPermission } from './permissions';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestProviderHostPermission', () => {
  it('requests access only to the configured HTTPS origin', async () => {
    const request = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('chrome', { permissions: { request } });

    await requestProviderHostPermission('https://api.example.test/v1');

    expect(request).toHaveBeenCalledWith({
      origins: ['https://api.example.test/*'],
    });
  });

  it('rejects non-local HTTP provider URLs', async () => {
    const request = vi.fn();
    vi.stubGlobal('chrome', { permissions: { request } });

    await expect(
      requestProviderHostPermission('http://api.example.test/v1'),
    ).rejects.toThrow('Use an HTTPS provider URL');
    expect(request).not.toHaveBeenCalled();
  });
});
