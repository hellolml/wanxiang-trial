package local.wanxiang.legion.smoke;

import android.app.Instrumentation;
import android.app.Activity;
import android.app.Application;
import android.media.AudioManager;
import android.content.Context;
import android.app.UiAutomation;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.InputDevice;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.util.ArrayList;
import java.util.List;

/** Tests production APK through its Android accessibility surface; no WebView JS bridge or browser debug channel. */
public final class SmokeInstrumentation extends Instrumentation {
    private UiAutomation automation;
    private File output;
    private final JSONArray checks = new JSONArray();
    private final JSONArray touchTrace = new JSONArray();
    private long started;
    private String phase = "bootstrap";
    private String exportedName;
    private volatile Activity activity;
    private ActivityMonitor activityMonitor;
    private Application.ActivityLifecycleCallbacks lifecycle;
    private Rect touchScreen;
    private boolean visualOnly;
    private String stage="full";
    private boolean nativeCacheDirty=true;

    @Override public void onCreate(Bundle args) { super.onCreate(args); visualOnly=args!=null&&"true".equals(args.getString("visualOnly")); if(args!=null)stage=args.getString("stage","full"); start(); }
    @Override public void onStart() {
        started = SystemClock.elapsedRealtime();
        Bundle result = new Bundle();
        boolean success = false;
        try {
            output = new File(getTargetContext().getExternalFilesDir(null), visualOnly?"legion-visual-smoke":"legion-smoke");
            if (!output.exists() && !output.mkdirs()) throw new IllegalStateException("Cannot create evidence directory");
            automation = getUiAutomation();
            AccessibilityServiceInfo info = automation.getServiceInfo();
            info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS | AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
            automation.setServiceInfo(info);
            lifecycle=new Application.ActivityLifecycleCallbacks(){
                public void onActivityCreated(Activity created,Bundle state){if(created.getClass().getName().equals("local.wanxiang.legion.MainActivity"))activity=created;}
                public void onActivityStarted(Activity a){} public void onActivityResumed(Activity a){}
                public void onActivityPaused(Activity a){} public void onActivityStopped(Activity a){}
                public void onActivitySaveInstanceState(Activity a,Bundle state){} public void onActivityDestroyed(Activity a){}
            };
            ((Application)getTargetContext().getApplicationContext()).registerActivityLifecycleCallbacks(lifecycle);
            activityMonitor=addMonitor("local.wanxiang.legion.MainActivity",null,false);
            launch();
            activity=waitForMonitorWithTimeout(activityMonitor,15000);
            require(activity!=null,"Native activity launched and is observable for lifecycle tests");
            if(stage.equals("terrain-ui")){testTerrainUI();success=true;return;}
            if(stage.equals("minimap-ui")){testMinimapUI();success=true;return;}
            if(stage.equals("compact-ui")){testCompactUI();success=true;return;}
            if(stage.equals("hud-alignment")){testHUDAlignment();success=true;return;}
            if(visualOnly){testFinalVisualAndOrders();success=true;return;}
            if(stage.equals("touch-preview")){testHeldTouchPreview();success=true;return;}
            if(stage.equals("restore-frame")){testRestoredFrame();success=true;return;}
            phase = "startup";
            capture("00-startup");
            waitFor("开始作战", 90000);
            require(!text().contains("正在准备广域战场"), "Native startup cover dismissed after ready");
            require(has("兵种检阅") && has("基地科技") && has("战局存档"), "Mobile lobby navigation visible");
            capture("01-lobby");

            if(!stage.equals("remaining")){
            phase="clarity and real audio output";
            click("打开军团设置");
            waitFor("当前实际渲染",15000);
            String renderInfo=label(find("当前实际渲染",false,true));
            java.util.regex.Matcher dimensions=java.util.regex.Pattern.compile("(\\d+) × (\\d+)").matcher(renderInfo);
            require(dimensions.find()&&Integer.parseInt(dimensions.group(1))>=1800&&Integer.parseInt(dimensions.group(2))>=800,"Balanced Android framebuffer retains phone-scale detail: "+renderInfo);
            click("试听战场音效");
            waitFor("正在试听",10000);
            AudioManager audio=(AudioManager)getTargetContext().getSystemService(Context.AUDIO_SERVICE);
            long audioDeadline=SystemClock.elapsedRealtime()+2500;boolean audioActive=false;
            do{if(audio.isMusicActive()){audioActive=true;break;}SystemClock.sleep(40);}while(SystemClock.elapsedRealtime()<audioDeadline);
            require(audioActive,"WebView actually submits active audio to Android media output");
            capture("18-audio-clarity-settings");
            back();
            waitFor("开始作战",15000);

            phase = "campaign mission selection";
            click("前线行动");
            waitFor("遭遇战 / 任务 · 作战部署",15000);
            waitFor("同时拥有 2 座完工抽取仪",15000);
            require(has("累计取得 3000 资源")&&has("击退两波袭扰并守住总部"),"First campaign shows economic and defense objectives before deployment");
            AccessibilityNodeInfo lockedFog=fogNode(false);
            require(lockedFog!=null&&!lockedFog.isEnabled(),"Campaign keeps its authored fog rule fixed");
            // Android WebView exposes the select's associated label, not its
            // current option, as the clickable accessibility node.
            clickExact("作战类型");
            waitFor("任务 · 海陆联攻",10000);
            for(String mission:new String[]{"任务 · 油田立足","任务 · 河湾坚守","任务 · 海陆联攻"})require(has(mission),"Native mission selector exposes "+mission);
            clickExact("任务 · 河湾坚守");
            waitFor("前沿指挥所坚守 300 秒",10000);
            require(has("击退 5 波敌军")&&has("总部与前沿指挥所均存活"),"Defense campaign has a timed outpost and five real wave objectives");
            capture("24-campaign-defense-objectives");
            clickExact("作战类型");
            clickExact("任务 · 海陆联攻");
            waitFor("生产至少 1 艘作战舰艇",10000);
            require(has("生产至少 1 个航空作战单位")&&has("20 分钟内摧毁敌方总部"),"Island campaign has combined production and enemy-headquarters objectives");
            capture("25-campaign-island-objectives");
            clickExact("取消");
            waitFor("开始作战",15000);
            require(has("建设练习"),"Cancelling campaign deployment returns to the lobby without starting a match");

            }
            phase="live campaign objectives";
            click("前线行动");
            waitFor("同时拥有 2 座完工抽取仪",15000);
            click("部署军团");
            waitFor("资金",60000);
            waitFor("任务目标 · 油田立足",15000);
            if(has("关闭触屏提示"))click("关闭触屏提示");
            clickExact("暂停");
            waitFor("已暂停",15000);
            click("任务目标 · 油田立足");
            waitFor("击退袭扰波次",10000);
            waitForAll(20000,"完工抽取仪","累计取得资源","总部存活","/ 3000");
            require(true,"The real mobile campaign exposes its authoritative economic, wave and survival objectives");
            capture("29-live-campaign-objectives");
            showLabel("任务用时");
            waitOnScreen("任务用时",15000);
            require(onScreen(find("任务用时",false,true))&&has("下一波"),"The live campaign footer can be scrolled into view with elapsed time and the next wave countdown");
            capture("30-live-campaign-timing");
            back();
            waitFor("开始作战",15000);
            require(has("继续当前战局"),"Leaving the real campaign returns to the lobby with a resumable mission backup");

            phase="custom three-team deployment";
            click("开始作战");
            waitFor("选择战场",15000);
            clickExact("电脑参战者");
            clickExact("2 名电脑 · 3 席位");
            clickExact("交战关系");
            clickExact("自定义 · 逐席位分队");
            clickExact("电脑 2的队伍");
            clickExact("队伍 3");
            waitFor("3 席位 · 3 支队伍",15000);
            require(true,"Native deployment assigns three seats to three custom opposing teams");
            click("九州山海");
            capture("36-custom-three-team-deployment");
            click("部署军团");
            waitFor("资金",60000);
            waitFor("九州山海",15000);
            if(has("关闭触屏提示"))click("关闭触屏提示");
            clickExact("暂停");
            waitFor("已暂停",15000);
            require(has("4 / 60"),"The actual custom three-team China battle opens with its playable army");
            SystemClock.sleep(3000);
            capture("37-custom-three-team-battle");
            back();
            waitFor("开始作战",15000);

            phase = "deployment";
            click("建设练习");
            waitFor("选择战场", 15000);
            for (String map : new String[]{"翡翠平原", "赤沙峡谷", "霜原边境", "九曲河湾", "苍蓝群岛", "烬火盆地", "断脊峡谷", "镜湖环城", "云脊要塞", "千汊三角洲", "双海峡", "远洋岛链", "寰宇远征", "九州山海"}) {
                require(find(map, false, false) != null, "Deployment contains map: " + map);
            }
            click("寰宇远征");
            waitFor("768 × 512",15000);
            require(has("建议 8—32 方")&&has("世界大陆轮廓"),"World-map deployment exposes its actual duel size and multiplayer recommendation");
            capture("02a-world-map-deployment");
            click("九州山海");
            waitFor("640 × 576",15000);
            require(has("建议 8—32 方")&&has("沿海岛屿与陆海通道"),"China-map deployment exposes its actual size, islands and multiplayer recommendation");
            capture("02b-china-map-deployment");
            click("九曲河湾");
            capture("02-fourteen-maps");
            AccessibilityNodeInfo fog = fogNode();
            require(fog != null && has("侦察探索地图"), "War fog starts enabled (visible rule text)");
            act(fog, "fog toggle");
            waitFor("全图公开", 10000);
            require(text().contains("全图公开"), "No-fog option changes to full-map visibility");
            capture("03-no-fog");
            click("部署军团");
            waitFor("资金", 60000);
            waitFor("九曲河湾", 15000);
            require(has("全图可见"), "Selected river map and no-fog reach the real battle HUD");
            require(has("建造") && has("详情") && has("框选") && has("地图") && has("全军") && has("加选"), "Touch selection status and immediate army controls appear in battle");
            SystemClock.sleep(5000); // Allow first-use shader compilation on the software GPU.
            capture("04-river-battle");

            phase = "touch drawers";
            if (has("关闭触屏提示")) click("关闭触屏提示");
            clickExact("建造");
            waitFor("石油抽取仪", 10000);
            capture("05-construction-drawer");
            phase="production";
            click("基地总览");
            click("陆军工厂");
            clickExact("建造");
            clickExact("详情");
            waitFor("生产队列",10000);
            capture("16-factory");
            click("苍雷");
            waitFor("1 / 8",10000);
            // waitFor already observed the real queue. A second full native
            // tree traversal can exceed this tank's seven-second build time.
            require(true,"Factory accepts a real unit production order");
            waitFor("5 / 60",60000);
            require(has("5 / 60"),"Production completes and increases real army population");
            capture("17-produced-unit");
            clickExact("详情");
            click("全军");
            waitFor("5 个已选",30000);
            require(has("5 个已选"),"Persistent army control selects the produced unit without an inspector drawer");
            click("驻守");
            waitFor("所选部队驻守",10000);
            require(has("所选部队驻守"),"Selected army accepts a defensive order through touch UI");
            click("清除");
            waitFor("未选中单位",15000);
            require(has("未选中单位"),"Clear command truly deselects the army");
            phase="canvas touch selection and orders";
            clickExact("暂停");
            waitFor("已暂停",10000);
            capture("19-touch-before");
            touchScreen=new Rect();automation.getRootInActiveWindow().getBoundsInScreen(touchScreen);
            // Points are grounded in the observed 2340 x 1080 river deployment
            // screenshots. Scaling only supports this QA AVD's display size.
            touch(983,458);
            waitFor("1 个已选 · 苍雷",15000);
            require(has("1 个已选 · 苍雷")&&!has("生产队列"),"Real canvas tap selects the visible tank and keeps its command drawer closed");
            capture("20-touch-single");
            doubleTap(983,458);
            waitFor("2 个已选 · 1 类部队",15000);
            require(has("2 个已选 · 1 类部队"),"Real double tap selects both visible tanks of the same kind");
            clickExact("加选");
            touch(1055,553);
            waitFor("3 个已选 · 2 类部队",15000);
            require(has("3 个已选 · 2 类部队"),"Add selection retains tanks and adds the tapped scout");
            touch(1055,553);
            waitFor("2 个已选 · 1 类部队",15000);
            require(has("2 个已选 · 1 类部队"),"Tapping an already selected unit in add mode removes only that unit");
            clickExact("清除");
            drag(900,405,1140,620,1200);
            waitFor("2 个已选 · 2 类部队",15000);
            require(has("2 个已选 · 2 类部队"),"Real held drag box-selects the visible tank and scout without moving the camera");
            capture("21-touch-box");

            phase="two-finger selection and side controls";
            clickExact("清除");
            long pairDown=SystemClock.uptimeMillis();SystemClock.sleep(160);
            runOnMainSync(()->{
                nativeTouch(MotionEvent.ACTION_DOWN,pairDown,pairDown,900,405);
                nativeTouches(MotionEvent.ACTION_POINTER_DOWN|(1<<MotionEvent.ACTION_POINTER_INDEX_SHIFT),pairDown,pairDown+45,new int[]{0,1},new float[][]{{900,405},{970,450}});
                nativeTouches(MotionEvent.ACTION_MOVE,pairDown,pairDown+150,new int[]{0,1},new float[][]{{900,405},{1140,620}});
            });
            capture("21a-two-finger-rectangle");
            long firstLift=SystemClock.uptimeMillis();
            runOnMainSync(()->nativeTouches(MotionEvent.ACTION_POINTER_UP|(1<<MotionEvent.ACTION_POINTER_INDEX_SHIFT),pairDown,firstLift,new int[]{0,1},new float[][]{{900,405},{1140,620}}));
            waitFor("2 个已选 · 2 类部队",15000);
            require(has("2 个已选 · 2 类部队"),"Lifting the first of two fingers commits the rectangle immediately");
            long lastLift=SystemClock.uptimeMillis();
            runOnMainSync(()->{nativeTouch(MotionEvent.ACTION_MOVE,pairDown,lastLift,750,630);nativeTouch(MotionEvent.ACTION_UP,pairDown,lastLift+1,750,630);});
            SystemClock.sleep(1000);
            require(has("2 个已选 · 2 类部队")&&!has("部队正在前往指定位置"),"Remaining finger cannot pan, zoom or turn the committed box into a movement order");
            capture("21b-two-finger-selected");
            clickExact("清除");touch(983,458);
            waitFor("1 个已选 · 苍雷",15000);
            require(has("1 个已选 · 苍雷"),"The same screen coordinate still selects its tank after two-finger stretching; camera framing is unchanged");
            clickExact("放大战场");capture("21c-button-zoom-in");
            clickExact("缩小战场");capture("21d-button-zoom-out");
            require(has("1 个已选 · 苍雷"),"Dedicated zoom buttons preserve the selected unit");
            clickExact("隐藏两侧操作栏");waitFor("显示两侧操作栏",10000);
            require(!has("全军")&&has("显示两侧操作栏"),"Hiding side controls removes army buttons but retains an accessible recovery control");
            capture("21e-controls-hidden");
            clickExact("显示两侧操作栏");waitFor("全军",10000);
            require(has("全军")&&has("1 个已选 · 苍雷"),"Restoring side controls retains selection and exposes army commands");
            clickExact("清除");drag(900,405,1140,620,1200);waitFor("2 个已选 · 2 类部队",15000);

            phase="tactical commands and persistent control groups";
            clickExact("详情");
            click("战术指令与编队");
            waitFor("连续下令",10000);
            require(has("巡逻")&&has("护卫")&&has("跟随")&&has("连续下令"),"Expanded tactical drawer exposes patrol, guard, follow and queued orders");
            click("编队 · 数字键选取");
            click("将当前选择保存到编队");
            clickGroup(1);
            waitFor("已保存编队 1",10000);
            require(true,"Control group stores the two actual selected units");
            capture("26-control-group-saved");
            clickExact("详情");
            clickExact("清除");
            waitFor("未选中单位",10000);
            clickExact("详情");
            clickGroup(1);
            waitFor("2 个已选 · 2 类部队",10000);
            require(has("2 个已选 · 2 类部队"),"Recalling the saved group restores selection after Clear");
            capture("27-control-group-recalled");
            // Saving an empty selection is the UI's explicit overwrite path
            // for removing a stored group. No game state is injected here.
            clickExact("详情");
            clickExact("清除");
            waitFor("未选中单位",10000);
            clickExact("详情");
            click("将当前选择保存到编队");
            clickGroup(1);
            waitFor("已保存编队 1",10000);
            clickGroup(1);
            waitFor("编队 1 为空",10000);
            require(true,"Saving an empty selection clears the stored group and recall reports it empty");
            clickExact("详情");
            drag(900,405,1140,620,1200);
            waitFor("2 个已选 · 2 类部队",15000);

            phase="attack destination selection";
            click("进攻");
            waitFor("攻击移动：选择目的地",10000);
            require(has("攻击移动：选择目的地"),"Attack asks the player to choose a destination");
            touch(790,630);
            waitFor("指令已下达",15000);
            waitAbsent("攻击移动：选择目的地",10000);
            clickExact("详情");
            waitFor("攻击移动 · 1 条指令",10000);
            require(has("攻击移动 · 1 条指令"),"A real ground touch enqueues one authoritative attack-move command");
            capture("28-attack-move-accepted");
            clickExact("详情");

            phase="canvas touch selection and orders";
            touch(790,630);
            waitFor("部队正在前往指定位置",15000);
            require(has("部队正在前往指定位置"),"A ground tap after selection issues an accepted movement command");
            clickExact("继续作战");
            SystemClock.sleep(8000);
            capture("22-touch-movement");
            clickExact("驻守");
            waitFor("所选部队驻守",10000);
            SystemClock.sleep(2500);
            drag(750,450,900,490,0);
            require(has("2 个已选 · 2 类部队")&&!has("部队正在前往指定位置"),"Immediate one-finger drag preserves selection and does not issue a ground order");
            capture("23-touch-pan");
            clickExact("总部");
            phase="touch drawers";
            clickExact("地图");
            waitFor("战术地图", 10000);
            capture("06-tactical-map");
            back();
            waitAbsent("战术地图", 10000);
            require(has("资金"), "Android Back closes the touch drawer without leaving battle");
            back();
            waitFor("开始作战", 15000);
            require(has("继续当前战局"), "Android Back saves battle and returns to lobby");
            capture("07-back-to-lobby");
            click("继续当前战局");
            waitFor("资金", 15000);

            phase = "background";
            // HOME is dispatched through standard instrumentation; it does not control the host Mac.
            sendKeyDownUpSync(KeyEvent.KEYCODE_HOME);
            SystemClock.sleep(3200);
            capture("08-android-background");
            launch();
            waitFor("资金", 20000);
            require(has("九曲河湾") && has("全图可见"), "Returning from Android background retains map and vision mode");
            waitFor("继续作战",15000);waitFor("已暂停",15000);
            require(has("继续作战") && has("已暂停"), "Backgrounded battle remains paused with an explicit resume control");
            capture("09-background-resume");
            back();
            waitFor("开始作战", 15000);
            click("战局存档");
            waitFor("自动存档", 15000);
            require(has("九曲河湾"), "Automatic save visibly records chosen map");
            capture("10-autosave");

            phase = "native save export cancellation";
            click("导出当前存档");
            waitDocumentPicker(15000);
            capture("11-native-save-picker");
            back();
            waitFor("作战存档", 15000);
            capture("12-save-cancelled");
            require(has("导出当前存档"), "Cancelling Android document export returns to intact save menu");

            phase = "native save export";
            click("导出当前存档");
            waitDocumentPicker(15000);
            exportedName="万象-军团-v0.32-验收-"+SystemClock.uptimeMillis()+".json";
            boolean named=false;
            for(AccessibilityNodeInfo node:nodes())if(String.valueOf(node.getClassName()).equals("android.widget.EditText")&&node.isVisibleToUser()){
                Bundle value=new Bundle();value.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,exportedName);
                named=node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,value);break;
            }
            require(named,"System document picker accepts an explicit unique filename");
            // Recreate only our target activity while the system document picker
            // stays open. This models Android reclaiming the old WebView.
            phase="export across activity recreation";
            Activity previous=activity;
            runOnMainSync(()->previous.recreate());
            // ActivityMonitor observes resumed screens, so it cannot observe the
            // recreated activity still covered by DocumentsUI. Use Android's
            // normal lifecycle callback for this background creation instead.
            long recreateDeadline=SystemClock.elapsedRealtime()+15000;
            while(activity==previous&&SystemClock.elapsedRealtime()<recreateDeadline)SystemClock.sleep(100);
            require(activity!=null&&activity!=previous,"Export survives native activity recreation while picker is open");
            waitDocumentPicker(15000);
            SystemClock.sleep(500);
            clickOneOf(new String[]{"保存", "Save", "SAVE"});
            if (has("替换") || has("Replace")) clickOneOf(new String[]{"替换", "Replace", "REPLACE"});
            waitFor("开始作战", 60000);
            waitOneOf(new String[]{"存档已导出到所选位置", "存档已保存", "已保存存档", "文件已保存", "保存完成"}, 10000);
            capture("13-save-exported");
            require(true, "Native document export acknowledged after selecting destination");

