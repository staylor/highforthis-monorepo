import type { Middleware } from 'remix/router';

import { isWordPressProbe } from '@highforthis/shared/probes';

export { isWordPressProbe };

export default function rejectWordPress(): Middleware {
  return (context, next) => {
    if (isWordPressProbe(context.url.pathname)) {
      return new Response(null, { status: 403 });
    }
    return next();
  };
}
