import {BY_ID} from '../units/catalog.js';
const building=(id,name,cost,hp,radius,buildTime,extra={})=>({id,name,cost,hp,radius,buildTime,category:'building',structure:true,armor:'structure',mobility:'fixed',speed:0,range:0,damage:0,period:1,targets:[],tier:1,...extra});
const upgrades={upgradeCost:[450,850],upgradeTime:[12,20]};
export const BUILDINGS=[
 building('hq','指挥总部',0,4200,2.8,0,{producesIds:['builder','scout'],income:[2,3,4],range:15,damage:22,period:1.2,targets:['ground','air'],fx:'bullet',upgradeCost:[700,1400],upgradeTime:[20,30],desc:'基地核心，生产建造车与侦察车，提供基础收入与近程自卫。升级解锁高级工厂；总部被毁即失败。',symbol:'总部'}),
 building('extractor','石油抽取仪',450,850,1.7,12,{income:[8,16,28],upgradeCost:[650,1000],upgradeTime:[18,26],desc:'建在油井上，由工程车施工。每秒收入 8 → 16 → 28，优先争夺中立油井。',symbol:'油井'}),
 building('factory','陆军工厂',450,1600,2.5,12,{produces:['ground','support'],excludes:['amphibious_builder'],...upgrades,desc:'生产装甲车辆与工程后勤。工厂科技解锁新兵种，出厂均为 Mk I；个体改装需到整备站。',symbol:'陆军'}),
 building('airfield','航空基地',600,1400,2.7,15,{produces:['air'],service:true,...upgrades,desc:'生产直升机、截击机、炮艇与轰炸机；三级科技对应总部等级。',symbol:'航空'}),
 building('mechworks','机甲工坊',500,1700,2.5,14,{produces:['mech'],excludes:['bastion','mobile_fortress'],...upgrades,desc:'生产常规突击、维修、防空与攻城机甲；玄甲由实验工程中心制造。',symbol:'机甲'}),
 building('shipyard','海军船坞',550,1800,2.6,14,{produces:['naval'],...upgrades,shore:true,service:true,desc:'建在距离可航水域 12 米内的平坦陆岸，在海中生产舰艇。',symbol:'海军'}),
 building('lab','万象研究院',600,1000,2.2,16,{requiresHQ:2,...upgrades,desc:'I 级开放 Mk II 改装；II 级允许总部升至 T3；III 级开放 Mk III 改装与实验工程。',symbol:'研究'}),
 building('repair_bay','维修整备站',350,1200,2.3,10,{repair:20,repairTargets:1,range:7,service:true,energy:160,energyRegen:10,repairEnergy:5,...upgrades,fx:'repair',desc:'自动维修附近友军；地面部队可在这里付费改装。靠近并停稳后计时，受击暂停。',symbol:'整备'}),
 building('experimental','实验工程中心',1200,2400,3,25,{requiresHQ:3,requiresLab:3,producesIds:['bastion','mobile_fortress'],productionTier:3,service:true,...upgrades,desc:'总部 T3 与研究院 III 级后可建造，制造玄甲与垒城，并提供航母许可。',symbol:'实验'}),
 building('turret','地面炮塔',260,1100,1.3,7,{range:15,damage:65,period:1.8,targets:['ground','sea'],fx:'shell',upgradeCost:[320,600],upgradeTime:[12,18],desc:'固定反装甲火炮。升级更换炮组，III 级双发穿甲；无法对空。',symbol:'火炮'}),
 building('aa_tower','防空炮塔',300,950,1.3,8,{range:22,damage:38,burst:2,period:1.5,targets:['air'],fx:'missile',upgradeCost:[350,650],upgradeTime:[12,18],desc:'制导防空导弹，升级增加弹舱、雷达和齐射数量。只能攻击空中目标。',symbol:'防空'}),
 building('artillery_tower','重炮阵地',500,850,1.6,12,{range:29,minRange:7,damage:110,period:4.2,blast:3,targets:['ground','sea'],fx:'arc',upgradeCost:[450,850],upgradeTime:[15,22],desc:'远程曲射轰击，炮弹落地后造成范围伤害；移动可规避落点。',symbol:'重炮'}),
 building('forward_command','前沿指挥所',650,1600,2.2,16,{requiresHQ:2,producesIds:['builder','scout'],service:true,repair:12,repairTargets:1,range:7,vision:23,energy:140,energyRegen:8,repairEnergy:5,...upgrades,fx:'repair',desc:'前线集结与小型整备，不能替代核心总部；基地车可展开为此设施。',symbol:'前沿'}),
 building('fabricator','资源制造仪',1800,1250,2,24,{requiresHQ:2,requiresLab:1,income:[6,10,15],upgradeCost:[1400,1900],upgradeTime:[28,38],desc:'非资源点经济设施，回收期长于抢占油井；升级扩大反应舱。',symbol:'制造'}),
 building('radar','雷达哨站',380,720,1.5,12,{requiresHQ:2,vision:32,radarRange:30,detection:22,detectsStealth:true,scanRadius:18,scanDuration:6,...upgrades,desc:'提供局部雷达视野与反隐扫描，失去设施即失去覆盖。',symbol:'雷达'}),
 building('flame_tower','喷焰防御塔',350,1150,1.3,10,{requiresHQ:2,range:8,damage:33,period:.8,targets:['ground','sea'],fx:'flame',cone:1.35,burn:4,bonus:{light:1.5,heavy:.6},upgradeCost:[350,650],upgradeTime:[12,19],desc:'短程火锥封锁轻装通道，高级喷口留下有限火区。',symbol:'喷焰'}),
 building('tesla_tower','电弧防御塔',450,980,1.4,13,{requiresHQ:2,requiresLab:1,range:13,damage:57,period:2,targets:['ground','sea'],fx:'lightning',chain:1,chainRadius:4,upgradeCost:[450,800],upgradeTime:[15,23],desc:'电极蓄能打击护盾与密集目标，连锁受跳跃次数限制。',symbol:'电弧'}),
 building('laser_interceptor','激光拦截器',500,900,1.35,15,{requiresHQ:2,requiresLab:1,interceptRange:13,interceptEnergy:130,interceptCost:15,interceptRegen:9,interceptPeriod:.4,interceptTargets:['missile','arc','shell','plasma'],fx:'intercept',...upgrades,desc:'消耗有限电容能量点射拦截实体弹丸，无法拦截光束或战略导弹。',symbol:'拦截'}),
 building('shield_generator','护盾发生器',650,1100,1.8,18,{requiresHQ:2,requiresLab:2,shieldAura:9,shieldPool:700,shieldRegen:22,shieldReduction:.3,...upgrades,fx:'shield',desc:'以有限护盾池保护局部友军，遭受电磁攻击后停止防护与再充能。',symbol:'护盾'}),
 building('strategic_missile','战略导弹井',2100,1700,2.4,35,{requiresHQ:3,requiresLab:3,strategic:true,strategicRange:120,strategicDamage:1400,strategicBlast:9,ammoCapacity:1,ammoCost:650,reloadTime:35,launchDelay:6,fx:'strategic',upgradeCost:[1200,1700],upgradeTime:[28,36],desc:'付费储备战略弹，发射产生预警并可被战略拦截阵地拦截；冲击只伤地面与水面。',symbol:'战略'}),
 building('strategic_interceptor','战略拦截阵地',1200,1450,2.1,26,{requiresHQ:3,requiresLab:3,strategicOnly:true,strategicInterceptRange:40,interceptRange:40,ammoCapacity:2,ammoCost:240,reloadTime:14,launchDelay:1,fx:'strategic_intercept',upgradeCost:[800,1200],upgradeTime:[22,30],desc:'消耗拦截弹库存对抗战略导弹，保持补弹与雷达覆盖；不代替普通防空。',symbol:'战略拦截'})
];
export const BUILDING_BY_ID=Object.fromEntries(BUILDINGS.map(d=>[d.id,d]));
export const ENTITIES={...BY_ID,...BUILDING_BY_ID};
export const BUILDABLE=BUILDINGS.filter(d=>d.id!=='hq');
export const UNIT_CAP=60,QUEUE_CAP=8;
export const productionTime=d=>Math.max(4,Math.round(d.cost/35));
export const canProduce=(building,unit)=>!!building&&!!unit&&!(building.excludes??[]).includes(unit.id)&&(building.producesIds?.includes(unit.id)||building.produces?.includes(unit.category));
export const isFactory=d=>!!(d.produces||d.producesIds);
// T is manufacturing permission. Mk is the paid equipment state of an individual entity.
export const REFITS={
 tank:{cost:[180,340],time:[10,16],names:['自动装填炮座','双发稳定炮组'],notes:['炮座装填机构，缩短射击间隔','复合装甲与双发炮组；每发独立命中'],levels:[{hp:660,period:1.35,damage:49},{hp:800,period:2.2,damage:48,burst:2,salvoDelay:.2}]},
 destroyer:{cost:[250,460],time:[12,20],names:['贯穿测距炮','蓄能轨道炮'],notes:['测距仪与长穿甲炮，最多贯穿 2 个目标','双轨电容炮，蓄能 0.8 秒，最多贯穿 3 个目标'],levels:[{hp:390,damage:69,pierce:2,range:20},{hp:470,damage:84,pierce:3,range:22,charge:.8,period:3}]},
 flamer:{cost:[200,350],time:[10,16],names:['双喷口扫射','高压燃烧组件'],notes:['双喷口扩大扇形覆盖，保留轻甲压制职责','隔热油箱与高压喷口，留下短时燃烧区域'],levels:[{hp:720,damage:32,cone:Math.PI*.45},{hp:840,damage:37,cone:Math.PI*.5,firePatch:{duration:2.5,radius:1.4,damage:7}}]},
 tesla:{cost:[290,500],time:[14,22],names:['外置感应线圈','环形电容阵列'],notes:['增设电极，电弧最多额外跳跃 3 人','环形电容与短蓄能，最多额外跳跃 4 人；伤害递减'],levels:[{hp:790,damage:51,chain:3},{hp:940,damage:62,chain:4,charge:.35,chainRadius:4.5}]},
 antiair:{cost:[180,320],time:[10,16],names:['扩容跟踪雷达','多联防空阵列'],notes:['升级雷达与导弹舱，连续发射 2 枚','多联弹舱与远程跟踪；连续发射 3 枚'],levels:[{hp:400,damage:41,burst:2,salvoDelay:.14,range:22},{hp:490,damage:37,burst:3,salvoDelay:.15,range:24}]},
 rocket:{cost:[260,430],time:[12,19],names:['序列发射模组','重型覆盖阵列'],notes:['扩容火箭舱按节奏连续发射 6 枚','重型发射架以 8 枚持续齐射覆盖阵地'],levels:[{hp:310,damage:24,burst:6,salvoDelay:.16,period:5.1},{hp:390,damage:26,burst:8,salvoDelay:.16,period:6,blast:2.8}]},
 engineer:{cost:[160,290],time:[10,15],names:['双工具灭火臂','双工位整备臂'],notes:['升级机械臂，每秒维修 30，并扑灭燃烧','多工具模块，同时维修 2 个目标，每人每秒 23'],levels:[{hp:400,repair:30,extinguish:true},{hp:500,repair:23,repairTargets:2,extinguish:true,range:8}]},
 miner:{cost:[170,300],time:[10,16],names:['双钻扩容矿斗','封闭式采集模组'],notes:['双钻机与扩容矿斗：每秒 24，载量 135','封闭采集组件：每秒 30，载量 180'],levels:[{hp:420,mineRate:24,capacity:135},{hp:520,mineRate:30,capacity:180,speed:3.8}]}
};
const refit=(id,names,notes,levels)=>{const base=BY_ID[id];return{cost:[Math.round(base.cost*.7/10)*10,Math.round(base.cost*1.25/10)*10],time:[Math.max(8,Math.round(base.cost/30)),Math.max(14,Math.round(base.cost/20))],names,notes,levels};};
const additionalRefits={
 builder:[['双臂材料架','展开工程架'],['双工具臂加快施工','多功能工程架扩大施工距离，重型工具降低行驶速度'],[{hp:410,buildRate:1.35,buildRange:5.5},{hp:520,buildRate:1.7,buildRange:6.5,speed:4.3}]],
 scout:[['稳定光学杆','折叠传感翼'],['伸缩观测杆增加移动视野','双传感器延长单目标标定'],[{hp:210,vision:30,range:9,period:.48,mark:4},{hp:255,vision:34,radarRange:20,detection:16,detectsStealth:true,mark:6,damage:15}]],
 artillery:[['长炮驻锄','空爆弹种箱'],['加长炮管提高有效射程','弹种箱提供更广破片范围与校射'],[{hp:320,range:27,damage:104},{hp:390,range:29,damage:115,blast:3.7,airburst:true}]],
 heavy_tank:[['双后坐裙甲','模块稳定装甲'],['双独立后坐架错峰发射','稳定炮架强化正面装甲，保留缓慢机动'],[{hp:1290,damage:42,burst:2,salvoDelay:.2},{hp:1550,damage:49,burst:2,salvoDelay:.24,frontalReduction:.15,stationaryArmor:.12}]],
 laser:[['聚焦散热腔','多级光学腔'],['散热鳍缩短预充时间','分段照射提高稳定点杀效率，持续锁定才生效'],[{hp:355,damage:149,charge:.9,range:18},{hp:425,damage:58,burst:3,salvoDelay:.18,charge:.8,period:3.7,range:19}]],
 hover:[['强化气垫裙','导航强化套件'],['分节侧裙与冷却舱强化耐久和机动','导航阵列与炮塔强化提升视野和火力'],[{hp:440,speed:8,damage:35},{hp:515,speed:8.6,damage:39,period:1,vision:24}]],
 shield_tank:[['双盾发射器','折叠盾翼'],['侧置发射器增加盾量及恢复','环状核心强化突击方向护盾'],[{hp:560,shield:300,shieldRegen:28,damage:45},{hp:640,shield:400,shieldRegen:33,damage:51,shieldDelay:2.2}]],
 interceptor:[['翼下炮舱','双供弹副翼'],['瞄准炮舱提高高速截击节奏','分离副翼与双供弹炮轮射'],[{hp:325,damage:38,period:.8,speed:9.8},{hp:390,damage:26,burst:2,salvoDelay:.08,period:.9,speed:10.2}]],
 gunship:[['独立腹炮座','双轴反甲架'],['独立稳定炮座提高反甲伤害','双轴炮架交替集火'],[{hp:505,damage:63,range:13},{hp:595,damage:39,burst:2,salvoDelay:.14,range:14,period:1.55}]],
 bomber:[['双投弹舱','转鼓弹架'],['两个独立弹舱依次投放','转鼓挂架沿航向铺开三枚炸弹'],[{hp:605,damage:65,burst:2,salvoDelay:.26,period:5},{hp:725,damage:57,burst:3,salvoDelay:.3,period:5.6,blast:3.7}]],
 light_gunship:[['下颚双机枪','轻型稳定炮塔'],['双机枪短点射压制轻装','稳定炮塔保持低费袭扰职责'],[{hp:220,damage:12,burst:2,salvoDelay:.08,period:.85},{hp:260,damage:15,burst:2,salvoDelay:.08,period:.78,range:11}]],
 heavy_interceptor:[['翼根盾炮舱','双环稳定翼'],['增加护盾续航和高能炮火','双环组件强化迎面承受'],[{hp:710,shield:245,shieldRegen:22,damage:69},{hp:825,shield:330,shieldRegen:27,damage:78,range:19}]],
 beam_gunship:[['长光学散热舱','双透镜云台'],['聚焦光学舱加快锁定','双云台以独立短束轮射'],[{hp:500,damage:95,charge:.45,range:21},{hp:590,damage:56,burst:2,salvoDelay:.15,period:2.5,charge:.4,range:22}]],
 emp_bomber:[['腹部电磁环','双环冷却阵'],['电容舱扩大电磁脉冲范围','冷却发射器错峰两次短脉冲，控制不无限叠加'],[{hp:515,blast:3.7,disableShield:3.4,damage:30},{hp:610,damage:19,burst:2,salvoDelay:.35,blast:4.1,period:5.5,disableShield:3.5}]],
 assault_mech:[['肩甲供弹箱','转管稳定足'],['双供弹箱提高持续射击','驻车足掌支持短时转管压制'],[{hp:555,damage:31,period:.95},{hp:655,damage:18,period:.38,spinUp:.7,heatCapacity:90,heatPerShot:6,heatCooling:24}]],
 flame_mech:[['隔热双软管','背部高压罐'],['双喷口交叉覆盖','高压喷嘴留下有限短时火墙'],[{hp:1210,damage:43,cone:1.5,burn:5},{hp:1410,damage:49,cone:1.65,firePatch:{duration:2.8,radius:1.7,damage:8},selfRepair:5}]],
 aa_mech:[['近炸测距炮','独立高射双座'],['炮管与测距阵列扩大空爆覆盖','独立炮座分区发射高射弹'],[{hp:945,damage:87,range:24,blast:2.9},{hp:1120,damage:54,burst:2,salvoDelay:.2,range:25,blast:3.2}]],
 plasma_mech:[['双层电浆腔','环形加速器'],['电浆腔提高小范围冲击','环形加速器交替发射两团慢速能量'],[{hp:750,damage:85,blast:1.9,shield:130},{hp:890,damage:52,burst:2,salvoDelay:.3,blast:2.1,shield:170,period:3.2}]],
 siege_mech:[['双撑部署架','机械集束装填'],['展开驻锄缩短部署并稳定炮击','机械装填臂发射有限集束弹'],[{hp:1130,damage:162,range:29,deploy:1.1},{hp:1320,damage:73,burst:3,salvoDelay:.18,range:31,blast:3,period:5.4,deploy:1}]],
 repair_mech:[['三联工具臂','环绕工具轨'],['冷却背架提高群体修复预算','环绕轨道抢修重伤目标并灭火'],[{hp:780,repair:20,energy:190,repairTargets:3},{hp:930,repair:19,repairTargets:4,range:8,extinguish:true,energy:230,energyRegen:12}]],
 heavy_miner:[['双级切削斗','装甲分拣舱'],['大货斗增加搬运量','抓手分拣加快残骸处理'],[{hp:780,mineRate:39,capacity:250},{hp:920,mineRate:46,capacity:330,salvageMultiplier:1.3}]],
 command:[['展开雷达桅','双相控阵镜'],['数据天线延长标记与指挥覆盖','双相控阵强化编队火控，同类增益不叠加'],[{hp:470,hasteAura:10,mark:5,vision:24},{hp:560,hasteAura:12,haste:.25,mark:7,vision:28,radarRange:22}]],
 bastion:[['双盾发生器','分段护盾环'],['外置盾核改善护盾恢复','分段盾环保护小范围推进阵列'],[{hp:2150,shieldPool:700,shieldRegen:24,damage:112},{hp:2500,shieldPool:920,shieldRegen:30,shieldAura:7,damage:67,burst:2,salvoDelay:.18}]],
 patrol:[['双机炮驾驶台','快反雷达桅'],['双炮座提升轻舰压制','快反炮与雷达增加岸线观察'],[{hp:410,damage:16,burst:2,salvoDelay:.08,vision:25},{hp:485,damage:19,burst:2,salvoDelay:.08,vision:29,radarRange:18,range:12}]],
 missile_ship:[['四格垂发舱','六格火控舱'],['四格垂发错峰出膛','六格垂发分组饱和攻击'],[{hp:790,damage:31,burst:4,salvoDelay:.2,period:4.3},{hp:940,damage:29,burst:6,salvoDelay:.2,period:5.2,range:25}]],
 frigate:[['拖曳双雷达','独立深弹轨'],['声呐与雷达扩大反潜护航范围','分离对空与水下发射轨，独立冷却'],[{hp:920,sonarRange:22,sonar:22,range:20},{hp:1080,sonarRange:26,sonar:26,range:22,period:1.3}]],
 submarine:[['双雷口声呐','侧舱消声壳'],['声呐阵列提高水下获取范围','双侧鱼雷舱错峰发射'],[{hp:525,damage:124,sonarRange:17,sonar:17,range:18},{hp:620,damage:75,burst:2,salvoDelay:.24,sonarRange:20,sonar:20,range:19,period:3.8}]],
 battleship:[['独立装填主炮','三联测距炮'],['独立主炮轮流装填','三联炮座分段岸轰与测距校射'],[{hp:2010,damage:99,burst:2,salvoDelay:.3,range:30},{hp:2360,damage:81,burst:3,salvoDelay:.25,range:32,period:5.1}]],
 repair_ship:[['双维修吊臂','展开灭火平台'],['双吊臂扩大舰队整备效率','工具平台同时维修与灭火'],[{hp:625,repair:31,repairTargets:2,energy:180},{hp:740,repair:27,repairTargets:3,range:10,extinguish:true,energy:220,energyRegen:12}]],
 cryo:[['双罐扇形口','聚焦结晶架'],['双冷凝罐扩大近距雾区','晶体散热架延长局部结霜但不定身'],[{hp:470,damage:19,blast:2.5,slow:.34},{hp:560,damage:23,blast:2.8,slow:.4,slowDuration:3,range:9}]],
 jammer:[['侧置干扰板','多面电磁阵'],['侧板扩大局部失锁范围','多面阵列提高导引干扰与扫描压制'],[{hp:410,jammerRange:15,jammer:15,jamStrength:.42},{hp:490,jammerRange:18,jammer:18,jamStrength:.5,radarRange:20,disableShield:1.5}]],
 amphibious_builder:[['伸缩施工脚','折叠岸桥'],['稳定支脚加快浅滩施工','双维修臂扩展登陆后保障范围'],[{hp:555,buildRate:1.45,buildRange:5.5,repair:13},{hp:650,buildRate:1.8,buildRange:6.5,repair:16,repairTargets:2,energy:150}]],
 base_vehicle:[['装甲通信箱','双服务中继臂'],['部署后继承II级前沿整备设施','展开III级前沿指挥与工程服务'],[{hp:875,deployTime:4.5},{hp:1040,deployTime:4,vision:25}]],
 transport:[['加宽后跳板','双侧快卸门'],['扩大普通单位运输槽位','侧门与烟幕罐加快分散卸载'],[{hp:640,transportSlots:6,transportCapacity:6},{hp:770,transportSlots:8,transportCapacity:8,unloadInterval:.18,unloadSmoke:3}]],
 recon_drone:[['腹部大光学球','双传感扫描翼'],['侧天线改善远距观察','双舱传感器短时揭示伪装目标'],[{hp:220,vision:39,radarRange:29,detection:23,scanRadius:15},{hp:270,vision:44,radarRange:34,detection:28,scanRadius:19,scanDuration:6,mark:6}]],
 air_transport:[['强化双引擎舱','双侧卸载平台'],['强化货舱增加运输容量','快速卸载平台提供短时诱饵防护'],[{hp:710,transportSlots:8,transportCapacity:8},{hp:850,transportSlots:10,transportCapacity:10,unloadInterval:.2,decoyDuration:3}]],
 interceptor_mech:[['双跟踪镜','三镜分区台'],['双镜与电容提高拦截频率','三镜快反优先击毁高威胁弹'],[{hp:725,interceptEnergy:125,interceptPeriod:.36,interceptRange:11},{hp:850,interceptEnergy:170,interceptRegen:11,interceptPeriod:.25,interceptRange:12,interceptPriority:true}]],
 minigun_mech:[['双供弹强化轴','稳定冷却肩'],['双供弹鼓缩短转管预热','散热肩甲提高持续压制上限'],[{hp:870,damage:15,spinUp:.9,heatCapacity:120},{hp:1020,damage:17,spinUp:.65,heatCapacity:150,heatCooling:30}]],
 mobile_fortress:[['侧舱装配吊臂','环形模块平台'],['扩大吊臂提供轻型生产和维修','部署模块平台提高有限服务效率'],[{hp:2750,repair:18,shieldPool:470,productionSpeed:1.15},{hp:3200,repair:20,repairTargets:3,shieldPool:620,shieldAura:6,productionSpeed:1.3,range:15}]],
 landing_craft:[['加固宽跳板','双侧装甲坡道'],['加固舱体增加运输槽位','双侧坡道支持快速分散卸载'],[{hp:760,transportSlots:10,transportCapacity:10},{hp:910,transportSlots:12,transportCapacity:12,unloadInterval:.15}]],
 sonar_boat:[['伸缩探测架','拖曳浮标阵'],['伸缩声呐扩大观察范围','拖曳阵列和浮标仓持续标定水下目标'],[{hp:325,sonarRange:27,sonar:27,vision:25},{hp:395,sonarRange:33,sonar:33,vision:28,buoyDuration:12}]],
 carrier:[['双维护升降机','分层防御甲板'],['侧机库增加舰载整备工位','分层甲板增加机位并提供有限弹丸拦截'],[{hp:2520,hangarCapacity:4,carrierDrones:4,repair:20,repairTargets:3},{hp:2970,hangarCapacity:5,carrierDrones:5,repair:23,repairTargets:3,interceptRange:9,interceptEnergy:80,interceptCost:20,interceptRegen:6,interceptPeriod:.6,interceptTargets:['missile','arc']}]]
};
for(const [id,[names,notes,levels]]of Object.entries(additionalRefits))REFITS[id]=refit(id,names,notes,levels);
for(const id of ['bastion','mobile_fortress'])REFITS[id].facility='experimental';
// The escort's target layers use genuinely separate ammunition and cooldown slots.
const escortSlots=level=>[{id:'air_defence',muzzleSlot:1,fx:'missile',targets:['air'],damage:50+(level-1)*9,range:18+(level-1)*2,period:1.5,bonus:{air:1.15}},{id:'depth_charge',muzzleSlot:0,fx:'torpedo',targets:['sea','submerged'],damage:50+(level-1)*8,range:16+(level-1)*2,period:1.5,bonus:{submerged:1.6,naval:.7}}];
BY_ID.frigate.weaponSlots=escortSlots(1);REFITS.frigate.levels.forEach((d,i)=>d.weaponSlots=escortSlots(i+2));
const buildingLevels={
 hq:[{hp:5100,damage:29,range:17,scanRadius:20,scanDuration:6},{hp:6200,damage:32,burst:2,range:19,scanRadius:25,scanDuration:7,emergencyShield:900,emergencyShieldDuration:8}],
 extractor:[{hp:1050},{hp:1350}],factory:[{hp:1950},{hp:2400}],airfield:[{hp:1750},{hp:2100}],mechworks:[{hp:2100},{hp:2600}],shipyard:[{hp:2250},{hp:2700}],experimental:[{hp:2950},{hp:3500}],lab:[{hp:1350},{hp:1750}],
 repair_bay:[{hp:1550,repair:23,repairTargets:2,extinguish:true},{hp:1850,repair:25,repairTargets:3,range:8,extinguish:true}],
 turret:[{hp:1350,damage:86,range:17,pierce:2},{hp:1700,damage:58,range:19,burst:2,period:1.9,pierce:2}],
 aa_tower:[{hp:1200,damage:33,burst:4,range:24},{hp:1550,damage:30,burst:6,range:26,period:2}],
 artillery_tower:[{hp:1100,damage:135,range:31,blast:3.4},{hp:1350,damage:165,range:33,blast:3.8}],
 forward_command:[{hp:1950,repair:17,repairTargets:2,range:8,vision:27},{hp:2350,repair:21,repairTargets:3,range:10,vision:31,extinguish:true}],
 fabricator:[{hp:1550},{hp:1900}],radar:[{hp:900,vision:38,radarRange:36,detection:28,scanRadius:23},{hp:1120,vision:44,radarRange:43,detection:34,scanRadius:28,scanDuration:8}],
 flame_tower:[{hp:1410,damage:38,cone:1.55},{hp:1710,damage:44,cone:1.75,firePatch:{duration:3,radius:1.7,damage:8}}],
 tesla_tower:[{hp:1220,damage:65,chain:2,range:14},{hp:1480,damage:74,chain:3,range:15,chainRadius:4.5}],
 laser_interceptor:[{hp:1130,interceptEnergy:185,interceptPeriod:.28,interceptRange:15},{hp:1380,interceptEnergy:250,interceptRegen:14,interceptPeriod:.18,interceptRange:17,interceptPriority:true}],
 shield_generator:[{hp:1380,shieldAura:11,shieldPool:1000,shieldRegen:30},{hp:1680,shieldAura:13,shieldPool:1350,shieldRegen:39}],
 strategic_missile:[{hp:2100,ammoCapacity:2,reloadTime:31},{hp:2550,ammoCapacity:3,reloadTime:28,strategicDamage:1550}],
 strategic_interceptor:[{hp:1790,ammoCapacity:3,strategicInterceptRange:46,interceptRange:46,reloadTime:12},{hp:2180,ammoCapacity:4,strategicInterceptRange:52,interceptRange:52,reloadTime:10}]
};
// Multi-turret platforms keep per-mount targeting and cooldown while preserving
// their previous total damage per cycle. Missile racks remain ordered salvos.
for(const id of ['heavy_tank','bastion','battleship'])for(const level of [1,2,3]){
 const base=BY_ID[id],profile={...base,...(level>1?REFITS[id].levels[level-2]:{})},total=profile.damage*(profile.burst??1),count=id==='bastion'&&level===3?4:id==='battleship'&&level===3?3:2;
 const slots=Array.from({length:count},(_,i)=>({id:`${id}_mount_${i}`,muzzleSlot:i,damage:total/count,period:profile.period,range:profile.range,targets:[...profile.targets],fx:profile.fx,burst:1}));
 if(id==='bastion'&&level===3){const primary=Math.round(total/3);for(let i=0;i<4;i++){slots[i].damage=i<2?primary:(total-primary*2)/4;slots[i].period=i<2?profile.period:profile.period/2;if(i>=2)slots[i].fx='bullet';}}
 if(level===1)base.weaponSlots=slots;else REFITS[id].levels[level-2].weaponSlots=slots;
}
for(const level of [2,3]){const d=buildingLevels.hq[level-2];d.weaponSlots=[{id:'ground_sentry',muzzleSlot:0,targets:['ground','sea'],damage:level===2?29:32,period:level===2?1.2:1.1,range:d.range,fx:'bullet',burst:1},{id:'air_sentry',muzzleSlot:1,targets:['air'],damage:level===2?21:27,period:1.2,range:d.range+2,fx:'bullet',burst:1}];}
export const RESEARCH={
 field_engineering:{id:'field_engineering',name:'前线工程学',cost:400,time:20,requiresLab:1,effects:{}},
 specialist_modules:{id:'specialist_modules',name:'专精模块工程',cost:700,time:30,requiresLab:2,effects:{}},
 experimental_systems:{id:'experimental_systems',name:'实验系统整合',cost:1100,time:40,requiresLab:3,effects:{}}
};
export const MODULES=[
 {id:'heat_armor',name:'隔热装甲',cost:180,time:10,requiresLab:1,requiresResearch:'field_engineering',categories:['ground','support','mech','naval'],effects:{burnDurationMultiplier:.5}},
 {id:'conductor',name:'导电标记器',cost:220,time:12,requiresLab:2,requiresResearch:'specialist_modules',unitIds:['scout','command','tesla','jammer','recon_drone'],effects:{conductive:true}},
 {id:'radar',name:'雷达标定镜',cost:200,time:12,requiresLab:2,requiresResearch:'specialist_modules',unitIds:['scout','command','artillery','siege_mech','battleship','recon_drone','sonar_boat'],effects:{visionBonus:6,radarRangeBonus:5,detectionBonus:5}},
 {id:'overcharge',name:'增压储能舱',cost:280,time:15,requiresLab:3,requiresResearch:'experimental_systems',unitIds:['tank','destroyer','laser','tesla','plasma_mech','bastion','mobile_fortress'],effects:{damageMultiplier:1.15,periodMultiplier:1.12}},
 {id:'maintenance',name:'维修灭火器',cost:170,time:10,requiresLab:1,requiresResearch:'field_engineering',unitIds:['engineer','repair_mech','repair_ship','amphibious_builder','mobile_fortress','carrier'],effects:{extinguish:true,repairMultiplier:1.15}},
 {id:'high_yield',name:'高产泵芯',cost:750,time:20,requiresLab:3,requiresResearch:'experimental_systems',structureIds:['extractor'],requiresLevel:3,exclusiveGroup:'extractor_specialization',effects:{incomeMultiplier:1.35,hpMultiplier:.8}},
 {id:'fortified',name:'加固灭火井',cost:650,time:18,requiresLab:3,requiresResearch:'experimental_systems',structureIds:['extractor'],requiresLevel:3,exclusiveGroup:'extractor_specialization',effects:{hpMultiplier:1.4,extinguish:true}}
];
export const MODULE_BY_ID=Object.fromEntries(MODULES.map(d=>[d.id,d]));
const effective=new Map(),entityProfiles=new WeakMap();
const noProfile=Object.freeze({});
export function statsFor(u){
 if(!u||typeof u!=='object')return noProfile;
 const rawModules=u.modules,rawLevel=u.level,rawKind=u.kind;
 // Most combat lookups have no modules. Avoid array creation, sorting and a
 // string cache key on this hot path; mutable installation remains observable.
 let signature='';
 if(rawModules?.length)signature=typeof rawModules[0]==='string'&&(rawModules.length===1||rawModules.length===2&&typeof rawModules[1]==='string')?rawModules.join(','):rawModules.map(m=>typeof m==='string'?m:m?.id).join(',');
 const memo=entityProfiles.get(u);if(memo&&memo.kind===rawKind&&memo.level===rawLevel&&memo.signature===signature)return memo.profile;
 const d=ENTITIES[rawKind];if(!d)return noProfile;const level=Math.max(1,Math.min(3,Math.floor(Number(rawLevel)||1)));
 const moduleIds=signature?[...new Set(signature.split(','))].filter(id=>MODULE_BY_ID[id]).sort().slice(0,2):[],key=`${rawKind}:${level}:${moduleIds.join(',')}`;
 if(!effective.has(key)){
  const stats={...d,...(level>1?(d.structure?buildingLevels[u.kind]?.[level-2]:REFITS[u.kind]?.levels[level-2]):{}),level,modelProfile:`${d.id}_mk${level}`,effectProfile:d.fx??'tool'};
  for(const id of moduleIds){const {effects:e}=MODULE_BY_ID[id];
   for(const [k,v]of Object.entries(e)){if(k.endsWith('Multiplier')){const field=k.slice(0,-10);if(field==='income'&&Array.isArray(stats.income))stats.income=stats.income.map(n=>n*v);else if(typeof stats[field]==='number')stats[field]*=v;else stats[k]=v;}
    else if(k.endsWith('Bonus')){const field=k.slice(0,-5);stats[field]=(stats[field]??0)+v;}else stats[k]=v;}
  }
  effective.set(key,Object.freeze(stats));
 }
 const profile=effective.get(key);entityProfiles.set(u,{kind:rawKind,level:rawLevel,signature,profile});return profile;
}
