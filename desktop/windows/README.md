# Windows 军团版

目标为 Windows 10/11 x64，版本 0.87.0。共享当前军团网页、仿真 Worker 和 Node 房间服务；不包含旧 Godot 英雄冒险。Windows 大厅隐藏经典冒险入口，其他平台的入口保持原样。

## 使用

完整解压 `builds/windows/WanxiangLegion-v0.87.0-windows-x64.zip`，双击其中的 `WanxiangLegion.exe`。EXE 依赖同目录的 DLL、resources 等文件，不能单独分发。无需另装 Node.js，无需管理员身份。F11 切换全屏。

存档和设置位于 `%APPDATA%\WanxiangLegion` 的 Chromium 用户数据中。替换游戏文件夹不会移除这些数据；手机/macOS 存档不会自动同步，可通过作战记录导出、导入。不要删除用户数据目录来升级。

默认只监听 `127.0.0.1:19726`。游戏内开启局域网入口后才监听 `19727`，防火墙是否允许局域网通信由玩家决定；程序不修改防火墙规则。支持 WebGL2 的显卡和驱动是运行条件。

这是免安装 ZIP 包，未做发行者代码签名。macOS 交叉打包与结构检查不等同于 Windows 真机运行验收。

## 构建

需要 Node.js 22.12+、Python 3.11+，以及首次下载 Electron 时的网络连接。项目根目录执行：

```sh
npm ci --prefix web-art-lab
npm ci --prefix desktop/windows
python3 tools/build_windows.py
```

Windows 使用 `py tools/build_windows.py`。脚本固定 Electron 45.3.2、Packager 20.3.0，下载 Windows x64 运行时并重新构建网页，不依赖当前机器的浏览器。输出包含 Electron/Chromium 与 Three.js 许可证。

默认暂存目录 `work/windows-v087`，构建拒绝覆盖既有暂存 app 或发布 ZIP。重试时设置新的绝对 `WANXIANG_WINDOWS_OUTPUT`；同名发布 ZIP 需要先保留到其他路径。构建结果与 SHA256 写入暂存目录 `build-result.json`，ZIP 同目录另有 `.sha256` 文件。

## 验证

先完成网页构建，再运行：

```sh
npm test --prefix desktop/windows
node --test web-art-lab/test/desktop-bridge.test.js web-art-lab/test/desktop-server.test.js web-art-lab/test/save-network.test.js
python3 tools/verify_windows.py work/windows-v087/build-result.json
```

新增 11 项检查覆盖原生来源/主框架边界、预加载桥接、网络权限、关闭保存、失败保留、重复启动、端口占用，以及真实服务入口的启动、静态资源和退出。服务入口测试用 Node Worker 适配 Electron 父通道，外壳生命周期测试用 Electron 替身；这些不证明 Windows 原生窗口、UtilityProcess 或 GPU 已实测。服务测试使用 19726，请先退出本机正在运行的军团桌面版；不会替换已占用的服务。

结构验证检查 AMD64 PE、ZIP CRC、每个归档文件、共享网页/服务/源码逐字节一致、外壳来源哈希和许可证。Windows 仍需验收首次启动、WebGL2/Worker、部署移动、关闭后读档、存档导入导出、F11、双开和真实局域网互联。

## 外壳约定

`main.mjs` 启动 `shell.mjs`；独立 UtilityProcess 运行房间服务，避免权威仿真占用 Electron 主窗口线程。控制令牌仅经父子进程通道传递，不注入网页、不写就绪文件。服务由本应用启动和退出清理，端口占用时显示错误。

`preload.cjs` 只对内置主页面暴露固定消息桥。网页禁止 Node 集成，开启 sandbox/contextIsolation/webSecurity，禁用第三方导航、弹窗和 webview。网络权限只授予内置页面，设备等权限拒绝。窗口关闭调用现有 `wanxiangPrepareReturn()`，成功保存、离房和释放后退出；失败保留窗口。

实现依据：[Electron 安全说明](https://www.electronjs.org/docs/latest/tutorial/security)、[UtilityProcess](https://www.electronjs.org/docs/latest/api/utility-process)、[Session 权限接口](https://www.electronjs.org/docs/latest/api/session)、[Packager](https://electron.github.io/packager/main/)。
