# macOS 万象试炼单窗口主应用

从 v0.29 开始，`native/WanxiangRTS.swift` 是主应用。无参数启动直接打开 `lobby`，军团大厅、作战、兵种、基地科技、存档、联机和设置都在同一个 NSWindow 与 WKWebView 内切换。站内返回大厅只保存、暂停或离房，不销毁网页或窗口。它只装载内置 `http://127.0.0.1:19726` 页面。

宿主启动内置 Node 运行环境，Node 同时监控宿主 PID。系统关闭按钮、Command-W 和 Command-Q 先调用网页 `wanxiangPrepareReturn()` 保存并清理；收到 `return` 后退出原生应用及 Node。保存失败保留游戏。加载失败显示原生错误页，可以重试或退出，不会遗留看不见的应用。

八个入口为 `lobby`、`rts`、`practice`、`gallery`、`rooms`、`arsenal`、`saves`、`settings`。独立模式注入 `WanxiangDesktop.standalone=true`。可选 `route` 消息只更新状态诊断，不创建或关闭窗口。

只有明确点击“英雄冒险”才通过 `heroAdventure` 消息启动包内 `HeroAdventure/WanxiangHero.app`，参数是 `-- --hero-adventure`。主窗口及网页保留，暂时隐藏；英雄进程结束后恢复同一个窗口。它是独立的旧英雄模式，不参与军团页面导航。旧 Godot 控制文件启动模式仍供开发和兼容测试使用，只有该模式保留原本的双进程切换行为。

原生配置以固定 Bundle ID `com.wanxiangtrial.rts` 和 WebKit 默认数据目录保存本机存档。WebContent 允许普通 HTTP 局域网请求；页面导航、原生消息和文件选择器入口仍严格限制为内置服务的主页面。网页拿不到 native 控制令牌。

## 构建

```sh
bash desktop/build-native.sh
python3 tools/build_desktop_integrated.py
```

首个命令只编译 arm64/macOS 13+ 主壳。按 2026 年 10 月 15 日的脚本配置，第二个命令将 Godot 导出到 `work/integration-v040/WanxiangHero.app`，再组装原生主壳、Node、Three.js 页面和英雄组件，并签名。默认产物是 `builds/macos/Wanxiang Trial v0.40.app`，可用 `--app-output` 指定独立的绝对 `.app` 路径。脚本配置不代表已完成最新源码打包或验收；发布前核对脚本版本与产物清单，进度见 [项目交接记录](../docs/PROJECT_HANDOFF.md)。外层 Bundle ID 始终是 `com.wanxiangtrial.rts`，沿用 v0.26/v0.27 的军团存储；英雄项目名和 `user://` 路径不变。

## 验证

```sh
bash desktop/test-native-protocol.sh
python3 desktop/tests/run-native-smoke.py
python3 desktop/tests/run-standalone-smoke.py
```

协议测试检查参数、微秒序列号、入口白名单、原生来源边界与下载地址。smoke 测试创建独立 Bundle ID 的测试应用，实际启动 WKWebView 验证 WebGL2 像素读回、模块 Worker、首个可见动画帧、跨源 HTTP 预检、原生鉴权回调、返回后服务器存活、重新进入时存储保持、父进程退出清理。测试占用 19726/19728 端口，运行前需退出本版本的实际军团窗口；仅返回大厅会继续保留 19726 服务。

单窗口 smoke 另外验证无参数等价的 standalone 大厅入口、八次页面切换的窗口和 WebView 身份不变、显式英雄进程参数及返回、保存后退出、Node 清理和两次应用启动之间的持久化。测试使用独立 Bundle ID；不会修改真实军团存档，端口已占用时直接拒绝启动。

报告位于 `work/integration-v029/native-smoke/result.json` 和 `work/integration-v029/standalone-smoke/result.json`。smoke 需要本机原生应用和本地网络权限，并且电脑已解锁；锁屏会令 WebKit 暂停可见动画帧，隔离沙箱内也无法正常启动原生事件循环。原生文件导入、导出面板及真实游戏画面应另外检查，协议 fixture 不替代实机视觉验收。
