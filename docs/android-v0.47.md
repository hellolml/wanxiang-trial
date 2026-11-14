# Android 0.47：武器音效与战斗音乐

版本 0.47.0，versionCode 470，Android 8+，横屏。沿用 local.wanxiang.legion 包名与之前签名，可覆盖 v0.46 安装；覆盖安装时不要先卸载，以保留本地存档。

安装包：builds/android/WanxiangLegion-v0.47-android-universal.apk，36.27 MiB。

加入重做的枪炮、导弹、喷火及能量武器音效；默认战斗音乐采用用户认可的《潜流战线》稀疏鼓点版，80 秒循环，14 次鼓击，40–60 秒无鼓。音乐独立音量、试听、静音及后台暂停均保留。

## 检查

- 前端生产构建、Java/Dex 编译、APK 签名及 16 KiB 对齐检查通过。
- 所有打包网页资源与本轮 dist 内容逐字节一致；新版音乐单独核验，见 work/android-legion-v047/music-package-audit.json。
- 签名证书与 v0.46 一致，压缩包完整性检查通过。
- 全部 645 项回归完成：首次沙箱运行 617 项通过，28 项因回环端口监听被禁止而失败；在允许监听的环境复跑相关 64 项全部通过。日志为 work/android-v047-tests.log 和 work/android-v047-network-recheck.log。
- 新版音乐 AAC 完整解码无削波。此次未进行 Android 实机扬声器或模拟器运行测试，手机听感由用户安装后验证。

SHA-256：28984b06b7d6450f03fbc91e34769a67c81c808048bf6253ee46ea44eff136c0。
