extends RefCounted
## One shared game; platform-specific input, presentation and performance defaults.
static func enabled() -> bool:
	return OS.has_feature("android") or "--mobile" in OS.get_cmdline_user_args()

static func configure(window: Window) -> void:
	if not enabled():return
	window.content_scale_size=Vector2i(1440,900)
	window.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	window.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
	window.get_tree().auto_accept_quit=false
	window.get_tree().quit_on_go_back=false
	Input.emulate_mouse_from_touch=true
	if not OS.has_feature("android"):Input.emulate_touch_from_mouse=true

static func defaults(settings: Dictionary) -> void:
	if not enabled():return
	settings.fps=30
	settings.msaa=0
	settings["resolution_scale"]=0.7

static func safe_rect(viewport: Viewport) -> Rect2:
	var full:=viewport.get_visible_rect()
	if not OS.has_feature("android"):return full
	var safe:=Rect2(DisplayServer.get_display_safe_area())
	if safe.size.x<=0 or safe.size.y<=0:return full
	return (viewport.get_screen_transform().affine_inverse()*safe).intersection(full)

static func bleed_background(control: Control) -> void:
	if not enabled():return
	control.set_meta("mobile_full_bleed",true)
	var safe:=safe_rect(control.get_viewport())
	var full:=control.get_viewport().get_visible_rect()
	control.offset_left=-safe.position.x;control.offset_top=-safe.position.y
	control.offset_right=full.end.x-safe.end.x;control.offset_bottom=full.end.y-safe.end.y
