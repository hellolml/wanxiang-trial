extends Node3D
## Cosmetic only: shared imported meshes, per-instance poses, no gameplay state.
var kind:=""
var asset: Node3D
var animator: AnimationPlayer
var clips: Dictionary={}
var barrel: Node3D
var barrel_rest:=Vector3.ZERO
var drill: Node3D
var cargo: Node3D
var body: Node3D
var body_rest:=Vector3.ZERO
var shot_remaining:=0.0
var movement:=0.0
var cycle:=0.0
var mode:=""
var pose_clock:=0.0
static var next_slot:=0
var animation_slot:=0

func configure(model: Node3D, unit_kind: String) -> void:
	asset=model;kind=unit_kind
	for player in asset.find_children("*","AnimationPlayer",true,false):
		animator=player
		# Compatibility skinning is costly for crowds. Positions still interpolate every frame;
		# only distant limb poses are updated at a staggered 15 Hz (idle breathing at 6 Hz).
		animator.callback_mode_process=AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
		animation_slot=next_slot%5;next_slot+=1
		pose_clock=fmod(get_instance_id()*.61803398875,.065)
		for clip in animator.get_animation_list():
			var short_name: String=String(clip).replace("|","/").get_file().to_lower()
			clips[short_name]=clip
			if short_name in ["idle","run","block_loop"]:animator.get_animation(clip).loop_mode=Animation.LOOP_LINEAR
		break
	barrel=asset.find_child("Barrel",true,false)
	if barrel:barrel_rest=barrel.position
	drill=asset.find_child("Drill",true,false);cargo=asset.find_child("Cargo",true,false)
	body=asset.find_child("Body",true,false)
	if body:body_rest=body.position
	set_meta("legion_asset",true)

func fire() -> void:
	shot_remaining=.48 if kind in ["guard","ranger","commander"] else .3
	if animator and clips.has("attack"):
		animator.play(clips.attack,.06);animator.seek(0,true);mode="attack"

func pose(dt: float, moving: bool, cargo_fraction:=1.0) -> void:
	shot_remaining=maxf(0,shot_remaining-dt)
	movement=move_toward(movement,1.0 if moving else 0.0,dt*7)
	cycle+=dt*(10.0 if moving else 1.5)
	if animator:
		var state: String="attack" if shot_remaining>0 and clips.has("attack") else "run" if moving else "idle"
		if state!=mode and clips.has(state):
			animator.play(clips[state],.14);mode=state
			animator.speed_scale=1.1 if state=="run" else 1.0
		pose_clock+=dt
		var interval: float=1.0/60 if bool(get_meta("detailed",true)) else 1.0/(15 if moving or shot_remaining>0 else 6)
		if pose_clock>=interval and (bool(get_meta("detailed",true)) or Engine.get_process_frames()%5==animation_slot):
			animator.advance(minf(pose_clock,.25));pose_clock=0
	if barrel:barrel.position=barrel_rest+Vector3(0,0,.25*pow(shot_remaining/.3,2))
	if body:body.position=body_rest+Vector3(0,sin(cycle)*.018*movement,0)
	if drill:drill.rotation.z+=dt*(9.0 if moving else 2.5)
	if cargo:cargo.scale.y=.22+.78*clampf(cargo_fraction,0,1)
