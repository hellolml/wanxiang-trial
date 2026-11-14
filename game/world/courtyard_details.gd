extends Node3D
## Small authored meshes are instanced in batches; no colliders or coplanar decals.
func build(stage:int) -> void:
	name="CourtyardSurfaceDetails"
	var rng:=RandomNumberGenerator.new();rng.seed=13007+stage
	var vertices:=PackedVector3Array([Vector3(0,0,-.15),Vector3(-.055,.025,0),Vector3(0,.035,.04),Vector3(.055,.02,0),Vector3(0,0,.15)])
	var surface:=SurfaceTool.new();surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for index in [0,1,2,0,2,3,1,4,2,2,4,3]:surface.add_vertex(vertices[index])
	surface.generate_normals()
	var leaf_material:=StandardMaterial3D.new();leaf_material.albedo_color=Color("aaa46e");leaf_material.vertex_color_use_as_albedo=true;leaf_material.roughness=.92;leaf_material.cull_mode=BaseMaterial3D.CULL_DISABLED
	var leaves:=surface.commit();leaves.surface_set_material(0,leaf_material)
	var points:Array[Vector3]=[]
	for side in [-1.,1.]:
		for z in range(-22,23,4):
			points.append(Vector3(side*26,0,z))
		for x in [6.,10.,16.,22.]:points.append(Vector3(side*x,0,-23.1))
		for z in [-13.5,16.5]:points.append(Vector3(side*6.7,0,z))
		for z in [-15.,15.]:points.append(Vector3(side*13.6,0,z))
	var scatter:=MultiMesh.new();scatter.transform_format=MultiMesh.TRANSFORM_3D;scatter.use_colors=true;scatter.mesh=leaves;scatter.instance_count=points.size()*22
	var gravel_mesh:=SphereMesh.new();gravel_mesh.radius=.14;gravel_mesh.height=.17;gravel_mesh.radial_segments=5;gravel_mesh.rings=2
	var rock_material:=StandardMaterial3D.new();rock_material.albedo_color=Color("b2a58b");rock_material.vertex_color_use_as_albedo=true;rock_material.roughness=.95;gravel_mesh.material=rock_material
	var gravel:=MultiMesh.new();gravel.transform_format=MultiMesh.TRANSFORM_3D;gravel.use_colors=true;gravel.mesh=gravel_mesh;gravel.instance_count=points.size()*4
	for i in range(scatter.instance_count):
		var center:Vector3=points[i/22]
		var position:=center+Vector3(rng.randfn(0,1.1),.026,rng.randfn(0,.75))
		var basis:=Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3.ONE*rng.randf_range(.55,1.3))
		scatter.set_instance_transform(i,Transform3D(basis,position))
		scatter.set_instance_color(i,Color.from_hsv(rng.randf_range(.16,.26),rng.randf_range(.18,.47),rng.randf_range(.65,1.)))
	for i in range(gravel.instance_count):
		var center:Vector3=points[i/4]
		var position:=center+Vector3(rng.randfn(0,.6),.07,rng.randfn(0,.45))
		var basis:=Basis(Vector3.UP,rng.randf()*TAU).scaled(Vector3(rng.randf_range(.6,1.4),rng.randf_range(.5,1.1),rng.randf_range(.7,1.2)))
		gravel.set_instance_transform(i,Transform3D(basis,position));gravel.set_instance_color(i,Color.WHITE* rng.randf_range(.75,1.))
	for batch in [scatter,gravel]:
		var node:=MultiMeshInstance3D.new();node.multimesh=batch;node.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF;add_child(node)
