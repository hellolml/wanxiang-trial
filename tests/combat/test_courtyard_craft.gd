extends SceneTree
## Imported PBR assets and real navigation/collision checks for the side-yard workshop.
class Host:
	extends Node3D
	func _model(asset:String) -> Node3D:
		return load("res://assets/models/"+asset+".glb").instantiate()
	func _label3d(text:String,color:Color,size:int) -> Label3D:
		var label:=Label3D.new();label.text=text;label.modulate=color;label.font_size=size
		return label
var checks:=0
var failures:Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func run() -> void:
	for asset:String in preload("res://world/academy_world.gd").CRAFTED_PROPS:
		var model:Node3D=load("res://assets/models/courtyard-v018/"+asset+".glb").instantiate()
		var meshes:=model.find_children("*","MeshInstance3D",true,false)
		check(not meshes.is_empty(),asset+" imports a real mesh")
		for mesh:MeshInstance3D in meshes:
			for i in mesh.mesh.get_surface_count():
				var mat:BaseMaterial3D=mesh.mesh.surface_get_material(i)
				check(mat!=null and mat.albedo_texture!=null and mat.normal_enabled and mat.normal_texture!=null,asset+" keeps color and normal atlases in Godot")
				check(mat.transparency==BaseMaterial3D.TRANSPARENCY_DISABLED,asset+" does not require sorted transparent geometry")
		model.free()
	var host:=Host.new();root.add_child(host)
	for stage in range(8):
		var world=preload("res://adventure/chapter_world.gd").new();root.add_child(world);world.build_room(host,stage)
		var workshop:StaticBody3D=world.get_node("WorkshopStructure")
		var workshop_rect:=Rect2(workshop.position.x-2.55,workshop.position.z-1.5,5.1,3.0)
		for building in world.get_children():
			if str(building.name).begins_with("GalleryArchitecture"):
				var gallery_rect:=Rect2(building.position.x-2.25,building.position.z-3.1,4.5,6.2)
				check(not workshop_rect.intersects(gallery_rect),"workshop and gallery footprints do not overlap in room "+str(stage))
		check(world.navigation.is_point_solid(Vector2i(roundi(workshop.position.x),roundi(workshop.position.z))),"AI routes around workshop in room "+str(stage))
		for route in [[Vector3(0,0,17),Vector3(0,0,-21)],[Vector3(-23,0,18),Vector3(23,0,-18)],[Vector3(0,0,17),Vector3(19,0,-14)]]:
			check(world.navigation.get_id_path(world._free_cell(route[0]),world._free_cell(route[1])).size()>1,"main, side and merchant paths stay connected in room "+str(stage))
		var actor:=CharacterBody3D.new();actor.collision_layer=2;actor.collision_mask=1
		var collider:=CollisionShape3D.new();var shape:=SphereShape3D.new();shape.radius=.3;collider.shape=shape;actor.add_child(collider);root.add_child(actor)
		actor.position=Vector3(workshop.position.x,.6,workshop.position.z+3)
		await physics_frame;await physics_frame
		var hit:=actor.move_and_collide(Vector3(0,0,-4))
		check(hit!=null and hit.get_collider()==workshop,"physical actor cannot walk through the relocated workbench in room "+str(stage))
		actor.queue_free();world.queue_free();await process_frame
	host.queue_free();await process_frame
	print("COURTYARD_CRAFT checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
