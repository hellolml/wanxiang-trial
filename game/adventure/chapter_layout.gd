extends RefCounted
## One spatial contract for movement, pathfinding, interaction, camera and minimap.
const BOUNDS := Rect2(-44,-40,88,80)
const SPAWN := Vector3(0,0,17)
const EXIT := Vector3(0,0,-35)
const GATE := Vector3(0,0,-39)
const EXIT_REACH := 3.0
const SITES := [Vector3(-35,0,13),Vector3(35,0,13),Vector3(35,0,-13),Vector3(-35,0,-13)]
const AVENUES := [Rect2(-5,-40,10,80),Rect2(-44,-5,88,10)]
const ZONES := [Rect2(-42,-23,12,46),Rect2(30,-23,12,46),Rect2(-25,-38,50,10),Rect2(-25,27,50,11)]
static func site_position(index:int,stage:int) -> Vector3:
	return SITES[(index+stage)%SITES.size()]
