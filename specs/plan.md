# plpresenter — Electron Auto-Scroll App

## Context
Cross-platform (macOS + Windows) Electron app that auto-scrolls a web page. The user configures a URL, scroll speed (px/s), and a cycle option, then the app goes fullscreen and scrolls the page continuously. Intended for presenter/kiosk use.

---

## Architecture

Two phases, two Electron windows:

1. **Config window** — standard BrowserWindow rendering `renderer/config.html`. User fills in URL, speed, cycle. On submit, IPC call to main validates and starts the scroller.
2. **Scroller window** — fullscreen BrowserWindow that loads the target URL directly. Main process injects a scrolling script after page load via `webContents.executeJavaScript`.

No `<webview>`, no BrowserView — loading the URL directly in a fullscreen window is simpler and avoids webview quirks.

---

## File Structure

```
plpresenter/
├── package.json          # deps + electron-builder config
├── main.js               # main process: windows, IPC, URL validation, script injection
├── preload.js            # context bridge for config renderer
└── renderer/
    ├── config.html       # config form UI
    └── config.js         # form logic + IPC calls
```

---

## Implementation Details

### `package.json`
- Dependencies: `electron`
- Dev dependencies: `electron-builder`
- Scripts: `start`, `build:mac`, `build:win`, `build` (both)
- `electron-builder` config:
  - `appId`: `com.loremattei.plpresenter`
  - Mac target: `dmg`
  - Win target: `nsis`
  - `files`: `main.js`, `preload.js`, `renderer/**`

### `main.js` — Main Process
1. **Config window**: `BrowserWindow` with `preload.js`, loads `renderer/config.html`
2. **IPC handler** `validate-and-start(data)`:
   - Validates `speed`: must be a positive number (1–2000)
   - Validates `url`: must parse as valid URL (http/https only)
   - Reachability check: `net.fetch(url, { method: 'HEAD' })` with 5s timeout. Accept any HTTP response (even 4xx) — only reject on network error.
   - On failure: return `{ ok: false, error: '...' }` to renderer
   - On success: return `{ ok: true }`, create scroller window
3. **Scroller window**:
   - `fullscreen: true`, `webPreferences: { contextIsolation: true, nodeIntegration: false }`
   - Strip CSP headers via `session.defaultSession.webRequest.onHeadersReceived` before loading the URL (allows script injection to work on pages with strict CSP)
   - Load target URL
   - On `did-finish-load`: inject scroll script via `webContents.executeJavaScript`
   - ESC key via `globalShortcut` to close scroller and restore config window

### Injected Scroll Script (template string in `main.js`)
```js
(function() {
  const SPEED = ${speed};       // px/s, passed from config
  const CYCLE = ${cycle};       // boolean
  const TICK_MS = 16;           // ~60fps
  const PX_PER_TICK = SPEED * TICK_MS / 1000;
  let scrolling = true;

  setInterval(function() {
    if (!scrolling) return;
    const atBottom = (window.scrollY + window.innerHeight) >= (document.documentElement.scrollHeight - 2);
    if (atBottom) {
      if (CYCLE) {
        window.scrollTo(0, 0);
      } else {
        scrolling = false;
      }
    } else {
      window.scrollBy(0, PX_PER_TICK);
    }
  }, TICK_MS);
})();
```

### `preload.js` — Context Bridge
```js
contextBridge.exposeInMainWorld('api', {
  validateAndStart: (data) => ipcRenderer.invoke('validate-and-start', data)
});
```

### `renderer/config.html` + `renderer/config.js`
- Form fields: URL (text input), Speed in px/s (number input, placeholder `100`), Cycle (checkbox), Start button
- On submit:
  1. Basic client-side check (non-empty, speed > 0)
  2. Show loading state ("Checking URL…")
  3. Call `window.api.validateAndStart({ url, speed, cycle })`
  4. On error: show inline error message, re-enable form
  5. On success: hide config window (main creates scroller)
- Minimal CSS — dark background, centered card layout

---

## ESC / Exit Behavior
- Config window is hidden (not closed) when scroller starts
- `globalShortcut.register('Escape', ...)`: if scroller window exists, close it and show config window
- On scroller window `closed` event: unregister shortcut, show config window

---

## URL Validation
- `new URL(input)` for syntax check — catches malformed URLs
- Only allow `http:` and `https:` protocols
- Reachability via `net.fetch` (Electron built-in, respects system proxy)

---

## Build & Cross-Platform
- `electron-builder` handles packaging; code signing via env vars (`CSC_LINK`, `WIN_CSC_LINK`)
- Mac: `dmg`, default arm64
- Win: NSIS installer, `perMachine: false`

---

## Verification
1. `npm install && npm start` — config window appears
2. Invalid URL → error shown
3. Unreachable URL → network error shown
4. Valid URL + speed + cycle=on → fullscreen, page scrolls, cycles at bottom
5. Valid URL + speed + cycle=off → fullscreen, page scrolls, stops at bottom
6. ESC → returns to config window
7. `npm run build:mac` → `.dmg` in `dist/`
8. `npm run build:win` → NSIS installer in `dist/`
