import test from 'node:test';
import assert from 'node:assert/strict';
import { trustedURL, trustedSender, validMessage, networkPermission } from '../policy.mjs';

test('native IPC only accepts this window main frame at the exact loopback origin', () => {
  const mainFrame = { url: 'http://127.0.0.1:19726/' };
  const webContents = { mainFrame };
  const window = { webContents, isDestroyed: () => false };
  assert.equal(trustedSender({ sender: webContents, senderFrame: mainFrame }, window), true);
  assert.equal(trustedSender({ sender: webContents, senderFrame: { ...mainFrame } }, window), false);
  assert.equal(trustedSender({ sender: {}, senderFrame: mainFrame }, window), false);
  for (const value of ['http://localhost:19726/', 'https://127.0.0.1:19726/', 'http://127.0.0.1:19727/', 'file:///game', 'http://user@127.0.0.1:19726/', 'http://127.0.0.1.evil:19726/', 'invalid']) assert.equal(trustedURL(value), false, value);
  assert.equal(trustedSender({}, null), false);
});

test('messages validate request identifiers and routes before privileged dispatch', () => {
  for (const type of ['ready', 'return']) assert.equal(validMessage({ type }), true);
  assert.equal(validMessage({ type: 'route', entry: 'settings' }), true);
  assert.equal(validMessage({ type: 'route', entry: 'file:///tmp' }), false);
  for (const requestId of ['', null, 'a'.repeat(129), 1]) assert.equal(validMessage({ type: 'enableLAN', requestId }), false);
  assert.equal(validMessage({ type: 'enableLAN', requestId: 'lan-1' }), true);
  for (const value of [null, [], {}, { type: 'exec', requestId: '1' }]) assert.equal(validMessage(value), false);
});

test('network permissions support LAN rooms only for the bundled game; device permissions stay denied', () => {
  const webContents = {}, window = { webContents, isDestroyed: () => false };
  for (const permission of ['local-network', 'local-network-access', 'loopback-network']) {
    assert.equal(networkPermission(permission, webContents, window, 'http://127.0.0.1:19726'), true);
    assert.equal(networkPermission(permission, webContents, window, 'https://elsewhere.invalid'), false);
    assert.equal(networkPermission(permission, {}, window, 'http://127.0.0.1:19726'), false);
  }
  for (const permission of ['camera', 'media', 'geolocation', 'notifications']) assert.equal(networkPermission(permission, webContents, window, 'http://127.0.0.1:19726'), false);
});
