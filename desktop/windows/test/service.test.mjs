import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { mkdtemp, cp, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { createConnection } from 'node:net';

test('packaged service entry starts real rooms/static server and closes cleanly through parent channel', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'wanxiang-service-'));
  let worker;
  try {
    await cp(new URL('../service.mjs', import.meta.url), join(directory, 'service.mjs'));
    await symlink(fileURLToPath(new URL('../../../web-art-lab', import.meta.url)), join(directory, 'web'), 'junction');
    worker = new Worker(`const {parentPort}=require('node:worker_threads');process.parentPort={postMessage:value=>parentPort.postMessage(value),on:(name,handler)=>parentPort.on(name,data=>handler({data}))};import(${JSON.stringify(pathToFileURL(join(directory, 'service.mjs')).href)});`, { eval: true });
    const [ready] = await once(worker, 'message');
    assert.equal(ready.type, 'ready');
    assert.equal(ready.origin, 'http://127.0.0.1:19726');
    assert.equal(ready.controlToken.length > 30, true);
    const index = await fetch(ready.origin);
    assert.equal(index.status, 200);
    const html = await index.text();
    const script = html.match(/src="([^"]+\.js)"/)[1];
    assert.equal((await fetch(new URL(script, ready.origin + '/'))).status, 200);
    const unauthorized = await fetch(ready.origin + '/api/desktop/lan', { method: 'POST', body: '{}' });
    assert.equal(unauthorized.status, 403);
    const unavailableRoute = await fetch(ready.origin + '/api/desktop/missing', { headers: { authorization: 'Bearer ' + ready.controlToken } });
    assert.equal(unavailableRoute.status, 404);
    const exited = once(worker, 'exit');
    worker.postMessage('shutdown');
    assert.equal((await exited)[0], 0);
    await new Promise((resolve, reject) => {
      const socket = createConnection({ host: '127.0.0.1', port: 19726 });
      socket.once('connect', () => { socket.destroy(); reject(new Error('Service port was left open')); });
      socket.once('error', error => { assert.equal(error.code, 'ECONNREFUSED'); resolve(); });
    });
  } finally { await worker?.terminate(); await rm(directory, { recursive: true, force: true }); }
});
