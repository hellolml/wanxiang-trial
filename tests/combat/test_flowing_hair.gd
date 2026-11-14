extends SceneTree
var failures:Array[String]=[]
var checks:=0
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func run() -> void:
	for hero in ["pan","xian","deng"]:
		var model=load("res://assets/models/hair-v017/char_"+hero+".glb").instantiate();root.add_child(model)
		var hair_surfaces:=0;var wrong_weights:=0;var face_found:=false;var body_found:=false
		for mesh:MeshInstance3D in model.find_children("*","MeshInstance3D",true,false):
			for surface_id in mesh.mesh.get_surface_count():
				var mat:BaseMaterial3D=mesh.mesh.surface_get_material(surface_id)
				if mat.resource_name.contains("face"):face_found=mat.albedo_texture!=null and mat.albedo_texture.get_width()==1024
				if mat.resource_name.contains("cloth"):body_found=mat.albedo_texture!=null and mat.albedo_texture.get_width()==2048
				if not mat.resource_name.to_lower().contains("hair"):continue
				hair_surfaces+=1
				check(mat.resource_name.contains("directional"),hero+" replaces old hair material")
				check(mat.albedo_texture!=null and mat.albedo_texture.get_size()==Vector2(1024,1024),hero+" hair retains dedicated color atlas")
				check(mat.normal_enabled and mat.normal_texture!=null and mat.normal_texture.get_size()==Vector2(1024,1024),hero+" hair retains portable normal atlas")
				check(mat.roughness>=.78 and mat.metallic<.01,hero+" hair uses matte nonmetallic shading")
				var arrays=mesh.mesh.surface_get_arrays(surface_id)
				var joints:PackedInt32Array=arrays[Mesh.ARRAY_BONES];var weights:PackedFloat32Array=arrays[Mesh.ARRAY_WEIGHTS]
				for i in weights.size():
					if weights[i]>.001 and String(mesh.skin.get_bind_name(joints[i]))!="head":wrong_weights+=1
		check(hair_surfaces==1,hero+" has one hair surface without duplicate old scalp")
		check(wrong_weights==0,hero+" hair follows head bone in every pose")
		check(face_found and body_found,hero+" face and outfit keep their separate atlases")
		model.queue_free();await process_frame
	print("FLOWING_HAIR checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
