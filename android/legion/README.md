# 万象军团 Android 容器

源码核对日期：2026 年 11 月 8 日。当前版本为 **0.87.0 / 870**。远景单位细节排序改为每帧每个候选只计算一次距离分数并复用记录；无有效护盾的单位跳过额外护盾视野检查。保留模型精度、细节预算、排序次序和 v0.86 的 Worker 存档编码优化。桌面组件对照有收益，但尚未证明手机约 200 ms 偶发停顿已消除。

本轮相关 **117/117** 与原生 **66/66** 检查通过；不是全项目测试全绿。20/200/1000 候选的持续移动对照中，细节选择、实例矩阵、颜色与步态缓冲一致。生产构建、原签名 v2/v3、16 KiB ZIP 对齐及全部 48 个 Web 资源哈希核验通过。两个 Worker、39 个静态资源、原生 Java、权限、包名和存档 origin 与 v0.86 一致，v0.86 APK 保留。本轮未操作手机或浏览器，未做 v0.87 真机性能验证。请覆盖更新，不要卸载。详见[项目交接记录](../../docs/PROJECT_HANDOFF.md)和 `work/android-legion-v087/verification.json`。

此包直接运行与电脑版共用的 Three.js 军团前端，资源随 APK 安装，单机不需要互联网。与旧版 Godot 英雄冒险 Android 包并存，不覆盖旧版存档。

| 属性 | 值 |
| --- | --- |
| 应用名 / 包名 | 万象军团 / `local.wanxiang.legion` |
| 构建配置版本 | `0.87.0` / versionCode `870`，以 `AndroidManifest.xml` 和构建脚本为准 |
| 系统 | Android 8.0 / API 26 起；更新后的 Android System WebView，支持 WebGL 2 |
| 屏幕 | 横屏，支持左右旋转；刘海、导航栏安全区由原生窗口留出 |
| 架构 | Java + 系统 WebView，无自带原生 `.so`，同一 APK 可运行在 arm64 / arm / x86_64 等设备 |
| 本地数据 origin | `http://127.0.0.1:19726`，版本升级保持不变，与电脑版允许的原生客户端 origin 一致 |
| 联机 | 可创建、发现及加入局域网房间；Java 提供网络服务，共用 JS 房间引擎在 Worker 中运行，不依赖手机安装 Node |
| 权限 | 网络、网络状态；无需文件、位置、摄像头或麦克风权限 |

## 当前操作

双指的两个触点决定框选矩形，抬起第一指完成选择，剩余手指不会发出移动指令。单指拖动巡视，缩放使用左下小地图旁的连续滑杆；点选、取消选择、移动下令与设置集结点分别处理。具体触控与面板布局以当前共享前端为准。

大厅主入口为“自定义对战”和“战役任务”，另有“训练场”。默认地图为青玉河谷；选中工厂后在右侧生产、升级和管理队列。自定义房间支持真人与 AI 混合、逐席位分队，设计容量最多 32 席位，尚未证明双 Android 实机或 32 席位真机流畅。Android 房主应保持前台；互联网大厅及中继尚未部署。[v0.32 使用说明](../../docs/legion-v0.32.md) 仅作为历史版本参考。

## 构建

在项目根目录运行：

```sh
tools/build_android_legion.sh
```

当前脚本输出 `builds/android/WanxiangLegion-v0.87-android-universal.apk` 和同名 JSON：包含 APK SHA-256、所有前端资源 SHA-256、原生源码 SHA-256，以及签名和包信息验证报告位置。Web 构建注入 `VITE_WANXIANG_VERSION=0.87.0`，供诊断标识实际版本。新发布前先同步修改 Manifest、脚本版本与输出路径，避免覆盖旧交付物；修改源码不会自动更新已有 APK。使用 `--skip-web-build` 时须自行确认 dist 确为本版本，不能复用未标版本的开发构建。

