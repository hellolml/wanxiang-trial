import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANNEL, RESULT_CHANNEL, ORIGIN, trustedURL, trustedSender, validMessage, networkPermission } from './policy.mjs';

const folder = dirname(fileURLToPath(import.meta.url));

export async function startShell({ app, BrowserWindow, ipcMain, dialog, utilityProcess }, { timeoutMs = 30000 } = {}) {
  app.setName('WanxiangLegion');
  app.setPath('userData', join(app.getPath('appData'), 'WanxiangLegion'));
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  let window = null, child = null, quitting = false, closing = false, pageReady = false, stopping = false;
  let controlToken = null, childExited = false;
  app.on('second-instance', () => {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show(); window.focus();
  });
  async function stop() {
    if (stopping) return;
    stopping = true; quitting = true;
    ipcMain.removeAllListeners(CHANNEL);
    if (child && !childExited) {
      await new Promise(resolve => {
        const timer = setTimeout(() => { child.kill(); resolve(); }, 3000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        child.postMessage('shutdown');
      });
    }
    app.quit();
  }
  async function closeWindow() {
    if (closing || quitting) return;
    closing = true;
    try {
      if (pageReady && !window.webContents.isDestroyed()) {
        const result = await window.webContents.executeJavaScript("typeof window.wanxiangPrepareReturn === 'function' ? window.wanxiangPrepareReturn() : false");
        if (result !== true) throw new Error('自动保存未完成，请回到游戏重试，或在作战记录中导出存档。');
        await stop();
      } else {
        const answer = await dialog.showMessageBox(window, { type: 'warning', buttons: ['留在游戏', '退出'], defaultId: 0, cancelId: 0,
          title: '游戏尚未就绪', message: '游戏尚未加载完成或渲染进程已停止，无法确认本次进度已保存。是否退出？' });
        if (answer.response === 1) await stop();
      }
    } catch (error) {
      if (quitting || !window || window.isDestroyed()) return;
      await dialog.showMessageBox(window, { type: 'error', title: '保存并退出未完成', message: error.message, buttons: ['留在游戏'] });
    } finally { closing = false; }
  }
  app.on('before-quit', event => {
    if (!window || quitting) return;
    event.preventDefault(); void closeWindow();
  });
  await app.whenReady();
  try {
    await new Promise((resolve, reject) => {
      child = utilityProcess.fork(join(folder, 'service.mjs'), [], { serviceName: 'Wanxiang room service', stdio: 'ignore' });
      const timer = setTimeout(() => reject(new Error('本地服务启动超时。')), timeoutMs);
      child.once('exit', () => { clearTimeout(timer); childExited = true; controlToken = null; reject(new Error('游戏本地服务意外退出。'));
        if (window && !quitting) { dialog.showErrorBox('本地服务已停止', '请保存或导出当前战局后退出并重新启动游戏。'); } });
      child.on('message', message => {
        if (message?.type === 'error') { clearTimeout(timer); reject(new Error(message.reason)); }
        if (message?.type === 'ready' && message.origin === ORIGIN && typeof message.controlToken === 'string') {
          clearTimeout(timer); controlToken = message.controlToken; resolve();
        }
      });
    });
    window = new BrowserWindow({ width: 1440, height: 900, minWidth: 960, minHeight: 600,
      title: '万象军团', backgroundColor: '#101a20', show: false, autoHideMenuBar: true,
      webPreferences: { preload: join(folder, 'preload.cjs'), nodeIntegration: false, contextIsolation: true,
        sandbox: true, webSecurity: true, backgroundThrottling: true, spellcheck: false },
    });
    window.removeMenu();
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat) {
        event.preventDefault(); window.setFullScreen(!window.isFullScreen());
      }
    });
    const session = window.webContents.session;
    session.setPermissionRequestHandler((contents, permission, callback, details) => {
      callback(details?.isMainFrame !== false && networkPermission(permission, contents, window, details?.requestingUrl));
    });
    session.setPermissionCheckHandler((contents, permission, requestingOrigin) => networkPermission(permission, contents, window, requestingOrigin));
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    for (const eventName of ['will-navigate', 'will-redirect', 'will-frame-navigate']) {
      window.webContents.on(eventName, (event, url) => {
        const target = typeof url === 'string' ? url : event.url;
        if (!trustedURL(target)) event.preventDefault();
      });
    }
    window.webContents.on('will-attach-webview', event => event.preventDefault());
    window.webContents.on('render-process-gone', () => {
      pageReady = false;
      dialog.showErrorBox('游戏画面已停止', '渲染进程已退出。请关闭后重新启动游戏，作战记录中的已有存档会保留。');
    });
    window.on('close', event => { if (!quitting) { event.preventDefault(); void closeWindow(); } });
    window.on('closed', () => { window = null; if (!stopping) void stop(); });
    ipcMain.on(CHANNEL, async (event, message) => {
      if (!trustedSender(event, window) || !validMessage(message) || quitting) return;
      if (message.type === 'ready') { pageReady = true; return; }
      if (message.type === 'return') { if (pageReady) await stop(); return; }
      if (message.type === 'route') return;
      if (!pageReady || closing) return;
      let result;
      try {
        if (message.type === 'heroAdventure') result = { ok: false, reason: 'Windows 军团版不包含经典冒险。' };
        else {
          if (!controlToken) throw new Error('本地服务未运行。');
          const response = await fetch(`${ORIGIN}/api/desktop/lan`, { method: 'POST',
            headers: { authorization: `Bearer ${controlToken}`, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10000) });
          result = await response.json();
        }
      } catch (error) { result = { ok: false, reason: error.message }; }
      if (trustedSender(event, window) && !quitting) event.sender.send(RESULT_CHANNEL, message.requestId, result);
    });
    await window.loadURL(`${ORIGIN}/`);
    window.show();
  } catch (error) {
    dialog.showErrorBox('万象军团启动失败', error.message);
    await stop();
  }
}
