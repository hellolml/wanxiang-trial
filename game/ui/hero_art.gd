extends RefCounted
## UI key art only. Live skinned models remain in ArtifactPreview and the arena.
const SHEET=preload("res://assets/ui/polish-v013/hero-portraits.png")
const FIGURES={"pan":Rect2(0,0,565,1024),"xian":Rect2(568,0,520,1024),"deng":Rect2(1088,0,448,1024)}
const FACES={"pan":Rect2(248,63,234,250),"xian":Rect2(646,74,233,250),"deng":Rect2(1151,142,286,300)}
static func texture(hero:String,face:=false) -> AtlasTexture:
	var result:=AtlasTexture.new();result.atlas=SHEET;result.region=(FACES if face else FIGURES).get(hero,FIGURES.pan);result.filter_clip=true;return result
static func portrait(hero:String) -> TextureRect:
	var result:=TextureRect.new();result.texture=texture(hero);result.expand_mode=TextureRect.EXPAND_IGNORE_SIZE
	result.stretch_mode=TextureRect.STRETCH_KEEP_ASPECT_CENTERED;result.size_flags_vertical=Control.SIZE_EXPAND_FILL;result.mouse_filter=Control.MOUSE_FILTER_IGNORE
	return result
