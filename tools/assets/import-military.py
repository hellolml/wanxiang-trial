"""Import licensed Tank_006 geometry with original articulation and baked UV colour.
Palette swatches become faction/metal/rubber materials; camouflage is sampled into
vertex colours so battle skinning and far-distance batches retain it offline.
"""
import json, struct, collections
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2]
source=root/'art/vendor/ithappy-military-free/Military_Free_glb/Separate_Assets_glb/Tank_006.glb'
b=source.read_bytes(); size=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+size]); binary=b[28+size:]
images=[]
for im in j['images']:
 v=j['bufferViews'][im['bufferView']]
 import io
 images.append(Image.open(io.BytesIO(binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB'))
def acc(i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];fmt={5126:'f',5123:'H',5125:'I'}[a['componentType']];s=struct.calcsize(fmt)
 return [struct.unpack_from('<'+fmt*n,binary,v.get('byteOffset',0)+a.get('byteOffset',0)+k*v.get('byteStride',s*n)) for k in range(a['count'])]
def rgb(uv,image):
 u,v=uv;return image.getpixel((max(0,min(image.width-1,int(u*image.width))),max(0,min(image.height-1,int((1-v)*image.height)))))
def linear(x):
 x=x/255;return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
scale=.40
nodes=[]
for node in j['nodes']:
 result={'name':node['name'],'translation':[round(v*scale,6) for v in node.get('translation',[0,0,0])],'children':node.get('children',[]),'parts':[]}
 if 'rotation' in node:result['rotation']=node['rotation']
 if 'scale' in node:result['scale']=node['scale']
 bins={}
 for prim in j['meshes'][node['mesh']]['primitives']:
  pos=acc(prim['attributes']['POSITION']); normals=acc(prim['attributes']['NORMAL']); uv=acc(prim['attributes']['TEXCOORD_0']); indices=[v[0] for v in acc(prim['indices'])]
  for k in range(0,len(indices),3):
   ids=indices[k:k+3];u=[sum(uv[i][axis] for i in ids)/3 for axis in range(2)]; r,g,blue=rgb(u,images[prim['material']]);name=node['name']
   if prim['material']==1:role='camouflage'
   elif 'Tread' in name:role='rubber'
   elif r>g*1.7 and g>blue*1.4:role='steel' if 'gun' in name else 'teal'
   elif r>200 and g<100:role='red'
   elif r<160 and blue<r*.8:role='edge'
   elif 'Wheel' in name:role='steel'
   elif 'gun' in name:role='dark'
   elif blue>r*1.08:role='glass'
   else:role='ceramic' if r>210 else 'dark'
   p=bins.setdefault(role,{'material':role,'positions':[],'normals':[],**({'colors':[]} if role=='camouflage' else {})})
   vertices=[(pos[i],normals[i],uv[i]) for i in ids]
   # Extra sampling only on broad camouflage panels; retains small markings without textures.
   if role=='camouflage':
    def mid(a,b):return tuple(tuple((x+y)/2 for x,y in zip(a[q],b[q])) for q in range(3))
    a,bv,c=vertices;ab,bc,ca=mid(a,bv),mid(bv,c),mid(c,a);triangles=[(a,ab,ca),(ab,bv,bc),(ca,bc,c),(ab,bc,ca)]
   else:triangles=[vertices]
   for triangle in triangles:
    for position,normal,texcoord in triangle:
     p['positions'].extend(round(v*scale,5) for v in position); length=sum(v*v for v in normal)**.5;p['normals'].extend(round(v/length,5) for v in normal)
     if role=='camouflage':p['colors'].extend(round(linear(v),5) for v in rgb(texcoord,images[1]))
 result['parts']=list(bins.values());nodes.append(result)
archive={'source':'ITHappy Military Free / Tank_006','scale':scale,'roots':j['scenes'][0]['nodes'],'nodes':nodes}
out=root/'web-art-lab/src/art/military-tank-data.js';out.write_text('// Licensed mesh import. Regenerate: python3 tools/assets/import-military.py\nexport default '+json.dumps(archive,separators=(',',':'))+';\n')
print(out, 'triangles',sum(len(p['positions'])//9 for n in nodes for p in n['parts']))
