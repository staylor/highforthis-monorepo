const wpPattern = /^\/(?:wp-|xmlrpc\.php|\.env)/i;

/** Whether a request pathname looks like a WordPress or `.env` scanner probe. */
export function isWordPressProbe(pathname: string): boolean {
  return wpPattern.test(pathname);
}

/** Router middleware that turns WordPress and `.env` scanner probes away with 403. */
export function rejectWordPress(): <TContext extends { url: URL }>(
  context: TContext,
  next: () => Response | Promise<Response>
) => Response | Promise<Response> {
  return (context, next) =>
    isWordPressProbe(context.url.pathname) ? new Response(null, { status: 403 }) : next();
}
