import { packager } from '@electron/packager';
import { cp, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const folder = dirname(fileURLToPath(import.meta.url));
const root = resolve(folder, '../..');
const output = resolve(process.env.WANXIANG_WINDOWS_OUTPUT ?? join(root, 'work/windows-v087'));
const stage = join(output, 'app');
const version = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')).version;
try { await access(stage); throw new Error(`暂存目录已存在，请使用新的 WANXIANG_WINDOWS_OUTPUT：${stage}`); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const build = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: join(root, 'web-art-lab'), stdio: 'inherit', shell: process.platform === 'win32' });
if (build.status !== 0) throw new Error('游戏网页构建失败');
await mkdir(stage, { recursive: true });
for (const name of ['main.mjs', 'shell.mjs', 'preload.cjs', 'policy.mjs', 'service.mjs']) await cp(join(folder, name), join(stage, name));
await writeFile(join(stage, 'package.json'), JSON.stringify({ name: 'wanxiang-legion', productName: '万象军团', author: 'Wanxiang Trial project', version, type: 'module', main: 'main.mjs', private: true }));
for (const name of ['dist', 'server', 'src']) await cp(join(root, 'web-art-lab', name), join(stage, 'web', name), { recursive: true });
await writeFile(join(stage, 'web/package.json'), '{"type":"module","private":true}\n');
await mkdir(join(stage, 'licenses'));
await cp(join(root, 'web-art-lab/node_modules/three/LICENSE'), join(stage, 'licenses/Three-LICENSE.txt'));
const electronVersion = '45.3.2';
const paths = await packager({ dir: stage, out: join(output, 'package'), name: 'WanxiangLegion', executableName: 'WanxiangLegion',
  platform: 'win32', arch: 'x64', electronVersion, appVersion: version, buildVersion: version,
  asar: false, prune: false, overwrite: false, win32metadata: { ProductName: '万象军团', FileDescription: '万象军团 Windows 64 位军团版' } });
await writeFile(join(paths[0], '使用说明.txt'), '\ufeff万象军团 Windows 10/11 64 位军团版 v' + version + '\r\n\r\n完整解压此文件夹，再双击 WanxiangLegion.exe。请勿单独移动 EXE。无需安装 Node.js 或使用管理员身份。\r\n本包包含军团模式，不包含经典英雄冒险。\r\n存档和设置保存在 %APPDATA%\\WanxiangLegion；替换游戏文件夹不会删除存档。\r\n关闭窗口会先自动保存；保存失败请留在游戏处理，或从作战记录导出存档。\r\n默认离线可玩。联机时在游戏内手动开启局域网入口；如 Windows 防火墙询问，请根据所用网络选择是否允许。\r\n需要支持 WebGL2 的显卡与驱动。F11 切换全屏。\r\n本包未做发行者代码签名，尚未完成 Windows 真机验收。\r\n');
await writeFile(join(output, 'package-result.json'), JSON.stringify({ version, electronVersion, platform: 'win32', arch: 'x64', paths }, null, 2));
console.log(`Windows package: ${paths[0]}`);
