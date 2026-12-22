import path from 'node:path';

function sameOrigin(url, allowedOrigin) {
  if (!allowedOrigin) return false;
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === new URL(allowedOrigin).origin;
  } catch {
    return false;
  }
}

export function hardenWebContents(contents, getServerOrigin, openExternal) {
  function openLink(url) {
    if (/^(https?:|mailto:)/i.test(url)) openExternal(url).catch(() => {});
  }

  contents.setWindowOpenHandler(({ url }) => {
    openLink(url);
    return { action: 'deny' };
  });

  // loadFile() loads the splash programmatically. Renderer navigations never need file access.
  contents.on('will-navigate', (event) => {
    if (sameOrigin(event.url, getServerOrigin())) return;
    event.preventDefault();
    openLink(event.url);
  });
  contents.on('will-redirect', (event) => {
    if (!sameOrigin(event.url, getServerOrigin())) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

export function configureSession(appSession, getServerOrigin, downloadsDir) {
  function allow(permission, details) {
    return (
      permission === 'clipboard-sanitized-write' &&
      details.isMainFrame &&
      sameOrigin(details.requestingUrl, getServerOrigin())
    );
  }
  appSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    callback(allow(permission, details));
  });
  appSession.setPermissionCheckHandler((_contents, permission, origin, details) => {
    return sameOrigin(origin, getServerOrigin()) && allow(permission, details);
  });

  appSession.on('will-download', (_event, item) => {
    item.setSaveDialogOptions({
      title: 'Save File',
      defaultPath: path.join(downloadsDir, item.getFilename()),
    });
  });
}
