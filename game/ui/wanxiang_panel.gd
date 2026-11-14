extends RefCounted
const C=preload("res://combat/wanxiang_catalog.gd")
const G=preload("res://combat/growth_rules.gd")
const Preview=preload("res://ui/artifact_preview.gd")
var tab:="构筑"
var selected:="artifact_orbit_blades"
var filter:="全部"
var hub
func show(host, next_tab: String="") -> void:
 hub=host
 if not next_tab.is_empty():tab=next_tab
 var a=hub.arena
 var col=hub.layout("万象构筑","24 件奇物 · 4 种秘术 · 元素 / 形态 / 触发的组合实验")
 hub.page="wanxiang"
 var nav=a.hud._hbox(col,12)
 for title in ["构筑","飞盾演化","奇物","反应","战报"]:hub.button(nav,title,func(): show(hub,title),title==tab)
 a.hud._spacer(nav,0,true)
 a.hud._label(nav,"B 返回战斗" if a.running else "相同起点 · 局内成长",14,a.hud.MUTED)
 if tab=="构筑":_build(col)
 elif tab=="奇物":_items(col)
 elif tab=="飞盾演化":_forms(col)
 elif tab=="战报":_report(col)
 else:_reactions(col)
 hub.button(col,"返回战斗" if a.running else "返回英雄档案",hub.close if a.running else hub.hero_archive,true)
func _build(col: Node) -> void:
 var a=hub.arena
 var content=hub.scroll(col)
 a.hud._label(content,"选择两种秘术",24,a.hud.GOLD)
 a.hud._paragraph(content,"秘术与角色技能共同成长。搭配元素底材和后续技能，决定连锁如何发生；切换秘术保留其剩余冷却。",15)
 var row=a.hud._hbox(content,16)
 for slot in range(2):
  var box=a.hud._panel(row,a.hud.PANEL_LIGHT,a.hud.BORDER,14)
  box.size_flags_horizontal=Control.SIZE_EXPAND_FILL
  var body=a.hud._vbox(box,8)
  var chosen: String=a.growth.spell_slots[slot]
  a.hud._label(body,"秘术 %d · %s" % [slot+1,"3" if slot==0 else "4"],16,a.hud.GOLD)
  var choices=a.hud._hbox(body,6)
  for id in C.SPELL_IDS:
   var button=hub.button(choices,C.SPELLS[id].name,func():
    var other:=1-slot
    if a.growth.spell_slots[other]==id:a.growth.spell_slots[other]=a.growth.spell_slots[slot]
    a.growth.spell_slots[slot]=id
    a.hud.configure_spells(a.growth.spell_slots,a.growth.skill_levels)
    show(hub),chosen==id)
   button.add_theme_font_size_override("font_size",13)
  a.hud._paragraph(body,C.describe(chosen,a.growth.rank(chosen)),14)
 a.hud._line(content)
 a.hud._label(content,"本局奇物 · %d / 24" % a.player.rules.artifact_levels().size(),21)
 var text:=""
 for id in C.ITEM_IDS:
  if a.growth.rank(id)>0:text+=C.NAMES[id]+" Lv.%d   " % a.growth.rank(id)
 a.hud._paragraph(content,text if not text.is_empty() else "尚未获得奇物。区域奖励、支线事件与敌人掉落会提供新的组合材料。",15)
 var s: Dictionary=a.wanxiang.snapshot()
 a.hud._label(content,"本局反应 %d 次 · %d 种" % [s.reactions,s.counts.size()],19,a.hud.TEAL)
 a.hud._paragraph(content,"最近："+" → ".join(s.recent) if not s.recent.is_empty() else "试试：涌泉 → 霜环 → 挥盾 / 飞盾；或潮汐珠 + 鸣雷芯 + 分光棱镜。",15)
 if _laboratory():
  a.hud._line(content)
  a.hud._label(content,"训练试配",20,a.hud.GOLD)
  a.hud._paragraph(content,"以下方案会替换训练中的奇物，便于直接比较。冒险中需通过探索取得奇物。",14)
  var presets=a.hud._hbox(content,10)
  for entry in [["潮霜碎冰",["tide_pearl","rime_needle","frost_heart","orbit_blades"],["skill_tide_pool","skill_frost_nova"]],["毒火迟响",["venom_fang","ember_seed","echo_mirror","powder_keg"],["skill_ember_orb","skill_gale_vortex"]],["连锁潮电",["tide_pearl","storm_cell","splinter_prism","barrier_core"],["skill_tide_pool","skill_gale_vortex"]]]:
   hub.button(presets,entry[0],func():
    for item in C.ITEM_IDS:a.player.rules.set_artifact_level(item,0)
    for item in entry[1]:a.player.rules.set_artifact_level("artifact_"+item,2)
    a.growth.spell_slots.assign(entry[2]);a.growth.apply_stats();a.passive_items.refresh();a.artifact_display.refresh();a.wanxiang.clear()
    a.hud.configure_spells(a.growth.spell_slots,a.growth.skill_levels);a._update_hud();show(hub))
