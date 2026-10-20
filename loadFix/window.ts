import { app, BrowserWindow, net, protocol, session } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { platformProfile } from './platform/registry';
import { APP_HOST, APP_SCHEME, DEVELOPMENT_ORIGIN, isAppUrl } from './platform/app-endpoints';

protocol.registerSchemesAsPrivileged([{
  scheme: APP_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
}]);

export function registerAssetProtocol(): void {
  protocol.handle(APP_SCHEME, (request) => {
    const requestUrl = new URL(request.url);
    if (!isAppUrl(requestUrl)) return new Response('Not found', { status: 404 });

    const rendererRoot = path.resolve(app.getAppPath(), 'dist/renderer');
    const pathname = decodeURIComponent(requestUrl.pathname);
    const assetPath = path.resolve(rendererRoot, `.${pathname === '/' ? '/index.html' : pathname}`);
    const relative = path.relative(rendererRoot, assetPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return new Response('Forbidden', { status: 403 });
    }

    return net.fetch(pathToFileURL(assetPath).href);
  });
}

export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    ...platformProfile.window,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false
    }
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    if (!details.url.startsWith('http')) {
      callback({ cancel: false });
      return;
    }

    let isDevelopmentOrigin = false;
    try {
      isDevelopmentOrigin = new URL(details.url).origin === DEVELOPMENT_ORIGIN;
    } catch {
      isDevelopmentOrigin = false;
    }
    callback({ cancel: app.isPackaged || !isDevelopmentOrigin });
  });

  if (app.isPackaged) {
    void window.loadURL(`${APP_SCHEME}://${APP_HOST}/`);
  } else {
    void window.loadURL(DEVELOPMENT_ORIGIN);
  }

  return window;
}
