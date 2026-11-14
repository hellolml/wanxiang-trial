extends Control
## North is -Z; world X increases toward the right edge of the map.

const DEFAULT_BOUNDS := Rect2(-30, -25, 60, 50)
const BORDER := Color("101932")
const STONE := Color("344354")
const GOLD := Color("e4b867")

var _bounds := DEFAULT_BOUNDS
var _pools: Array[Rect2] = []
var _covers: Array[Rect2] = []
var _enemies: Array[Vector3] = []
var _caches: Array[Vector3] = []
var _player_position := Vector3.ZERO
var _aim := Vector3.FORWARD
var _has_player := false
var _avenues: Array=[]
var _zones: Array=[]
var _has_exit:=false
var _exit_position:=Vector3.ZERO

func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = true
	custom_minimum_size = Vector2(196, 164)

func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
		queue_redraw()

func configure(geometry: Dictionary) -> void:
	var candidate: Variant = geometry.get("bounds", DEFAULT_BOUNDS)
	_bounds = candidate.abs() if candidate is Rect2 else DEFAULT_BOUNDS
	if not _bounds.has_area() or not _bounds.is_finite():
		_bounds = DEFAULT_BOUNDS
	_pools.clear()
	_covers.clear()
	for pool: Variant in geometry.get("pools", []):
		if pool is Rect2 and pool.is_finite():
			_pools.append(pool.abs())
	for cover: Variant in geometry.get("covers", []):
		if cover is Rect2 and cover.is_finite():
			_covers.append(cover.abs())
	_caches = _positions(geometry.get("chests", []))
	_avenues=geometry.get("avenues",[])
	_zones=geometry.get("zones",[])
	_has_exit=geometry.get("exit") is Vector3
	if _has_exit:_exit_position=geometry.exit
	queue_redraw()

func update_markers(player_position: Vector3, aim: Vector3, enemies: Array, caches: Array) -> void:
	_player_position = player_position
	_aim = aim
	_has_player = player_position.is_finite()
	_enemies = _positions(enemies)
	_caches = _positions(caches)
	queue_redraw()

func _positions(values: Array) -> Array[Vector3]:
	var result: Array[Vector3] = []
	for value: Variant in values:
		if value is Vector3 and value.is_finite():
			result.append(value)
	return result

func _map_rect() -> Rect2:
	# Fit the rectangle's diagonal inside the circular bezel, not just its sides.
	var radius:=maxf(0.,minf(size.x,size.y)*.5-17.)
	var scale_factor:=radius*2./_bounds.size.length()
	var extent := _bounds.size * scale_factor
	return Rect2((size - extent) * 0.5, extent)

func _project(position: Vector2, map_rect: Rect2) -> Vector2:
	return map_rect.position + (position - _bounds.position) / _bounds.size * map_rect.size

func _draw_world_rect(rect: Rect2, map_rect: Rect2, color: Color) -> void:
	var clipped := rect.intersection(_bounds)
	if clipped.has_area():
		draw_rect(Rect2(_project(clipped.position, map_rect), clipped.size / _bounds.size * map_rect.size), color)

