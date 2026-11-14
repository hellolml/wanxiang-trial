export function gateZeroContribution(shader){
 if(shader.fragmentShader.includes('if(pixel>=.45)return 0.;'))return;
 shader.fragmentShader=shader.fragmentShader
  .replace('float meadowBlade(vec2 p){','float meadowBlade(vec2 p){\n    float pixel=max(length(fwidth(p)),.001);\n    if(pixel>=.45)return 0.;')
  .replace('    float pixel=max(length(fwidth(p)),.001);\n    return','    return')
  .replace('vec3 valleyYardGroundColor(vec2 p,vec3 grass,vec4 habitat){','vec3 valleyYardGroundColor(vec2 p,vec3 grass,vec4 habitat){\n    if(habitat.a<=0.)return grass;')
  .replace('float bank=1.-smoothstep(1.5,13.,max(0.,shoreDistance));','float bank=1.-smoothstep(1.5,13.,max(0.,shoreDistance));\n    float verge=smoothstep(.03,.30,habitat.r)*(1.-smoothstep(.48,.90,habitat.r));\n    if(bank<=0.&&verge<=0.)return grass;')
  .replace('    float verge=smoothstep(.03,.30,habitat.r)*(1.-smoothstep(.48,.90,habitat.r));\n    vec3 edgeGrass=','    vec3 edgeGrass=')
  .replace(`    vec2 grainP=meadowWorld*6.2,grainCell=floor(grainP);
    vec2 grainUV=fract(grainP)-vec2(meadowHash(grainCell+vec2(9.,5.)),meadowHash(grainCell+vec2(2.,17.)));
    float grainPixel=max(length(fwidth(grainP)),.001);
    float grain=(1.-smoothstep(.035-grainPixel,.035+grainPixel,length(grainUV)))*step(.83,meadowHash(grainCell));
    grain*=1.-smoothstep(.12,.4,grainPixel);
    meadow=mix(meadow,vec3(.39,.36,.24),grain*(.08+bare*.22));`,
   `    vec2 grainP=meadowWorld*6.2;
    float grainPixel=max(length(fwidth(grainP)),.001);
    if(grainPixel<.4){
     vec2 grainCell=floor(grainP);
     vec2 grainUV=fract(grainP)-vec2(meadowHash(grainCell+vec2(9.,5.)),meadowHash(grainCell+vec2(2.,17.)));
     float grain=(1.-smoothstep(.035-grainPixel,.035+grainPixel,length(grainUV)))*step(.83,meadowHash(grainCell));
     grain*=1.-smoothstep(.12,.4,grainPixel);
     meadow=mix(meadow,vec3(.39,.36,.24),grain*(.08+bare*.22));
    }`)
  .replace('float grain=rockVolume(p*3.7);','')
  .replace('return grain*.009*visible-rockCrack(p)*.013;','float grain=visible>0.?rockVolume(p*3.7):0.;\n    return grain*.009*visible-rockCrack(p)*.013;')
  .replace('float graniteGrain=mix(.5,rockVolume(valleyRockWorld*8.),graniteDetail);','float graniteGrain=graniteDetail>0.?mix(.5,rockVolume(valleyRockWorld*8.),graniteDetail):.5;');
}
export function restoreZeroContribution(shader){
 shader.fragmentShader=shader.fragmentShader
  .replace('float meadowBlade(vec2 p){\n    float pixel=max(length(fwidth(p)),.001);\n    if(pixel>=.45)return 0.;','float meadowBlade(vec2 p){')
  .replace('    return (1.-smoothstep(-pixel,pixel,distance))','    float pixel=max(length(fwidth(p)),.001);\n    return (1.-smoothstep(-pixel,pixel,distance))')
  .replace('    if(habitat.a<=0.)return grass;\n','')
  .replace('    float verge=smoothstep(.03,.30,habitat.r)*(1.-smoothstep(.48,.90,habitat.r));\n    if(bank<=0.&&verge<=0.)return grass;\n','')
  .replace('    vec3 edgeGrass=','    float verge=smoothstep(.03,.30,habitat.r)*(1.-smoothstep(.48,.90,habitat.r));\n    vec3 edgeGrass=')
  .replace(`    vec2 grainP=meadowWorld*6.2;
    float grainPixel=max(length(fwidth(grainP)),.001);
    if(grainPixel<.4){
     vec2 grainCell=floor(grainP);
     vec2 grainUV=fract(grainP)-vec2(meadowHash(grainCell+vec2(9.,5.)),meadowHash(grainCell+vec2(2.,17.)));
     float grain=(1.-smoothstep(.035-grainPixel,.035+grainPixel,length(grainUV)))*step(.83,meadowHash(grainCell));
     grain*=1.-smoothstep(.12,.4,grainPixel);
     meadow=mix(meadow,vec3(.39,.36,.24),grain*(.08+bare*.22));
    }`,
   `    vec2 grainP=meadowWorld*6.2,grainCell=floor(grainP);
    vec2 grainUV=fract(grainP)-vec2(meadowHash(grainCell+vec2(9.,5.)),meadowHash(grainCell+vec2(2.,17.)));
    float grainPixel=max(length(fwidth(grainP)),.001);
    float grain=(1.-smoothstep(.035-grainPixel,.035+grainPixel,length(grainUV)))*step(.83,meadowHash(grainCell));
    grain*=1.-smoothstep(.12,.4,grainPixel);
    meadow=mix(meadow,vec3(.39,.36,.24),grain*(.08+bare*.22));`)
  .replace('float rockRelief(vec3 p){','float rockRelief(vec3 p){\n    float grain=rockVolume(p*3.7);')
  .replace('    float grain=visible>0.?rockVolume(p*3.7):0.;\n','')
  .replace('float graniteGrain=graniteDetail>0.?mix(.5,rockVolume(valleyRockWorld*8.),graniteDetail):.5;','float graniteGrain=mix(.5,rockVolume(valleyRockWorld*8.),graniteDetail);');
}
