extends SceneTree
var failures:Array[String]=[]
var checks:=0
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func inspect_materials(node:Node, textures:Dictionary) -> void:
	if node is MeshInstance3D:
		for i in node.mesh.get_surface_count():
			var mat:BaseMaterial3D=node.mesh.surface_get_material(i)
			if mat.albedo_texture!=null:textures[mat.albedo_texture.get_instance_id()]=mat.albedo_texture
	for child in node.get_children():inspect_materials(child,textures)
func run() -> void:
	var actor=load("res://actors/shield_guard.gd").new();root.add_child(actor)
	actor.set_physics_process(false)
	for hero in ["xian","deng"]:
		var path="res://assets/models/hair-v017/char_%s.glb"%hero
		var preview=load("res://ui/artifact_preview.gd").new();root.add_child(preview);preview.custom_minimum_size=Vector2(500,600);preview.configure("hero_"+hero);preview.set_active(true)
		for i in range(4):await process_frame
		check(preview.has_model(),hero+" preview loaded")
		check(preview._model.scene_file_path==path,hero+" preview selects new asset")
		var textures={};inspect_materials(preview._model,textures)
		check(textures.size()==3,hero+" retains separate face/body/hair atlases")
		var face_resolution:=false
		for texture:Texture2D in textures.values():
			if texture.get_width()==1024 and texture.get_height()==1024:face_resolution=true
		check(face_resolution,hero+" dedicated face resolution survives import")
		var animations=preview._model.find_children("*","AnimationPlayer",true,false)
		check(not animations.is_empty() and animations[0].is_playing(),hero+" preview plays idle")
		actor.set_hero(hero)
		check(actor.visual.get_child(0).scene_file_path==path,hero+" combat selects same new model")
		var skeleton:Skeleton3D=actor.visual.find_children("*","Skeleton3D",true,false)[0]
		check(skeleton.get_bone_count()==20,hero+" preserves rig contract")
		check(actor.animation.get_animation_list().size()==10,hero+" retains complete animation set")
		for motion in ["idle","run","attack","hurt","death"]:
			actor.play_motion(motion,true);actor.animation.advance(.12)
			check(actor.current_animation.to_lower().ends_with(motion),hero+" can play "+motion)
		preview.set_active(false);check(not is_instance_valid(preview._viewport),hero+" closed preview releases render stage")
		preview.queue_free();await process_frame
	actor.queue_free();await process_frame
	print("COMPANION_PORTRAITS checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
