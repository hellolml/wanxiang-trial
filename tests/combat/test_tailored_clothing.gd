extends SceneTree
var failures:Array[String]=[]
var checks:=0
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func inspect_skin(model:Node,hero:String) -> void:
	var elbow_counts={"L":0,"R":0}
	var invalid_weights:=0
	var materials={}
	for mesh:MeshInstance3D in model.find_children("*","MeshInstance3D",true,false):
		check(mesh.skin!=null,hero+" garment remains skinned")
		for surface_id in mesh.mesh.get_surface_count():
			var mat:BaseMaterial3D=mesh.mesh.surface_get_material(surface_id)
			materials[mat.resource_name]=mat.roughness
			check(mat.normal_enabled and mat.normal_texture!=null,hero+" garment normal map survives import")
			var arrays=mesh.mesh.surface_get_arrays(surface_id)
			var verts:PackedVector3Array=arrays[Mesh.ARRAY_VERTEX]
			var joints:PackedInt32Array=arrays[Mesh.ARRAY_BONES]
			var weights:PackedFloat32Array=arrays[Mesh.ARRAY_WEIGHTS]
			var stride:int=joints.size()/maxi(1,verts.size())
			for i in verts.size():
				var sum:=0.;var influences={}
				for j in stride:
					var weight:float=weights[i*stride+j];sum+=weight
					if weight>.005:influences[String(mesh.skin.get_bind_name(joints[i*stride+j]))]=weight
				if absf(sum-1.)>.015:invalid_weights+=1
				for side in ["L","R"]:
					if influences.has("upper_arm."+side) and influences.has("forearm."+side):elbow_counts[side]+=1
	check(invalid_weights==0,hero+" clothing weights stay normalized")
	check(elbow_counts.L>30 and elbow_counts.R>30,hero+" both elbows blend across a continuous sleeve")
	var cloth:=false;var leather:=false
	for name:String in materials:
		if name.contains("cloth"):cloth=materials[name]>=.80
		if name.contains("leather"):leather=materials[name]<.65
	check(cloth and leather,hero+" cloth and leather have distinct roughness")
func run() -> void:
	for hero in ["pan","xian","deng"]:
		var model=load("res://assets/models/hair-v017/char_"+hero+".glb").instantiate();root.add_child(model)
		inspect_skin(model,hero)
		var skeleton:Skeleton3D=model.find_children("*","Skeleton3D",true,false)[0]
		var animation:AnimationPlayer=model.find_children("*","AnimationPlayer",true,false)[0]
		for clip in animation.get_animation_list():
			var finite:=true
			animation.play(clip)
			for phase in [.0,.25,.5,.75,1.]:
				animation.seek(animation.get_animation(clip).length*phase,true)
				for bone in skeleton.get_bone_count():
					var pose=skeleton.get_bone_global_pose(bone)
					finite=finite and pose.is_finite()
			check(finite,hero+" keeps valid bone transforms in "+clip)
		model.queue_free();await process_frame
	print("TAILORED_CLOTHING checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
