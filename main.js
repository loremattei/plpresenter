const { app, BrowserWindow, ipcMain, globalShortcut, session } = require('electron');
const path = require('path');

let configWindow = null;
let scrollerWindow = null;
let refreshTimer = null;

function restoreConfigWindow() {
  if (!configWindow || configWindow.isDestroyed()) return;

  if (configWindow.isMinimized()) {
    configWindow.restore();
  }

  // macOS fullscreen apps can live on a separate Space; briefly pinning helps
  // ensure the config window becomes visible and interactive again.
  if (process.platform === 'darwin') {
    configWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  configWindow.show();
  configWindow.moveTop();
  configWindow.focus();

  if (process.platform === 'darwin') {
    setTimeout(() => {
      if (configWindow && !configWindow.isDestroyed()) {
        configWindow.setVisibleOnAllWorkspaces(false);
      }
    }, 300);
  }
}

function createConfigWindow() {
  configWindow = new BrowserWindow({
    width: 520,
    height: 570,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  configWindow.loadFile(path.join(__dirname, 'renderer', 'config.html'));
  configWindow.setMenuBarVisibility(false);

  configWindow.on('closed', () => {
    configWindow = null;
    app.quit();
  });
}

function buildScrollScript(speed, cycle) {
  return `
    (function() {
      const SPEED = ${Number(speed)};
      const CYCLE = ${cycle ? 'true' : 'false'};
      const TICK_MS = 16;
      const PX_PER_TICK = SPEED * TICK_MS / 1000;
      const REWIND_SPEED = 3000; // px/s
      const REWIND_PX_PER_TICK = (REWIND_SPEED * TICK_MS) / 1000;
      let scrolling = true;
      let rewinding = false;
      let activeContainer = null;
      let lastContainerScanMs = 0;
      let accumulator = 0;

      function getWindowScrollState() {
        const docEl = document.documentElement;
        const body = document.body || { scrollHeight: 0 };
        const scrollHeight = Math.max(docEl.scrollHeight, body.scrollHeight);
        return {
          id: 'window',
          canScroll: scrollHeight > window.innerHeight + 2,
          top: window.scrollY,
          maxTop: Math.max(0, scrollHeight - window.innerHeight),
          scrollBy: function(px) { window.scrollBy(0, px); },
          scrollToTop: function() { window.scrollTo(0, 0); },
        };
      }

      function getElementState(el) {
        const style = window.getComputedStyle(el);
        const allowsVerticalScroll = (
          style.overflowY === 'auto' ||
          style.overflowY === 'scroll' ||
          style.overflowY === 'overlay'
        );
        const maxTop = el.scrollHeight - el.clientHeight;
        const canScroll = allowsVerticalScroll && maxTop > 2;
        return {
          id: el,
          canScroll: canScroll,
          top: el.scrollTop,
          maxTop: Math.max(0, maxTop),
          scrollBy: function(px) { el.scrollTop = Math.min(el.scrollTop + px, Math.max(0, maxTop)); },
          scrollToTop: function() { el.scrollTop = 0; },
        };
      }

      function findBestContainer() {
        const candidates = Array.from(document.querySelectorAll('*')).filter(function(el) {
          return el.clientHeight > 0;
        });
        let best = getWindowScrollState();

        for (const el of candidates) {
          const state = getElementState(el);
          if (!state.canScroll) continue;

          if (state.maxTop > best.maxTop) {
            best = state;
          }
        }

        return best;
      }

      setInterval(function() {
        if (!scrolling) return;
        const now = Date.now();
        const shouldRescan = !activeContainer || (now - lastContainerScanMs > 500);
        const latest = shouldRescan ? findBestContainer() : (
          activeContainer === 'window' ? getWindowScrollState() : getElementState(activeContainer)
        );
        if (shouldRescan) {
          lastContainerScanMs = now;
        }
        if (!latest.canScroll) return;
        activeContainer = latest.id;

        if (rewinding) {
          latest.scrollBy(-REWIND_PX_PER_TICK);
          if (latest.top <= 2) {
            latest.scrollToTop();
            rewinding = false;
            accumulator = 0;
          }
          return;
        }

        accumulator += PX_PER_TICK;
        const pxToScroll = Math.floor(accumulator);
        if (pxToScroll < 1) return;
        accumulator -= pxToScroll;
        latest.scrollBy(pxToScroll);

        const projectedTop = latest.top + PX_PER_TICK;
        const atBottom = projectedTop >= (latest.maxTop - 2);
        if (!atBottom) return;

        if (CYCLE) {
          rewinding = true;
          return;
        }

        scrolling = false;
      }, TICK_MS);
    })();
  `;
}

function createScrollerWindow(url, speed, cycle, refreshIntervalMs, zoom) {
  const isMac = process.platform === 'darwin';

  // Strip CSP headers so the injected scroll script is not blocked
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = Object.assign({}, details.responseHeaders);
    delete headers['content-security-policy'];
    delete headers['Content-Security-Policy'];
    callback({ responseHeaders: headers });
  });

  scrollerWindow = new BrowserWindow({
    show: false,
    fullscreen: !isMac,
    simpleFullscreen: isMac,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  scrollerWindow.setMenuBarVisibility(false);
  scrollerWindow.loadURL(url);

  scrollerWindow.once('ready-to-show', () => {
    if (!scrollerWindow || scrollerWindow.isDestroyed()) return;

    scrollerWindow.webContents.setZoomFactor(zoom / 100);
    scrollerWindow.show();
    scrollerWindow.focus();

    refreshTimer = setInterval(() => {
      if (!scrollerWindow || scrollerWindow.isDestroyed()) return;
      scrollerWindow.webContents.reload();
    }, refreshIntervalMs);

    if (!isMac) {
      if (configWindow && !configWindow.isDestroyed()) {
        configWindow.hide();
      }
      return;
    }

    // On macOS use simple fullscreen to avoid Space transition issues.
    scrollerWindow.setSimpleFullScreen(true);
    if (configWindow && !configWindow.isDestroyed()) {
      configWindow.hide();
    }
  });

  scrollerWindow.webContents.on('did-finish-load', () => {
    if (!scrollerWindow || scrollerWindow.isDestroyed()) return;
    scrollerWindow.webContents.executeJavaScript(buildScrollScript(speed, cycle));
  });

  scrollerWindow.on('closed', () => {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    session.defaultSession.webRequest.onHeadersReceived(null);
    globalShortcut.unregister('Escape');
    scrollerWindow = null;
    restoreConfigWindow();
  });

  globalShortcut.register('Escape', () => {
    if (!scrollerWindow || scrollerWindow.isDestroyed()) return;

    if (process.platform === 'darwin') {
      if (scrollerWindow.isSimpleFullScreen()) {
        scrollerWindow.setSimpleFullScreen(false);
        setTimeout(() => {
          if (scrollerWindow && !scrollerWindow.isDestroyed()) {
            scrollerWindow.close();
          }
        }, 120);
        return;
      }

      if (scrollerWindow.isFullScreen()) {
        scrollerWindow.once('leave-full-screen', () => {
          if (scrollerWindow && !scrollerWindow.isDestroyed()) {
            scrollerWindow.close();
          }
        });
        scrollerWindow.setFullScreen(false);
        return;
      }

      scrollerWindow.close();
      return;
    }

    scrollerWindow.close();
  });
}

ipcMain.on('get-version', (event) => {
  event.returnValue = app.getVersion();
});

ipcMain.handle('validate-and-start', async (_event, { url, speed, cycle, refreshInterval, zoom }) => {
  // Validate speed
  const speedNum = parseFloat(speed);
  if (!isFinite(speedNum) || speedNum < 1 || speedNum > 2000) {
    return { ok: false, error: 'Speed must be a number between 1 and 2000.' };
  }

  // Validate zoom
  const zoomNum = parseFloat(zoom);
  if (!isFinite(zoomNum) || zoomNum < 10 || zoomNum > 500) {
    return { ok: false, error: 'Zoom must be a number between 10 and 500.' };
  }

  // Validate refresh interval (minutes)
  const refreshIntervalNum = parseFloat(refreshInterval);
  if (!isFinite(refreshIntervalNum) || refreshIntervalNum < 1 || refreshIntervalNum > 1440) {
    return { ok: false, error: 'Refresh interval must be a number between 1 and 1440 minutes.' };
  }

  // Validate URL syntax
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, error: 'Invalid URL. Please enter a valid http or https URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http and https URLs are supported.' };
  }

  // Check reachability
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, { method: 'HEAD', signal: controller.signal });
    clearTimeout(timeout);
    // Any HTTP response means the server is reachable
    void response;
  } catch (err) {
    if (err.name === 'AbortError') {
      return { ok: false, error: 'URL did not respond within 5 seconds.' };
    }
    return { ok: false, error: `Could not reach URL: ${err.message}` };
  }

  // All good — launch scroller. Config window is hidden once scroller is visible.
  createScrollerWindow(url, speedNum, cycle, refreshIntervalNum * 60 * 1000, zoomNum);
  return { ok: true };
});

app.whenReady().then(() => {
  createConfigWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createConfigWindow();
    }
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
