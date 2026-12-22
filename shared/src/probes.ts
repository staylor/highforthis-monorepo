// WordPress, PHP, SQL, YAML, and any file or folder whose name starts with a dot but /.well-known.
// Nothing on the site or in the API has an address like these.
const probe =
  /^\/(?:wp-|(?:config|secrets)\.json$)|\/\.(?!well-known(?:\/|$))|\.(?:php|sql|ya?ml)(?![a-z0-9-])/i;

/** Whether a request's pathname is one that only a scanner looking for a way in asks for. */
export const isProbe = (pathname: string) => probe.test(pathname);

/** Router middleware that answers scanners' probes with 403, and a URL with a NUL in it with 400. */
export function rejectProbes(): <TContext extends { url: URL }>(
  context: TContext,
  next: () => Response | Promise<Response>
) => Response | Promise<Response> {
  return (context, next) => {
    const { pathname, search } = context.url;
    // Postgres can't hold a NUL in text, so looking anything up by it fails
    if (`${pathname}${search}`.includes('%00')) return new Response(null, { status: 400 });
    return isProbe(pathname) ? new Response(null, { status: 403 }) : next();
  };
}