func _laboratory() -> bool: return hub.arena.running and hub.arena.adventure==null

func _forms(col: Node) -> void:
 var a=hub.arena
 var box=hub.scroll(col)
 var selected_form: String=a.growth.shield_form
 var heading: String="当前形态："+(G.Forms.DATA[selected_form].name if not selected_form.is_empty() else "往返飞盾")
 a.hud._label(box,heading,25,a.hud.GOLD)
 a.hud._paragraph(box,"磐的飞盾可在冒险首战后演化。三种形态共享技能等级、元素奇物和格挡电荷；本局选择固定。训练中可随时切换，剩余冷却会保留。",16)
 var row=a.hud._hbox(box,14)
 for id in G.Forms.IDS:
  var d: Dictionary=G.Forms.DATA[id]
  var card=a.hud._panel(row,a.hud.PANEL_LIGHT,d.color if selected_form==id else a.hud.BORDER,18)
  card.size_flags_horizontal=Control.SIZE_EXPAND_FILL
  var body=a.hud._vbox(card,12)
  var icon=a.hud.CombatIcon.new();icon.icon_id=d.icon;icon.custom_minimum_size=Vector2(68,68)
  icon.size_flags_horizontal=Control.SIZE_SHRINK_CENTER;body.add_child(icon)
  a.hud._label(body,d.style,14,d.color)
  a.hud._label(body,d.name,24,a.hud.PAPER)
  a.hud._paragraph(body,d.detail,16,a.hud.PAPER)
  a.hud._paragraph(body,"取舍 · "+d.tradeoff,14,a.hud.MUTED)
  a.hud._paragraph(body,"联动 · "+d.pair,14,d.color)
  a.hud._spacer(body,0,true)
  var button=hub.button(body,"已启用" if selected_form==id else "训练试用" if _laboratory() and a.hero_id=="pan" else "冒险首战后选择",func():
   if not _laboratory() or a.hero_id!="pan":return
   if a.growth.select_shield_form(id,true):
    a.pan_skills.clear();a._update_hud();show(hub),selected_form==id)
  button.disabled=not _laboratory() or a.hero_id!="pan" or selected_form==id
 if _laboratory() and a.hero_id=="pan":
  hub.button(box,"恢复往返飞盾",func():a.growth.shield_form="";a.pan_skills.clear();a._update_hud();show(hub))

func _report(col: Node) -> void:
 var a=hub.arena
 var box=hub.scroll(col)
 var report=a.damage_report
 a.hud._label(box,"有效伤害  %d    衍生伤害占比  %.1f%%" % [report.total,100.0*report.secondary/maxf(1,report.total)],24,a.hud.GOLD)
 a.hud._paragraph(box,"按实际扣除的敌人生命统计，排除溢出伤害。衍生伤害包含元素反应、分裂、弹射和持续伤害。用于比较本局贡献，不能直接代表不同敌人条件下的强弱。",15)
 var rows: Array=report.rows()
 if rows.is_empty():a.hud._paragraph(box,"尚未造成伤害。回到战斗施放技能，再来查看组合贡献。",18)
 for entry in rows:
  var row=a.hud._hbox(box,16)
  var name: String=a.growth.NAMES.get(entry.id,entry.name)
  a.hud._label(row,name,17).custom_minimum_size.x=180
  var bar:=ProgressBar.new();bar.custom_minimum_size=Vector2(340,24);bar.size_flags_horizontal=Control.SIZE_EXPAND_FILL
  bar.show_percentage=false;bar.value=100.0*entry.damage/maxf(1,report.total)
  bar.add_theme_stylebox_override("fill",a.hud._style(a.hud.TEAL,a.hud.TEAL,3,0))
  row.add_child(bar)
  a.hud._label(row,"%d  /  %.1f%%  /  %d 次" % [entry.damage,bar.value,entry.hits],15).custom_minimum_size.x=240
 a.hud._line(box)
 a.hud._label(box,"最近触发链",21,a.hud.GOLD)
 for chain in report.recent:a.hud._paragraph(box,chain,17,a.hud.TEAL)
 if report.recent.is_empty():a.hud._paragraph(box,"装备元素或形态奇物后，命中会留下技能 → 衍生效果的记录。",15)