func _draw() -> void:
	if size.x < 2 or size.y < 2:
		return
	var compass_radius:=minf(size.x,size.y)*.5-4
	draw_circle(size*.5,compass_radius+3,Color("0c1728"),true,-1,true)
	draw_circle(size*.5,compass_radius,Color("112136e8"),true,-1,true)
	draw_arc(size*.5,compass_radius,0,TAU,96,GOLD,2,true)
	draw_arc(size*.5,compass_radius-4,0,TAU,96,Color("506478"),1,true)
	var map_rect := _map_rect()
	if not map_rect.has_area():
		return
	draw_rect(map_rect, STONE)
	for zone:Rect2 in _zones:_draw_world_rect(zone,map_rect,Color("3b5559"))
	var avenues:Array=_avenues if not _avenues.is_empty() else [Rect2(-5.5,_bounds.position.y,11,_bounds.size.y),Rect2(_bounds.position.x,-7.5,_bounds.size.x,9)]
	for avenue:Rect2 in avenues:_draw_world_rect(avenue,map_rect,Color("556171"))
	if _bounds.position.x <= 0 and _bounds.end.x >= 0:
		draw_line(_project(Vector2(0, _bounds.position.y), map_rect), _project(Vector2(0, _bounds.end.y), map_rect), GOLD, 1.0, true)
	if _bounds.position.y <= -3 and _bounds.end.y >= -3:
		draw_line(_project(Vector2(_bounds.position.x, -3), map_rect), _project(Vector2(_bounds.end.x, -3), map_rect), GOLD, 1.0, true)
	for x: float in [-22.0, 0.0, 22.0]:
		var center := Vector2(x, -3)
		var radius := 4.15 if x == 0 else 3.5
		if _bounds.encloses(Rect2(center - Vector2.ONE * radius, Vector2.ONE * radius * 2)):
			draw_arc(_project(center, map_rect), radius * map_rect.size.x / _bounds.size.x, 0, TAU, 24, GOLD, 1.0, true)
	for cover: Rect2 in _covers:
		_draw_world_rect(cover, map_rect, Color("1b2a39"))
	for pool: Rect2 in _pools:
		_draw_world_rect(pool.grow(0.35), map_rect, Color("277c8c"))
		_draw_world_rect(pool, map_rect, Color("53c7c7"))
	for position: Vector3 in _caches:
		if _has_exit and position==_exit_position:continue
		var world_point := Vector2(position.x, position.z)
		if _bounds.has_point(world_point):
			var point := _inset_point(_project(world_point, map_rect), map_rect, 5)
			var diamond := PackedVector2Array([point + Vector2(0, -4), point + Vector2(4, 0), point + Vector2(0, 4), point + Vector2(-4, 0)])
			draw_colored_polygon(diamond, Color("ffbd45"))
			diamond.append(diamond[0])
			draw_polyline(diamond, BORDER, 1.7, true)
	if _has_exit:
		var point:=_project(Vector2(_exit_position.x,_exit_position.z),map_rect)
		var color:=Color("6af0d3") if _exit_position in _caches else Color("9c8972")
		draw_arc(point,5.5,0,TAU,20,color,2.,true)
		draw_line(point+Vector2(-3,3),point+Vector2(0,-3),color,1.5,true)
		draw_line(point+Vector2(0,-3),point+Vector2(3,3),color,1.5,true)
	for position: Vector3 in _enemies:
		var world_point := Vector2(position.x, position.z)
		if _bounds.has_point(world_point):
			var point := _inset_point(_project(world_point, map_rect), map_rect, 4)
			draw_circle(point, 3.8, BORDER, true, -1.0, true)
			draw_circle(point, 2.6, Color("f67771"), true, -1.0, true)
	if _has_player:
		var direction := Vector2(_aim.x, _aim.z)
		if not direction.is_finite() or direction.length_squared() < 0.0001:
			direction = Vector2.UP
		direction = direction.normalized()
		var side := Vector2(-direction.y, direction.x)
		var point := _inset_point(_project(Vector2(_player_position.x, _player_position.z), map_rect), map_rect, 7)
		var arrow := PackedVector2Array([point + direction * 6, point - direction * 4 + side * 4, point - direction * 2, point - direction * 4 - side * 4])
		draw_colored_polygon(arrow, Color("fff6df"))
		arrow.append(arrow[0])
		draw_polyline(arrow, Color("166b77"), 2.1, true)
	draw_string(get_theme_default_font(), Vector2(size.x*.5-5,16), "N",HORIZONTAL_ALIGNMENT_LEFT,-1,14,GOLD)

func _inset_point(point: Vector2, rect: Rect2, margin: float) -> Vector2:
	var inset := minf(margin, minf(rect.size.x, rect.size.y) * 0.5)
	return point.clamp(rect.position + Vector2.ONE * inset, rect.end - Vector2.ONE * inset)
