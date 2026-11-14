# 技术路线核实与实现分工

本轮为制作计划，不安装引擎、不制作游戏。路线确定为 PC 键鼠、固定俯视镜头、实时 3D 模型、XZ 平面战斗。建议使用 Godot 4.x 稳定版与本地 Blender；开工时核验并锁定具体版本、导出模板与素材导出设置，不在计划中猜测“当前最新版”。

## 已核实的引擎能力

已先发现并调用 Context7 resolve/query，选用官方文档库 `/godotengine/godot-docs`，再核对官方网页。

- **资产管线可行**：Godot 官方推荐 glTF 2.0，支持 `.glb` 与 `.gltf`。管线采用“Blender 源文件 → 明确导出 GLB → Godot 包装场景”，保留模型、蒙皮、骨骼动画导入能力。直接导入 `.blend` 实际上仍由 Godot 调用 Blender 转为 glTF，因此正式交付用显式 GLB 更容易复现。复杂材质、约束与程序动画需要按导出支持范围烘焙或在引擎重建；先用一个角色验证模型、骨骼、全部动作与材质。[官方导入文档](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html)
- **2.5D 战斗可行**：官方入门示例直接以 CharacterBody3D 在 XZ 平面移动，使用固定物理更新、move_and_slide 与正交 Camera3D。项目把可交互对象锚定同一战斗平面，抛物线、跳跃高度先作为视觉表现；所有命中尺寸以游戏碰撞体定义。[官方角色移动与镜头示例](https://docs.godotengine.org/en/stable/getting_started/first_3d_game/03.player_movement_code.html)
- **服务器权威架构可行**：高层多人 API 提供 ENet、RPC、频道与权限声明，默认 authority 为服务器；可让客户端提交输入意图，再由服务器计算结果。[官方多人 API](https://docs.godotengine.org/en/stable/tutorials/networking/high_level_multiplayer.html)
- **专服可行**：Godot 4 可通过 `--headless` 运行，也可导出专服构建；它是部署能力，房间服务、匹配和运营平台仍要另做。[官方专服导出](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html)
- **同步有明确边界**：MultiplayerSynchronizer 可以复制 authority 的配置属性，但 Resource、进程实例 ID、RID 不适合作为网络状态。技能、道具与角色应使用稳定内容 ID。客户端预测、输入重放校正、快照插值、延迟补偿、作弊检查不会由该节点自动解决。[官方同步节点说明](https://docs.godotengine.org/en/stable/classes/class_multiplayersynchronizer.html)

渲染器先用同一个小场景在 Apple Silicon 本机与目标 Windows 设备验证 Compatibility 和候选渲染器，再锁定基线。检查角色轮廓、透明特效、阴影、帧时间与导出启动；不预先依赖最高画质特性。官方列明 Forward+、Mobile、Compatibility 的能力和平台差别。[渲染器说明](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)

## 技术子系统映射（以下为项目实现建议）

| 子系统 | 实现职责 |
|---|---|
| 输入 | InputMap 管按键，鼠标射线落到战斗平面；产生带序号的移动、瞄准、施法意图 |
| 角色运动 | CharacterBody3D 处理运动/墙体；自写状态机处理冲刺、硬直、击退、死亡 |
| 命中 | 服务器维护独立 hurtbox；快速弹体用扫掠检测，近战按攻击窗查询；每次攻击/目标去重 |
| 技能数据 | Resource 或结构化表定义技能 ID、标签、消耗、前摇、阶段、目标规则；执行器读取数据 |
| 效果事件 | 自写带来源链的事件队列：命中→修饰→派生；限制派生层数、额度与同目标重复触发 |
| 局内成长 | 服务器控制经验、三选一、装备替换、觉醒与结算；统一种子便于重现抽取问题 |
| AI | 服务器执行有限状态机和寻路，复用玩家的意图接口，不拥有额外伤害规则 |
| UI | Control/CanvasLayer 显示冷却、选项与危险提示，读取状态；战斗结算不由 UI 决定 |
| 网络快照 | 先同步位姿、血量、技能阶段、出生/销毁与效果 ID；装配 ID 代替完整资源；自写插值与本地移动预测校正 |
| 持久化 | 原型只保存画面/音量/按键设置、组合收藏；每局战斗属性重新初始化 |

权威逻辑与呈现层分离：服务器最终决定命中、伤害、掉落和冷却；客户端可立即播输入反馈、动作和暂态特效，收到权威结果后校正。客户端报“按了技能”，不能报“已击中并造成伤害”。使用 RPC 权限仍需自行检查发送者、输入范围、频率、角色状态与资源。

## 第一个联网验证关卡

建立一块小型灰盒竞技场、两名同角色玩家、一堵墙、一个靶子、一种直线弹体及一个可拾取道具。运行一个本地 headless 服务器和两个独立客户端。先闭环移动→攻击→受伤→击败→复活→拾取，随后加入“弹体反弹一次”验证派生效果。

验收必须包含：两个客户端的血量与物品归属一致；同一命中不重复结算；断线对象正确清除；拒绝超频施法/不存在的道具 ID；模拟延迟、抖动和丢包后移动能够校正，弹体不重复出生。记录 RTT、校正距离、服务器帧时间与消息量，再决定快照频率。先验证一台 Mac 和一台 Windows 的实际互联；跨平台物理不能预设完全确定，因此首版采用服务器快照，不采用确定性锁步。
