// Shared colour field lets river shoulders meet the meadow without a painted seam.
export const MEADOW_GLSL=`
    float meadowHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float meadowNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(meadowHash(i),meadowHash(i+vec2(1,0)),f.x),mix(meadowHash(i+vec2(0,1)),meadowHash(i+vec2(1,1)),f.x),f.y);}
 // World-space blades are shaded surface detail, not extra navigation objects.
 // Jitter and direction vary per cell; pixel footprints suppress distant noise.
 float meadowBlade(vec2 p){
    float pixel=max(length(fwidth(p)),.001);
    if(pixel>=.45)return 0.;
    vec2 cell=floor(p),uv=fract(p)-.5;
    float seed=meadowHash(cell),angle=seed*6.283185;
    uv-=vec2(meadowHash(cell+vec2(19.,7.)),meadowHash(cell+vec2(3.,31.)))*.30-.15;
    uv=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*uv;
    float width=.035+.035*meadowHash(cell+vec2(7.,11.));
    float distance=max(abs(uv.x)-width*(1.-clamp(uv.y/.24,0.,1.)),abs(uv.y)-.24);
    return (1.-smoothstep(-pixel,pixel,distance))*(1.-smoothstep(.13,.45,pixel));
 }
 float bladeRelief(vec2 p){return meadowBlade(p*3.1)*.008;}
 float valleyMeadowRelief(vec2 p){
    float detail=1.-smoothstep(.25,1.,length(fwidth(p*3.1)));
    return (meadowNoise(p*2.2)*.012+bladeRelief(p))*detail;
 }
 vec3 valleyYardGroundColor(vec2 p,vec3 grass,vec4 habitat){
    if(habitat.a<=0.)return grass;
    vec2 warp=p+vec2(meadowNoise(p*.13),meadowNoise(p*.13+17.))*1.8;
    float wear=habitat.a*(.10+smoothstep(.34,.75,meadowNoise(warp*.28))*.42);
    vec3 soil=vec3(.26,.235,.155)*(.87+meadowNoise(p*3.)*.2);
    grass=mix(grass,soil,wear);
    vec2 cell=floor(p*2.3),uv=fract(p*2.3)-.5;
    float pebble=(1.-smoothstep(.045,.12,length(uv)))*step(.82,meadowHash(cell))*habitat.a;
    return mix(grass,vec3(.36,.35,.29),pebble*.25);
 }
 vec3 valleyMeadowColor(vec2 meadowWorld){
    float broad=meadowNoise(meadowWorld*.085);
    float tuft=meadowNoise(meadowWorld*.65);
    float fine=meadowNoise(meadowWorld*4.);
    vec3 lush=vec3(.065,.160,.028),dry=vec3(.190,.245,.080),soil=vec3(.265,.218,.137);
    vec3 meadow=mix(lush,dry,smoothstep(.30,.90,broad));
    float bare=smoothstep(.64,.81,broad*.55+tuft*.45);
    meadow=mix(meadow,soil,bare*.6);
    meadow*=.87+tuft*.19+fine*.025;
    float fleck=smoothstep(.82,.97,fine)*smoothstep(.55,.75,tuft);
    meadow=mix(meadow,vec3(.45,.40,.20),fleck*.08);
    float grassCover=(1.-bare)*smoothstep(.27,.63,tuft);
    float blade=meadowBlade(meadowWorld*3.1);
    vec3 grassTone=mix(vec3(.055,.125,.022),vec3(.28,.34,.095),meadowHash(floor(meadowWorld*3.1)+vec2(11.,23.)));
    meadow=mix(meadow,grassTone,blade*grassCover*.48);
    // Sparse exposed mineral grains between vegetation, with no fixed grid dots.
    vec2 grainP=meadowWorld*6.2;
    float grainPixel=max(length(fwidth(grainP)),.001);
    if(grainPixel<.4){
     vec2 grainCell=floor(grainP);
     vec2 grainUV=fract(grainP)-vec2(meadowHash(grainCell+vec2(9.,5.)),meadowHash(grainCell+vec2(2.,17.)));
     float grain=(1.-smoothstep(.035-grainPixel,.035+grainPixel,length(grainUV)))*step(.83,meadowHash(grainCell));
     grain*=1.-smoothstep(.12,.4,grainPixel);
     meadow=mix(meadow,vec3(.39,.36,.24),grain*(.08+bare*.22));
    }
return meadow;
 }
 vec3 valleyPaintedMeadow(sampler2D image,vec2 p){
    vec2 secondUV=mat2(.8,-.6,.6,.8)*p/17.+vec2(.37,.81);
    vec3 painted=mix(texture2D(image,p/10.).rgb,texture2D(image,secondUV).rgb,.3);
    return painted*vec3(.86,1.14,.82)*(.86+valleyMeadowColor(p)*.5);
 }
 // Meadow moisture follows the real shoreline, not an arbitrary blue-green
 // stripe. Woodland roots and yard dust retain their authoritative mask.
 vec3 valleyMeadowEcotone(vec2 p,vec3 grass,vec4 habitat,float shoreDistance){
    float bank=1.-smoothstep(1.5,13.,max(0.,shoreDistance));
    float verge=smoothstep(.03,.30,habitat.r)*(1.-smoothstep(.48,.90,habitat.r));
    if(bank<=0.&&verge<=0.)return grass;
    float island=meadowNoise(p*.24+vec2(11.,43.));
    float cover=smoothstep(.22,.68,island)*(1.-habitat.a);
    vec3 wetGrass=vec3(.080,.180,.050)*(.86+meadowNoise(p*1.6)*.22);
    grass=mix(grass,wetGrass,bank*(.26+cover*.40));
    // Irregular short-grass islands continue around natural woodland. The
    // scalar soil/litter mask still shades the trunk footprints afterwards.
    vec3 edgeGrass=vec3(.095,.190,.045)*(.92+island*.14);
    return mix(grass,edgeGrass,verge*cover*.33);
 }
 // Colour follows the actual planted habitat. Uneven loam and fallen leaves
 // replace the flat dark-green tint previously used beneath every tree.
 vec3 valleyWoodlandGroundColor(vec2 p,vec3 grass,vec4 habitat){
    float litter=meadowNoise(p*.36+vec2(27.,13.));
    float forest=smoothstep(.12,.82,habitat.r);
    vec3 loam=mix(vec3(.105,.082,.045),vec3(.235,.195,.115),litter);
    loam*=.86+meadowNoise(p*3.3)*.22;
    vec3 floorColor=mix(grass,loam,forest*(.44+litter*.28));
    vec2 leafP=p*1.8,cell=floor(leafP),uv=fract(leafP)-.5;
    float seed=meadowHash(cell+vec2(71.,29.)),angle=seed*6.283185;
    uv-=vec2(meadowHash(cell+5.),meadowHash(cell+17.))*.24-.12;
    uv=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*uv;
    float leafLength=.11+seed*.10,width=.055+meadowHash(cell+31.)*.035;
    float leafDistance=abs(uv.x)/width+abs(uv.y)/leafLength-1.;
    float leafAA=max(fwidth(leafDistance),.015);
    float leaf=(1.-smoothstep(-leafAA,leafAA,leafDistance))*step(.58,seed)*forest;
    leaf*=1.-smoothstep(.24,.62,length(fwidth(leafP)));
    vec3 leafTone=mix(vec3(.20,.135,.052),vec3(.38,.29,.125),seed);
    float rib=1.-smoothstep(.003,.014,abs(uv.x));
    floorColor=mix(floorColor,leafTone*(1.-rib*.18),leaf*.68);
    float understory=habitat.g*(.25+meadowNoise(p*.7)*.18);
    return mix(floorColor,floorColor*vec3(.68,.79,.56),understory);
 }
`;
