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
	var preview=load("res://ui/artifact_preview.gd").new();root.add_child(preview);preview.custom_minimum_size=Vector2(500,600);preview.configure("hero_pan");preview.set_active(true)
	for i in range(4):await process_frame
	check(preview.has_model(),"portrait model loaded")
	check(preview._model.scene_file_path=="res://assets/models/hair-v017/char_pan.glb","preview selects new portrait asset")
	var textures={};inspect_materials(preview._model,textures)
	check(textures.size()==3,"face, body and hair retain separate albedo atlases")
	var face_resolution:=false
	for texture:Texture2D in textures.values():
		if texture.get_width()==1024 and texture.get_height()==1024:face_resolution=true
	check(face_resolution,"dedicated 1024 face atlas survives import")
	var animations=preview._model.find_children("*","AnimationPlayer",true,false)
	check(not animations.is_empty() and animations[0].is_playing(),"character preview runs expressive idle")
	preview.set_active(false);check(not is_instance_valid(preview._viewport),"closed character preview releases render stage")
	preview.queue_free();await process_frame
	print("PAN_PORTRAIT checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
