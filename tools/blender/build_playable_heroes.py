#!/usr/bin/env python3
"""Build original archer/engineer variants with authored equipment and skinned motion."""
import importlib.util, json, math
from pathlib import Path
import bpy
spec=importlib.util.spec_from_file_location('hero_helpers',Path(__file__).with_name('build_courtyard_npcs.py'))
n=importlib.util.module_from_spec(spec);spec.loader.exec_module(n)
b=n.b
b.QA=b.ROOT/'work/art/brawler/heroes';b.QA.mkdir(parents=True,exist_ok=True)

def remove_parts(words):
    for obj in list(b.PARTS):
        if any(word in obj.name for word in words):
            b.PARTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)

def xian():
    n.build_scout()
    remove_parts(['Dagger','blade','Blade','Short hood tail'])
    with n.part('torso'):
        b.plate('Split ivory travel cape',[(-.24,.36),(.24,.36),(.34,-.29),(.08,-.22),(0,-.08),(-.13,-.3),(-.34,-.27)],(0,-.22,.75),.055,'cyan',bevel=.02)
        b.tube('Crimson neck scarf',[(-.18,.02,1.10),(0,.13,1.095),(.19,.02,1.10)],.058,'coral','enamel',10)
        b.box('Leather quiver',(.18,-.26,.87),(.19,.18,.47),'orange',bevel=.035,rotation=(0,-.23,0))
        for i in range(3):
            b.tube('Arrow shaft '+str(i),[(.11+i*.065,-.27,.83),(.11+i*.065,-.27,1.28)],.012,'gold','metal',6)
            b.plate('Arrow fletching '+str(i),[(-.04,-.035),(0,.08),(.035,-.04)],(.11+i*.065,-.27,1.28),.025,'coral',bevel=.003)
    with n.part('forearm.R'):
        b.tube('Recurve golden bow',[(-.44,.16,.38),(-.70,.21,.53),(-.79,.22,.77),(-.62,.20,.92),(-.78,.22,1.16),(-.68,.20,1.36),(-.44,.16,1.49)],.046,'gold','metal',10)
        b.tube('Taut bowstring',[(-.44,.16,.38),(-.40,.12,.94),(-.44,.16,1.49)],.009,'cyan','enamel',6)
        b.box('Bow leather grip',(-.62,.20,.94),(.105,.10,.21),'navy',bevel=.018)
    with n.part('head'):
        b.plate('Long red feather',[(-.03,0),(-.10,.22),(.01,.35),(.09,.13),(.03,-.02)],(.16,-.09,1.56),.026,'coral',bevel=.009)

def deng():
    n.build_gunner()
    remove_parts(['Launcher','Dark recessed muzzle','Orange ember bore','Gold aiming sight','moustache','turban','Turban','cap brim'])
    with n.part('head'):
        n.loft('Engineer gold hardhat',[(0,-.025,1.55,.25,.205),(0,-.03,1.74,.23,.20),(0,-.03,1.80,.09,.09)],'gold',20)
        b.box('Broad hardhat brim',(0,.025,1.585),(.64,.55,.075),'orange',bevel=.035)
        b.box('Helmet centre stripe',(0,.016,1.779),(.075,.29,.048),'navy',bevel=.012)
        n.orb('Helmet inspection light',(0,.265,1.65),(.079,.045,.079),'blue_light')
    with n.part('torso'):
        b.box('Square engineering pack',(0,-.32,1.00),(.50,.29,.45),'navy',bevel=.045)
        n.cylinder('Visible pack reactor',(0,-.49,1.03),.16,.06,'blue_light',axis='Y')
        for i in range(8):
            a=i*math.tau/8
            b.box('Reactor gear tooth '+str(i),(.18*math.sin(a),-.485,1.03+.18*math.cos(a)),(.08,.07,.075),'gold',bevel=.01,rotation=(0,a,0))
    with n.part('forearm.R'):
        b.box('Large wrench handle',(-.49,.16,.93),(.085,.10,.49),'blue',bevel=.016)
        b.plate('Open wrench jaw',[(-.14,-.06),(-.18,.07),(-.12,.19),(-.05,.19),(-.05,.065),(.05,.065),(.05,.19),(.12,.19),(.18,.07),(.14,-.06)],(-.49,.16,1.18),.09,'gold',bevel=.012)
    with n.part('forearm.L'):
        b.box('Tool gauntlet',(.48,.16,.85),(.23,.20,.21),'gold',bevel=.035)
        n.cylinder('Gauntlet emitter',(.48,.285,.86),.078,.07,'blue_light',axis='Y')

def main():
    b.make_palette();records=[]
    for asset,builder,gunner in [('char_xian',xian,False),('char_deng',deng,True)]:
        b.reset()
        for action in list(bpy.data.actions):bpy.data.actions.remove(action)
        builder();mesh=n.join_mesh(asset);rig=n.create_rig(gunner);mesh.parent=rig
        mod=mesh.modifiers.new('Hero segmented skin','ARMATURE');mod.object=rig
        clips=n.animate(rig,mesh,gunner)
        records.append(n.export(asset,mesh,rig,clips))
        if not b.args.skip_render:n.render(asset,mesh)
    (b.EXPORT/'playable-heroes-manifest.json').write_text(json.dumps({'generator':__file__,'assets':records},ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
