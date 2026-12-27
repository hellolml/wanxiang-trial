import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { createDesktopBridge, desktopContext } from '../../../web-art-lab/src/rts/desktop-bridge.js';

const source = readFileSync(new URL('../preload.cjs', import.meta.url), 'utf8');
function preload({ origin = 'http://127.0.0.1:19726', isMainFrame = true } = {}) {
  const host = {}, sent = [], ipcRenderer = new EventEmitter();
  ipcRenderer.send = (...args) => sent.push(args);
  vm.runInNewContext(source, { require: () => ({ contextBridge: { exposeInMainWorld: (key, value) => { host[key] = value; } }, ipcRenderer }), process: { isMainFrame }, location: { origin } });
  return { host, sent, ipcRenderer };
}
test('isolated preload binds existing save and LAN protocol without exposing IPC or tokens', async () => {
  const fixture = preload();
  assert.equal(desktopContext(fixture.host).standalone, true);
  assert.equal(fixture.host.WanxiangDesktop.heroAdventure, false);
  assert.equal(fixture.host.WanxiangWindows.send, undefined);
  const calls = [];
  const bridge = createDesktopBridge({ host: fixture.host, prepareReturn: async () => calls.push('saved'), dispose: () => calls.push('disposed') });
  bridge.ready();
  const request = bridge.enableLAN();
  const message = fixture.sent.at(-1)[1];
  fixture.ipcRenderer.emit('wanxiang:result', {}, message.requestId, { ok: true, urls: ['http://10.0.0.2:19727/'] });
  assert.equal((await request).urls.length, 1);
  assert.equal(await bridge.prepareReturn(), true);
  assert.deepEqual(calls, ['saved', 'disposed']);
  assert.equal(fixture.sent.at(-1)[1].type, 'return');
});
test('preload is absent in subframes and foreign pages; arbitrary IPC is not forwarded', () => {
  assert.deepEqual(Object.keys(preload({ origin: 'https://evil.invalid' }).host), []);
  assert.deepEqual(Object.keys(preload({ isMainFrame: false }).host), []);
  const fixture = preload();
  fixture.host.WanxiangWindows.postMessage({ type: 'exec', command: 'anything' });
  assert.equal(fixture.sent.length, 0);
});
test('Windows save failure keeps runtime and does not send return', async () => {
  const fixture = preload();
  let disposed = false;
  const bridge = createDesktopBridge({ host: fixture.host, prepareReturn: async () => { throw new Error('quota'); }, dispose: () => { disposed = true; } });
  assert.equal(await bridge.prepareReturn(), false);
  assert.equal(disposed, false);
  assert.equal(fixture.sent.length, 0);
});
