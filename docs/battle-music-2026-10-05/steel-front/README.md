# 钢铁战线 · 紧张战争配乐

取代青玉推进成为游戏默认战斗曲。原创90秒，128 BPM，48小节，32kHz立体声AAC。失真低音、左右声道模拟闷音电吉他五度短句、行军军鼓、暗色持续低音与铜管短音，避免上一版明亮拨奏。部署0s、推进15s、压迫45s、强攻60s；循环段落写入作品，不是随实时交战强度动态变奏。

参考思路：
- 红警作曲家对工业感、合成器、摇滚和少量管弦乐融合的说明：https://feed4gamers.com/game-news/290049/interview-with-frank-klepacki-the-soundtrack-maestro-of-command-a-conquer.htm
- 铁锈战争关于 starting / buildup / attacked 音乐目录的开发者讨论：https://steamcommunity.com/app/647960/discussions/0/2119355556476608633/?ctp=23&l=english

没有提取参考游戏的音频、旋律、演奏或采样。全部通过本项目脚本原创编排与合成，不声称是真实电吉他或乐团录音。
源WAV与元信息：art/source/music/steel-front.wav、steel-front.json；可复现脚本：web-art-lab/scripts/render-battle-music.py。旧曲及旧脚本保存在art/source/music与上级试听文档，旧运行文件移除以免增大安装包。

音乐开关、28%默认音量、暂停/结束/离开/后台控制均沿用已验证的播放器。新版浏览器试听显示“正在试听：钢铁战线 · 20秒”。编码文件完全解码成功，峰值0.841，无NaN或削波。循环源PCM90秒，AAC解码含16ms编码尾部（音量边缘淡出）；手机循环间隙与外放听感尚未实机验证。
