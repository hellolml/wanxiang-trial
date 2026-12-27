# 沧溟四洲 · Blender 源文件

游戏采用米制坐标。Blender 的 X、Y、Z 对应地图的 x、−z、高度。

| 文件 | 可编辑内容 | 游戏如何使用 |
|---|---|---|
| [four_continents_terrain_v2.blend](four_continents_terrain_v2.blend) | 768 × 640 顶点的地形预览，内嵌颜色和法线图 | 地形从 1536 × 1280 高度场构建，依镜头高度切换精度 |
| [rocks.blend](rocks.blend) | 十一组近景断岩、对应的十一组 `_Far` 远景简模、三组孤石和一组碎石，带顶点遮蔽 | 沿山脊、坡口和岸线布置，按岩脚贴合地形。保留对象名、底部原点和近景 `feet` 属性，两档断岩需共享外包围盒 |
| [forest.blend](forest.blend) | 三种针叶树与一种阔叶树，每种分近、中、远三档 | 近中景分开加载树皮与树冠，保留原始 UV。远景使用顶点色简模。贴图引用项目中的 [Quaternius Nature MegaKit](../../../web-art-lab/public/vendor/quaternius-nature-megakit/) |
| [industry.blend](industry.blend) | 桥塔、桥墩、翼墙、近海井场、短驳岸及两种采掘基座 | 桥塔、桥墩和翼墙的原点在路面，平台与驳岸原点在海平面。桥面、路灯、拉索和引道随桥长在游戏内生成 |

[原地形工程](four_continents_terrain.blend)保留作参考。项目里的 .blend 文件相互独立。游戏读取 [PNG、GLB 和元数据](../../../web-art-lab/public/maps/four-continents/)，平面位置与通行数据由 [four-continents.js](../../../web-art-lab/src/rts/four-continents.js) 决定。直接编辑 .blend 后需同步导出资源。地形雕刻不会自动回写寻路或高度场。

## 重新生成

以下命令从仓库根目录运行，使用本机 Blender 5.2.1。脚本会重建同名工程和运行时资源，手工修订过的工程请另存后再运行。仅调整平台外观时运行最后一条即可。

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
node web-art-lab/scripts/export-four-continents-base.mjs
"$BLENDER" --background --factory-startup --python-exit-code 1 --python tools/blender/bake_four_continents_terrain.py
"$BLENDER" --background --factory-startup --python-exit-code 1 --python tools/blender/build_cangming_rocks.py
"$BLENDER" --background --factory-startup --python-exit-code 1 --python tools/blender/build_cangming_forest.py
"$BLENDER" --background --factory-startup --python-exit-code 1 --python tools/blender/build_cangming_industry.py
```

四个 Blender 脚本均支持用环境变量 `CANGMING_BAKE_STAGE` 指定临时输出目录。可先在临时目录核对源文件和导出模型，再安装到对应目录。

## 陆地与植被

`CliffSpur`、`CliffFin`、`CliffCrown`、`CliffBench`、`CliffShoulder` 和 `CliffPinnacle` 分别用于岩嘴、斜立岩板、岩冠、层岩、坡肩和尖峰。修改底部形状后需同步重建各块岩脚的采样点，导出时启用自定义属性。地面、车辆和鼠标拾取共用[地形三角面采样](../../../web-art-lab/src/rts/four-continents-surface.js)，额外的岩壁和树冠净空只作用于镜头。

在预览页切换[西北岩脊](http://127.0.0.1:5176/four-continents-review.html?view=ridge)、[东北雪线](http://127.0.0.1:5176/four-continents-review.html?view=snowline)、[西南层岩](http://127.0.0.1:5176/four-continents-review.html?view=sandstone)、[东南峭峰](http://127.0.0.1:5176/four-continents-review.html?view=spires)与[混交林](http://127.0.0.1:5176/four-continents-review.html?view=grove)。再检查[台地坡口](http://127.0.0.1:5176/four-continents-review.html?view=ramp)、[高地矿床](http://127.0.0.1:5176/four-continents-review.html?view=quarry)、[井场](http://127.0.0.1:5176/four-continents-review.html?view=well)和[基地车道](http://127.0.0.1:5176/four-continents-review.html?view=yard)的净宽与贴地。实战中，陆上扩张点的碎石、矿脉与底座随探索状态显示。

## 海床和海面

`height-depth.png` 的红、绿通道共同保存 16 位地形高度，蓝通道保存 0 到 20 米的可视水深。平台甲板和水下地形各自独立。烘焙时用 `base_natural_height.f32` 还原平台下的海床，保留岸边 1.9 米以内的原始浅水。深处根据迎风方向和沉积变化雕出陆架，超过 4 米的水域保持完全不透明。调整桥墩、井场尺寸或下水坡道后，同步检查[水线与投影](../../../web-art-lab/src/rts/four-continents-water-contact.js)。岩石和驳岸的水线会根据模型截面重新计算。

海浪、舰船和尾流共享[长浪参数](../../../web-art-lab/src/rts/four-continents-waves.js)。修改船型尺寸时检查水线半宽、艏艉距离、横摇和倒影。镜头微移时静态倒影可以复用，舰船倒影单独按当前视野更新。

## 资源岛与道路

`Landing` 的 Blender −Y 轴朝海。驳岸由[岛岸布置代码](../../../web-art-lab/src/rts/four-continents-islets.js)贴合海岸，保留 8.6 米宽的中央斜坡。岸上基座 `WellBase` 与 `OreBase` 留空中央井口和晶矿位置。基座与标记随探索状态显示，晶矿标记只读取上次观察到的剩余量。地形预览页默认展示全部，实战沿用战雾。

`Wingwall` 沿桥端向外延伸，中心距车道边缘 0.84 米。修改外廓后用 GLB 实际尺寸复查排水槽的侧向净空。树木与碎石按近景地形的三角面插值落地，跨越断崖的碎石组会被剔除。

在 web-art-lab 运行 `npm run dev` 后，打开 [浅滩](http://127.0.0.1:5176/four-continents-review.html?view=shoal)、[桥墩](http://127.0.0.1:5176/four-continents-review.html?view=pier) 或 [平台](http://127.0.0.1:5176/four-continents-review.html?view=platform) 查看动态效果。端口以开发服务器输出为准。预览页没有装饰舰船。要看船艏浪和转弯尾流，请在对局内移动水面舰船。

新增机位包括[中北礁](http://127.0.0.1:5176/four-continents-review.html?view=islet)、[中南礁](http://127.0.0.1:5176/four-continents-review.html?view=south)、[采掘区](http://127.0.0.1:5176/four-continents-review.html?view=deposits)、[驳岸](http://127.0.0.1:5176/four-continents-review.html?view=landing)和[桥头](http://127.0.0.1:5176/four-continents-review.html?view=abutment)。

在 web-art-lab 运行 `node --test test/four-continents*.test.js` 检查通行、地基、资源、模型、存档、海面精度、倒影、浪花和舰船尾流。
