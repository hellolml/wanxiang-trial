extends SceneTree
var checks:=0
var failures:Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func settle() -> void:
	for i in range(4):await process_frame
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	await settle()
	for viewport_size in [Vector2i(1152,720),Vector2i(1440,900),Vector2i(1920,1080)]:
		root.size=viewport_size;root.content_scale_size=viewport_size
		a.hub.lobby();await settle()
		var bounds:Rect2=a.hud._root.get_global_rect()
		for name in ["PlayModes","LoadAdventure"]:
			var control:Button=a.hub.overlay.find_child(name,true,false)
			check(control!=null and control.visible and not control.text.is_empty(),"lobby has accessible action "+name)
			check(bounds.encloses(control.get_global_rect()),"lobby action fits "+str(viewport_size))
		check(is_instance_valid(a.hud._hero_badge) and bounds.encloses(a.hud._hero_badge.get_global_rect()),"hero portrait fits viewport")
		for control in [a.hud._shield_label,a.hud._charge_label,a.hud._root.get_node("PlayerVitals"),a.hud._root.get_node("BuildEntry"),a.hud._root.get_node("CombatMedallions")]:
			check(bounds.grow(1).encloses(control.get_global_rect()),"complete HUD fits viewport: "+str(control.name)+" "+str(viewport_size))
	for id in ["pan","xian","deng"]:
		a.hub.gallery_hero=id
		for art in [true,false]:
			a.hub.gallery_art=art;a.hub.heroes();await settle()
			check(a.hub.page=="heroes" and a.hub.overlay.is_visible_in_tree(),"portrait/model page visible: "+id+str(art))
		check(a.select_hero(id),"playable model selects "+id)
		check(a.player.animation.get_animation_list().size()>=10,"ten imported motions for "+id)
	var title_font:Font=preload("res://ui/refined_lobby.gd").serif_font()
	for character in "万象试炼失控澄庭开始冒险":check(title_font.has_char(character.unicode_at(0)),"serif title glyph "+character)
	# Camera changes must preserve screen-relative movement, facing and dash intent.
	a.hub.close();a.start_adventure();await settle()
	for input in [Vector2.LEFT,Vector2.RIGHT,Vector2.UP,Vector2.DOWN,Vector2(1,1).normalized()]:
		var direction:Vector3=a.screen_movement(input)
		var at:Vector3=a.player.global_position
		var pixels:Vector2=a.camera.unproject_position(at+direction)-a.camera.unproject_position(at)
		check(is_equal_approx(direction.length(),1.),"camera movement preserves normalized speed")
		check(signf(pixels.x)==signf(input.x) or absf(pixels.x)<.001,"horizontal input agrees with screen")
		check(signf(pixels.y)==signf(input.y) or absf(pixels.y)<.001,"vertical input agrees with screen")
	check(a.academy.get_node("CourtyardGateArchitecture").rotation.y>3.0,"gate ornament faces the courtyard")
	var names:Array[String]=[]
	for node in a.academy.get_children():names.append(node.name)
	check(names.has("GalleryArchitecture") and names.has("WorkshopStructure"),"new building meshes have navigation colliders")
	for route in [[Vector3(0,0,17),Vector3(0,0,-21)],[Vector3(-23,0,18),Vector3(23,0,-18)]]:
		var from:Vector2i=a.academy._free_cell(route[0]);var to:Vector2i=a.academy._free_cell(route[1])
		check(a.academy.navigation.get_id_path(from,to).size()>1,"courtyard remains traversable around architecture")
	a.queue_free();await process_frame
	print("REFINED_VISUALS checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
