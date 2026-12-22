// WordPress, PHP, SQL, YAML, and any file or folder whose name starts with a dot but /.well-known.
// Nothing on the site or in the API has an address like these.
const probe =
  /^\/(?:wp-|(?:config|secrets)\.json$)|\/\.(?!well-known(?:\/|$))|\.(?:php|sql|ya?ml)(?![a-z0-9-])/i;

/** Whether a request's pathname is one that only a scanner looking for a way in asks for. */
export const isProbe = (pathname: string) => probe.test(pathname);

/** Router middleware that turns scanners' probes away with 403. */
export function rejectProbes(): <TContext extends { url: URL }>(
  context: TContext,
  next: () => Response | Promise<Response>
) => Response | Promise<Response> {
  return (context, next) =>
    isProbe(context.url.pathname) ? new Response(null, { status: 403 }) : next();
}
