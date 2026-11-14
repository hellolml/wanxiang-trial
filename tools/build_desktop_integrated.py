#!/usr/bin/env python3
"""Build the single-window army application and its explicit legacy adventure mode."""
from pathlib import Path
import argparse,json,os,plistlib,shutil,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--stage-only',action='store_true');parser.add_argument('--skip-web-build',action='store_true');parser.add_argument('--skip-native-build',action='store_true')
parser.add_argument('--app-output',type=Path,help='Absolute .app output path; use a fresh staging path while another build is running.')
args=parser.parse_args()
if args.app_output is not None and (not args.app_output.is_absolute() or args.app_output.suffix.lower()!='.app'):
 parser.error('--app-output must be an absolute path ending in .app')
OUT=ROOT/'work/integration-v040';OUT.mkdir(parents=True,exist_ok=True)
APP=args.app_output or ROOT/'builds/macos/Wanxiang Trial v0.40.app'
HERO=OUT/'WanxiangHero.app'
HELPER=ROOT/'desktop/build/WanxiangRTS.app'
if APP.resolve() in (HERO.resolve(),HELPER.resolve()) or APP.is_symlink():
 parser.error('--app-output must be a separate output bundle, not a build input or symbolic link')
def run(argv,cwd=ROOT,log=None):
 print('Running:', ' '.join(map(str,argv)),flush=True)
 if log:
  with (OUT/log).open('w') as f:subprocess.run(list(map(str,argv)),cwd=cwd,stdout=f,stderr=subprocess.STDOUT,check=True)
 else:subprocess.run(list(map(str,argv)),cwd=cwd,check=True)
node=Path(os.environ.get('WANXIANG_NODE') or shutil.which('node') or '')
if not node.is_file():raise SystemExit('需要独立 macOS arm64 Node.js 22+；可设置 WANXIANG_NODE。')
version=subprocess.check_output([str(node),'-p','JSON.stringify({version:process.versions.node,arch:process.arch,platform:process.platform})'],text=True);runtime=json.loads(version)
if int(runtime['version'].split('.')[0])<22 or runtime['arch']!='arm64' or runtime['platform']!='darwin':raise SystemExit('本发行包需要 macOS arm64 Node.js 22+。')
deps=subprocess.check_output(['otool','-L',str(node)],text=True).splitlines()[1:]
if any(not line.strip().startswith(('/usr/lib/','/System/Library/')) for line in deps):raise SystemExit('Node依赖非系统动态库；请使用官方独立二进制（如nvm安装），不要直接打包Homebrew动态版本。')
node_license=node.resolve().parent.parent/'LICENSE'
if not node_license.exists():raise SystemExit('Node发行目录缺少LICENSE，不能打包。')
if not args.skip_web_build:run(['npm','run','build'],ROOT/'web-art-lab','web-build.log')
if not args.skip_native_build:run(['zsh','desktop/build-native.sh'],log='native-build.log')
if not (HELPER/'Contents/MacOS/WanxiangRTS').exists():raise SystemExit('缺少原生军团窗口程序。')
resource=HELPER/'Contents/Resources';runtime_dir=resource/'runtime';runtime_dir.mkdir(parents=True,exist_ok=True)
shutil.copy2(node,runtime_dir/'node');os.chmod(runtime_dir/'node',0o755)
web=runtime_dir/'web';web.mkdir(exist_ok=True)
for folder in ['dist','server','src']:
 target=web/folder
 if target.exists():shutil.rmtree(target)
 shutil.copytree(ROOT/'web-art-lab'/folder,target)
