extends SceneTree
const C=preload("res://combat/wanxiang_catalog.gd")
var viewport:SubViewport
func _initialize() -> void:call_deferred("run")
func mesh_bounds(node:Node, bounds:Array) -> void:
	if node is MeshInstance3D:
		var box:AABB=node.global_transform*node.get_aabb()
		if bounds.is_empty():bounds.append(box)
		else:bounds[0]=bounds[0].merge(box)
	for child in node.get_children():mesh_bounds(child,bounds)
func run() -> void:
	viewport=SubViewport.new();viewport.size=Vector2i(256,256);viewport.own_world_3d=true
	viewport.transparent_bg=true;viewport.msaa_3d=Viewport.MSAA_4X;viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS;root.add_child(viewport)
	var world=WorldEnvironment.new();var env=Environment.new();env.background_mode=Environment.BG_COLOR;env.background_color=Color(0,0,0,0)
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR;env.ambient_light_color=Color("b9d5e9");env.ambient_light_energy=.43;env.tonemap_mode=Environment.TONE_MAPPER_FILMIC
	world.environment=env;viewport.add_child(world)
	for info in [[Vector3(-30,-35,0),Color("ffecd0"),1.1],[Vector3(-20,135,0),Color("79d9ec"),.75]]:
		var light=DirectionalLight3D.new();light.rotation_degrees=info[0];light.light_color=info[1];light.light_energy=info[2];viewport.add_child(light)
	var camera=Camera3D.new();camera.projection=Camera3D.PROJECTION_ORTHOGONAL;camera.near=.01;viewport.add_child(camera)
	camera.position=Vector3(2.4,2.3,-4);camera.look_at(Vector3.ZERO)
	var entries={}
	for id in C.ITEM_IDS:entries[id]=C.model_path(id)
	entries["shield_pan"]="res://assets/models/refined/shield_pan.glb"
	entries["skill_totem"]="res://assets/models/polish/env_totem.glb"
	var directory="res://assets/ui/polish-v013/model-icons";DirAccess.make_dir_recursive_absolute(directory)
	for id in entries:
		var model:Node3D=load(entries[id]).instantiate();viewport.add_child(model)
		if id=="shield_pan":model.rotation_degrees.z=-25
		await process_frame
		var bounds=[];mesh_bounds(model,bounds);model.position=-bounds[0].get_center()
		var extent:=Vector2.ZERO
		for x in [-.5,.5]:
			for y in [-.5,.5]:
				for z in [-.5,.5]:
					var point:Vector3=camera.global_basis.inverse()*(bounds[0].size*Vector3(x,y,z))
					extent=extent.max(Vector2(absf(point.x),absf(point.y)))
		camera.size=maxf(extent.x,extent.y)*2.12
		await process_frame;await RenderingServer.frame_post_draw
		var result=viewport.get_texture().get_image().save_png(directory.path_join(id+".png"))
		print("RENDER_ICON ",id," ",result)
		model.free()
	quit()
