extends SceneTree
var out:="/Users/mingliaoli/code/wanxiang-trial/work/wanxiang-v012"
func _initialize() -> void:call_deferred("run")
func shot(name: String) -> void:
 await create_timer(.35).timeout
 await RenderingServer.frame_post_draw
 root.get_texture().get_image().save_png(out.path_join(name+".png"))
func run() -> void:
 var a=load("res://scenes/main.tscn").instantiate();root.add_child(a);a.sfx.clear()
 a.start_game();a.bots_active=false
 for e in a.enemy_records:e.node.set_physics_process(false)
 await create_timer(.4).timeout
 DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED);DisplayServer.window_set_size(Vector2i(1280,800))
 a.hub.wanxiang_page();await shot("01-builds")
 a.hub.items();await shot("02-items")
 a.hub.wanxiang_view.show(a.hub,"反应");await shot("03-reactions")
 a.hub.close()
 a.player.position=Vector3(0,0,12);a.player.reset_physics_interpolation()
 for e in a.enemy_records:e.node.hide();e.alive=false;e.respawn=999
 a.enemy_records.clear()
 for at in [Vector3(0,0,8),Vector3(1.3,0,8),Vector3(-1.3,0,8)]:a._spawn_enemy(at)
 for e in a.enemy_records:e.hp=2000.0;e.max_hp=2000.0
 for id in ["tide_pearl","storm_cell","splinter_prism","barrier_core"]:a.player.rules.set_artifact_level("artifact_"+id,2)
 a.wanxiang._spell("skill_tide_pool",a.player.position,Vector3(0,0,8),8,false)
 a.wanxiang._spell("skill_gale_vortex",a.player.position,Vector3(0,0,8),9,false)
 a._update_hud();await shot("04-combat")
 a.hub.wanxiang_page();await shot("05-discovered")
 a.queue_free();await process_frame;quit()
