# v0.14 重建样板

旧模型主要问题在底层形体和部件衔接，继续添加小零件不能解决。v0.14 为新建的第一批可玩样板，尚未达到确认概念图的完整美术质量。

## 资产与源文件

| 资产 | 新源码 | Blender 源文件 |
| --- | --- | --- |
| 磐、盾牌 | `tools/blender/build_pan_masterwork.py` | `art/source/masterwork/char_pan.blend`、`shield_pan.blend` |
| 星环刃 | `tools/blender/build_orbit_masterwork.py` | `art/source/masterwork/artifact_orbit_blades.blend` |
| 庭门一角 | `tools/blender/build_gate_masterwork.py` | `art/source/masterwork/env_gate.blend` |

共用材质烘焙：`tools/blender/masterwork_surface.py`。导出：`art/export/masterwork`。游戏资源：`game/assets/models/masterwork`。

运行 Blender 脚本需使用 `--background --factory-startup`。角色脚本的 `MASTERWORK_QUICK=1` 只用于形体草稿，不能将其未烘焙的输出作为发布版。

## 本轮改动边界

新建角色几何，保留游戏骨骼/动画约定和战斗、道具、存档代码。角色页默认实时模型。星环刃与盾牌的 UI 图标直接由新 GLB 在 Godot 中渲染；不使用概念图伪装模型。

新庭门保持原有门位置与玩法边界。它的攀藤、台阶和侧翼位于边界外，不新增可玩区的隐藏阻挡。原有八个区域地板深度分离保持不变。

## 检查

`test_masterwork_models.gd` 检查四项资产的底色/法线、运行时引用、动作接入、环绕模型与庭门通路。`test_refined_visuals.gd` 检查角色页、三种窗口大小、HUD、屏幕相对移动与场景通路；另执行 `test_heroes.gd`、`test_floor_depth.gd`。

真实游戏截图由 `tools/capture_masterwork.gd` 和 `tools/capture_masterwork_combat.gd` 输出。对照页是两个同光照的原生 Godot 3D 视口，未经重绘。离线 Blender 预览与实际游戏截图明确区分。
