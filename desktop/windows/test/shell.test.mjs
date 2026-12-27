import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { startShell } from '../shell.mjs';
import { CHANNEL, ORIGIN } from '../policy.mjs';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture({ locked = true, startupError = false } = {}) {
  const app = new EventEmitter(), ipcMain = new EventEmitter(), child = new EventEmitter();
  const calls = [], dialogs = [], settings = {};
  Object.assign(app, { setName: value => { settings.name = value; }, setPath: (key, value) => { settings[key] = value; }, getPath: () => '/profile',
    requestSingleInstanceLock: () => locked, whenReady: async () => {}, quit: () => calls.push('quit') });
  Object.assign(child, { postMessage: message => { calls.push(message); queueMicrotask(() => child.emit('exit', 0)); }, kill: () => calls.push('kill') });
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super(); settings.window = this; settings.options = options;
      this.webContents = new EventEmitter();
      Object.assign(this.webContents, { mainFrame: { url: ORIGIN + '/' }, session: { setPermissionRequestHandler: handler => { settings.permissions = handler; }, setPermissionCheckHandler() {} },
        setWindowOpenHandler: handler => { settings.popups = handler; }, isDestroyed: () => false,
        executeJavaScript: async () => { calls.push('save'); return settings.saveResult ?? true; }, send: (...args) => calls.push(args) });
    }
    isDestroyed() { return false; }
    removeMenu() {}
    show() { calls.push('show'); }
    focus() { calls.push('focus'); }
    isMinimized() { return true; }
    restore() { calls.push('restore'); }
    async loadURL(url) { calls.push(url); }
  }
  const electron = { app, ipcMain, BrowserWindow: FakeWindow, utilityProcess: { fork: () => {
    queueMicrotask(() => child.emit('message', startupError ? { type: 'error', reason: 'occupied' } : { type: 'ready', origin: ORIGIN, controlToken: 'private-token' })); return child;
  } }, dialog: { showErrorBox: (...args) => dialogs.push(args), showMessageBox: async (_window, options) => { dialogs.push(options); return { response: settings.dialogResponse ?? 0 }; } } };
  return { electron, calls, dialogs, settings, async start() { await startShell(electron); }, send(message, frame = settings.window.webContents.mainFrame) {
    const event = { sender: settings.window.webContents, senderFrame: frame };
    ipcMain.emit(CHANNEL, event, message);
  } };
}
test('window close awaits save, terminates service, and quits; second instance focuses existing window', async () => {
  const state = fixture(); await state.start();
  assert.equal(state.settings.options.webPreferences.sandbox, true);
  assert.equal(state.settings.options.webPreferences.nodeIntegration, false);
  assert.equal(state.settings.userData, join('/profile', 'WanxiangLegion'));
  state.electron.app.emit('second-instance');
  assert.deepEqual(state.calls.slice(-3), ['restore', 'show', 'focus']);
  state.send({ type: 'ready' });
  let prevented = false;
  state.settings.window.emit('close', { preventDefault() { prevented = true; } });
  await settle();
  assert.equal(prevented, true);
  assert.deepEqual(state.calls.slice(-3), ['save', 'shutdown', 'quit']);
});
test('save failure leaves service and window alive; an unready window requires explicit exit', async () => {
  const state = fixture(); await state.start(); state.send({ type: 'ready' }); state.settings.saveResult = false;
  state.settings.window.emit('close', { preventDefault() {} }); await settle();
  assert.equal(state.calls.includes('shutdown'), false);
  assert.equal(state.dialogs.at(-1).title, '保存并退出未完成');
  const unready = fixture(); await unready.start();
  unready.settings.window.emit('close', { preventDefault() {} }); await settle();
  assert.equal(unready.calls.includes('quit'), false);
  unready.settings.dialogResponse = 1;
  unready.settings.window.emit('close', { preventDefault() {} }); await settle();
  assert.equal(unready.calls.includes('shutdown'), true);
});
test('foreign frames cannot quit the host; navigation and popups remain restricted', async () => {
  const state = fixture(); await state.start();
  state.send({ type: 'ready' }, { url: ORIGIN + '/' }); state.send({ type: 'return' }); await settle();
  assert.equal(state.calls.includes('quit'), false);
  assert.deepEqual(state.settings.popups(), { action: 'deny' });
  let prevented = false;
  state.settings.window.webContents.emit('will-navigate', { preventDefault() { prevented = true; } }, 'file:///tmp/secret');
  assert.equal(prevented, true);
  state.settings.permissions(null, 'camera', value => assert.equal(value, false));
});
test('occupied local port stops only its own child; second instance starts no service', async () => {
  const state = fixture({ startupError: true }); await state.start();
  assert.equal(state.settings.window, undefined);
  assert.equal(state.dialogs[0][1], 'occupied');
  assert.deepEqual(state.calls, ['shutdown', 'quit']);
  const duplicate = fixture({ locked: false }); await duplicate.start();
  assert.equal(duplicate.settings.window, undefined);
  assert.deepEqual(duplicate.calls, ['quit']);
});
