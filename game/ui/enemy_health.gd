extends Sprite3D
## Small world-space health strips, updated only when health changes.
var record:Dictionary={}
var _last_hp:=-1.0
var _last_max:=-1.0
var _last_width:=-1
func _ready() -> void:
	billboard=BaseMaterial3D.BILLBOARD_ENABLED
	shaded=false
	pixel_size=.011
	no_depth_test=false
	position.y=2.95 if record.get("role","")=="charger" else 2.24
	if record.get("role","")=="boss":position.y=4.2
	_draw_health()
func _process(_delta:float) -> void:
	if record.is_empty():return
	if float(record.get("hp",0))!=_last_hp or float(record.get("max_hp",1))!=_last_max:_draw_health()
	visible=bool(record.get("alive",true))
func _draw_health() -> void:
	_last_hp=float(record.get("hp",0));_last_max=maxf(1.,float(record.get("max_hp",1)))
	var width:=clampi(ceili(_last_hp/_last_max*92),0,92)
	# Damage can change numerically without crossing a visible pixel. Avoid a
	# texture upload for each such hit in dense elemental chains.
	if width==_last_width:return
	_last_width=width
	var image:=Image.create(96,9,false,Image.FORMAT_RGBA8)
	image.fill(Color("101a26"))
	if width>0:image.fill_rect(Rect2i(2,2,width,5),Color("e77466"))
	if texture==null:texture=ImageTexture.create_from_image(image)
	else:(texture as ImageTexture).update(image)
