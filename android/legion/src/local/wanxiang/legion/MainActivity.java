package local.wanxiang.legion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.io.OutputStream;
import org.json.JSONObject;

/** Android hosts the same local RTS frontend; LAN rooms remain authoritative on the PC server. */
public final class MainActivity extends Activity {
    private static final String TAG = "WanxiangLegion";
    private static final int OPEN_SAVE = 701;
    private static final int EXPORT_SAVE = 702;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web;
    private FrameLayout root;
    private LinearLayout cover;
    private LocalAssetServer server;
    private RoomHostServer roomHost;
    private volatile boolean ready;
    private volatile boolean destroyed;
    private volatile boolean localPage;
    private ValueCallback<Uri[]> fileChooser;
    private final Object documentLock = new Object();
    private PendingExport exportDocument;
    private String pendingFileResult;
    private boolean recoveringFilePicker;
    private boolean background;
    private int lifecycleEpoch;
    private Runnable pauseTimeout;
    private android.window.OnBackInvokedCallback backCallback;
    private final Runnable timeout = () -> { if (!ready && !destroyed) showError("游戏启动未完成。请确认 Android System WebView 已更新，然后重试。"); };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        pendingFileResult = state == null ? null : state.getString("wanxiang.fileResult");
        recoveringFilePicker = state != null && state.getBoolean("wanxiang.importPending", false);
        if (state != null && state.getBoolean("wanxiang.exportPending", false)) {
            try { exportDocument = PendingExport.restore(getNoBackupFilesDir()); }
            catch (IOException error) { PendingExport.clear(getNoBackupFilesDir()); Log.w(TAG, "Interrupted export could not be restored", error); }
            if (exportDocument == null) pendingFileResult = "{\"ok\":false,\"error\":\"待导出的临时文件已丢失，请从作战存档重新导出。\"}";
        } else PendingExport.clear(getNoBackupFilesDir());
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams attrs = getWindow().getAttributes();
            attrs.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attrs);
        }
        root = new FrameLayout(this); root.setBackgroundColor(Color.rgb(7, 24, 32)); setContentView(root);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            // The web HUD marks this cropped viewport as native-owned. Browser
            // safe-area variables must not add the same cutout padding again.
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                root.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else if (Build.VERSION.SDK_INT >= 28 && insets.getDisplayCutout() != null) {
                android.view.DisplayCutout cutout = insets.getDisplayCutout();
                root.setPadding(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(), cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
            }
            return insets;
        });
        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = this::requestBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
        }
        immersive();
        try {
            server = new LocalAssetServer(path -> getAssets().open("web/" + path), LocalAssetServer.GAME_PORT);
            createWebView();
        } catch (IOException failure) {
            Log.e(TAG, "Local asset server unavailable", failure);
            showError("本地游戏入口暂时无法启动。请退出后重试；游戏无需连接互联网即可单机游玩。");
        }
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    private boolean local(Uri uri) {
        return server != null && "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost()) && uri.getPort() == LocalAssetServer.GAME_PORT;
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void createWebView() {
        ready = false; localPage = false;
        if (web != null) { if (roomHost != null) { roomHost.close(); roomHost = null; } root.removeView(web); web.removeJavascriptInterface("WanxiangAndroidBridge"); web.destroy(); }
        web = new WebView(this); web.setBackgroundColor(Color.rgb(7, 24, 32));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true); settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false); settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false); settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setSupportZoom(false); settings.setBuiltInZoomControls(false); settings.setDisplayZoomControls(false);
        settings.setTextZoom(100); settings.setUseWideViewPort(true); settings.setLoadWithOverviewMode(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false); settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false); settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " WanxiangAndroid/0.32");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        web.addJavascriptInterface(new NativeBridge(), "WanxiangAndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) { localPage = local(Uri.parse(url)); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !local(request.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return !local(Uri.parse(url)); }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showError("游戏页面加载失败，请重试。");
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                ready = false; localPage = false; root.removeView(view); view.destroy(); web = null;
                showError("图形进程已中断。请重新进入游戏，已保存的战局仍然保留。"); return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (view != web || !ready || !local(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) { callback.onReceiveValue(null); return true; }
                if (fileChooser != null) fileChooser.onReceiveValue(null);
                fileChooser = callback;
                Intent choose = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                for (String type : params.getAcceptTypes()) {
                    if (type.equals("application/json") || type.equals(".json")) { choose.setType("application/json"); break; }
                }
                choose.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(choose, OPEN_SAVE); }
                catch (RuntimeException unavailable) { fileChooser.onReceiveValue(null); fileChooser = null; }
                return true;
            }
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, "Web: " + message.message());
                return true;
            }
            @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                if (!local(Uri.parse(url))) { result.cancel(); return true; }
                new AlertDialog.Builder(MainActivity.this).setTitle("万象军团").setMessage(message).setPositiveButton("确定", (dialog, which) -> result.confirm()).setOnCancelListener(dialog -> result.cancel()).show(); return true;
            }
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                if (!local(Uri.parse(url))) { result.cancel(); return true; }
                new AlertDialog.Builder(MainActivity.this).setTitle("万象军团").setMessage(message).setPositiveButton("确定", (dialog, which) -> result.confirm()).setNegativeButton("取消", (dialog, which) -> result.cancel()).setOnCancelListener(dialog -> result.cancel()).show(); return true;
            }
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        showCover("万象军团", "正在准备广域战场…", false);
        web.loadUrl(server.origin() + "/?platform=android");
        main.removeCallbacks(timeout); main.postDelayed(timeout, 30000);
    }

    private void showCover(String title, String message, boolean retry) {
        if (destroyed) return;
        if (cover != null) root.removeView(cover);
        cover = new LinearLayout(this); cover.setOrientation(LinearLayout.VERTICAL); cover.setGravity(Gravity.CENTER);
        cover.setPadding(48, 24, 48, 24); cover.setBackgroundColor(Color.rgb(7, 24, 32));
        TextView heading = new TextView(this); heading.setText(title); heading.setTextColor(Color.rgb(224, 185, 109)); heading.setTextSize(30); heading.setGravity(Gravity.CENTER); cover.addView(heading);
        TextView detail = new TextView(this); detail.setText(message); detail.setTextColor(Color.rgb(194, 219, 217)); detail.setTextSize(16); detail.setGravity(Gravity.CENTER); detail.setPadding(0, 24, 0, 24); cover.addView(detail);
        if (retry && server != null) { Button button = new Button(this); button.setText("重新进入"); button.setOnClickListener(view -> createWebView()); cover.addView(button); }
        if (retry) { Button exit = new Button(this); exit.setText("退出游戏"); exit.setOnClickListener(view -> finish()); cover.addView(exit); }
        root.addView(cover, new FrameLayout.LayoutParams(-1, -1));
    }

    private void showError(String message) { main.removeCallbacks(timeout); showCover("暂时无法进入战场", message, true); }

    private void requestBack() {
        if (web == null || !ready) { confirmExit(); return; }
        web.evaluateJavascript("(function(){if(typeof window.wanxiangAndroidBack==='function'){Promise.resolve(window.wanxiangAndroidBack()).catch(console.error);return true;}return false;})()", result -> {
            if (!"true".equals(result) && !destroyed) confirmExit();
        });
    }

    private void confirmExit() {
        new AlertDialog.Builder(this).setTitle("退出万象军团？").setMessage("下次启动可从作战存档继续。").setPositiveButton("退出", (dialog, which) -> finish()).setNegativeButton("取消", null).show();
    }

    private void fileResult(PendingExport document, boolean ok, boolean cancelled, String error) {
        synchronized (documentLock) {
            if (exportDocument == document) { exportDocument = null; PendingExport.clear(getNoBackupFilesDir()); }
        }
        String json = "{\"ok\":" + ok + ",\"cancelled\":" + cancelled + ",\"name\":" + JSONObject.quote(document.name) + ",\"error\":" + JSONObject.quote(error == null ? "" : error) + "}";
        pendingFileResult = json;
        deliverFileResult();
    }

    private void deliverFileResult() {
        if (destroyed || web == null || !localPage || !ready || pendingFileResult == null) return;
        String result = pendingFileResult; pendingFileResult = null;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('wanxiangandroidfile',{detail:" + result + "}));", null);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == OPEN_SAVE) {
            if (fileChooser == null) {
                if (recoveringFilePicker && result == RESULT_OK) {
                    pendingFileResult = "{\"ok\":false,\"error\":\"系统回收了导入窗口，请在作战存档中重新选择文件。\"}";
                    deliverFileResult();
                }
                recoveringFilePicker = false; return;
            }
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            fileChooser.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null); fileChooser = null;
        } else if (request == EXPORT_SAVE) {
            PendingExport document;
            synchronized (documentLock) { document = exportDocument; }
            if (document == null) return;
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            if (uri == null || !"content".equals(uri.getScheme())) { fileResult(document, false, true, ""); return; }
            Thread write = new Thread(() -> {
                String error = null;
                try (OutputStream output = getApplicationContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (output == null) throw new IOException("No document stream");
                    document.copyTo(output); output.flush();
                } catch (IOException | RuntimeException failure) { error = "无法写入选择的文件，请重试或更换保存位置。"; }
                final String finalError = error;
                main.post(() -> fileResult(document, finalError == null, false, finalError));
            }, "wanxiang-save-export"); write.start();
        }
    }

    @Override public void onBackPressed() { requestBack(); }
    @Override public void onWindowFocusChanged(boolean focused) { super.onWindowFocusChanged(focused); if (focused) immersive(); }
    @Override protected void onPause() {
        background = true;
        final int epoch = ++lifecycleEpoch;
        if (web != null) {
            pauseTimeout = () -> finishBackgroundPause(epoch);
            main.postDelayed(pauseTimeout, 2000);
            web.evaluateJavascript("Promise.resolve().then(function(){if(typeof window.wanxiangAndroidPause==='function')return window.wanxiangAndroidPause();}).catch(console.error).then(function(){window.WanxiangAndroidBridge.pauseComplete(" + epoch + ");});", null);
        }
        super.onPause();
    }
    private void finishBackgroundPause(int epoch) {
        if (destroyed || !background || epoch != lifecycleEpoch || web == null) return;
        if (pauseTimeout != null) { main.removeCallbacks(pauseTimeout); pauseTimeout = null; }
        web.onPause();
    }
    @Override protected void onResume() {
        super.onResume(); background = false; lifecycleEpoch++;
        if (pauseTimeout != null) { main.removeCallbacks(pauseTimeout); pauseTimeout = null; }
        if (web != null) {
            web.onResume();
            web.evaluateJavascript("if(typeof window.wanxiangAndroidResume==='function'){Promise.resolve(window.wanxiangAndroidResume()).catch(console.error);}", null);
        }
        immersive();
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        synchronized (documentLock) { state.putBoolean("wanxiang.exportPending", exportDocument != null); }
        state.putString("wanxiang.fileResult", pendingFileResult);
        state.putBoolean("wanxiang.importPending", fileChooser != null || recoveringFilePicker);
        super.onSaveInstanceState(state);
    }
    @Override protected void onDestroy() {
        destroyed = true; localPage = false; main.removeCallbacksAndMessages(null);
        if (fileChooser != null) { fileChooser.onReceiveValue(null); fileChooser = null; }
        synchronized (documentLock) { exportDocument = null; }
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
        if (web != null) { root.removeView(web); web.removeJavascriptInterface("WanxiangAndroidBridge"); web.stopLoading(); web.destroy(); web = null; }
        if (roomHost != null) { roomHost.close(); roomHost = null; }
        if (server != null) { server.close(); server = null; }
        super.onDestroy();
    }

    public final class NativeBridge {
        @JavascriptInterface public synchronized String startRoomHost() {
            if (!ready || destroyed || !localPage) return "{\"ok\":false,\"reason\":\"游戏尚未就绪\"}";
            try { if (roomHost == null) roomHost = new RoomHostServer(request -> main.post(() -> { if (web != null && localPage && !destroyed) web.evaluateJavascript("window.dispatchEvent(new CustomEvent('wanxiangroomrequest',{detail:" + request + "}));", null); })); return roomHost.info().toString(); }
            catch (IOException error) { return "{\"ok\":false,\"reason\":\"无法开启局域网房主，端口可能被占用\"}"; }
        }
        @JavascriptInterface public void completeRoomRequest(String id, int status, String body) { if (localPage && roomHost != null && status >= 200 && status <= 599) roomHost.complete(id,status,body); }
        @JavascriptInterface public String discoverRoomHosts() { return !destroyed && localPage ? RoomHostServer.discover() : "[]"; }
        @JavascriptInterface public synchronized void stopRoomHost() { if (localPage && roomHost != null) { roomHost.close(); roomHost = null; } }

        @JavascriptInterface public String getPlatform() { return "Android"; }
        @JavascriptInterface public void ready() { main.post(() -> { if (destroyed || web == null || !localPage) return; ready = true; main.removeCallbacks(timeout); if (cover != null) { root.removeView(cover); cover = null; } deliverFileResult(); }); }
        @JavascriptInterface public void exit() { main.post(() -> { if (!destroyed && ready && localPage) finish(); }); }
        @JavascriptInterface public void pauseComplete(int epoch) { main.post(() -> { if (localPage) finishBackgroundPause(epoch); }); }
        @JavascriptInterface public boolean saveFile(String requestedName, String requestedMime, String base64) {
            if (!ready || destroyed || !localPage) return false;
            final PendingExport document;
            synchronized (documentLock) {
                if (exportDocument != null || destroyed) return false;
                try { document = PendingExport.create(getNoBackupFilesDir(), DocumentPolicy.filename(requestedName), DocumentPolicy.mime(requestedMime), DocumentPolicy.decode(base64)); }
                catch (IOException | IllegalArgumentException invalid) { return false; }
                exportDocument = document;
            }
            main.post(() -> {
                if (destroyed || web == null || !localPage) { fileResult(document, false, true, ""); return; }
                Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(document.mime).putExtra(Intent.EXTRA_TITLE, document.name);
                create.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                try { startActivityForResult(create, EXPORT_SAVE); }
                catch (RuntimeException unavailable) { fileResult(document, false, false, "系统文件选择器不可用。"); }
            });
            return true;
        }
    }
}
