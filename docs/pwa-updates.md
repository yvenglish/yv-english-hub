# PWA updates

The root app worker remains in `autoUpdate` mode. Registration starts immediately, checks the server on registration and on focus/pageshow/online/visibility changes, and checks every five minutes while visible. Requests are throttled/coalesced, skipped while offline/hidden/installing, and failures leave the current app usable. Only the root registration supplied by `virtual:pwa-register` is updated.

The plugin's `onNeedReload` callback owns reload requests. The old unconditional `controllerchange` listener is removed, avoiding an unnecessary first-install reload and competing reload handlers. Duplicate update events cause at most one reload. The app waits while a field is focused, media is playing, or a production task, library response or Voice Lab recording has unfinished work. It retries applying the pending update when the activity finishes or the page becomes idle again. No local storage, authentication data or push registration is cleared.

A server deployment cannot wake or forcibly replace a closed/offline app on every phone. Installed PWAs discover the published worker when online and opened/resumed; an older version may need one close/reopen to pick up this updater. Reinstallation is not required. Native notification delivery configuration is independent of PWA version updates.

Validation: `npm test`, `npm run build`, `npm run lint`, plus `CHROMIUM_PATH=/path/to/chromium npm run test:pwa`. The PWA integration test builds two separate fixtures with the real Vite PWA plugin and uses an actual Chromium service worker to verify upgrade, deferred reload, offline reopening and preservation of a separate messaging registration and local data. It never uses production credentials or sends messages.
