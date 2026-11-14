extends RefCounted
## A single opaque floor: all joints, bevels, cracks and inlays are shaded, no depth overlap.
static func material(stage:=0) -> ShaderMaterial:
	var shader:=Shader.new()
	shader.code="""
shader_type spatial;
varying vec2 p;
uniform vec3 stone_color : source_color=vec3(.69,.64,.54);
float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 v){vec2 i=floor(v);vec2 f=fract(v);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void vertex(){p=(MODEL_MATRIX*vec4(VERTEX,1.)).xz;}
void fragment(){
 vec2 tile=p/vec2(1.43,1.08);tile.x+=mod(floor(tile.y),2.)*.5;
 tile+=vec2(noise(p*2.2),noise(p*2.9+6.))*.009;
 vec2 id=floor(tile);vec2 f=fract(tile);vec2 edge=min(f,1.-f);
 vec2 aa=max(fwidth(tile),vec2(.0008));
 float seam=1.-min(smoothstep(.002,.006+aa.x,edge.x),smoothstep(.002,.006+aa.y,edge.y));
 float bevel=min(smoothstep(.009,.034+aa.x,edge.x),smoothstep(.009,.034+aa.y,edge.y));
 float n=noise(p*2.7)*.020+noise(p*15.)*.012;
 vec3 stone=stone_color*(.88+hash(id)*.18)+n;
 float weather=noise(p*.57)*noise(p*4.2);
 stone=mix(stone,vec3(.44,.405,.34),weather*.19);
 // Faint diagonal fractures vary per slab, with screen-space anti-aliasing.
 float crack=abs(f.x*.77+f.y*.32-.2-hash(id+3.)*.65);
 float fracture=(1.-smoothstep(.001,.004+fwidth(crack),crack))*step(.8,hash(id+19.));
 stone*=1.-fracture*.21;
 float chip=smoothstep(.54,.73,noise(p*12.+hash(id)*11.))*(1.-bevel);
 stone*=.90+.10*bevel;stone=mix(stone,vec3(.32,.30,.26),seam*.42+chip*.16);
 // Sparse moss grows along peripheral joints, keeping the fighting lanes clear.
 float border=smoothstep(18.,26.,abs(p.x))+smoothstep(19.,24.,abs(p.y));
 float moss=smoothstep(.44,.74,noise(p*1.7))*border*(seam*.60+(1.-bevel)*.65);
 stone=mix(stone,vec3(.27,.32,.16),clamp(moss,0.,.5));
 float lane=abs(abs(p.x)-4.15);float trim=1.-smoothstep(.032,.032+fwidth(lane),lane);
 stone=mix(stone,vec3(.43,.40,.31),trim*.58);
 vec2 center=p.y<0.?vec2(0,-18.):vec2(0,8.);
 float radius=length(p-center);float rw=max(fwidth(radius),.001);
 float circle=1.-smoothstep(.026,.026+rw,min(abs(radius-3.),abs(radius-3.28)));
 float r2=length(p-vec2(0,17));circle=max(circle,1.-smoothstep(.026,.026+rw,min(abs(r2-2.2),abs(r2-2.46))));
 float angle=atan(p.y-center.y,p.x);float rune=step(.89,cos(angle*8.))*step(2.70,radius)*step(radius,2.91);
 float spoke=step(.978,cos(angle*12.))*smoothstep(2.20,2.26,radius)*(1.-smoothstep(2.75,2.80,radius));
 float inner=1.-smoothstep(.018,.018+rw,abs(radius-2.18));
 stone=mix(stone,vec3(.38,.39,.31),max(circle*.57,max(rune*.23,max(spoke*.32,inner*.30))));
 // Geometric derivatives perturb the existing surface normal. No extra planes,
 // vertex displacement, transparency or moving detail can fight the floor depth.
 float height=.012*bevel-.007*seam-.004*fracture-.006*chip+noise(p*6.)*.006;
 vec3 dp1=dFdx(VERTEX);vec3 dp2=dFdy(VERTEX);
 vec3 gradient_x=cross(dp2,NORMAL);vec3 gradient_y=cross(NORMAL,dp1);float det=dot(dp1,gradient_x);
 if(abs(det)>.000001) NORMAL=normalize(abs(det)*NORMAL-sign(det)*(dFdx(height)*gradient_x+dFdy(height)*gradient_y));
 ALBEDO=stone;ROUGHNESS=.84+weather*.10;AO=.83+.17*bevel;
}
"""
	var mat:=ShaderMaterial.new();mat.shader=shader
	mat.set_shader_parameter("stone_color",Color(["a89b83","98a08c","ada08a"][stage%3]))
	return mat
