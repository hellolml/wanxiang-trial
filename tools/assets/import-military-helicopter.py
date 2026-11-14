"""Import the licensed light helicopter with independent authored rotor pivots.
Keep the vendor GLB intact; this derivative is only for the final game.
"""
import io,json,math,struct
from pathlib import Path
from PIL import Image

root=Path(__file__).resolve().parents[2]
source=root/'art/vendor/ithappy-military-free/Military_Free_glb/Separate_Assets_glb/Helicopter_001.glb'
blob=source.read_bytes();size=struct.unpack_from('<I',blob,12)[0]
g=json.loads(blob[20:20+size]);binary=blob[28+size:]
view=g['bufferViews'][g['images'][0]['bufferView']]
image=Image.open(io.BytesIO(binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']])).convert('RGB')
def accessor(index):
 a=g['accessors'][index];v=g['bufferViews'][a['bufferView']]
 dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
 fmt={5126:'f',5123:'H',5125:'I'}[a['componentType']]
 stride=v.get('byteStride',struct.calcsize(fmt)*dim)
 return [struct.unpack_from('<'+fmt*dim,binary,v.get('byteOffset',0)+a.get('byteOffset',0)+i*stride) for i in range(a['count'])]
def sample(uv):
 return image.getpixel((min(image.width-1,max(0,int(uv[0]*image.width))),min(image.height-1,max(0,int(uv[1]*image.height)))))

scale=.27;nodes=[]
for node in g['nodes']:
 bins={}
 for primitive in g['meshes'][node['mesh']]['primitives']:
  positions=accessor(primitive['attributes']['POSITION']);normals=accessor(primitive['attributes']['NORMAL'])
  uv=accessor(primitive['attributes']['TEXCOORD_0']);indices=[v[0] for v in accessor(primitive['indices'])]
  for i in range(0,len(indices),3):
   ids=indices[i:i+3];r,green,blue=sample(tuple(sum(uv[k][axis] for k in ids)/3 for axis in range(2)))
   if node['name'].startswith('Blade'):role='edge' if r>180 and green>180 else 'steel' if r>75 else 'dark'
   elif blue>r*1.16 and blue>green*1.04:role='glass'
   elif r>180 and green>140 and blue<green*.8:role='edge'
   elif r>green*1.5:role='red'
   elif max(r,green,blue)<65:role='dark'
   elif min(r,green,blue)>125:role='steel'
   else:role='army'
   part=bins.setdefault(role,{'material':role,'positions':[],'normals':[],'colors':[]})
   for k in ids:
    part['positions'].extend(round(v*scale,6) for v in positions[k])
    length=math.sqrt(sum(v*v for v in normals[k]));part['normals'].extend(round(v/length,6) for v in normals[k])
    colour=sample(uv[k]);shade=.70+.30*min(1,max(colour)/150)
    part['colors'].extend([round(shade,6)]*3)
 nodes.append({'name':node['name'],'translation':[round(v*scale,6) for v in node.get('translation',[0,0,0])],
  'children':node.get('children',[]),'parts':list(bins.values()),
  **{k:node[k] for k in ['rotation','scale'] if k in node}})
archive={'source':'ITHappy Military Free / Helicopter_001','scale':scale,'roots':g['scenes'][0]['nodes'],'nodes':nodes}
output=root/'web-art-lab/src/art/military-helicopter-data.js'
output.write_text('// Licensed derivative for this game. Regenerate: python3 tools/assets/import-military-helicopter.py\nexport default '+json.dumps(archive,separators=(',',':'))+';\n')
print('Imported helicopter:',sum(len(p['positions'])//9 for n in nodes for p in n['parts']),'triangles')
