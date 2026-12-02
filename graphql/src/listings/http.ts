const USER_AGENT = 'HighForThis/1.0 (+https://highforthis.com)';

export async function fetchText(url: string, source: string) {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    throw new Error(`${source} didn't respond (${(error as Error).message}).`);
  }
  if (!response.ok) {
    throw new Error(`${source} returned HTTP ${response.status}.`);
  }
  return response.text();
}
