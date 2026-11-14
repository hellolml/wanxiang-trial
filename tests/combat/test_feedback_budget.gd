extends SceneTree
var checks:=0
var failures: Array[String]=[]
func _initialize() -> void:call_deferred("run")
func check(ok: bool, message: String) -> void:
	checks+=1
	if not ok:failures.append(message);push_error(message)
func run() -> void:
	var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
	a.start_game();a.bots_active=false
	for node in [a,a.player,a.combat_text,a.combat_vfx,a.wanxiang]:node.set_physics_process(false)
	await physics_frame
	var text=a.combat_text
	var enemy: Dictionary=a.enemy_records[0]
	for i in range(1000):text.damage(enemy,1,true)
	check(text.pending.size()==1 and text.pending[str(enemy.id)].amount==1000,"burst damage is aggregated without losing its sum")
	text._physics_process(.17)
	check(text.active.size()==1 and text.active[0].node.text=="1000","merged damage emits one readable number")
	for i in range(1000):text.emit_text("反应",Vector3.ZERO,Color.GOLD)
	check(text.allocated==text.LIMIT and text.active.size()==text.LIMIT,"text allocation and active labels remain bounded")
	var at: Vector3=text.active[0].node.position
	a.menu_open=true;text._physics_process(10)
	check(text.active[0].node.position==at,"paused combat freezes pooled feedback")
	a.menu_open=false;text._physics_process(2)
	check(text.active.is_empty() and text.free_labels.size()==text.LIMIT,"expired labels return to the pool")
	text.emit_text("再用",Vector3.ZERO,Color.WHITE)
	check(text.allocated==text.LIMIT and text.active.size()==1,"feedback reuses existing labels")
	text.clear();check(text.active.is_empty() and text.pending.is_empty(),"room cleanup removes text and pending totals")
	var batch=a.academy.get_node("StaticPropBatches")
	check(batch.source_count>batch.batch_count and batch.batch_count>0,"static props use fewer draw instances")
	var inspected:=0
	for source in a.academy.find_children("*","MeshInstance3D",true,false):
		if not source.has_meta("static_batch"):continue
		var instance: MultiMeshInstance3D=source.get_meta("static_batch")
		var index: int=source.get_meta("static_batch_index")
		# Dummy RenderingServer does not store GPU instance transforms. Verify the
		# real buffer in the separate Compatibility-renderer run.
		if DisplayServer.get_name()!="headless":check((instance.global_transform*instance.multimesh.get_instance_transform(index)).is_equal_approx(source.global_transform),"batch retains exact authored transform")
		check(not source.visible and instance.visible,"source and batched geometry are never drawn twice")
		inspected+=1
	check(inspected==batch.source_count,"every batched mesh has a tracked source")
	# Expiry after an owner destroys a transient must remain harmless.
	var transient:=Node3D.new();a.add_child(transient);a._expire(transient,.05);transient.queue_free()
	await create_timer(.07).timeout
	a.free();await process_frame
	print("FEEDBACK_BUDGET_TEST checks=",checks," failures=",failures)
	quit(0 if failures.is_empty() else 1)
