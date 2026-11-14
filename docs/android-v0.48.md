# Android 0.48：新 APP 图标

用内置 image_gen 重新生成军绿色坦克图标；哑光装甲、深色履带、浅色识别条与小型暖色车灯。去掉之前的翡翠绿和金色装饰，缩小主体以改善留白。原图和准确生成提示保存于 assets/app-icon/olive-tank-v048.png 与 prompts-v048.json。

Android 使用 512px 派生图，adaptive icon 内缩 8%，深绿背景。检查了 64px 图像缩略图；尚未验证不同手机桌面启动器上的最终裁切效果。

APK：builds/android/WanxiangLegion-v0.48-android-universal.apk，36.25 MiB。包名、签名与 v0.47 一致，可直接覆盖安装保留存档。

本轮仅修改图标资源及版本号，复用 v0.47 已验证的前端生产构建。资源编译、Java/Dex 编译、签名、ZIP 完整性及对齐检查通过；打包图标解码后的像素与项目图标一致（aapt 编译会重新压缩 PNG）。构建记录 work/android-v048-build.log。
