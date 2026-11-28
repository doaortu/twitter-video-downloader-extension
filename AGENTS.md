# Agent notes

- Repos: downloader `~/personal/coding/chrome-extension/twitter-video-downloader-extension2`; viewer `~/personal/coding/chrome-extension/cmd-center-react`; post API `~/personal/coding/go/file-server-random`; native host `~/personal/coding/go/chrome-ext-native-msg`.
- Build: downloader `npm run build`; viewer `pnpm build`; Go `go build -o <binary> .`.
- Reload unpacked extension: open `chrome://extensions` via CDP and evaluate `chrome.developerPrivate.reload('<ext-id>', {failQuietly:true}, ...)`.
- Chrome 157 remote debugging requires a non-default `--user-data-dir`; copy `Local State` + `Default/{Preferences,Secure Preferences,Cookies,Local Storage,Session Storage}` to a temp profile to keep x.com login.
- Launch: `google-chrome --user-data-dir=<tmp> --remote-debugging-port=9222 --remote-allow-origins=* --load-extension=<dist>`.
- CDP evaluate: `node scripts/cdp-eval.mjs <port> x.com '<expression>'` (uses `Runtime.evaluate`, `returnByValue`).
- CDP helpers: `curl http://127.0.0.1:9222/json/list`; `Page.reload`; `Runtime.enable` + listen for `Runtime.consoleAPICalled`; `Browser.setDownloadBehavior` to test downloads.
- Always kill the temp Chrome and delete the temp profile when done; never use the user's live profile for remote debugging.
- X timeline uses `fetch`, not XHR: hook both `window.fetch` and `XMLHttpRequest.prototype.open`.
- X DOM: plain `<article>` (no `role`/`data-testid`); action bar is `div[role="group"]` with `[data-engagement-action]`; ignore the outer retweet wrapper and use the inner article.
- X API: media is `media_entities2`; text is `details.full_text`; date is `details.created_at_ms`; stats are `counts`; retweets use `legacy.retweeted_status_results`; instructions use `__typename` and `content.content.tweet_results`.
- Debug toggle is in the extension options page; it syncs to page `localStorage["tvd-debug"]`.
- Debug report: floating “TVD debug ⭳” button on x.com downloads JSON with cleaned HTML, `videoMap`, last 2 timeline responses, logs, and button state.
