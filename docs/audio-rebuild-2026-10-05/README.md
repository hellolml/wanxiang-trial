# 战场音效重做 · 2026-10-05

已接入电脑和 Android 共用的战斗音频代码；本轮未生成 APK。

枪炮：替换长正弦滑音和谐波金属敲击，改用 CC0 录制爆响与短反射。机枪、机炮、穿甲炮、坦克炮、重炮及舰炮的源片段、速度、气浪和尾声不同。炮声是录制爆响加工的游戏声音，不是实录坦克炮。
导弹：点火爆响 + 宽带喷流；喷火：渐起气流、低频湍流；电弧：不规则噼啪；激光/脉冲/等离子/EMP：短瞬态和各自的衰减。
命中/爆炸：装甲、石材、爆炸分别使用不同爆响主体。
指挥与工程：指挥声降低音量、去掉金属和长音阶；施工/维修用短噪声纹理。

既有距离衰减、左右声像、3个变化缓存、16声部上限、3个指挥声部预留、压限器、静音和后台恢复继续生效。没有新增付费服务、运行时联网下载或录音权限。

参考：
- BOOM Tactical Guns：枪声的机械层、爆响、尾声。https://www.boomlibrary.com/sound-effects/tactical-guns/
- Still North Media 的 CC0 枪声库及镜像说明：https://github.com/PanderMusubi/sound-effects-library-weapons
- rubberduck 的 CC0 录制烟花爆响：https://opengameart.org/content/25-cc0-bang-firework-sfx

来源、许可证、源文件、裁切起点和哈希：`art/source/audio-rebuild-2026-10-05/`。
试听 `comparison.wav` 按 `comparison.json` 顺序包含 15 种声音，70% 音量单声道，无距离衰减和混音压限。

验证：639/639 回归测试通过；生产构建通过（既有大型资源块警告）。浏览器坦克试听状态显示成功，控制台无警告/错误。测试证明事件路由、有限波形、边界淡出、缓存、静音和生命周期正常；不代表手机外放听感已验证，也未声称实机 Android 测试。