脚本使用现有 Android SDK 35 / build-tools 35.0.1、OpenJDK 21、Node 22 和项目原有测试签名 key。不使用 Gradle、不下载构建依赖；默认先构建当前 Web 前端。已经构建过前端时可传 `--skip-web-build`。环境变量 `WANXIANG_ANDROID_SDK`、`WANXIANG_JAVA_HOME`、`WANXIANG_NODE` 可覆盖本机工具路径。

保留 `work/android-v020/wanxiang-debug.keystore` 以便覆盖升级；这是本地测试签名，不能用于应用商店正式发布。不要卸载应用再升级，否则 Android 会删除其本地存档。

调试 WebView 的专用测试包：

```sh
WANXIANG_ANDROID_DEBUG=1 tools/build_android_legion.sh
```

当前脚本会输出独立文件 `WanxiangLegion-v0.87-android-debug.apk`，生产交付包保持 `debuggable=false`。两个包具有相同包名和签名，适合在测试模拟器上覆盖安装，保留测试存档。

## 本地性能报告

进入战场后，打开右上菜单→“画质与音效设置”→“开始性能采样（60秒）”，关闭设置并复现移动、交战或卡顿。约一分钟前台战场采样后会自动停止；也可提前打开设置选择“停止并导出报告”。点击导出打开系统“保存到”窗口，选择位置保存 `wanxiang-performance-*.json`，再自行决定是否发送；取消窗口不等于保存成功，桥失败不会绕过系统改用网页下载。

采样默认关闭，不自动上传。报告包含版本、帧间隔、CPU 提交/帧耗时、绘制量、单位量、Worker 积压/恢复及可用的异步 GPU 时间，暂停/运行、质量和分辨率分别统计。后台间隔不计入 60 秒，记录缓存有上限。CPU 提交耗时不是 GPU 耗时；设备不支持 GPU 计时或结果无效时明确标记，不伪造 0 ms。报告不含存档、坐标/路径、玩家名或房间地址，**不测温度**，不能仅凭报告证明手机已经低发热。

## JS 契约

入口 URL 为 `/?platform=android`，原生在页面执行前提供 `window.WanxiangAndroidBridge`：

- `getPlatform()` → `"Android"`，同步平台检测。
- `ready()` → 前端和所需界面就绪后移除原生启动遮罩。
- `exit()` → 前端完成存档/离开房间后关闭 Activity。
- `startRoomHost()` / `stopRoomHost()` → 启动或停止原生局域网房主服务。
- `discoverRoomHosts()` → 返回局域网发现结果 JSON；`completeRoomRequest(id, status, body)` 将 Worker 的响应交回原生网络服务。请求通过 `wanxiangroomrequest` 事件交给前端。
- `saveFile(name, mime, base64)` → 使用系统“保存到”窗口导出文件，同步返回是否成功发起。仅接受当前本地页面 ready 后的请求；文件名移除目录和控制字符，原始文件最多 25 MiB。结束后派发 `wanxiangandroidfile` 事件，`event.detail` 为 `{ok, cancelled, name, error}`。

前端需要提供：

- `window.wanxiangAndroidBack()`：关闭上层弹窗、暂停战局、回大厅或显示退出确认；可返回 Promise。
- `window.wanxiangAndroidPause()`：后台时暂停单机并保存；可返回 Promise。联机按自身同步规则处理。
- `window.wanxiangAndroidResume()`：回到前台时按偏好恢复音频；不会自动继续已暂停战局。

原生返回键和系统返回手势使用同一个 JS 入口。后台不销毁 WebView，不清空 IndexedDB/localStorage，不自动继续已暂停战局。原生在暂停 Promise 完成后调用 `WebView.onPause()`，最多等待两秒且不阻塞系统主线程；回到前台取消仍未触发的暂停。内部桥 `pauseComplete(epoch)` 仅接受当前后台阶段的编号，避免上一次后台的异步回调暂停已经恢复的游戏。

