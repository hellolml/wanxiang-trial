"""Import licensed Hummer body and an open-bed derivative for RTS utility roles.
UV sampling uses glTF's top-left image convention. Original normals and four
wheel pivots survive; grey vertex tint retains the atlas's panel shading.
"""
import json,struct,io,math
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2]
source=root/'art/vendor/ithappy-military-free/Military_Free_glb/Separate_Assets_glb/Hummer_003.glb'
b=source.read_bytes();length=struct.unpack_from('<I',b,12)[0];g=json.loads(b[20:20+length]);binary=b[28+length:]
v=g['bufferViews'][g['images'][0]['bufferView']];image=Image.open(io.BytesIO(binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB')
def acc(index):
 a=g['accessors'][index];v=g['bufferViews'][a['bufferView']];dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];fmt={5126:'f',5123:'H',5125:'I'}[a['componentType']];stride=v.get('byteStride',struct.calcsize(fmt)*dim)
 return[struct.unpack_from('<'+fmt*dim,binary,v.get('byteOffset',0)+a.get('byteOffset',0)+i*stride)for i in range(a['count'])]
def sample(uv):return image.getpixel((min(image.width-1,max(0,int(uv[0]*image.width))),min(image.height-1,max(0,int(uv[1]*image.height)))))
def mix(a,b,t):return tuple(tuple(x+(y-x)*t for x,y in zip(av,bv))for av,bv in zip(a,b))
def clip(vertices,axis,value,above):
 out=[]
 for i,a in enumerate(vertices):
  b=vertices[(i+1)%len(vertices)];da=(a[0][axis]-value)*(1 if above else -1);db=(b[0][axis]-value)*(1 if above else -1)
  if da>=0:out.append(a)
  if (da>=0)!=(db>=0):out.append(mix(a,b,da/(da-db)))
 return out
scale=.65
nodes=[]
for node in g['nodes']:
 triangles=[]
 for primitive in g['meshes'][node['mesh']]['primitives']:
  pos=acc(primitive['attributes']['POSITION']);norm=acc(primitive['attributes']['NORMAL']);uv=acc(primitive['attributes']['TEXCOORD_0']);ids=[i[0]for i in acc(primitive['indices'])]
  for i in range(0,len(ids),3):triangles.append([(pos[k],norm[k],uv[k])for k in ids[i:i+3]])
 def parts(pickup=False):
  bins={}
  for triangle in triangles:
   mean=tuple(sum(v[0][i]for v in triangle)/3 for i in range(3));rgb=sample(tuple(sum(v[2][i]for v in triangle)/3 for i in range(2)));r,green,blue=rgb
   if 'Wheel' in node['name']:role='rubber' if max(rgb)<125 else 'steel'
   elif blue>r*1.10:role='glass'
   elif r>220 and green>140 and blue<220:role='ceramic' if mean[1]>1.51 or mean[2]>1.05 and mean[1]>.95 else 'teal'
   elif r>green*1.55:role='red' if mean[2]<-2 or green<100 else 'edge'
   elif max(rgb)<115:role='dark'
   else:role='steel' if max(rgb)<190 else 'ceramic'
   polygons=[triangle]
   if pickup and 'Wheel' not in node['name']:
    # Partition at the bed height, then trim only the upper rear body. Clipping
    # interpolates normals/UVs, so the remaining cab has no oversized holes.
    polygons=[clip(triangle,1,1.10,False),clip(clip(triangle,1,1.10,True),2,-.10,True)]
   for polygon in polygons:
    if len(polygon)<3:continue
    part=bins.setdefault(role,{'material':role,'positions':[],'normals':[],'colors':[]})
    for i in range(1,len(polygon)-1):
     for position,normal,texcoord in [polygon[0],polygon[i],polygon[i+1]]:
      part['positions'].extend(round(x*scale,5)for x in position);length=math.sqrt(sum(x*x for x in normal));part['normals'].extend(round(x/length,5)for x in normal)
      color=sample(texcoord);shade=.73+.27*min(1,color[1]/215) if role=='teal' else .83+.17*min(1,max(color)/215)
      part['colors'].extend([round(shade,5)]*3)
  return list(bins.values())
 result={'name':node['name'],'translation':[round(x*scale,6)for x in node.get('translation',[0,0,0])],'children':node.get('children',[]),'parts':parts()}
 if 'Wheel' not in node['name']:result['pickupParts']=parts(True)
 if 'rotation'in node:result['rotation']=node['rotation']
 if 'scale'in node:result['scale']=node['scale']
 nodes.append(result)
archive={'source':'ITHappy Military Free / Hummer_003','scale':scale,'roots':g['scenes'][0]['nodes'],'nodes':nodes}
out=root/'web-art-lab/src/art/military-utility-data.js';out.write_text('// Licensed mesh derivative. Regenerate: python3 tools/assets/import-military-utility.py\nexport default '+json.dumps(archive,separators=(',',':'))+';\n')
print('Imported utility',sum(len(p['positions'])//9 for n in nodes for p in n['parts']),'triangles; pickup',sum(len(p['positions'])//9 for n in nodes for p in n.get('pickupParts',n['parts'])))
