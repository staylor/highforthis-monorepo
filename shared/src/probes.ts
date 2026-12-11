const wpPattern = /^\/(?:wp-|xmlrpc\.php|\.env)/i;

/** Whether a request pathname looks like a WordPress or `.env` scanner probe. */
export function isWordPressProbe(pathname: string): boolean {
  return wpPattern.test(pathname);
}
