import { createDesktopServer } from './web/server/desktop.js';
import { fileURLToPath } from 'node:url';

const service = createDesktopServer({ staticDir: fileURLToPath(new URL('./web/dist', import.meta.url)) });
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await service.close();
  process.exit(0);
}
process.parentPort.on('message', event => {
  if (event.data === 'shutdown') stop().catch(() => process.exit(1));
});
try {
  const ready = await service.start();
  process.parentPort.postMessage({ type: 'ready', ...ready });
} catch (error) {
  process.parentPort.postMessage({ type: 'error', reason: error.code === 'EADDRINUSE'
    ? '本机端口 19726 已被占用，请先关闭其他军团版本再重试。' : '游戏本地服务启动失败。' });
  process.exitCode = 1;
}
