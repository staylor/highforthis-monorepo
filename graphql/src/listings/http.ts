import { lookup } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';

import ipaddr from 'ipaddr.js';
import { Agent, fetch, type Response } from 'undici';

const USER_AGENT = 'HighForThis/1.0 (+https://highforthis.com)';
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const globalIPv6 = ipaddr.IPv6.parseCIDR('2000::/3');

/** Resolves at socket creation so TLS connects to one of the addresses we checked. */
export const publicLookup: LookupFunction = (host, options, callback) => {
  lookup(host, { ...options, all: true }, (error, records) => {
    if (error) return callback(error, []);
    const publicOnly =
      records.length > 0 &&
      records.every(({ address }) => {
        const ip = ipaddr.parse(address);
        return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || ip.match(globalIPv6));
      });
    if (!publicOnly) return callback(new Error('Listings require a public IP address'), []);
    if (options.all) return callback(null, records);
    callback(null, records[0].address, records[0].family);
  });
};

const listingsAgent = new Agent({ connect: { lookup: publicLookup } });

/** Whether a URL is an HTTPS page on a public DNS host */
export function isPublicHttpsUrl(raw: string): boolean {
  if (!URL.canParse(raw)) {
    return false;
  }
  const { protocol, hostname, username, password } = new URL(raw);
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  return (
    protocol === 'https:' &&
    !username &&
    !password &&
    host.includes('.') &&
    !host.endsWith('.local') &&
    !host.endsWith('.internal') &&
    isIP(host.replace(/^\[|\]$/g, '')) === 0
  );
}

/** Keeps an HTTP(S) URL for linking to, or null for anything else */
export function httpLinkUrl(raw?: string | null): string | null {
  if (!raw || !URL.canParse(raw)) {
    return null;
  }
  const { protocol, hostname, username, password } = new URL(raw);
  return (protocol === 'https:' || protocol === 'http:') && hostname && !username && !password
    ? raw
    : null;
}

async function readBoundedText(response: Response, source: string): Promise<string> {
  if (Number(response.headers.get('content-length')) > MAX_BYTES) {
    await response.body?.cancel();
    throw new Error(`${source} sent a response larger than 10 MB.`);
  }
  if (!response.body) {
    return '';
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) {
      throw new Error(`${source} sent a response larger than 10 MB.`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function fetchText(url: string, source: string) {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isPublicHttpsUrl(current)) {
      throw new Error(`${current} isn't a public HTTPS URL.`);
    }
    let response: Response;
    try {
      response = await fetch(current, {
        dispatcher: listingsAgent,
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'manual',
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      throw new Error(`${source} didn't respond (${(error as Error).message}).`);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error(`${source} redirected too many times.`);
      }
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`${source} returned HTTP ${response.status}.`);
    }
    return readBoundedText(response, source);
  }
  throw new Error(`${source} redirected too many times.`);
}
