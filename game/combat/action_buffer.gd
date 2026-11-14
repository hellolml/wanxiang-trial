extends RefCounted
## Keep only the most recent intent, for at most 180 ms of simulation time.
## Menus/death cancel it; a key pressed seconds before readiness never fires later.
const WINDOW:=.18
var action:=""
var remaining:=0.0

func clear() -> void:
	action="";remaining=0.0

func delay(host, id: String) -> float:
	var p=host.player
	match id:
		"attack":return -1.0 if p.blocking else maxf(p.attack_cd,p.dash_time)
		"dash":return maxf(p.dash_cd,p.dash_time)
		"totem":return p.totem_cd
		"shield_throw":return maxf(host.pan_skills.shield_throw_cd,p.dash_time)
		"storm":return maxf(host.pan_skills.storm_cd,p.dash_time)
	return -1.0

func request(host, id: String) -> bool:
	clear()
	if not host.is_simulating() or not host.player.rules.alive:return false
	var wait:=delay(host,id)
	if wait<0 or wait>WINDOW:return false
	if wait<=0:return _execute(host,id)
	action=id;remaining=WINDOW
	return true

func tick(host, delta: float) -> void:
	if not host.is_simulating() or not host.player.rules.alive:
		clear();return
	if action.is_empty():return
	remaining-=maxf(0,delta)
	if remaining<-.00001:clear();return
	var wait:=delay(host,action)
	if wait<0:clear();return
	if wait<=0:
		var id:=action
		clear()
		_execute(host,id)

func _execute(host, id: String) -> bool:
	match id:
		"attack":host.player.try_attack()
		"dash":host.player.try_dash()
		"totem":host.player.try_totem()
		"shield_throw":return host.pan_skills.cast_shield()
		"storm":return host.pan_skills.cast_storm()
	return true
