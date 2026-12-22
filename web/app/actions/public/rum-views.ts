/**
 * Whether a person is reading, as far as the browser says. Crawlers run a page's scripts too, and
 * were 19 of every 20 views recorded.
 */
export const isReader = ({ userAgent, webdriver }: Navigator) =>
  // Cubot makes phones
  !webdriver && !/(?<!cu)bot|spider|crawl|indexer|headless/i.test(userAgent);

/** Record every successful navigation, including those before the SDK is ready. */
export function trackViews(navigation: EventTarget | undefined, pathname: () => string) {
  const pending = [pathname()];
  let record: (path: string) => void = (path) => pending.push(path);
  const onNavigate = () => record(pathname());
  navigation?.addEventListener('navigatesuccess', onNavigate);
  return {
    start(report: (path: string) => void) {
      for (const path of pending) report(path);
      pending.length = 0;
      record = report;
    },
    stop() {
      navigation?.removeEventListener('navigatesuccess', onNavigate);
    },
  };
}