(web/'package.json').write_text('{"type":"module","private":true,"version":"0.7.0"}\n')
licenses=resource/'licenses';licenses.mkdir(exist_ok=True)
shutil.copy2(node_license,licenses/'Node-LICENSE.txt');shutil.copy2(ROOT/'web-art-lab/node_modules/three/LICENSE',licenses/'Three-LICENSE.txt')
# The former helper is now the main application. Its identity and local origin
# stay unchanged so the previous release's WebKit storage is used directly.
atlas_script="import {MAPS,createMapWorld} from './src/rts/maps.js'; console.log(JSON.stringify(MAPS.map(m=>({id:m.id,name:m.name,sizes:Object.fromEntries([2,8,16,32].map(n=>{const w=createMapWorld(m.id,n);return[n,[w.maxX-w.minX,w.maxZ-w.minZ]];}))}))))"
atlas=json.loads(subprocess.check_output([str(node),'--input-type=module','-e',atlas_script],cwd=ROOT/'web-art-lab',text=True))
manifest={'gameVersion':'0.40','rtsVersion':'0.7.0','platform':'macOS 13+ Apple Silicon','node':runtime,'runtime':'single NSWindow/WKWebView lobby and RTS + simulation Worker + authoritative Node rooms','bundleIdentifier':'com.wanxiangtrial.rts','heroAdventure':'bundled Godot; explicit legacy mode only','localPort':19726,'optionalLANPort':19727,'unitTypes':50,'buildingTypes':21,'modelStates':213,'maxPlayers':32,'maps':[item['id'] for item in atlas],'mapSizes':{item['id']:item['sizes'] for item in atlas},'fogModes':['exploration','full-map'],'antialiasing':'HDR composer MSAA up to 4x; FXAA fallback','androidUpdated':True,'commandOrders':['move','attack','attackMove','patrol','guard','follow'],'savedControlGroups':10,'campaigns':['oil-frontier','river-defense','island-offensive'],'aiDifficulties':['easy','normal','hard'],'teams':True,'maxAllianceIds':32,'teamPresets':['ffa','teams','custom'],'touchSelection':'two-finger rectangle; continuous horizontal zoom slider','battleControls':'collapsible left and right rails','terrainDetailVersion':3,'sharedVision':True,'sharedControl':'opt-in movement and combat only','maxObservers':8}
(resource/'integration-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
run(['codesign','--force','--sign','-',runtime_dir/'node'])
run(['codesign','--force','--deep','--sign','-',HELPER])
run(['codesign','--verify','--deep','--strict',HELPER])
if args.stage_only:print(json.dumps({'staged':str(HELPER),**manifest},ensure_ascii=False,indent=2));sys.exit(0)
godot=os.environ.get('WANXIANG_GODOT') or shutil.which('godot') or '/Applications/Godot.app/Contents/MacOS/Godot'
run([godot,'--headless','--path',ROOT/'game','--export-release','macOS',HERO],log='godot-export.log')
plist_path=HERO/'Contents/Info.plist'
with plist_path.open('rb') as handle:app_plist=plistlib.load(handle)
app_plist['LSMinimumSystemVersion']='13.0'
app_plist['LSArchitecturePriority']=['arm64']
app_plist['CFBundleIdentifier']='com.wanxiangtrial.hero-adventure'
app_plist['CFBundleDisplayName']='万象试炼 · 英雄冒险'
with plist_path.open('wb') as handle:plistlib.dump(app_plist,handle)
# Official Godot templates here contain a universal binary. Extract its arm64
# slice so the app cannot start on Intel and then fail at the arm64-only host.
game_binary=HERO/'Contents/MacOS'/app_plist['CFBundleExecutable']
architectures=subprocess.check_output(['lipo','-archs',str(game_binary)],text=True).split()
if 'arm64' not in architectures:raise SystemExit('Godot 导出模板缺少 arm64。')
if len(architectures)>1:
 thin=game_binary.with_name(game_binary.name+'.arm64')
 run(['lipo',game_binary,'-thin','arm64','-output',thin]);thin.replace(game_binary);game_binary.chmod(0o755)
icon=HERO/'Contents/Resources/icon.icns'
if icon.exists():shutil.copy2(icon,resource/'AppIcon.icns')
run(['codesign','--force','--deep','--sign','-',HERO])
run(['codesign','--force','--deep','--sign','-',HELPER])
if APP.exists():shutil.rmtree(APP)
APP.parent.mkdir(parents=True,exist_ok=True);run(['ditto',HELPER,APP])
main_plist_path=APP/'Contents/Info.plist'
main_plist=plistlib.loads(main_plist_path.read_bytes())
main_plist['CFBundleName']='万象试炼'
main_plist['CFBundleDisplayName']='万象试炼 · 万象军团'
main_plist['LSArchitecturePriority']=['arm64']
main_plist_path.write_bytes(plistlib.dumps(main_plist))
embedded=APP/'Contents/Resources/HeroAdventure/WanxiangHero.app'
embedded.parent.mkdir(parents=True,exist_ok=True);run(['ditto',HERO,embedded])
(APP/'Contents/Resources/integration-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
# Include the manifest before the final resource seal.
run(['codesign','--force','--deep','--sign','-',APP]);run(['codesign','--verify','--deep','--strict',APP])
(OUT/'build-manifest.json').write_text(json.dumps({'app':str(APP),**manifest},ensure_ascii=False,indent=2));print(json.dumps({'app':str(APP),**manifest},ensure_ascii=False,indent=2))
