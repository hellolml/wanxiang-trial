#!/usr/bin/env python3
"""Layered jade crescent blades, articulated bronze pivots and a faceted star core."""
import sys,math,json
from pathlib import Path
import bpy
sys.path.insert(0,str(Path(__file__).parent))
import build_polished_pan as p
import masterwork_surface as surface
b=p.b
for attr,folder in [('SOURCE','art/source/masterwork'),('EXPORT','art/export/masterwork'),('MODELS','game/assets/models/masterwork'),('QA','work/masterwork-v014')]:
    setattr(b,attr,b.ROOT/folder);getattr(b,attr).mkdir(parents=True,exist_ok=True)
b.COLORS.update({'iris':'52AD9E','iris_light':'AEEDD0','cyan':'C8F6E6','gold':'AA8857','gold_light':'E1C693','gold_dark':'554B3E','blue':'428896'})
original=b.finish
def finish(obj,name,color,bone=None,kind='cloth',smooth=True,subdiv=0,weights=None):
    obj=original(obj,name,color,bone,kind,smooth,subdiv,weights);return surface.augment(obj,color,kind,b)
b.finish=finish

def star():
    verts=[(0,0,.285)];n=16
    for i in range(n):
        a=i*math.tau/n;r=.106 if i%2==0 else .060;verts.append((math.sin(a)*r,math.cos(a)*r,.232))
    faces=[(0,i+1,(i+1)%n+1) for i in range(n)]
    obj=b.mesh_object('Cut eight point jade star',verts,faces,'iris_light',kind='metal',smooth=False)
    for rad,height,c in [(.146,.175,'gold_dark'),(.133,.195,'gold'),(.120,.228,'gold_light')]:b.ring('Layered core bearing',(0,0,height),rad,.018,c)
    for i in range(16):
        a=i*math.tau/16;x=.166*math.sin(a);y=.166*math.cos(a)
        o=b.rounded('Core clockwork gear tooth',(x,y,.187),(.044,.039,.037),'gold_dark',kind='metal',bevel=.006);o.rotation_euler.z=-a

def crescent(base):
    verts=[];faces=[];steps=40
    edge=[];inner=[]
    for i in range(steps+1):
        t=i/steps;a=base-.45+t*1.74
        ri=.245+.16*t;ro=ri+(.117*math.sin(math.pi*t)**.60+.022*(1-t))
        for layer in [-1,1]:
            for q in [0.,.48,1.]:
                rad=ri+(ro-ri)*q;z=.20+layer*(.012+.02*math.sin(q*math.pi))*max(.03,math.sin(t*math.pi)**.4)
                verts.append((math.cos(a)*rad,math.sin(a)*rad,z))
        edge.append((math.cos(a)*ro,math.sin(a)*ro,.207));inner.append((math.cos(a)*ri,math.sin(a)*ri,.210))
    for i in range(steps):
        for layer in [0,1]:
            for j in range(2):
                a=i*6+layer*3+j;faces.append((a,a+1,a+7,a+6))
        faces.extend([(i*6,i*6+3,(i+1)*6+3,(i+1)*6),(i*6+2,(i+1)*6+2,(i+1)*6+5,i*6+5)])
    faces.extend([(0,1,2,5,4,3),tuple(steps*6+j for j in [0,1,2,5,4,3])])
    b.mesh_object('Sculpted double bevel crescent blade',verts,faces,'iris',kind='metal',smooth=True)
    b.line('Sharpened pale jade cutting edge',edge,.0028,'iris_light',kind='metal')
    b.line('Inner blade engraved inlay',inner[5:-7],.003,'cyan',kind='metal')
    ca=math.cos(base);sa=math.sin(base)
    points=[(.12*ca,.12*sa,.175),(.23*ca+.045*sa,.23*sa-.045*ca,.19),(.29*ca+.07*sa,.29*sa-.07*ca,.20)]
    b.tube('Articulated sculpted bronze blade arm',points,[.038,.037,.033],'gold',kind='metal',segments=8,subdiv=1,flat=.64)
    for x,y,z in points[1:]:
        for rad,c in [(.043,'gold_dark'),(.032,'gold_light'),(.020,'blue')]:b.ring('Recessed blade axle bearing',(x,y,z+.027),rad,.008,c)
        b.line('Axle screw slot',[(x-.012,y,z+.037),(x+.012,y,z+.037)],.002,'gold_dark',kind='metal')
    for a in [base+.1,base+.35]:
        x=math.cos(a)*.215;y=math.sin(a)*.215
        b.ellipsoid('Flush plate rivet',(x,y,.219),(.009,.009,.005),'gold_light',kind='metal',segments=12,rings=8)

def main():
    b.reset();b.MATS={};surface.MATERIALS.clear();p.atlas();star()
    for i in range(3):crescent(i*math.tau/3)
    mesh=b.join_character('Orbit crescent gyroscope masterwork');surface.bake(mesh,b.SOURCE,'artifact_orbit_blades',1024,.14)
    record=b.export_model('artifact_orbit_blades',mesh)
    (b.EXPORT/'orbit-manifest.json').write_text(json.dumps([record],ensure_ascii=False,indent=2)+'\n')
    if not b.args.skip_render:b.render_view('orbit_masterwork',(1.9,3,2.5),(0,0,.18),1.15,900,background=(.28,.28,.25,1))
if __name__=='__main__':main()