func _items(col: Node) -> void:
 var a=hub.arena
 var filters=a.hud._hbox(col,8)
 for label in ["全部","元素","形态","触发","续航","已有"]:hub.button(filters,label,func(): filter=label;show(hub),filter==label)
 var row=a.hud._hbox(col,24);row.size_flags_vertical=Control.SIZE_EXPAND_FILL
 var list_col=a.hud._vbox(row,6);list_col.size_flags_horizontal=Control.SIZE_EXPAND_FILL
 var list_box=hub.scroll(list_col)
 var grid:=GridContainer.new();grid.columns=3;grid.add_theme_constant_override("h_separation",8);grid.add_theme_constant_override("v_separation",8);list_box.add_child(grid)
 for id in C.ITEM_IDS:
  var d: Dictionary=C.NEW_ITEMS.get(id,{"element":"trigger"})
  var category: String={"shape":"形态","trigger":"触发","sustain":"续航"}.get(d.element,"元素")
  if filter=="已有" and a.growth.rank(id)==0:continue
  if filter not in ["全部","已有"] and filter!=category:continue
  var rank:int=a.growth.rank(id)
  var button=hub.button(grid,C.NAMES[id]+("  Lv.%d" % rank if rank>0 else ""),func(): selected=id;show(hub),id==selected)
  button.custom_minimum_size=Vector2(162,54);button.add_theme_font_size_override("font_size",14)
  var icon_path:String=C.icon_path(id)
  if ResourceLoader.exists(icon_path):
   button.icon=load(icon_path);button.expand_icon=true;button.add_theme_constant_override("icon_max_width",38)
 var detail=a.hud._vbox(row,10);detail.custom_minimum_size.x=365
 var preview=Preview.new();preview.custom_minimum_size=Vector2(340,220);preview.cinematic=true
 detail.add_child(preview);preview.configure(selected);preview.set_active(true)
 a.hud._label(detail,C.NAMES[selected],26,a.hud.GOLD)
 var rank:int=a.growth.rank(selected)
 for n in [1,2,3]:a.hud._paragraph(detail,G.describe(selected,n),12,a.hud.PAPER if n==maxi(1,rank) else a.hud.MUTED).custom_minimum_size.x=340
 if _laboratory():
  var controls=a.hud._hbox(detail,10)
  hub.button(controls,"训练装备 / 升阶",func():
   a.player.rules.set_artifact_level(selected,mini(3,rank+1));a.growth.apply_stats();a.passive_items.refresh();a.artifact_display.refresh();a._update_hud();show(hub))
  hub.button(controls,"卸下",func():
   a.player.rules.set_artifact_level(selected,0);a.growth.apply_stats();a.passive_items.refresh();a.artifact_display.refresh();a._update_hud();show(hub))
func _reactions(col: Node) -> void:
 var a=hub.arena
 var box=hub.scroll(col)
 a.hud._paragraph(box,"反应会消耗材料状态；同一目标两次元素反应至少间隔 0.45 秒。分裂与重演继承元素，衍生事件最多递进三层。",15)
 var counts: Dictionary=a.wanxiang.reaction_counts
 for recipe in C.REACTIONS:
  var row=a.hud._panel(box,a.hud.PANEL_LIGHT,a.hud.BORDER,12)
  var line=a.hud._hbox(row,16)
  var names: Dictionary={"ember":"火","frost":"霜","shock":"雷","poison":"毒","water":"水"}
  a.hud._label(line,names[recipe.a]+" + "+names[recipe.b],18,a.hud.GOLD).custom_minimum_size.x=94
  a.hud._label(line,recipe.name,18).custom_minimum_size.x=80
  a.hud._paragraph(line,recipe.hint,14)
  a.hud._label(line,"已触发 %d" % int(counts.get(recipe.id,0)),13,a.hud.TEAL)
 for entry in [["碎冰","冻结目标 + 物理命中 → 范围冰片"],["扩散","卷岚 + 已附着元素 → 向附近敌人传播"],["踏步织法","位移后 2 秒内施放秘术 → 追加元素环"],["图腾共鸣","共鸣轴 + 图腾 + 秘术 → 从图腾重现技能"]]:
  a.hud._paragraph(box,entry[0]+"："+entry[1],16,a.hud.GOLD)
