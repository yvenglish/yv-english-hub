# PWA updates

The root app worker remains in `autoUpdate` mode. Registration starts immediately, checks the server on registration and on focus/pageshow/online/visibility changes, and checks every five minutes while visible. Requests are throttled/coalesced, skipped while offline/hidden/installing, and failures leave the current app usable. Only the root registration supplied by `virtual:pwa-register` is updated.

The plugin's `onNeedReload` callback owns reload requests. The old unconditional `controllerchange` listener is removed, avoiding an unnecessary first-install reload and competing reload handlers. Duplicate update events cause at most one reload. The app waits while a field is focused, media is playing, or a production task, library response or Voice Lab recording has unfinished work. It retries applying the pending update when the activity finishes or the page becomes idle again. No local storage, authentication data or push registration is cleared.

A server deployment cannot wake or forcibly replace a closed/offline app on every phone. Installed PWAs discover the published worker when online and opened/resumed; an older version may need one close/reopen to pick up this updater. Reinstallation is not required. Native notification delivery configuration is independent of PWA version updates.

Validation: `npm test`, `npm run build`, `npm run lint`, plus `CHROMIUM_PATH=/path/to/chromium npm run test:pwa`. The PWA integration test builds two separate fixtures with the real Vite PWA plugin and uses an actual Chromium service worker to verify upgrade, deferred reload, offline reopening and preservation of a separate messaging registration and local data. It never uses production credentials or sends messages.

## Startup and installed navigation

Session validation always displays a loading screen. Profile authorization remains mandatory, but last-login tracking and streak maintenance no longer delay the first page. A transient profile-read failure offers retry without removing the saved Firebase session; missing/inactive profiles still sign out. Stale callbacks cannot restore a signed-out session. The previous extra four-second splash is removed, and external fonts no longer block initial rendering.

Installed mobile student pages use a full-height flex shell: header, independently scrolling content and a separate tab-bar row. The bar does not use viewport-fixed positioning in this mode, avoiding the iOS scrolling path that displaced it over the feed. Safe areas remain part of the shell. Browser/desktop scrolling retains the existing layout. Route changes and deck/player launches reset the correct scroll pane.

`npm run test:startup` runs the real AuthProvider with delayed/failed Firebase operations and a stalled font request, including retry, authorization and stale callbacks. `npm run test:ui` includes installed-mode geometry, touch scrolling, tab navigation, portrait/short/landscape-sized viewports and desktop fallback. These checks use Chromium; physical iOS elastic scrolling still requires a device confirmation.
