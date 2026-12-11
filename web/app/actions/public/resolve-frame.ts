import { defaultResolveFrame, type ResolveFrame } from 'remix/component';

/**
 * The response header the server puts on a page whose status says the request failed, 500 and
 * up, when the page is the answer to show all the same: a form's page again, with what was
 * entered and what went wrong.
 */
export const SHOW_PAGE = 'X-Show-Page';

// Where the server sent a form's post on to, by the form data that was posted
const sentOn = new WeakMap<FormData, string>();

/**
 * The address the server sent a form's post on to, for the form data Remix's navigation event
 * has. A post that was sent on was taken: what's left is to show the page it leads to.
 */
export const sentOnTo = (formData: FormData | undefined) => formData && sentOn.get(formData);

/**
 * Gets a page for Remix's navigation as Remix does, and shows a failure's page too when the
 * server says to.
 *
 * Remix turns away every answer of 500 and up, which leaves the page that's showing as it was.
 * That's right for a failure with nothing to show, or with someone else's page, such as a proxy's
 * when the server is down: showing that in place of a form would lose what was typed into it. But
 * a save that GraphQL failed comes back with 502 as the form's own page, and went unseen.
 */
export const resolveFrame: ResolveFrame = async (src, options) => {
  let answer: Response | undefined;
  try {
    return await defaultResolveFrame(src, options, {
      async fetch(url, init) {
        answer = await fetch(url, init);
        if (answer.redirected && answer.url && options?.formData) {
          sentOn.set(options.formData, answer.url);
        }
        return answer;
      },
    });
  } catch (error) {
    // Remix turns an answer away before it reads it, so the page is still there to show
    const isHtml = answer?.headers.get('Content-Type')?.toLowerCase().includes('text/html');
    if (answer?.headers.has(SHOW_PAGE) && isHtml && !answer.bodyUsed) {
      return answer;
    }
    throw error;
  }
};