网页的文件选择控件由 `WebChromeClient.onShowFileChooser` 接入系统 `ACTION_OPEN_DOCUMENT`，仅返回用户选择的单个 `content:` 文档。导出使用 `ACTION_CREATE_DOCUMENT`，无需存储权限。数据先保存在应用私有、排除备份的临时文件中，以支持文件选择器期间 Activity 重建；仅在用户选定位置后写入目标文档，按 16 KB 分块复制，完成或取消后清理临时文件。若导入页面已被系统回收，会提示重新选择文件。

## 本地服务器与测试

房间服务由独立的 `RoomHostServer` 提供，使用 TCP 19727 与 UDP 19728 发现；下述 `LocalAssetServer` 仅提供本机静态资源，两者职责与绑定范围不同。

`LocalAssetServer` 只绑定 IPv4 回环地址，不向局域网开放；固定端口无法使用时显示错误，不切换端口导致存档 origin 改变。静态服务仅支持 GET / HEAD，包内 `assets/web` 为唯一资源根。包含严格请求路径、Host 校验、Worker/模型正确 MIME、禁止 iframe 的 CSP、并发连接上限与关闭清理。

```sh
android/legion/test-server.sh
```

真实 socket 回归覆盖中文 HTML、模块 Worker MIME、GLB、HEAD、缓存、缺失资源、拒绝写入方法、路径穿越 / 无效编码 / Host 拒绝、并行资源加载，以及停止后恢复相同端口。另有文档策略回归覆盖文件名清理、MIME、中文 JSON 原始字节、无效 Base64 和 25 MiB 边界。构建脚本另行校验 APK 签名、16 KB zip 对齐、ZIP CRC 和 APK 内全部前端文件的一致性。

构建与原生桥实现依据 Android 官方的 [AAPT2](https://developer.android.com/tools/aapt2)、[d8](https://developer.android.com/tools/d8)、[apksigner](https://developer.android.com/tools/apksigner) 与 [WebView 原生桥安全说明](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges)。

## 整机验收与长局回归

以下 v0.32/v0.31 结果为历史记录，不能作为当前源码、v0.79 或修订 111 的整机通过证据。最新模型、体验与性能优化、扩展海图和海岛经济仍需真机性能、后台恢复与双 Android 联机验收。

`tools/test_android_legion.sh` 在独立 API 35 QA 模拟器通过 Android Instrumentation / UiAutomation 操作交付 APK。覆盖实际绘制分辨率、Android 媒体音频输出、地图触屏选兵下令、工厂生产、全选驻守、Android 返回/后台、原生文档选择器、导出途中 Activity 重建及导入恢复；不会操作实体手机。`--build-only` 只编译测试 APK，`--existing` 仅允许重用指定 QA 模拟器。本版新增双指矩形框选、独立缩放和隐藏/恢复侧栏验收。同一 v0.32 APK 已通过 **79 项去重原生检查**，并复核实时选框及存档恢复后的稳定 3D 帧；分段报告和测试等待修正说明见 [v0.32 说明](../../docs/legion-v0.32.md) 与 [QA 记录](../../work/android-legion-v032/QA-NOTES.md)。

以下是保留的 **v0.31 历史记录，不作为 v0.32 的整机通过证据**。v0.31 完整功能基线通过 55 项检查。最终按钮配色调整未改变 JavaScript 或原生源码；最终 APK 另通过 11 项增量复验，包括覆盖安装保留存档、恢复 3D 战场、编队存取和触屏攻击移动。报告分别保存在 `work/android-legion-v031/qa-baseline-7c5d/report.json` 与 `work/android-legion-v031/qa-visual/report.json`，总验收摘要为 `work/rts-v031/validation-summary.json`。`WANXIANG_ANDROID_VISUAL_ONLY=true` 仅运行增量流程，需要 QA 模拟器已有完整基线留下的河湾自动存档，不能替代完整功能验收。

`web-art-lab/scripts/soak-six-maps.mjs` 对六地图执行双 AI 长局并验证经济、建造、生产、边界与存档恢复确定性。它只测权威模拟，不测手机渲染帧率。详细结果见 `docs/android-v0.29.1-validation.md`。