            phase = "native save import";
            click("战局存档");
            waitFor("自动存档",15000);
            click("导入存档");
            waitDocumentPicker(15000);
            if(has("List view"))clickExact("List view");
            waitFor(exportedName,10000);
            capture("14-native-import-picker");
            clickExact(exportedName);
            waitFor("资金", 20000);
            require(has("九曲河湾") && has("全图可见"), "Android content:// import restores the selected full-map river battle");
            require(has("5 / 60"),"Exported save retained the unit produced before activity recreation");
            capture("15-import-restored");
            success = true;
        } catch (Throwable error) {
            try { capture("failure-" + phase.replaceAll("[^a-zA-Z0-9]+", "-")); } catch (Throwable ignored) {}
            result.putString("error", error.toString());
            try { checks.put(new JSONObject().put("ok", false).put("phase", phase).put("error", error.toString())); } catch (Exception ignored) {}
        } finally {
            if(lifecycle!=null)((Application)getTargetContext().getApplicationContext()).unregisterActivityLifecycleCallbacks(lifecycle);
            try {
                JSONObject report = new JSONObject().put("passed", success).put("phase", phase).put("stage",stage)
                    .put("durationMs", SystemClock.elapsedRealtime() - started).put("checks", checks).put("nativeTouchTrace",touchTrace)
                    .put("scope", visualOnly?"Final CSS-only update; Android package upgrade, saved battle, tactical drawer visuals, group save/recall and native ground attack command; not a rerun of baseline audio/SAF/map acceptance":"Production APK; Android UiAutomation accessibility and screenshots only; no performance or subjective visual-quality claim");
                write("report.json", report.toString(2));
                result.putString("report", new File(output, "report.json").getAbsolutePath());
            } catch (Throwable ignored) {}
            result.putString("result", success ? "PASS" : "FAIL");
            finish(success ? -1 : 0, result);
        }
    }
    private void testRestoredFrame() throws Exception {
        phase="preserved save stable battlefield frame";
        waitFor("开始作战",90000);
        click("战局存档");waitFor("自动存档",15000);
        waitForAll(15000,"九曲河湾","全图可见");
        require(true,"Preserved QA profile still contains its original river/no-fog automatic save");
        clickExact("读取");waitFor("资金",30000);waitFor("5 / 60",15000);
        waitForAll(15000,"九曲河湾","全图可见");
        require(true,"Cold persistent-slot load restores the original map, vision and produced fifth unit");
        if(has("关闭触屏提示"))click("关闭触屏提示");
        if(!has("已暂停"))clickExact("暂停");
        waitFor("已暂停",15000);
        SystemClock.sleep(5000);
        capture("42-preserved-save-stable-battlefield");
        click("全军");waitFor("5 个已选",15000);
        require(true,"All five saved units remain selectable after stable battlefield restoration");
        SystemClock.sleep(2000);
        capture("43-preserved-save-five-selected");
    }
    private void testHeldTouchPreview() throws Exception {
        phase="held touch preview and rendered zoom";
        waitFor("开始作战",90000);
        click("建设练习");waitFor("选择战场",15000);
        click("九曲河湾");click("部署军团");waitFor("资金",60000);
        if(has("关闭触屏提示"))click("关闭触屏提示");
        clickExact("暂停");waitFor("已暂停",20000);
        clickExact("清除");waitFor("未选中单位",15000);
        SystemClock.sleep(3000);
        touchScreen=new Rect();automation.getRootInActiveWindow().getBoundsInScreen(touchScreen);
        long down=SystemClock.uptimeMillis();SystemClock.sleep(180);
        runOnMainSync(()->{
            nativeTouch(MotionEvent.ACTION_DOWN,down,down,900,405);
            nativeTouches(MotionEvent.ACTION_POINTER_DOWN|(1<<MotionEvent.ACTION_POINTER_INDEX_SHIFT),down,down+45,new int[]{0,1},new float[][]{{900,405},{970,450}});
            nativeTouches(MotionEvent.ACTION_MOVE,down,down+150,new int[]{0,1},new float[][]{{900,405},{1140,620}});
        });
        // Keep both native fingers down across WebView's asynchronous input
        // delivery and software-GPU presentation; do not infer live preview
        // from the later selection. A second move supplies independent evidence.
        SystemClock.sleep(2500);
        capture("38-held-two-finger-rectangle");
        long moved=SystemClock.uptimeMillis();
        runOnMainSync(()->nativeTouches(MotionEvent.ACTION_MOVE,down,moved,new int[]{0,1},new float[][]{{900,405},{1160,640}}));
        SystemClock.sleep(2500);
        capture("39-held-two-finger-moved");
        require(has("未选中单位"),"The two-finger preview remains uncommitted while both fingers are held");
        long up=SystemClock.uptimeMillis();
        runOnMainSync(()->nativeTouches(MotionEvent.ACTION_POINTER_UP|(1<<MotionEvent.ACTION_POINTER_INDEX_SHIFT),down,up,new int[]{0,1},new float[][]{{900,405},{1160,640}}));
        waitFor("2 个已选 · 2 类部队",15000);
        long last=SystemClock.uptimeMillis();
        runOnMainSync(()->nativeTouch(MotionEvent.ACTION_UP,down,last,900,405));
        require(has("2 个已选 · 2 类部队"),"Held preview commits both real units only after the first finger is released");
        clickExact("放大战场");SystemClock.sleep(3000);capture("40-settled-zoom-in");
        clickExact("缩小战场");SystemClock.sleep(3000);capture("41-settled-zoom-out");
        require(has("2 个已选 · 2 类部队"),"Settled zoom rendering preserves both selected units");
    }
    private void testFinalVisualAndOrders() throws Exception {
        phase="final package upgrade and restored battlefield";
        waitFor("开始作战",90000);
        // Continue is deliberately an in-memory match shortcut. After a cold
        // start, persistent slots are loaded through the actual save menu.
        click("战局存档");
        waitFor("自动存档",15000);
        require(has("九曲河湾")&&has("全图可见"),"Installing the final package preserves the existing automatic river/no-fog save");
        AccessibilityNodeInfo load=find("读取",true,true);
        require(load!=null&&load.isEnabled(),"The persistent native save has an enabled Load control after package upgrade");
        capture("35-final-preserved-save");
        clickExact("读取");
        waitFor("资金",30000);
        waitFor("5 / 60",15000);
        require(has("九曲河湾")&&has("全图可见"),"Final package restores the original river/no-fog match and its produced fifth unit");
        if(has("关闭触屏提示"))click("关闭触屏提示");
        if(has("暂停")&&!has("已暂停"))clickExact("暂停");
        waitFor("已暂停",15000);
        SystemClock.sleep(5000);
        capture("31-final-restored-battlefield");
        touchScreen=new Rect();automation.getRootInActiveWindow().getBoundsInScreen(touchScreen);
        click("全军");
        waitFor("5 个已选",15000);
        clickExact("详情");
        click("战术指令与编队");
        waitFor("连续下令",15000);
        require(has("巡逻")&&has("护卫")&&has("跟随"),"The styled final tactical panel retains patrol, guard and follow controls");
        capture("32-final-tactical-controls");
        click("编队 · 数字键选取");
        click("将当前选择保存到编队");
        clickGroup(1);
        waitFor("已保存编队 1",15000);
        require(true,"Styled group button saves the five selected units");
        capture("33-final-control-group-colors");
        clickExact("详情");
        clickExact("清除");
        waitFor("未选中单位",15000);
        clickExact("详情");
        clickGroup(1);
        waitFor("5 个已选",15000);
        require(true,"Styled group button recalls all five units after selection is cleared");
        clickExact("详情");
        clickExact("清除");
        waitFor("未选中单位",15000);
        clickExact("详情");
        click("将当前选择保存到编队");
        clickGroup(1);
        waitFor("已保存编队 1",15000);
        clickGroup(1);
        waitFor("编队 1 为空",15000);
        require(true,"Styled control group can be emptied and reports an empty recall");
        clickExact("详情");
        click("全军");
        waitFor("5 个已选",15000);
        click("进攻");
        waitFor("攻击移动：选择目的地",15000);
        touch(790,630);
        waitFor("指令已下达",15000);
        waitAbsent("攻击移动：选择目的地",15000);
        clickExact("详情");
        waitFor("攻击移动 · 1 条指令",15000);
        require(true,"Final package accepts a real FINGER ground tap as one attack-move order");
        AccessibilityNodeInfo order=find("攻击移动 · 1 条指令",false,false);
        order.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
        SystemClock.sleep(500);
        require(onScreen(find("攻击移动 · 1 条指令",false,true)),"The accepted attack order is scrolled into the visible final command panel");
        capture("34-final-attack-order");
        clickExact("详情");
        back();
        waitFor("开始作战",15000);
        require(has("继续当前战局"),"Final UI returns safely to the lobby with the updated battle saved");
    }
    private Rect visibleBounds(String label,boolean exact) {
        AccessibilityNodeInfo node=find(label,exact,true);
        if(node==null)throw new AssertionError("Missing visible layout control: "+label+"; tree="+text());
        Rect bounds=new Rect();node.getBoundsInScreen(bounds);return bounds;
    }
    private void testHUDAlignment() throws Exception {
        phase="native landscape HUD alignment";
        waitFor("单机作战",90000);
        // Layout is shared by every quality profile. Use the game's actual
        // performance setting to keep software-GPU screenshots responsive.
        click("打开军团设置");clickExact("流畅 快速抗锯齿 · 优先帧率");click("关闭军团设置");
        click("建设练习");waitFor("选择战场",15000);click("青玉河谷");click("部署军团");waitFor("资金",60000);
        // The software GPU can still be compiling the initial terrain frame
        // when its HTML HUD appears. Wait for the visible simulation to tick.
        long deadline=SystemClock.elapsedRealtime()+90000;boolean simulationStarted=false;
        do {
            nativeCacheDirty=true;
            AccessibilityNodeInfo resources=find("战局资源",true,true);
            List<AccessibilityNodeInfo> resourceNodes=new ArrayList<>();collect(resources,resourceNodes,0);
            for(AccessibilityNodeInfo node:resourceNodes){
                String value=label(node).trim();
                if(value.matches("[0-9]+(?:,[0-9]{3})+")&&Long.parseLong(value.replace(",",""))>1800){simulationStarted=true;break;}
            }
            if(simulationStarted)break;
            SystemClock.sleep(1000);
        }while(SystemClock.elapsedRealtime()<deadline);
        require(simulationStarted,"First visible simulation tick precedes layout interaction");
        clickExact("暂停");waitFor("继续作战",20000);SystemClock.sleep(1500);
        for(int rotation:new int[]{1,3}){
            String side=rotation==1?"left":"right";phase="native HUD / "+side+" cutout";
            runOnMainSync(()->activity.setRequestedOrientation(rotation==1?android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE:android.content.pm.ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE));
            long rotationDeadline=SystemClock.elapsedRealtime()+15000;
            while(activity.getWindowManager().getDefaultDisplay().getRotation()!=rotation&&SystemClock.elapsedRealtime()<rotationDeadline)SystemClock.sleep(250);
            require(activity.getWindowManager().getDefaultDisplay().getRotation()==rotation,"Actual native display uses "+side+"-cutout landscape orientation");
            SystemClock.sleep(1000);nativeCacheDirty=true;
            android.view.DisplayCutout cutout=activity.getWindow().getDecorView().getRootWindowInsets().getDisplayCutout();
            require(cutout!=null&&(rotation==1?cutout.getSafeInsetLeft():cutout.getSafeInsetRight())>0,"Official simulated cutout is on the expected "+side+" edge");
        capture("hud-"+side+"-base");
        Rect viewport=visibleBounds("三维视图",false),funds=visibleBounds("战局资源",true),build=visibleBounds("建造",true),home=visibleBounds("总部",true);
        Rect map=visibleBounds("战术地图，点击移动视角",true),zoom=visibleBounds("战场视距",false),pause=visibleBounds("继续作战",true),menu=visibleBounds("更多战局选项",false);
        float density=getTargetContext().getResources().getDisplayMetrics().density;
        require(funds.top-viewport.top>=0&&funds.top-viewport.top<viewport.height()*.065,"Resource row remains near usable viewport top instead of inheriting left cutout padding");
        require(funds.bottom<build.top,"Build button remains below the resource row");
        require(Math.abs(build.left-map.left)<density*4,"Navigation and minimap share the same left edge");
        require(Math.abs(map.left-funds.left)<density*18,"Funds and minimap reserve the native cutout once");
        require(home.bottom<map.top,"Headquarters button and minimap do not overlap");
        require(map.bottom<=zoom.top,"Minimap stays above the zoom slider");
        require(viewport.bottom-zoom.bottom>=0&&viewport.bottom-zoom.bottom<viewport.height()*.065,"Zoom slider anchors to the usable bottom, independent of left notch width");
        require(Math.abs(pause.top-menu.top)<=density*2,"Pause and menu buttons share their top edge");
        require(pause.top-viewport.top>=0&&pause.top-viewport.top<viewport.height()*.065,"Right toolbar stays near the top edge");
        require(viewport.contains(map)&&viewport.contains(pause)&&viewport.contains(menu),"Map and toolbar remain inside the cropped native viewport");
        waitOnScreen("建造",20000);clickExact("建造");capture("hud-"+side+"-build");
        require(has("建设指令"),"Build dock remains reachable after fixing edge alignment");
        Rect dock=visibleBounds("建设指令",false);require(dock.top>funds.bottom,"Right build dock begins below resource row");
        waitOnScreen("建造",20000);clickExact("建造");waitAbsent("建设指令",10000);
        waitOnScreen("更多战局选项",20000);click("更多战局选项");capture("hud-"+side+"-menu");
        require(has("返回大厅"),"Battle menu opens with real actions");
        waitOnScreen("更多战局选项",20000);click("更多战局选项");waitAbsent("返回大厅",10000);
        capture("hud-"+side+"-aligned");
        }
    }
    private void testTerrainUI() throws Exception {
        phase="terrain refinement";waitFor("单机作战",90000);
        click("打开军团设置");clickExact("流畅 快速抗锯齿 · 优先帧率");click("关闭军团设置");
        click("建设练习");waitFor("选择战场",15000);click("部署军团");waitFor("资金",60000);SystemClock.sleep(12000);
        capture("terrain-base");clickExact("全军");capture("terrain-selected");
        Rect map=new Rect(),screen=new Rect();find("战术地图，点击移动视角",false,true).getBoundsInScreen(map);automation.getRootInActiveWindow().getBoundsInScreen(screen);
        require(map.width()<screen.width()*.2&&map.height()<screen.height()*.25,"Original small minimap restored");
    }

    private void testMinimapUI() throws Exception {
        phase="minimap layout";waitFor("单机作战",90000);
        click("打开军团设置");clickExact("流畅 快速抗锯齿 · 优先帧率");click("关闭军团设置");
        click("建设练习");waitFor("选择战场",15000);click("部署军团");waitFor("资金",60000);SystemClock.sleep(12000);
        capture("map-compact");clickExact("地图");capture("map-expanded");
        Rect map=new Rect(),home=new Rect();find("战术地图，点击移动视角",false,true).getBoundsInScreen(map);find("总部",true,true).getBoundsInScreen(home);
        require(!Rect.intersects(map,home),"Expanded map does not overlap headquarters navigation");
        clickExact("地图");require(!has("轻点定位"),"Map toggle returns to the compact surface");
    }

    private void testCompactUI() throws Exception {
        phase="compact phone UI";
        waitFor("单机作战",90000);capture("compact-lobby");
        clickExact("军备图鉴");SystemClock.sleep(5000);click("逐风 侦察突击车");SystemClock.sleep(2000);capture("compact-gallery");
        clickExact("基地科技");SystemClock.sleep(1000);capture("compact-technology");
        clickExact("返回大厅");waitFor("单机作战",15000);
        click("打开军团设置");waitFor("画面质量",15000);capture("compact-settings");clickExact("流畅 快速抗锯齿 · 优先帧率");
        clickExact("声音");waitFor("音效音量",15000);capture("compact-audio");
        click("关闭军团设置");click("建设练习");waitFor("选择战场",15000);click("部署军团");waitFor("资金",60000);SystemClock.sleep(12000);
        capture("compact-battle");clickExact("全军");capture("compact-selected");clickExact("地图");capture("compact-map-expanded");clickExact("地图");
        clickExact("建造");capture("compact-build");
        require(has("建设指令"),"Build panel opens with actual construction actions");
        Rect viewport=new Rect();find("三维视图",false,true).getBoundsInScreen(viewport);
        touchScreen=new Rect();automation.getRootInActiveWindow().getBoundsInScreen(touchScreen);
        touch((viewport.left+viewport.width()*.62f-touchScreen.left)*2340f/touchScreen.width(),(viewport.top+viewport.height()*.45f-touchScreen.top)*1080f/touchScreen.height());
        nativeCacheDirty=true;waitAbsent("建设指令",10000);
        require(!has("建设指令"),"Ground touch dismisses the build panel");
        capture("compact-dismissed");
    }

    private void launch() {
        Intent intent = new Intent(Intent.ACTION_MAIN).setClassName("local.wanxiang.legion", "local.wanxiang.legion.MainActivity");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        runOnMainSync(() -> getTargetContext().startActivity(intent));
    }
    private void back() { sendKeyDownUpSync(KeyEvent.KEYCODE_BACK); nativeCacheDirty=true; SystemClock.sleep(500); }
    private void require(boolean ok, String message) throws Exception {
        checks.put(new JSONObject().put("ok", ok).put("phase", phase).put("assertion", message));
        Bundle status = new Bundle(); status.putString("step", message); status.putBoolean("ok", ok); sendStatus(ok ? 1 : -1, status);
        if (!ok) throw new AssertionError(message);
    }
    private List<AccessibilityNodeInfo> nodes() {
        // On the QA Android 35 WebView, a dialog scroll can leave cached child
        // bounds at their old document offset (even top > bottom). Ask Android
        // for a fresh native tree before deciding whether a control is on screen.
        if(nativeCacheDirty&&android.os.Build.VERSION.SDK_INT>=33){automation.clearCache();nativeCacheDirty=false;}
        List<AccessibilityNodeInfo> list = new ArrayList<>();
        collect(automation.getRootInActiveWindow(), list, 0); return list;
    }
    private void collect(AccessibilityNodeInfo node, List<AccessibilityNodeInfo> list, int depth) {
        if (node == null || depth > 60 || list.size() > 12000) return;
        list.add(node); for (int i = 0; i < node.getChildCount(); i++) collect(node.getChild(i), list, depth + 1);
    }
    private String label(AccessibilityNodeInfo node) {
        return String.valueOf(node.getText() == null ? "" : node.getText()) + " " + String.valueOf(node.getContentDescription() == null ? "" : node.getContentDescription());
    }
    private String text() { StringBuilder text = new StringBuilder(); for (AccessibilityNodeInfo node : nodes()) if (node.isVisibleToUser()) text.append(label(node)).append('\n'); return text.toString(); }
    private AccessibilityNodeInfo find(String value, boolean exact, boolean visible) {
        AccessibilityNodeInfo fallback = null;
        for (AccessibilityNodeInfo node : nodes()) {
            if (visible && !node.isVisibleToUser()) continue;
            String label = label(node).trim(); boolean matches = exact ? label.equals(value) : label.contains(value);
            if (matches) { if (node.isClickable() && node.isEnabled()) return node; if (fallback == null) fallback = node; }
        }
        return fallback;
    }
    private boolean has(String value) { return find(value, false, true) != null; }
    private void waitFor(String value, long timeout) {
        long end=SystemClock.elapsedRealtime()+timeout;
        do {
            if(has(value))return;
            if(phase.equals("startup")){
                for(String dismiss:new String[]{"Got it","GOT IT","知道了"}){
                    AccessibilityNodeInfo system=find(dismiss,true,true);
                    if(system!=null&&!String.valueOf(system.getPackageName()).equals("local.wanxiang.legion"))act(system,"system fullscreen tutorial");
                }
            }
            nativeCacheDirty=true;
            SystemClock.sleep(250);
        }while(SystemClock.elapsedRealtime()<end);
        // A screenshot plus full accessibility dump can consume the entire
        // polling budget on the software GPU. Capture only on actual failure,
        // and recheck once after the last asynchronous accessibility response.
        if(has(value))return;
        throw new AssertionError("Timed out waiting for visible "+value+"; tree="+text());
    }
    private void waitForAll(long timeout,String... values){
        long end=SystemClock.elapsedRealtime()+timeout;
        do{String snapshot=text();boolean all=true;for(String value:values)if(!snapshot.contains(value)){all=false;break;}if(all)return;nativeCacheDirty=true;SystemClock.sleep(250);}while(SystemClock.elapsedRealtime()<end);
        throw new AssertionError("Missing simultaneous native labels: "+String.join(", ",values)+"; tree="+text());
    }
    private void waitAbsent(String value, long timeout) { long end=SystemClock.elapsedRealtime()+timeout;do{if(!has(value))return;SystemClock.sleep(200);}while(SystemClock.elapsedRealtime()<end);throw new AssertionError("Still visible: "+value); }
    private void waitOneOf(String[] values,long timeout) { long end=SystemClock.elapsedRealtime()+timeout;do{for(String value:values)if(has(value))return;SystemClock.sleep(150);}while(SystemClock.elapsedRealtime()<end);throw new AssertionError("None of expected status messages appeared: "+String.join(", ",values)); }
    private AccessibilityNodeInfo fogNode() { return fogNode(true); }
    private AccessibilityNodeInfo fogNode(boolean onlyVisible) { for(AccessibilityNodeInfo node:nodes())if((!onlyVisible||node.isVisibleToUser())&&String.valueOf(node.getClassName()).contains("CheckBox")&&label(node).contains("战争迷雾"))return node;return null; }
    private boolean onScreen(AccessibilityNodeInfo node){if(node==null||!node.isVisibleToUser())return false;Rect r=new Rect(),screen=new Rect();node.getBoundsInScreen(r);AccessibilityNodeInfo active=automation.getRootInActiveWindow();if(active==null)return false;active.getBoundsInScreen(screen);return r.width()>0&&r.height()>0&&r.top>=screen.top&&r.bottom<=screen.bottom&&r.left>=screen.left&&r.right<=screen.right;}
    private void waitOnScreen(String value,long timeout){
        // Accessibility scrolling completes asynchronously, especially while the
        // software GPU is rendering. Require real, positive on-screen bounds.
        long end=SystemClock.elapsedRealtime()+timeout;
        do{if(onScreen(find(value,false,true)))return;nativeCacheDirty=true;SystemClock.sleep(250);}while(SystemClock.elapsedRealtime()<end);
        throw new AssertionError("Timed out waiting for on-screen bounds: "+value);
    }
    private void click(String value) throws Exception { click(value,false); }
    private void clickExact(String value) throws Exception { click(value,true); }
    private void showLabel(String value) throws Exception {
        // Scroll the label's own container, never an unrelated battle drawer.
        // ACTION_SHOW_ON_SCREEN is an Android accessibility operation.
        AccessibilityNodeInfo node=find(value,false,false);
        if(node==null)throw new AssertionError("Missing scroll target: "+value);
        node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
        SystemClock.sleep(400);
        node=find(value,false,false);
        for(int i=0;node!=null&&i<10;i++,node=node.getParent())if(node.isScrollable()){
            node.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);
            break;
        }
        nativeCacheDirty=true;
        SystemClock.sleep(400);
    }
    private void clickGroup(int slot) throws Exception {
        // WebView versions expose a button's HTML title either as its accessible
        // description or append it after the visible digit/count. Both originate
        // from the current native accessibility tree, not a DOM selector.
        for(AccessibilityNodeInfo node:nodes()){
            if(!String.valueOf(node.getClassName()).contains("Button"))continue;
            String value=label(node).trim(),compact=value.replaceAll("\\s+","");
            if(value.contains("编队 "+slot)||compact.matches("^"+slot+"(?:空|[0-9]{1,2})$")){
                click(value,true);return;
            }
        }
        throw new AssertionError("Control group button not present in native tree: "+slot+"; tree="+text());
    }
    private void click(String value, boolean exact) throws Exception {
        AccessibilityNodeInfo node=find(value,exact,true);
        for(int attempt=0;attempt<6&&!onScreen(node);attempt++){
            if(node==null)node=find(value,exact,false);
            if(node!=null)node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
            nativeCacheDirty=true;SystemClock.sleep(350);node=find(value,exact,true);
            if(onScreen(node))break;
            for(AccessibilityNodeInfo scroll:nodes())if(scroll.isScrollable()&&scroll.isVisibleToUser()){scroll.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD);break;}
            nativeCacheDirty=true;SystemClock.sleep(400);node=find(value,exact,true);
        }
        if(!onScreen(node))throw new AssertionError("Control not reachable on screen after scroll: "+value);
        for(int attempt=0;;attempt++){try{act(node,value);break;}catch(AssertionError pending){if(attempt>=4)throw pending;SystemClock.sleep(500);node=find(value,exact,true);}} SystemClock.sleep(350);
    }
    private void act(AccessibilityNodeInfo node,String description) {
        nativeCacheDirty=true;
        AccessibilityNodeInfo original=node;
        for(int i=0;node!=null&&i<7;i++,node=node.getParent())if(node.isEnabled()&&node.performAction(AccessibilityNodeInfo.ACTION_CLICK))return;
        // Some system DocumentsUI controls reject semantic CLICK while accepting
        // actual touch. Use only the fresh, visible control's observed bounds.
        if(original!=null&&original.isEnabled()&&onScreen(original)){
            Rect bounds=new Rect();original.getBoundsInScreen(bounds);long now=SystemClock.uptimeMillis();
            MotionEvent down=MotionEvent.obtain(now,now,MotionEvent.ACTION_DOWN,bounds.exactCenterX(),bounds.exactCenterY(),0);
            down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            boolean accepted=automation.injectInputEvent(down,true);down.recycle();
            MotionEvent up=MotionEvent.obtain(now,now+70,MotionEvent.ACTION_UP,bounds.exactCenterX(),bounds.exactCenterY(),0);
            up.setSource(InputDevice.SOURCE_TOUCHSCREEN);accepted=automation.injectInputEvent(up,true)&&accepted;up.recycle();
            if(accepted)return;
        }
        throw new AssertionError("Control click rejected: "+description);
    }
    private void touch(float x,float y){
        long down=SystemClock.uptimeMillis();SystemClock.sleep(50);
        runOnMainSync(()->{nativeTouch(MotionEvent.ACTION_DOWN,down,down,x,y);nativeTouch(MotionEvent.ACTION_UP,down,down+50,x,y);});
    }
    private void doubleTap(float x,float y){
        // UiAutomation synchronizes surface transactions even for sync=false,
        // so a software GPU can stretch four injections into multi-second holds.
        // Deliver a timestamped native MotionEvent sequence in one UI task;
        // this still traverses Activity -> Window -> WebView's touch pipeline.
        // No DOM events, JS calls, or game command handlers are injected.
        long first=SystemClock.uptimeMillis();SystemClock.sleep(180);
        runOnMainSync(()->{
            nativeTouch(MotionEvent.ACTION_DOWN,first,first,x,y);
            nativeTouch(MotionEvent.ACTION_UP,first,first+45,x,y);
            nativeTouch(MotionEvent.ACTION_DOWN,first+125,first+125,x,y);
            nativeTouch(MotionEvent.ACTION_UP,first+125,first+170,x,y);
        });
    }
    private void nativeTouch(int action,long down,long when,float x,float y){
        Rect r=touchScreen;
        MotionEvent.PointerProperties properties=new MotionEvent.PointerProperties();properties.id=0;properties.toolType=MotionEvent.TOOL_TYPE_FINGER;
        MotionEvent.PointerCoords point=new MotionEvent.PointerCoords();point.x=r.left+x*r.width()/2340f;point.y=r.top+y*r.height()/1080f;point.pressure=action==MotionEvent.ACTION_UP?0:1;point.size=.12f;
        MotionEvent event=MotionEvent.obtain(down,when,action,1,new MotionEvent.PointerProperties[]{properties},new MotionEvent.PointerCoords[]{point},0,0,1,1,0,0,InputDevice.SOURCE_TOUCHSCREEN,0);
        boolean accepted=activity.dispatchTouchEvent(event);event.recycle();nativeCacheDirty=true;
        try{touchTrace.put(new JSONObject().put("action",action).put("downTime",down).put("eventTime",when).put("toolType","finger").put("x",x).put("y",y).put("accepted",accepted));}catch(Exception error){throw new IllegalStateException(error);}
        if(!accepted)throw new AssertionError("Native window rejected the touch sequence");
    }
    private void nativeTouches(int action,long down,long when,int[] ids,float[][] points){
        if(ids.length!=points.length||ids.length<2)throw new IllegalArgumentException("Multi-touch needs matching pointer IDs and coordinates");
        Rect r=touchScreen;
        MotionEvent.PointerProperties[] properties=new MotionEvent.PointerProperties[ids.length];
        MotionEvent.PointerCoords[] coords=new MotionEvent.PointerCoords[ids.length];
        JSONArray recorded=new JSONArray();
        for(int i=0;i<ids.length;i++){
            properties[i]=new MotionEvent.PointerProperties();properties[i].id=ids[i];properties[i].toolType=MotionEvent.TOOL_TYPE_FINGER;
            coords[i]=new MotionEvent.PointerCoords();coords[i].x=r.left+points[i][0]*r.width()/2340f;coords[i].y=r.top+points[i][1]*r.height()/1080f;coords[i].pressure=1;coords[i].size=.12f;
            try{recorded.put(new JSONObject().put("id",ids[i]).put("x",points[i][0]).put("y",points[i][1]));}catch(Exception error){throw new IllegalStateException(error);}
        }
        MotionEvent event=MotionEvent.obtain(down,when,action,ids.length,properties,coords,0,0,1,1,0,0,InputDevice.SOURCE_TOUCHSCREEN,0);
        boolean accepted=activity.dispatchTouchEvent(event);event.recycle();nativeCacheDirty=true;
        try{touchTrace.put(new JSONObject().put("action",action).put("downTime",down).put("eventTime",when).put("toolType","finger").put("pointers",recorded).put("accepted",accepted));}catch(Exception error){throw new IllegalStateException(error);}
        if(!accepted)throw new AssertionError("Native window rejected the multi-touch sequence");
    }
    private void drag(float x,float y,float endX,float endY,long hold){
        long down=SystemClock.uptimeMillis();
        if(hold>0){runOnMainSync(()->nativeTouch(MotionEvent.ACTION_DOWN,down,down,x,y));SystemClock.sleep(hold);}
        SystemClock.sleep(280);
        runOnMainSync(()->{
            if(hold==0)nativeTouch(MotionEvent.ACTION_DOWN,down,down,x,y);
            for(int step=1;step<=8;step++)nativeTouch(MotionEvent.ACTION_MOVE,down,down+hold+step*35,x+(endX-x)*step/8,y+(endY-y)*step/8);
            nativeTouch(MotionEvent.ACTION_UP,down,down+hold+280,endX,endY);
        });
        SystemClock.sleep(750);
    }
    private void clickOneOf(String[] values) throws Exception { for(String value:values)if(find(value,true,true)!=null){clickExact(value);return;}throw new AssertionError("No accessible button among "+String.join(", ",values)); }
    private void waitDocumentPicker(long timeout) {
        long end=SystemClock.elapsedRealtime()+timeout;do{for(AccessibilityNodeInfo node:nodes()){String pkg=String.valueOf(node.getPackageName());if(pkg.contains("documentsui")){SystemClock.sleep(1000);return;}}SystemClock.sleep(200);}while(SystemClock.elapsedRealtime()<end);throw new AssertionError("Android document picker did not open; tree="+text());
    }
    private void capture(String name) throws Exception {
        if(output==null||automation==null)return;
        SystemClock.sleep(750);
        Bitmap bitmap=automation.takeScreenshot();
        if(bitmap!=null){try(FileOutputStream stream=new FileOutputStream(new File(output,name+".png"))){bitmap.compress(Bitmap.CompressFormat.PNG,100,stream);}bitmap.recycle();}
        JSONArray tree=new JSONArray();for(AccessibilityNodeInfo node:nodes()){
            Rect b=new Rect();node.getBoundsInScreen(b);
            tree.put(new JSONObject().put("text",node.getText()==null?"":node.getText().toString()).put("description",node.getContentDescription()==null?"":node.getContentDescription().toString())
                .put("class",String.valueOf(node.getClassName())).put("id",String.valueOf(node.getViewIdResourceName())).put("package",String.valueOf(node.getPackageName()))
                .put("bounds",new JSONArray(new int[]{b.left,b.top,b.right,b.bottom})).put("visible",node.isVisibleToUser()).put("enabled",node.isEnabled()).put("clickable",node.isClickable()).put("checkable",node.isCheckable()).put("checked",node.isChecked()).put("scrollable",node.isScrollable()));
        }write(name+".json",tree.toString(2));
    }
    private void write(String name,String value)throws Exception{try(OutputStreamWriter writer=new OutputStreamWriter(new FileOutputStream(new File(output,name)),"UTF-8")){writer.write(value);writer.write('\n');}}
}
