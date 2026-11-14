# 万象试炼 v0.2：卡通竞技原型

本版重建实际可运行的角色、场景与界面：采用短壮卡通比例、大色块和清楚的轮廓，参考《荒野乱斗》的造型语言，角色与资产为原创。运行方式为 PC 键鼠、Godot 4.7.2、固定俯视镜头下的实时 3D，即 2.5D。

## 可以体验什么

目前只有盾卫 **PAN／磐** 可玩。通过格挡蓄雷、松盾释放电弧、布置图腾连接雷网，收集经验并依次获得蓄雷钉、导流环、回响线圈。升级沿用三件奇物的固定训练路线；尚未实现多人对战、随机组合和其他可玩英雄。

澄庭竞技场的活动边界为 **60 × 50 米**，包含三个庭院和侧路。场内有六个固定机器人、三个储备箱，以及十份初始灵尘。靠近储备箱按 F，每箱领取一次 40 经验；初始灵尘每份 20 经验。草丛目前是可穿行的场景物，不提供隐身或视野遮蔽。

| 操作 | 功能 |
| --- | --- |
| WASD／鼠标 | 移动／瞄准 |
| 左键／空格 | 普攻／冲刺 |
| 按住 Q／松开 Q | 格挡蓄雷／释放电弧 |
| E／F | 放置图腾／领取附近储备箱 |
| 滚轮／按住 Tab | 调节镜头缩放 12–28／查看全景 |
| Esc／R | 打开帮助并暂停训练／重新开始 |

小地图显示玩家、活动机器人与未领取储备箱。顶部“暂停射击”只停止机器人发射新弹；完整暂停请打开帮助。角色死亡后会复活，重开训练会清空本局成长。

## 资产与实现

本版共有 **14 个模型资产**：PAN、独立盾牌、12 个环境模块。角色使用 20 根骨骼与 10 段动作：待机、跑步、攻击、举盾、持续格挡、格挡受击、收盾、冲刺、受伤、死亡。

| 路径 | 用途 |
| --- | --- |
| `art/source/brawler/` | 可编辑的 Blender 源文件 |
| `art/export/brawler/` | GLB 导出与资产清单 |
| `game/assets/models/brawler/` | 游戏实际加载的模型 |
| `tools/blender/build_brawler_character.py` | 角色、盾牌和动画生成 |
| `tools/blender/build_brawler_environment.py` | 环境模块生成 |
| `work/art/brawler/` | 模型检查图 |

移动启用物理插值，镜头读取插值后的角色位置；动画与物理时钟同步，格挡受击和收盾过渡不会被下一帧待机直接覆盖。本机短场景移动复查记录见下文，不据此宣称全部频闪或完整战斗性能问题已经解决。

环境模型通过 `game/assets/models/brawler/scene_post_import.gd` 恢复各表面的顶点色及 sRGB 设置，避免导入后配色发白或丢失。环境生成脚本会保留该导入钩子与相关设置，重建后仍使用这条材质修复流程。

## 本地运行与重建

以下命令从项目根目录执行。双击根目录 `Launch.command` 也可启动；首次运行会导入资源。

```sh
cd /Users/mingliaoli/code/wanxiang-trial
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --editor --import
/Applications/Godot.app/Contents/MacOS/Godot --path game
```

使用本机 Blender 5.2.1 LTS 重建，会更新相应源文件、导出和游戏模型。两个脚本均支持 `--output-root` 与 `--skip-render`；去掉后者会同时生成检查图。

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/blender/build_brawler_character.py -- --output-root . --skip-render
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/blender/build_brawler_environment.py -- --output-root . --skip-render
```

环境脚本另支持 `--only asset_id,asset_id` 局部重建，以及 `--render-only` 从已有源文件生成检查图。模型更新后重新执行 Godot 导入命令。

## 验证与打包

六套自动测试共 **283 项通过**。场景 smoke 通过，记录为 14 个模型、10 段动画、2 个导体（图腾）和 1 次电弧命中。

| 检查 | 项数 | 当前状态 |
| --- | ---: | --- |
| 战斗规则 | 91 | 通过 |
| 角色行为 | 16 | 通过 |
| 移动与动画回归 | 14 | 通过 |
| 训练流程与界面 | 43 | 通过 |
| 地图导航与碰撞 | 24 | 通过 |
| 新版模型、动画与材质资产 | 95 | 通过 |
| 源码场景 smoke | — | 通过 |
| macOS 独立包无窗口启动与图形运行 | — | 通过，模型及双图腾联动正常 |

已检查独立包实际窗口及 `work/qa/brawler/exported-gameplay.png`；启动日志记录 `passed: true`，模型、双图腾传导和电弧命中均通过。检查图片保留在 `art/previews/brawler-v0.2/`。

真实图形环境连续移动采样 2 秒，共 241 帧：帧间隔中位数 **8.377 ms**、P95 **9.268 ms**，角色屏幕逐帧步长 P95 **0.58435 px**。这是本机短场景复查，不能外推为长时间战斗、多设备或多人性能保证。

```sh
for test_name in test_combat_rules test_guard_actor test_visual_motion test_arena_flow test_academy_navigation test_brawler_assets; do
  /Applications/Godot.app/Contents/MacOS/Godot --headless --path game --script "$PWD/tests/combat/$test_name.gd" || break
done
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --export-release macOS '../builds/macos/Wanxiang Trial v0.2.app'
```

导航测试沿用 `test_academy_navigation.gd` 文件名。仅复查 95 项新版资产检查时运行：

```sh
/Applications/Godot.app/Contents/MacOS/Godot --headless --path game --script "$PWD/tests/combat/test_brawler_assets.gd"
```

导出需安装匹配版本的 Godot 导出模板。新包已导出至 `builds/macos/Wanxiang Trial v0.2.app`，应用版本为 **0.2.0**；独立包无窗口启动检查与图形运行检查均通过。旧 `Wanxiang Trial.app` 保留为历史构建。

`prototype-v0.1.md` 保留旧版记录；`academy` 资产与此前概念图属于已替换的美术方向。本版以 `brawler` 资产和实际游戏画面为准。
