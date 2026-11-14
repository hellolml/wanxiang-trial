#!/usr/bin/env python3
"""Layered sandstone, bronze and jade props for the approved courtyard direction."""
import importlib.util, json, math
from pathlib import Path
spec=importlib.util.spec_from_file_location('polished_pan',Path(__file__).with_name('build_polished_pan.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);b=p.b

def box(name,loc,size,c='ivory',bevel=.035):
    return b.rounded(name,loc,size,c,kind='metal' if c.startswith('gold') else 'cloth',bevel=bevel)

def cover():
    box('Broad dressed stone foot',(0,0,.09),(1.96,1.04,.18),'shirt_shadow')
    box('Lower chamfered plinth',(0,0,.23),(1.84,.93,.14))
    for side in [-1,1]:
        box('Stone pier',(side*.78,0,.55),(.32,.83,.57))
        box('Pier base band',(side*.78,0,.32),(.37,.88,.09),'gold')
        box('Pier upper band',(side*.78,0,.81),(.37,.88,.075),'gold')
    box('Dark recessed wall',(0,0,.55),(1.23,.68,.46),'blue_dark')
    for y in [-.353,.353]:
        for x in [-.36,0,.36]:
            b.plate('Jade quatrefoil inlay',[(-.11,0),(0,.13),(.11,0),(0,-.13)],(x,y,.56),.019,'iris',kind='metal',bevel=.012)
        box('Horizontal bronze inset',(0,y,.36),(1.17,.025,.028),'gold',.008)
    box('Overhanging sandstone coping',(0,0,.89),(2.0,1.06,.16))
    box('Coping fine edge',(0,0,.977),(1.82,.93,.035),'shirt_shadow',.012)

    for x in [-.56,0,.56]:
        box('Coping inset stone tile',(x,0,1.002),(.53,.72,.025),'ivory',.012)

def bush():
    import random
    rng=random.Random(42)
    box('Planter dressed stone base',(0,0,.09),(1.74,.96,.18),'shirt_shadow')
    box('Planter jade ceramic trough',(0,0,.29),(1.62,.84,.32),'blue')
    box('Planter bronze rim',(0,0,.46),(1.70,.91,.075),'gold')
    box('Recessed planter soil',(0,0,.51),(1.48,.69,.04),'leather')
    for i in range(20):
        x=rng.uniform(-.65,.65);y=rng.uniform(-.25,.25);z=rng.uniform(.54,.78)
        leaf=b.ellipsoid('Sculpted jade foliage',(x,y,z),(.25,.16,.23),'iris' if i%3 else 'iris_light',segments=12,rings=8)
        leaf.rotation_euler=(rng.uniform(-.6,.6),rng.uniform(-.6,.6),rng.uniform(0,6.28))
    for x in [-.44,.14,.49]:
        b.ellipsoid('Warm flowering bud',(x,.04,.94),(.055,.055,.07),'amber',segments=12,rings=8)

def beacon():
    box('Beacon stone foot',(0,0,.09),(.8,.8,.18),'shirt_shadow')
    box('Beacon second plinth',(0,0,.23),(.62,.62,.12),'ivory')
    box('Jade beacon column',(0,0,.57),(.38,.38,.56),'iris')
    for z in [.34,.82]:box('Beacon bronze collar',(0,0,z),(.5,.5,.075),'gold')
    b.plate('Faceted blue beacon crystal',[(-.15,0),(0,.28),(.15,0),(0,-.20)],(0,0,1.09),.24,'cyan',kind='glow',bevel=.015)

def lamp():
    box('Lantern square foundation',(0,0,.09),(.40,.40,.18),'shirt_shadow')
    box('Chamfered lantern pedestal',(0,0,.28),(.30,.30,.22))
    box('Bronze lantern stem',(0,0,.78),(.115,.115,.83),'gold')
    box('Lower light tray',(0,0,1.17),(.35,.35,.09),'gold_dark')
    box('Jade luminous lantern glass',(0,0,1.39),(.235,.235,.36),'cyan')
    for x in [-.14,.14]:
        for y in [-.14,.14]:box('Brass glass frame',(x,y,1.39),(.035,.035,.43),'gold',.006)
    box('Lantern pagoda eave',(0,0,1.62),(.46,.46,.09),'blue')
    box('Lantern raised roof',(0,0,1.7),(.30,.30,.08),'blue_light')
    b.ellipsoid('Crown finial',(0,0,1.79),(.055,.055,.075),'gold_light',kind='metal')

def gate():
    # Decoration is set outside the playable boundary; the beacon stays interactive.
    for s in [-1,1]:
        box('Gate broad stone foot',(s*3.3,0,.2),(1.4,1.5,.4),'shirt_shadow')
        box('Gate stepped foot',(s*3.3,0,.49),(1.2,1.3,.18))
        box('Carved gate column',(s*3.3,0,2.4),(.91,1.04,3.7))
        for z in [.75,3.96]:box('Column bronze band',(s*3.3,0,z),(1.02,1.16,.16),'gold')
        box('Inset jade column face',(s*3.3,.534,2.45),(.49,.04,2.25),'iris')
        for z in [1.8,2.4,3.0]:b.plate('Gold column diamond',[(-.12,0),(0,.17),(.12,0),(0,-.17)],(s*3.3,.57,z),.025,'gold_light',kind='metal')
        box('Capital stepped stone',(s*3.3,0,4.23),(1.43,1.43,.24))
    box('Lintel stone',(0,0,4.44),(8.1,1.38,.26))
    box('Bronze lintel undercut',(0,.68,4.39),(7.9,.055,.13),'gold')
    for i in range(3):box('Layered jade roof tier',(0,0,4.66+i*.14),(8.75-i*.75,1.9-i*.38,.17),'blue' if i==0 else 'iris')
    box('Gate crest',(0,.9,4.58),(1.08,.16,.76),'gold')
    b.plate('Crest jade diamond',[(-.24,0),(0,.3),(.24,0),(0,-.3)],(0,1.0,4.58),.035,'iris',kind='metal')
    for x in [-4.15,4.15]:box('Raised roof corners',(x,0,4.95),(.36,1.65,.20),'gold')

def main():
    b.COLORS.update({'ivory':'B7AE98','shirt_shadow':'8D897A','gold':'A99570','gold_light':'CBB589','iris':'477E72','iris_light':'6D9A80','cyan':'88CFC7','blue':'344B54'})
    b.QA=b.QA/'environment';b.QA.mkdir(parents=True,exist_ok=True)
    b.reset();p.atlas();records=[]
    for name,fn in [('env_cover_block',cover),('env_lamp',lamp),('env_gate',gate),('env_bush',bush),('env_totem',beacon)]:
        b.reset();fn();mesh=b.join_character(name);records.append(b.export_model(name,mesh))
    (b.EXPORT/'environment-manifest.json').write_text(json.dumps(records,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
