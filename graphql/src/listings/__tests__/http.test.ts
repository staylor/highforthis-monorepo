import { describe, expect, it, vi } from 'vitest';

import { publicLookup } from '../http.ts';

const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock('node:dns', () => ({ lookup }));

describe('the listings socket lookup', () => {
  const ipv4 = { address: '93.184.216.34', family: 4 };
  const ipv6 = { address: '2606:4700:4700::1111', family: 6 };

  function resolve(records: (typeof ipv4)[], all: boolean) {
    lookup.mockImplementationOnce((_host, _options, done) => done(null, records));
    const done = vi.fn();
    publicLookup('venue.example', { all }, done);
    return done;
  }

  it('passes checked addresses directly to the socket for single and dual-stack lookups', () => {
    expect(resolve([ipv4, ipv6], true)).toHaveBeenCalledWith(null, [ipv4, ipv6]);
    expect(resolve([ipv4], false)).toHaveBeenCalledWith(null, ipv4.address, 4);
  });

  it.each(['127.0.0.1', '10.0.0.1', '169.254.0.1', '::1', 'fc00::1', '::ffff:127.0.0.1'])(
    'refuses a DNS response containing the non-public address %s',
    (address) => {
      const record = { address, family: address.includes(':') ? 6 : 4 };
      expect(resolve([ipv4, record], true)).toHaveBeenCalledWith(expect.any(Error), []);
    }
  );
});
