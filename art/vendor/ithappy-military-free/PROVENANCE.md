# ITHappy Military Free

作者：ITHappy Studios
来源：https://ithappystudios.com/free/military-free/
授权概要：https://ithappystudios.com/type-of-licenses/ （Free Asset Usage Policy；允许个人／商业最终产品，不得按原样或作为独立衍生资产再分发）
获取：2026-10-02，用户自行完成免费领取后，明确授权从指定订单邮件下载。
保存：原始 GLB ZIP、可编辑 Military_Free.blend、解压的独立 GLB／完整场景。
未记录私有下载令牌、邮件或订单链接。

检查结果：34 个独立 GLB 文件，完整场景另存 Military_Free.glb。官网称 60 个资产，文件数与资产定义不同，不能宣称 60 个独立 GLB。
Tank_006.glb：4638 三角面，21 节点，炮塔 Tank_tower_006、炮管 Tank_gun_006、独立左右履带和轮组。内嵌 Textures1 1024×1024、Camouflage_2 2048×2048。
独立 TEXTURES 下载未完成，但 GLB 含贴图，已提取用于检查；不影响目前检阅。
检阅页临时归一化模型尺寸，原文件未修改。2026-10-02 已通过 tools/assets/import-military.py 接入正式苍雷坦克，保留原始节点关节；调色与迷彩采样烘焙支持离线战斗、远景批处理和 glTF 导出。修改后 5268 三角面（迷彩面增加采样），原文件保持不变。

2026-10-02 后续：Hummer_003.glb 已用于正式逐风侦察车、筑巢工程车与巡修维修车。原模型 2748 三角面、独立四轮节点；开放货斗变体通过三角面裁剪重新生成，保留门、玻璃、轮胎与保险杠。直接按 glTF UV 的 v 方向采样内嵌色板，保留明暗并改为青玉／象牙色车身。专用炮塔、液压吊臂、维修臂、工具架及三级装备为项目自制。源模型保持不变。导入器 tools/assets/import-military-utility.py；游戏档案 web-art-lab/src/art/military-utility-data.js；可编辑衍生文件 art/source/tactical-b/vehicles，仅用于本项目编辑与最终游戏，不得另作独立资产包发布。

2026-10-05 Revision 29：Helicopter_001.glb 用于雨燕轻型武装直升机。源模型 2264 三角面，独立主旋翼与尾旋翼节点；导入比例 0.27，保留关节轴与法线，内嵌色板按 UV 采样烘焙明暗，改为中性军绿色机身和少量阵营标识。短翼武器、下颚光学件与三级改装为项目自制。导入器 tools/assets/import-military-helicopter.py；运行时模型 web-art-lab/src/art/military-helicopter.js。原始 GLB 未修改，衍生数据仅用于本项目及最终游戏，不作为独立素材包分发。

2026-10-05 Revision 31：Hummer_003 的已授权驾驶舱、开放后部和轮胎作为骤雨六轮火箭发射车的基础。运行时对后部纵向延展、重算法线、复制第三轴轮组；驾驶舱前部比例保留。车床、发射平台、液压支架、四/六/八枚火箭与导轨、三级改装为项目自制。实现 web-art-lab/src/art/military-rocket.js；原 GLB 与 archive 未修改。此为 Hummer 衍生工程车，不是供应商提供的原生六轮车型；不作为独立资产分发。

Revision 32: the in-game 拦星 anti-air vehicle uses the licensed Hummer_003 closed armoured cab and four wheel meshes. The roof-mounted missile canisters, articulated cradle, search radar, optics and refit equipment are authored in `web-art-lab/src/art/military-air-defence.js`; they are not vendor-provided SAM assets. Raw vendor models remain unchanged.

Revision 37: the locally authored artillery reuses the licensed Hummer_003 cab and six-wheel chassis derivative. Gun carriage, recoil mechanism, muzzle brake, stabilizers, ammunition equipment and fire-control upgrades are authored in web-art-lab/src/art/military-artillery.js. The original vendor archive is unchanged.

Revision 40: 磐岳 reuses the licensed Tank_006 hull, turret, tracks and wheels. The twin-cannon derivative widens the running gear, retains two separate original barrel pivots and mouth sockets, and adds project-authored mantlet plates, segmented skirts, side armour, fire-control optics and thermal sleeves in web-art-lab/src/art/military-heavy-tank.js. Original vendor archives remain unchanged; derivatives are for this game, not standalone redistribution.

Revision 41: 穿云 uses the licensed Tank_006 running gear and original sliding bore mesh. The source turret is replaced by a project-authored fixed casemate, low hatch, armoured mantlet, service tools, stereo rangefinder, capacitor housings and charged rail assembly in web-art-lab/src/art/military-destroyer.js. Original vendor files are unchanged; derivatives remain game assets rather than standalone redistribution.
