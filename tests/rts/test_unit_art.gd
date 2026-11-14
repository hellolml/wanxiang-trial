extends SceneTree
const Models=preload("res://rts/models.gd")
var count:=0
var failures: Array[String]=[]
func check(ok: bool, note: String) -> void:
	count+=1
	if not ok:failures.append(note);push_error("FAIL: "+note)
func _initialize() -> void:call_deferred("run")
func run() -> void:
	root.set_meta("legacy_rts_entry",true) # This suite verifies the preserved Godot RTS.
	var models=Models.new()
	for kind in ["guard","ranger","commander","miner","tank","siege"]:
		var a: Node3D=models.make(kind,0,true);var b: Node3D=models.make(kind,7,true);root.add_child(a);root.add_child(b)
		check(a.has_meta("legion_asset"),kind+" uses new authored asset")
		var bounds: AABB=models.asset_bounds(a,Transform3D.IDENTITY)
		check(bounds.size.y>1.2 and bounds.size.y<3.4 and bounds.size.x<3.6 and bounds.position.y>-.08,kind+" geometry is grounded and inside visual budget")
		var meshes: Array=a.asset.find_children("*","MeshInstance3D",true,false)
		var counterparts: Array=b.asset.find_children("*","MeshInstance3D",true,false)
		var triangles:=0;var colored:=false;var shared:=true
		for i in range(meshes.size()):
			shared=shared and meshes[i].mesh==counterparts[i].mesh
			for s in range(meshes[i].mesh.get_surface_count()):
				triangles+=meshes[i].mesh.surface_get_array_index_len(s)/3
				var mat: Material=meshes[i].get_active_material(s)
				if mat.resource_name.begins_with("Team_"):
					colored=true
					check(mat.albedo_color!=counterparts[i].get_active_material(s).albedo_color,kind+" team enamel differs without mutating other team")
		check(colored and shared,kind+" keeps shared meshes and independent squad markings")
		check(triangles>5000 and triangles<40000,kind+" carries visible detail within triangle budget")
		a.pose(.1,true,1)
		if kind in ["guard","ranger","commander"]:
			check(a.animator!=null and a.mode=="run" and a.clips.has("attack"),kind+" has skinned march and attack clips")
			a.fire();a.pose(.02,false,1);check(a.mode=="attack",kind+" firing interrupts locomotion")
			a.pose(1,false,1);check(a.mode=="idle",kind+" returns to idle after strike")
		elif kind in ["tank","siege"]:
			check(a.barrel!=null,kind+" has independently articulated gun")
			a.fire();a.pose(.02,false,1);check(a.barrel.position.distance_to(a.barrel_rest)>.1,kind+" gun recoils")
			a.pose(1,false,1);check(a.barrel.position.is_equal_approx(a.barrel_rest),kind+" recoil resets without drifting")
		else:
			check(a.drill!=null and a.cargo!=null,"miner has separate drill and cargo assemblies")
			var spin: float=a.drill.rotation.z;a.pose(.1,true,0)
			check(a.drill.rotation.z!=spin and a.cargo.scale.y<.3,"miner drill rotates and empty cargo lowers")
		a.queue_free();b.queue_free();await process_frame
	var arena=load("res://scenes/main.tscn").instantiate();root.add_child(arena);current_scene=arena
	arena.hub.strategy();check(arena.hub.overlay.find_child("LegionGallery",true,false)!=null,"RTS mode has inspect-army entry")
	arena.hub.overlay.find_child("LegionGallery",true,false).pressed.emit();await process_frame
	check(arena.hub.page=="legion_gallery","gallery entry opens actual interactive page")
	var gallery: Node=arena.hub.overlay.find_child("UnitStage",true,false).get_parent().get_parent()
	for kind in ["guard","ranger","commander","miner","tank","siege"]:
		gallery.show_unit(kind);gallery.movement=true;await process_frame
		check(gallery.model.kind==kind and gallery.title.text==preload("res://rts/catalog.gd").UNITS[kind].name,"gallery switches model and stats: "+kind)
	var zoom: float=gallery.zoom;var wheel:=InputEventMouseButton.new();wheel.button_index=MOUSE_BUTTON_WHEEL_UP;wheel.pressed=true;gallery.stage_input(wheel)
	check(gallery.zoom<zoom,"gallery zoom is interactive")
	arena.queue_free();await process_frame
	var battle=load("res://rts/match.tscn").instantiate();root.add_child(battle);battle.paused=true;battle.sim.ai_enabled=false
	var hero: Dictionary={}
	for unit in battle.sim.entities.values():
		if unit.kind=="commander" and unit.team==0:hero=unit;break
	hero.heading=1.2;battle.selected=[hero.id];var before: Vector2=hero.pos
	battle.zoom=30;battle.update_camera();battle.sync_views(1)
	check(battle.views[hero.id].get_meta("detailed") and is_equal_approx(battle.views[hero.id].rotation.y,1.2),"close zoom restores detailed mesh without turning the unit")
	battle.zoom=60;battle.update_camera();battle.sync_views(1)
	check(not battle.views[hero.id].get_meta("detailed") and hero.id in battle.selected and hero.pos==before,"crowd switch preserves selection and gameplay position")
	var low_triangles:=0
	for mesh in battle.views[hero.id].find_children("*","MeshInstance3D",true,false):
		for surface in range(mesh.mesh.get_surface_count()):low_triangles+=mesh.mesh.surface_get_array_index_len(surface)/3
	check(low_triangles<5000,"far commander has actual reduced skinning topology")
	battle.queue_free();await process_frame
	print("RTS_UNIT_ART checks=",count," failures=",failures);quit(0 if failures.is_empty() else 1)
