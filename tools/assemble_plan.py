from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
core = (root / 'docs/working/plan-core.md').read_text()
art = (root / 'docs/working/art-production.md').read_text()
combat = (root / 'docs/working/combat-production.md').read_text()

art = art[art.index('## 1.') :]
art_leads = [
    '美术规范先锁定空间、比例和辨识度。',
    '首个可玩切片按下面的准确资产清单制作。',
    '三名角色通过轮廓、动作和配色形成差异。',
    '资产预算作为生产起点，最终以压力测量调整。',
    'Blender 制作按可重复的导出流程推进。',
    '遮挡、阴影与特效需要专门验收。',
]
for i, lead in enumerate(art_leads, 1):
    art = re.sub(rf'^## {i}\. [^\n]+\n\n', f'**{lead}** ', art, flags=re.M)

combat = combat[combat.index('## 2.') :]
combat_leads = {
    2: '三名角色先实现灰盒技能，再制作对应动作和特效。',
    3: '首批 18 件奇物使用稳定 ID，供程序和美术共同引用。',
    4: '三个通用主动补充角色能力，构筑必须能由现有清单组成。',
    5: '事件结算保留连锁空间，同时限制无限循环。',
}
for i, lead in combat_leads.items():
    combat = re.sub(rf'^## {i}\. [^\n]+\n\n', f'**{lead}** ', combat, flags=re.M)
combat = ('盾卫本体不带雷电；蓄雷钉负责产生电弧，导体图腾由通用主动部署，导流环负责延伸传导，回响线圈在导体被电弧访问时返还临时护盾。以下数值均为原型初值，尚未经过平衡验证。\n\n' + combat)

sources = '''**技术路线已经核对官方能力，项目集成仍需通过 P0 验证。** Godot 推荐 glTF 2.0，支持 GLB/glTF 与骨骼动画导入；正式管线采用明确导出 GLB，再装配引擎场景。复杂 Blender 材质、约束和程序动画需按导出支持范围烘焙或重建。本地后台 Python 调用成功，不等同于这条完整资产管线已经验收。[Godot 3D 资产导入](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html)

固定正交镜头与 XZ 平面角色移动可以基于 Godot 的 3D 角色能力实现；原型对跳跃高度和抛物线先采用视觉表达，命中规则仍由战斗平面约束。[官方角色移动与镜头示例](https://docs.godotengine.org/en/stable/getting_started/first_3d_game/03.player_movement_code.html)

Godot 的高层多人 API 提供 ENet、RPC 和权限机制，专用服务器可后台运行；它们提供网络基础能力，输入合法性校验、命中规则、预测校正和房间产品仍是项目实现工作。[多人 API](https://docs.godotengine.org/en/stable/tutorials/networking/high_level_multiplayer.html) · [专用服务器导出](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_dedicated_servers.html)

MultiplayerSynchronizer 可以同步配置属性，不能把本机 Resource、实例 ID 或 RID 当作通用网络对象；角色和奇物使用稳定内容 ID，动态实体由服务端分配独立网络 ID。[同步节点说明](https://docs.godotengine.org/en/stable/classes/class_multiplayersynchronizer.html)

Forward+、Mobile 和 Compatibility 的平台与功能不同，选定渲染器前需要目标设备试跑。本计划不把最高画质路径作为默认依赖。[渲染器说明](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html)
'''

text = core.replace('<!-- ART_SECTION -->', art.strip())
text = text.replace('<!-- COMBAT_SECTION -->', combat.strip())
text = text.replace('<!-- SOURCES_SECTION -->', sources.strip())
assert '<!--' not in text
assert len(re.findall(r'^\| `artifact_', text, re.M)) == 18
assert len(re.findall(r'^\| P[0-6] ', text, re.M)) == 7
assert not re.search(r'^#{1,6} ', text, re.M)
out = root / 'docs/wanxiang-production-plan-v0.1.md'
out.parent.mkdir(exist_ok=True)
out.write_text(text + '\n')
print(f'{out}\n{len(text):,} characters; {len(text.splitlines())} lines; 18 artifacts; 7 stages')
