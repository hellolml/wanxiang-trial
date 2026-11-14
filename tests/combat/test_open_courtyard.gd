extends SceneTree
const Layout=preload("res://adventure/chapter_layout.gd")
var checks:=0
var failures:Array[String]=[]
var a
func _initialize() -> void:call_deferred("run")
func check(ok:bool,message:String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func settle() -> void:
	await physics_frame;await physics_frame;await physics_frame
func run() -> void:
	a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	a.hub.store.path="user://test_open_courtyard_profile.json"
	a.start_adventure();await settle()
	a.set_physics_process(false);a.player.set_physics_process(false);a.adventure.set_physics_process(false)
	for stage in range(8):
		if stage>0:a.adventure.enter_room(stage,"safe");await settle()
		for e in a.enemy_records:e.node.set_physics_process(false)
		var world=a.academy
		check(a.get_play_bounds()==world.BOUNDS,"movement and world share bounds in room "+str(stage))
		check(a.hud._academy_map._bounds==world.BOUNDS,"minimap covers outer courtyards in room "+str(stage))
		var legacy_wall:=false
		for node in world.get_children():legacy_wall=legacy_wall or str(node.name).begins_with("Boundary")
		check(not legacy_wall,"no full invisible wall at the old boundary")
		# Sweep the actual player through all four former edges.
		for route in [[Vector3(24,0,0),Vector3(36,0,0)],[Vector3(-24,0,0),Vector3(-36,0,0)],[Vector3(0,0,-20),Vector3(0,0,-33)],[Vector3(0,0,20),Vector3(0,0,34)]]:
			a.player.position=route[0];a.player.reset_physics_interpolation();await physics_frame
			var hit=a.player.move_and_collide(route[1]-route[0])
			check(hit==null and a.player.position.distance_to(route[1])<.05,"player crosses former edge in room %d: %s"%[stage,route[1]])
			check(a.camera_focus(a.player.position).distance_to(a.player.position)<.1,"camera follows past old edge in room "+str(stage))
		# Real outer stone walls, not a coordinate clamp, must stop physical sweeps.
		for route in [[Vector3(41,0,0),Vector3(8,0,0)],[Vector3(-41,0,0),Vector3(-8,0,0)],[Vector3(32,0,-37),Vector3(0,0,-8)],[Vector3(0,0,37),Vector3(0,0,8)]]:
			a.player.position=route[0];await physics_frame
			var hit=a.player.move_and_collide(route[1])
			check(hit!=null and hit.get_collider().get_meta("world_obstacle","")=="VisibleOuterWall","visible outer stone wall blocks movement in room "+str(stage))
		for target:Vector3 in Layout.SITES+[Layout.EXIT,Vector3(0,0,34)]:
			var end:=Vector2i(roundi(target.x),roundi(target.z))
			check(not world.navigation.is_point_solid(end),"event or exit stands on walkable ground in room %d: %s"%[stage,target])
			check(world.navigation.get_id_path(world._free_cell(Layout.SPAWN),end).size()>1,"event or exit reachable in room "+str(stage))
		if stage not in [4,7]:
			for i in range(3):
				var at:Vector3=Layout.site_position(3,stage)+Vector3(cos(i*TAU/3),0,sin(i*TAU/3))*5
				var blocked:=false
				for rect:Rect2 in world.collision_boxes:blocked=blocked or rect.grow(.4).has_point(Vector2(at.x,at.z))
				check(not blocked,"outer trial guard spawns outside architecture in room "+str(stage))
		var workshop:Node3D=world.get_node("WorkshopStructure")
		check(workshop.position.distance_to(Layout.site_position(2,stage)+Vector3(0,1.2,-4.5))<.01,"workshop follows merchant rotation in room "+str(stage))
		var floor:MeshInstance3D=world.get_node("Courtyard")
		check(floor.mesh.size.x>=Layout.BOUNDS.size.x and floor.mesh.size.z>=Layout.BOUNDS.size.y and is_zero_approx(floor.position.y+floor.mesh.size.y*.5),"outer ground stays continuous at y=0")
	# Fresh chapter: the portal is not a shortcut past combat.
	a.adventure.enter_room(0,"");await settle()
	var run=a.adventure;var events=run.exploration
	a.player.position=Layout.EXIT
	check(events.interact() and run.phase=="combat" and not a.academy.exit_ready,"locked north gate cannot skip combat")
	run.show_route();check(run.phase=="combat","direct route request cannot bypass locked gate")
	for e in a.enemy_records:e.node.set_physics_process(false)
	# Simulate the legitimate loot state; the combat->loot path is covered by test_chapter_run.
	a.player.position=Layout.SPAWN;run.show_room_reward()
	if run.phase=="form":run.choose("orbit",run.generation)
	var token:int=run.generation;var choice:String=run.allowed[0]
	run.choose(choice,token)
	check(run.phase=="explore" and not a.choosing and a.academy.exit_ready,"claiming loot opens exploration and activates visible portal")
	var rank:int=a.growth.rank(choice)
	run.choose(choice,token);check(a.growth.rank(choice)==rank,"stale reward cannot duplicate after switching to exploration")
	run.show_route();check(run.phase=="explore" and run.stage==0,"distant route request cannot teleport to the next room")
	a.player.position=Layout.EXIT;events.interact()
	check(run.phase=="route" and a.choosing,"interacting at the portal opens route selection")
	check(Layout.EXIT in events.markers() and not events.hint().contains("未激活"),"opening route menu preserves the active gate presentation")
	run.choose("explore",run.generation)
	check(run.phase=="explore" and run.stage==0 and not a.choosing,"leaving route menu keeps the current map")
	events.challenge_active=true;events.interact();check(run.phase=="explore","active trial prevents leaving the room")
	events.challenge_active=false;events.interact();token=run.generation;run.choose("skill",token);await settle()
	check(run.stage==1 and run.room_reward=="skill" and not a.academy.exit_ready,"portal commits route and resets gate state in the next room")
	run.choose("skill",token);check(run.stage==1,"stale portal token cannot skip another room")
	# At the camp, leaving its menu also requires walking to the portal.
	run.enter_room(4,"");await settle();run.choose("leave",run.generation)
	check(run.stage==4 and run.phase=="explore" and a.academy.exit_ready,"camp exit activates physical north gate")
	# Escort now ends at the expanded north forecourt, not at the former edge.
	run.enter_room(2,"escort");await settle()
	for e in a.enemy_records:e.node.set_physics_process(false)
	run.escort_progress=.99;a.player.position=run.target.position
	run._physics_process(.5)
	check(is_equal_approx(run.escort_progress,1.) and is_equal_approx(run.target.position.z,Layout.EXIT.z+3.),"escort destination follows the relocated northern gate")
	# Enemies really follow players into the added space through normal physics.
	run.enter_room(0,"");await settle()
	for e in a.enemy_records:e.node.set_physics_process(false)
	var enemy=a.enemy_records[0].node
	enemy.position=Vector3(26,0,0);enemy.reset_physics_interpolation();enemy.set_physics_process(true)
	a.player.position=Vector3(35,0,0);a.player.reset_physics_interpolation()
	for i in range(180):await physics_frame
	check(enemy.position.x>29.5,"enemy follows player across the original east boundary")
	Input.action_press("overview");await create_timer(.9).timeout
	var visible:Rect2=a.get_viewport().get_visible_rect().grow(-12.)
	for x in [-44.,44.]:
		for z in [-40.,40.]:
			var point:=Vector3(x,1.8,z)
			check(not a.camera.is_position_behind(point) and visible.has_point(a.camera.unproject_position(point)),"Tab view shows complete outer wall without near-plane clipping")
	Input.action_release("overview")
	a.queue_free();await process_frame
	print("OPEN_COURTYARD checks=%d failures=%s"%[checks,failures]);quit(0 if failures.is_empty() else 1)
