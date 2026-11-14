# B 风格：抽油设施完整重建

已替换正式青玉河谷和基地科技图鉴的石油抽取仪。整体美术仍未达到 B 概念图，目标保持进行中。

以下均为实际游戏截图：

![T3 抽油设施](pump-mk3.png)

![正式战场基地](base-current.png)

## 真实模型与传动

- 原简单几何体泵机改为 Blender 自制设施：曲面驴头、双梁工字结构、带真实交叉撑的三角支架、轴承和贯穿轴、偏心曲柄与配重、连杆、抛光抽油杆和缆绳。
- 补齐连接到井口的管线、压力分离罐、油滴标识、仪表、控制柜、齿轮箱与电机、锚固螺栓、检修格栅、橙色安全栏杆。
- T2 增加辅助储罐、过滤组和井口管线；T3 增加橙色注入泵、旋转驱动和闭合回路管线。升级装备保持在原 3.06 米方形地基内，工作周期最高约 3.56 米。
- 曲柄与横梁通过真实的圆交点解算保持固定连杆长度；抽油杆与缆绳跟随实际接口。避免多个独立正弦动画造成部件脱开。
- 静态设施、横梁、曲柄分别计算接触遮蔽，导出近景和中距离网格及顶点明暗。共享材质的新增部件保留白色默认顶点色，避免发黑。

## 游戏与性能

- 正式建筑模型、近景合批和中距离实例使用同一套设备轮廓；原建造、收入、科技前置、碰撞和存档规则保留。
- 移除中距离旧版交叉撑与管线叠加，避免它们占用新机构的空间。中距离圆柱最多 16 边，近景保留完整曲面。
- 近景三级分别 22258／23682／25254 三角面；中距离为 9974／10638／11042，全部低于原有 12000 面限制，没有放宽预算。近景战场各 1 个合批绘制，仍保留传动节点。
- 全量 552/552 测试通过：work/oilworks13-release-tests.log。
- 泵机闭合传动、实际接口连续、三级足迹、合批骨骼与中距离预算检查 8/8：work/oilworks13-budget-checks.log。
- 生产构建通过：work/oilworks13-release-build.log。模型数据大 chunk 提示仍存在；尚未完成加载体积优化。
- 浏览器建设练习实测：T1 每秒采油 +8，支付 650 资金并完成 18 秒升级后显示 T2、1050 耐久和 +16 收入，模型增加设备；总收入由 +10 变为 +18。
- T3 前置科技仍要求总部 T2，未满足时按钮禁用；实际支付 700 并完成总部 20 秒升级后入口解锁，再支付 1000 完成泵站 26 秒升级，显示 1350 耐久、+28 采油收入和新增注入设备。此时总部收入 +3，总收入 +31。
- 实测发现缩放后立即点击小地图被误判为重复触摸。修正闲置手势重置不再启动点击屏蔽，真实触摸后的合成鼠标事件仍被屏蔽。触摸、缩放、油站专项 51/51 通过：work/oilworks13-input-final-tests.log；浏览器复测首次点击即可定位基地。

![T3 升级完成与收入](upgrade-t3.png)

## 编辑源文件

- art/source/tactical-b/extractor.blend：静态泵站。
- extractor_beam.blend／extractor_crank.blend：以机构轴心为原点的可编辑横梁和曲柄。
- art/source/tactical-b/oilworks/extractor-complete.blend：带命名机构的完整 T1 游戏模型。
- 同目录 extractor-mk1.glb、extractor-mk2.glb、extractor-mk3.glb 为完整三级游戏结构；manifest.json 记录面数、尺寸与来源。
- 自制模型生成器 tools/blender/tactical_b_oilworks.py；增量导出命令为 `/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/build_tactical_b.py -- --only extractor extractor_beam extractor_crank`，保留其他网格；装配导出为 web-art-lab/scripts/export-oilworks-standard.mjs。
- 运行时动画由 web-art-lab/src/art/pumpjack.js 驱动，GLB 是静态装配与命名接口，未包含独立的动画曲线。

## 验收边界

这一轮只完成抽油设施的重建与接入。大地图的空旷构图、树林／岩岸组织、其余简化兵种和 HUD 仍未达到参考，不能作为整套 B 美术验收。共享电脑版和 Android 前端，但本轮尚未验证真实 Android GPU，也未重新打包。
