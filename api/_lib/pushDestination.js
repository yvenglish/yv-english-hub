// The same Firebase project serves two Hub origins. A device must open its own
// installed app, even when a different deployment runs the scheduler.
export function pushDestination(link, appUrl) {
  try {
    const url = new URL(link || '/', appUrl);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid link');
    return { absolute: url.href, local: url.pathname + url.search + url.hash };
  } catch { return { absolute: new URL('/', appUrl).href, local: '/' }; }
}
