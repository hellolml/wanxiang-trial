#!/usr/bin/env python3
"""Armored courtyard guards using the same authored material and motion pipeline."""
import importlib.util,math,json,sys
from pathlib import Path
import bpy
spec=importlib.util.spec_from_file_location('refined',Path(__file__).with_name('build_refined_heroes.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r);b=r.b;p=r.p
sys.path.insert(0,str(Path(__file__).parent));from bake_model_surface import bake
b.COLORS.update({'blue':'454D55','blue_dark':'272E38','blue_light':'687681','gold':'AAA087','gold_light':'DBD0B7','gold_dark':'625D54','amber':'AB5347','iris':'8C4A42','cyan':'ED9367','pants':'323A44','ivory':'B6B0A2'})
def helmet(kind):
 b.loft('Sculpted closed guard helm',[(0,0,1.70,.11,.10),(0,0,1.78,.21,.16),(0,0,1.96,.235,.20),(0,0,2.09,.21,.16),(0,0,2.16,.04,.05)],'blue','head',segments=24,subdiv=1,kind='metal')
 b.plate('Dark angular visor',[(-.20,.06),(-.12,.105),(.12,.105),(.20,.06),(.14,-.045),(0,-.1),(-.14,-.045)],(0,.177,1.935),.027,'blue_dark','head','metal',bevel=.006)
 for s in [-1,1]:
  b.line('Amber watchful visor slit',[(s*.035,.21,1.965),(s*.142,.191,1.98)],.008,'amber','head','glow')
  b.plate('Helmet cheek plate',[(s*.12,.035),(s*.21,.09),(s*.23,-.05),(s*.13,-.14),(s*.075,-.07)],(0,.16,1.835),.03,'gold','head','metal',bevel=.009)
 b.line('Helmet central brow',[(-.20,.19,2.017),(0,.205,2.055),(.20,.19,2.017)],.012,'gold','head','metal')
 b.plate('Crimson helmet crest',[(-.037,-.08),(-.04,.15),(0,.25),(.043,.1),(.035,-.08)],(0,-.015,2.13),.20,'amber','head',bevel=.008)
 b.plate('Visor nose guard',[(-.035,.09),(.035,.09),(.05,-.04),(0,-.11),(-.05,-.04)],(0,.205,1.91),.035,'gold','head','metal',bevel=.006)
 if kind=='scout':
  for rad,c in [(.26,'gold_dark'),(.23,'gold'),(.18,'blue')]:b.ring('Guard circular buckler',(.56,.245,1.10),rad,.055,c,'hand.L','metal',rotation=(math.pi/2,0,0))
  b.ellipsoid('Buckler central boss',(.56,.264,1.10),(.13,.054,.13),'gold','hand.L','metal')
  b.rounded('Sword wrapped grip',(-.535,.12,1.16),(.065,.072,.25),'leather','hand.R',bevel=.01)
  b.rounded('Sword crossguard',(-.535,.12,1.28),(.25,.09,.055),'gold','hand.R','metal',bevel=.012)
  b.plate('Broad steel guard sword',[(-.052,-.1),(-.052,.57),(0,.75),(.052,.57),(.052,-.1)],(-.535,.12,1.35),.035,'gold_light','hand.R','metal',bevel=.004)
  b.line('Blade centre fuller',[(-.535,.141,1.39),(-.535,.141,1.94)],.008,'blue_light','hand.R','metal')
 else:
  b.rounded('Ember launcher stock',(-.53,.14,1.14),(.18,.23,.23),'gold_dark','hand.R','metal',bevel=.035)
  b.line('Heavy launcher barrel',[(-.53,.2,1.17),(-.53,.64,1.17)],.073,'blue_dark','hand.R','metal')
  for y in [.25,.46,.64]:b.ring('Launcher brass collar',(-.53,y,1.17),.076,.016,'gold','hand.R','metal',rotation=(math.pi/2,0,0))
  b.ellipsoid('Ember barrel charge',(-.53,.653,1.17),(.048,.012,.048),'amber','hand.R','glow')
  for s in [-1,1]:b.rounded('Launcher back ammunition',(s*.16,-.28,1.29),(.16,.16,.31),'gold_dark','torso','metal',bevel=.025)
def main():
 records=[]
 for kind in ['scout','gunner']:
  b.reset();b.MATS={};p.atlas();r.tailored('pan');helmet(kind);r.finish_materials()
  mesh=b.join_character('Armored courtyard '+kind);bake(mesh,b.SOURCE,'npc_'+kind,1024,.18)
  rig=p.rig();mesh.parent=rig;mod=mesh.modifiers.new('Guard skin','ARMATURE');mod.object=rig;clips=b.animate_brawler(rig)
  records.append(b.export_model('npc_courtyard_'+kind,mesh,rig,clips))
 (b.EXPORT/'npcs-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2))
 print('REFINED_NPCS_COMPLETE',flush=True)
if __name__=='__main__':main()
