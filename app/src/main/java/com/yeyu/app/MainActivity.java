package com.yeyu.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.ViewTreeObserver;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String APP_URL = TavernService.ORIGIN + "/";
    private TavernService tavern;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int REPLY_NOTICE_REQUEST = 1002;
    private static final String REPLY_NOTICE_PREFERENCES = "reply_notice";
    private static final String REPLY_NOTICE_ASKED_KEY = "asked";
    private ValueCallback<Uri[]> fileCallback;
    private WebView webView;
    private FrameLayout fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private int fullscreenPreviousSystemUiVisibility;
    private boolean fullscreenStatusBarWasHidden;
    private int fullscreenPreviousCutoutMode;
    private volatile String pendingCardFrontendFullscreenMode = "";
    private boolean imeInsetsReportingEnabled;
    private boolean rendererRecoveryInProgress;
    private boolean activityStopped;
    private int webViewPauseEpoch;
    private ReplyNotifier replyNotifier;
    // Between onStop and onStart, the only time a reply shows a notification.
    private boolean replyInBackground;
    // The page's last answer: which of its replies, where that one stands, and whose conversation it is.
    private String replyMark = "";
    private boolean replyWriting;
    private boolean replyNoticeWanted;
    private ReplyNotifier.Conversation replyConversation;
    private ReplyNotifier.Conversation conversationToOpen;
    private int imeBaselineWebViewHeight;
    private boolean lastImeVisible;
    private int lastImeBottom = -1;
    private int lastImeViewHeight = -1;
    private int lastImeBaselineHeight = -1;
    private int statusBarInsetTop = -1;
    private int navigationBarInsetBottom = -1;
    private final Runnable imeReportRunnable = this::reportImeInsets;
    private final ViewTreeObserver.OnGlobalLayoutListener imeLayoutListener = this::scheduleImeInsetsReport;
    private static final long RENDERER_CRASH_WINDOW_MS = 60_000L;
    private static final int RENDERER_CRASH_LIMIT = 3;
    private final ArrayDeque<Long> rendererCrashTimes = new ArrayDeque<>();
    public final class AndroidBridge {
        private final String token = TavernService.random();
        private boolean accepts(String key) {
            return key != null && java.security.MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8),
                key.getBytes(StandardCharsets.UTF_8));
        }
        @JavascriptInterface public String saveFile(String key,String content, String name, String mime, String folder) {
            if (!accepts(key)) return "ERR";
            try { return performSave(content, name, mime, folder); }
            catch (Exception error) { return "ERR:" + saveFailureMessage(error); }
        }

        @JavascriptInterface public void setSystemBars(String key,boolean light) {
            if (!accepts(key)) return;
            runOnUiThread(() -> {
                applySystemBarTheme(light);
                notifySystemBarInsets();
            });
        }

        @JavascriptInterface public void setCardFrontendFullscreenMode(String key,String mode) {
            if (!accepts(key)) return;
            pendingCardFrontendFullscreenMode = "desktop".equals(mode) || "phone".equals(mode) ? mode : "";
        }

        // Grab feedback for long-press list reordering; the View API follows the system haptic setting and needs no permission.
        @JavascriptInterface public void hapticLongPress(String key) {
            if (!accepts(key)) return;
            runOnUiThread(() -> {
                WebView target = webView;
                if (target != null) target.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
            });
        }

        // Only says that something changed. What it is the shell reads from its own page, so a card script calling
        // this cannot put anything into a notification.
        @JavascriptInterface public void onReplyStatusChanged(String key) {
            if (!accepts(key)) return;
            runOnUiThread(() -> readReplyStatus());
        }

        @JavascriptInterface public void onWebViewPauseReady(String key,String epochText, boolean safeToPause) {
            if (!accepts(key)) return;
            final int epoch;
            try { epoch = Integer.parseInt(epochText == null ? "" : epochText); }
            catch (Exception ignored) { return; }
            runOnUiThread(() -> pauseWebViewAfterPersistence(epoch, safeToPause));
        }
    }

    private static String friendlyMessage(Exception error) {
        String message = error.getMessage();
        return message == null || message.trim().isEmpty() ? "操作失败" : message;
    }

    private static String saveFailureMessage(Exception error) {
        if (error instanceof SecurityException) return "没有写入下载目录的权限";
        if (!(error instanceof IOException)) return friendlyMessage(error);
        String detail = String.valueOf(error.getMessage());
        for (Throwable cause = error.getCause(); cause != null; cause = cause.getCause()) detail += " " + cause.getMessage();
        if (detail.contains("ENOSPC") || detail.contains("EDQUOT")) return "存储空间不足，请清理空间后重试";
        if (detail.contains("EROFS")) return "存储当前为只读，无法写入导出文件";
        return "写入导出文件失败，请检查存储后重试";
    }

    private static String safeFileName(String name) {
        String result = name == null ? "export.txt" : name.replaceAll("[^a-zA-Z0-9._\\-\\u4e00-\\u9fff]", "_");
        result = result.replaceAll("^\\.+", "_");
        if (result.isEmpty() || ".".equals(result) || "..".equals(result)) result = "export.txt";
        return result.length() > 120 ? result.substring(0, 120) : result;
    }

    private static String safeFolderName(String folder) {
        String value = folder == null ? "夜欲预设" : folder.trim();
        if (value.isEmpty()) value = "夜欲预设";
        if (".".equals(value) || "..".equals(value)
                || value.length() > 64
                || !value.matches("[a-zA-Z0-9_\\-\\u4e00-\\u9fff]+")) {
            throw new IllegalArgumentException("导出目录名无效");
        }
        return value;
    }

    private String performSave(String content, String name, String mime, String folder) throws Exception {
        String safeName = safeFileName(name);
        String safeFolder = safeFolderName(folder);
        byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
        Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime == null ? "application/octet-stream" : mime);
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + safeFolder);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) throw new IllegalStateException("无法创建导出文件");
            try (OutputStream output = getContentResolver().openOutputStream(uri, "w")) {
                if (output == null) throw new IllegalStateException("无法打开导出文件");
                output.write(bytes);
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            getContentResolver().update(uri, ready, null, null);
        } catch (Exception error) {
            if (uri != null) {
                try { getContentResolver().delete(uri, null, null); } catch (Exception ignored) {}
            }
            throw error;
        }
        return "OK:Download/" + safeFolder + "/" + savedDisplayName(uri, safeName);
    }

    // MediaStore renames on collision (e.g. "name (1).json"); report the name it actually stored.
    private String savedDisplayName(Uri uri, String requestedName) {
        try (Cursor cursor = getContentResolver().query(uri,
                new String[] {MediaStore.MediaColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String stored = cursor.getString(0);
                if (stored != null && !stored.trim().isEmpty()) return stored;
            }
        } catch (Exception ignored) {}
        return requestedName;
    }

    // Match the neutral --bg-base in css/tokens.css so the system bars read as part of the page.
    private static final int INK_BACKGROUND = Color.rgb(18, 18, 18);
    private static final int PAPER_BACKGROUND = Color.rgb(246, 246, 246);

    private void applySystemBarTheme(boolean light) {
        int background = light ? PAPER_BACKGROUND : INK_BACKGROUND;
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
        int visibility = getWindow().getDecorView().getSystemUiVisibility();
        visibility = light
                ? visibility | android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                : visibility & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        visibility = light
                ? visibility | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                : visibility & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        getWindow().getDecorView().setSystemUiVisibility(visibility);
    }

    private void updateSystemBarInsets(WindowInsets insets) {
        if (insets == null) return;
        int top = insets.getInsets(WindowInsets.Type.statusBars()).top;
        int bottom = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
        top = Math.max(0, top);
        bottom = Math.max(0, bottom);
        if (statusBarInsetTop == top && navigationBarInsetBottom == bottom) return;
        statusBarInsetTop = Math.max(0, top);
        navigationBarInsetBottom = Math.max(0, bottom);
        notifySystemBarInsets();
    }

    private void notifySystemBarInsets() {
        WebView target = webView;
        if (target == null) return;
        String script = "(function(topPx,bottomPx){var dpr=Math.max(1,Number(window.devicePixelRatio)||1),"
                + "root=document.documentElement;if(!root)return;"
                + "root.style.setProperty('--native-safe-top',Math.max(0,Math.round(topPx/dpr))+'px');"
                + "root.style.setProperty('--native-safe-bottom',Math.max(0,Math.round(bottomPx/dpr))+'px');})("
                + Math.max(0, statusBarInsetTop) + "," + Math.max(0, navigationBarInsetBottom) + ")";
        target.evaluateJavascript(script, null);
    }

    private void updateImeInsets(WindowInsets insets) {
        if (insets == null) return;
        boolean visible = insets.isVisible(WindowInsets.Type.ime());
        int bottom = visible ? Math.max(0, insets.getInsets(WindowInsets.Type.ime()).bottom) : 0;
        updateImeStateAndNotify(visible, bottom);
    }

    private void resetImeReportCache() {
        lastImeVisible = false;
        lastImeBottom = -1;
        lastImeViewHeight = -1;
        lastImeBaselineHeight = -1;
    }

    private void setImeInsetsReportingEnabled(boolean enabled) {
        if (webView == null) return;
        if (imeInsetsReportingEnabled == enabled) {
            if (enabled) scheduleImeInsetsReport();
            return;
        }
        imeInsetsReportingEnabled = enabled;
        ViewTreeObserver observer = webView.getViewTreeObserver();
        if (enabled) {
            if (observer.isAlive()) observer.addOnGlobalLayoutListener(imeLayoutListener);
            scheduleImeInsetsReport();
        } else {
            webView.removeCallbacks(imeReportRunnable);
            if (observer.isAlive()) observer.removeOnGlobalLayoutListener(imeLayoutListener);
            resetImeReportCache();
            WindowInsets insets = webView.getRootWindowInsets();
            if (insets != null) updateImeInsets(insets);
            else notifyImeInsets(false, 0, webView.getHeight(), imeBaselineWebViewHeight);
        }
    }

    private void scheduleImeInsetsReport() {
        if (!imeInsetsReportingEnabled || webView == null) return;
        webView.removeCallbacks(imeReportRunnable);
        webView.post(imeReportRunnable);
    }

    private void reportImeInsets() {
        if (!imeInsetsReportingEnabled || webView == null) return;
        boolean visible = false;
        int imeBottom = 0;
        WindowInsets insets = webView.getRootWindowInsets();
        if (insets != null) {
            visible = insets.isVisible(WindowInsets.Type.ime());
            if (visible) imeBottom = Math.max(0, insets.getInsets(WindowInsets.Type.ime()).bottom);
        }
        updateImeStateAndNotify(visible, imeBottom);
    }

    private void updateImeStateAndNotify(boolean visible, int imeBottom) {
        if (webView == null) return;
        int currentHeight = Math.max(0, webView.getHeight());
        if (!visible && currentHeight > 0) imeBaselineWebViewHeight = currentHeight;
        if (imeBaselineWebViewHeight <= 0) imeBaselineWebViewHeight = currentHeight;
        if (lastImeVisible == visible && lastImeBottom == imeBottom
                && lastImeViewHeight == currentHeight && lastImeBaselineHeight == imeBaselineWebViewHeight) return;
        lastImeVisible = visible;
        lastImeBottom = imeBottom;
        lastImeViewHeight = currentHeight;
        lastImeBaselineHeight = imeBaselineWebViewHeight;
        notifyImeInsets(visible, imeBottom, currentHeight, imeBaselineWebViewHeight);
    }

    private void notifyImeInsets(boolean visible, int imeBottom, int currentHeight, int baselineHeight) {
        if (webView == null) return;
        String script = "window.__yeyuImeInsets&&window.__yeyuImeInsets("
                + (visible ? "true" : "false") + "," + Math.max(0, imeBottom) + ","
                + Math.max(0, currentHeight) + "," + Math.max(0, baselineHeight) + ")";
        webView.evaluateJavascript(script, null);
    }

    private void flushWebViewPersistence(String reason) {
        WebView target = webView;
        if (target == null) return;
        String script = "window.flushStreamDrafts&&window.flushStreamDrafts(" + JSONObject.quote(reason)
                + ");window.flushPendingSave&&window.flushPendingSave();true";
        target.evaluateJavascript(script, null);
    }

    private void requestWebViewPauseAfterStop() {
        WebView target = webView;
        final int epoch = ++webViewPauseEpoch;
        if (target == null) return;
        if (fileCallback != null) {
            flushWebViewPersistence("native_stop");
            return;
        }
        target.evaluateJavascript("window.prepareNativeWebViewStop&&window.prepareNativeWebViewStop(" + epoch + ");true", null);
    }

    private void pauseWebViewAfterPersistence(int epoch, boolean safeToPause) {
        WebView target = webView;
        if (!safeToPause || epoch != webViewPauseEpoch || !activityStopped || target == null
                || fileCallback != null || isFinishing() || isDestroyed()) return;
        target.onPause();
        target.pauseTimers();
    }

    private void readReplyStatus() {
        WebView target = webView;
        if (target == null) return;
        target.evaluateJavascript("window.nativeReplyStatus?window.nativeReplyStatus():null", value -> {
            if (target != webView || value == null || "null".equals(value)) return;
            try { applyReplyStatus(new JSONObject(value)); }
            catch (JSONException ignored) {}
        });
    }

    private void applyReplyStatus(JSONObject status) throws JSONException {
        String state = status.getString("state");
        String mark = status.getInt("run") + state;
        boolean changed = !mark.equals(replyMark);
        replyMark = mark;
        replyWriting = "working".equals(state);
        replyNoticeWanted = status.getBoolean("notify");
        replyConversation = new ReplyNotifier.Conversation(status.getString("charId"), status.getString("sessionId"));
        if (replyInBackground) {
            if (replyWriting) keepWritingReply();
            else if (changed) settleReplyInBackground("saved".equals(state), "idle".equals(state));
        }
        // A report ends the question it answers, so none goes out while one is still open.
        if (!askForReplyNotice(status.getString("ask")) && !replyInBackground) reportReplyNoticeAllowed();
        openPendingConversation();
    }

    private void keepWritingReply() {
        replyNotifier.clearResult();
        ReplyService.start(this, replyConversation);
    }

    private void settleReplyInBackground(boolean saved, boolean stopped) {
        ReplyService.stop();
        if (!stopped && replyNoticeWanted && replyNotifier.allowed()) replyNotifier.showResult(saved, replyConversation);
    }

    // The page that was writing is gone, and the reply with it.
    private void loseReply() {
        boolean lost = replyWriting && replyInBackground;
        replyWriting = false;
        replyMark = "";
        if (lost) settleReplyInBackground(false, false);
    }

    private boolean askForReplyNotice(String ask) {
        if (ask.isEmpty() || replyInBackground || replyNotifier.allowed()) return false;
        SharedPreferences preferences = getSharedPreferences(REPLY_NOTICE_PREFERENCES, MODE_PRIVATE);
        boolean granted = checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        boolean asked = preferences.getBoolean(REPLY_NOTICE_ASKED_KEY, false);
        boolean switchedOn = "switch".equals(ask);
        if (!granted && (!asked || (switchedOn && shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)))) {
            preferences.edit().putBoolean(REPLY_NOTICE_ASKED_KEY, true).apply();
            requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, REPLY_NOTICE_REQUEST);
            return true;
        } else if (switchedOn) {
            // Android no longer shows its own question; its settings page is the way that is left.
            try {
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                return true;
            } catch (RuntimeException ignored) {}
        }
        return false;
    }

    private void reportReplyNoticeAllowed() {
        if (webView != null) webView.evaluateJavascript(
                "window.setReplyNoticeAllowed&&window.setReplyNoticeAllowed(" + replyNotifier.allowed() + ");true", null);
    }

    // Runs once the page has answered, so a conversation tapped while the app was gone waits for it to start.
    private void openPendingConversation() {
        ReplyNotifier.Conversation target = conversationToOpen;
        if (target == null || webView == null) return;
        conversationToOpen = null;
        webView.evaluateJavascript("window.openReplyConversation(" + JSONObject.quote(target.characterId) + ","
                + JSONObject.quote(target.sessionId) + ");true", null);
    }

    private final class AppWebViewClient extends WebViewClient {
        private final AndroidBridge bridge = new AndroidBridge();
        @Override public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (isInternalWebViewUrl(url)) {
                notifySystemBarInsets();
                updateImeInsets(view.getRootWindowInsets());
            }
        }

        @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            if (r.isForMainFrame() && !isInternalWebViewUrl(r.getUrl().toString()))
                return new android.webkit.WebResourceResponse("text/plain","utf-8",204,"No Content",
                    java.util.Map.of("Cache-Control","no-store"),new java.io.ByteArrayInputStream(new byte[0]));
            return tavern.answer(r,bridge.token);
        }

        private boolean openExternal(Uri uri) {
            if (TavernPages.owns(uri)) return !isInternalWebViewUrl(uri.toString());
            String scheme = uri == null ? null : uri.getScheme();
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) {}
                return true;
            }

            return true;
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) {
                String scheme = request.getUrl().getScheme();
                return !"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme);
            }
            return openExternal(request.getUrl());
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recoverWebViewAfterRendererGone(view, detail.didCrash());
            return true;
        }
    }

    private void showFullscreenView(View view, WebChromeClient.CustomViewCallback callback) {
        if (view == null || view.getParent() != null || fullscreenView != null) {
            pendingCardFrontendFullscreenMode = "";
            if (callback != null) callback.onCustomViewHidden();
            return;
        }
        String cardFrontendMode = pendingCardFrontendFullscreenMode;
        pendingCardFrontendFullscreenMode = "";
        View decor = getWindow().getDecorView();
        FrameLayout stage = createFullscreenStage(view);
        fullscreenView = stage;
        fullscreenCallback = callback;
        fullscreenPreviousSystemUiVisibility = decor.getSystemUiVisibility();
        fullscreenStatusBarWasHidden = (getWindow().getAttributes().flags
                & WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0;
        fullscreenPreviousCutoutMode = getWindow().getAttributes().layoutInDisplayCutoutMode;
        setCutoutMode(WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS);
        ((ViewGroup) decor).addView(stage, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        if (webView != null) webView.setVisibility(View.INVISIBLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        decor.setSystemUiVisibility(fullscreenPreviousSystemUiVisibility
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        setRequestedOrientation("phone".equals(cardFrontendMode)
                ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        stage.requestApplyInsets();
        view.requestFocus();
    }

    // Fullscreen content keeps clear of the cutout and the gesture area, on black. Both sides give way by the width of
    // a cutout on either, so the content stays centred and sits the same in both landscape directions. The insets
    // handed on have none of it left: content that keeps to its safe area adds no second margin.
    private FrameLayout createFullscreenStage(View content) {
        FrameLayout stage = new FrameLayout(this);
        stage.setBackgroundColor(Color.BLACK);
        stage.setOnApplyWindowInsetsListener((target, insets) -> {
            Insets cutout = insets.getInsetsIgnoringVisibility(WindowInsets.Type.displayCutout());
            Insets navigation = insets.getInsetsIgnoringVisibility(WindowInsets.Type.navigationBars());
            int side = Math.max(cutout.left, cutout.right);
            int bottom = Math.max(cutout.bottom, navigation.bottom);
            target.setPadding(side, cutout.top, side, bottom);
            int handled = WindowInsets.Type.displayCutout() | WindowInsets.Type.systemBars();
            return new WindowInsets.Builder(insets)
                    .setInsets(handled, Insets.NONE)
                    .setInsetsIgnoringVisibility(handled, Insets.NONE)
                    .setDisplayCutout(null)
                    .build();
        });
        stage.addView(content, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return stage;
    }

    private void setCutoutMode(int mode) {
        WindowManager.LayoutParams attributes = getWindow().getAttributes();
        attributes.layoutInDisplayCutoutMode = mode;
        getWindow().setAttributes(attributes);
    }

    private void hideFullscreenView() {
        FrameLayout activeView = fullscreenView;
        if (activeView == null) return;
        pendingCardFrontendFullscreenMode = "";
        fullscreenView = null;
        fullscreenCallback = null;
        if (activeView.getParent() instanceof ViewGroup) {
            ((ViewGroup) activeView.getParent()).removeView(activeView);
        }
        // The page's own view goes back to the browser, which may show it again.
        activeView.removeAllViews();
        setCutoutMode(fullscreenPreviousCutoutMode);
        if (webView != null) webView.setVisibility(View.VISIBLE);
        if (!fullscreenStatusBarWasHidden) {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        }
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(fullscreenPreviousSystemUiVisibility);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        decor.requestApplyInsets();
        if (webView != null) webView.requestApplyInsets();
    }

    private void requestFullscreenExit() {
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (callback != null) callback.onCustomViewHidden();
    }

    private WebView createConfiguredWebView() {
        WebView view = new WebView(this);
        view.setBackgroundColor(INK_BACKGROUND);
        view.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        view.setOnApplyWindowInsetsListener((target, insets) -> {
            updateSystemBarInsets(insets);
            updateImeInsets(insets);
            return insets;
        });
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        AppWebViewClient client = new AppWebViewClient();
        view.setWebViewClient(client);
        view.addJavascriptInterface(client.bridge, "YeyuPlatform");
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View customView, CustomViewCallback callback) {
                showFullscreenView(customView, callback);
            }

            @Override public void onHideCustomView() {
                hideFullscreenView();
            }

            @Override public boolean onShowFileChooser(WebView ignoredView, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this, "无法打开文件选择器：" + friendlyMessage(error), Toast.LENGTH_LONG).show();
                    return false;
                }
            }
        });
        return view;
    }

    private static String withoutQueryAndFragment(String url) {
        return url == null ? "" : url.split("#", 2)[0].split("\\?", 2)[0];
    }

    private boolean isInternalWebViewUrl(String url) {
        String page = withoutQueryAndFragment(url);
        return APP_URL.equals(page) || (APP_URL+"index.html").equals(page);
    }

    private PackageInfo installedPackageInfo() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0);
        } catch (PackageManager.NameNotFoundException error) {
            return null;
        }
    }

    private String installedVersionName() {
        PackageInfo info = installedPackageInfo();
        return info == null || info.versionName == null ? "" : info.versionName;
    }

    // The page shows this versionName and compares it with published releases.
    private String appUrlWithVersion() {
        return APP_URL + "?version=" + Uri.encode(installedVersionName());
    }

    private void attachFreshWebView() {
        WebView fresh = createConfiguredWebView();
        webView = fresh;
        setImeInsetsReportingEnabled(true);
        // pauseTimers() is process-wide and may outlive the WebView that paused it.
        fresh.resumeTimers();
        setContentView(fresh);
        new HomeTransfer(fresh,appUrlWithVersion(),tavern).start();
        fresh.post(() -> {
            if (webView == fresh && fresh.getHeight() > 0) imeBaselineWebViewHeight = fresh.getHeight();
        });
    }

    private void clearImeStateForLostWebView(WebView lostView) {
        if (lostView != null) {
            lostView.removeCallbacks(imeReportRunnable);
            ViewTreeObserver observer = lostView.getViewTreeObserver();
            if (observer.isAlive()) observer.removeOnGlobalLayoutListener(imeLayoutListener);
        }
        imeInsetsReportingEnabled = false;
        imeBaselineWebViewHeight = 0;
        resetImeReportCache();
    }

    private void removeRendererGoneWebView(WebView lostView, boolean activeWebView) {
        if (lostView == null) return;
        if (activeWebView) {
            clearImeStateForLostWebView(lostView);
        }
        else lostView.removeCallbacks(imeReportRunnable);
        if (lostView.getParent() instanceof ViewGroup) ((ViewGroup) lostView.getParent()).removeView(lostView);
        try { lostView.destroy(); } catch (Exception ignored) {}
    }

    // Crashes (not system reclaims) inside a short window mean the restored page itself is killing the
    // renderer; stop rebuilding so the user is not trapped in a crash loop.
    private boolean rendererCrashLoopDetected() {
        long now = SystemClock.elapsedRealtime();
        rendererCrashTimes.addLast(now);
        while (!rendererCrashTimes.isEmpty() && now - rendererCrashTimes.peekFirst() > RENDERER_CRASH_WINDOW_MS)
            rendererCrashTimes.removeFirst();
        return rendererCrashTimes.size() >= RENDERER_CRASH_LIMIT;
    }

    private void showRendererCrashLoopPanel() {
        float density = getResources().getDisplayMetrics().density;
        int padding = Math.round(24 * density);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setBackgroundColor(INK_BACKGROUND);
        panel.setFitsSystemWindows(true);
        panel.setPadding(padding, padding, padding, padding);
        TextView title = new TextView(this);
        title.setText("网页组件连续崩溃，已停止自动重启");
        title.setTextColor(PAPER_BACKGROUND);
        title.setTextSize(18);
        title.setGravity(Gravity.CENTER);
        TextView body = new TextView(this);
        body.setText("可能是当前会话或卡片内容导致。可以点击重新加载再试一次；如仍崩溃，请重新打开应用。");
        body.setTextColor(Color.rgb(170, 170, 170));
        body.setTextSize(14);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, Math.round(12 * density), 0, Math.round(20 * density));
        Button reload = new Button(this);
        reload.setText("重新加载");
        reload.setOnClickListener(ignored -> {
            try { attachFreshWebView(); }
            catch (Exception error) {
                Toast.makeText(this, "网页组件恢复失败，请重新打开应用", Toast.LENGTH_LONG).show();
            }
        });
        panel.addView(title);
        panel.addView(body);
        panel.addView(reload, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(panel);
    }

    private void recoverWebViewAfterRendererGone(WebView lostView, boolean crashed) {
        if (lostView == null || rendererRecoveryInProgress) return;
        rendererRecoveryInProgress = true;
        try {
            boolean wasActiveWebView = lostView == webView;
            if (wasActiveWebView) loseReply();
            if (wasActiveWebView && fullscreenView != null) hideFullscreenView();
            if (wasActiveWebView) completeFileChooser(null);
            removeRendererGoneWebView(lostView, wasActiveWebView);
            if (!wasActiveWebView) return;
            webView = null;
            if (isFinishing() || isDestroyed()) return;
            if (crashed && rendererCrashLoopDetected()) {
                showRendererCrashLoopPanel();
                return;
            }
            try {
                attachFreshWebView();
                Toast.makeText(this, "网页组件已重新启动；如生成被中断，可在恢复卡片中处理已保存内容", Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {
                Toast.makeText(this, "网页组件恢复失败，请重新打开应用", Toast.LENGTH_LONG).show();
            }
        } finally {
            rendererRecoveryInProgress = false;
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebView.setWebContentsDebuggingEnabled(true);
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        getWindow().setStatusBarColor(INK_BACKGROUND);
        getWindow().setNavigationBarColor(INK_BACKGROUND);
        tavern = TavernService.get(this);
        replyNotifier = new ReplyNotifier(this);
        // A task brought back from the recent apps still carries the notification that once opened it.
        if (state == null && (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0)
            conversationToOpen = ReplyNotifier.Conversation.of(getIntent());
        attachFreshWebView();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        conversationToOpen = ReplyNotifier.Conversation.of(intent);
        readReplyStatus();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == REPLY_NOTICE_REQUEST) reportReplyNoticeAllowed();
    }

    @Override protected void onStart() {
        super.onStart();
        replyInBackground = false;
        ReplyService.stop();
        replyNotifier.clearResult();
    }

    private void completeFileChooser(Uri[] result) {
        if (fileCallback == null) return;
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == FILE_CHOOSER_REQUEST && fileCallback != null) {
            completeFileChooser(WebChromeClient.FileChooserParams.parseResult(result, data));
        }
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) { requestFullscreenExit(); return; }
        if (webView == null) { super.onBackPressed(); return; }
        webView.evaluateJavascript("window.handleNativeBack?window.handleNativeBack():false", value -> {
            if ("\"card-screen\"".equals(value)) askToLeaveCardScreen();
            else if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    private void askToLeaveCardScreen() {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this, R.style.AppDialog)
                .setTitle(R.string.card_screen_title)
                .setMessage(R.string.card_screen_message)
                .setNegativeButton(R.string.card_screen_stay, null)
                .setPositiveButton(R.string.card_screen_leave, (dialog, which) -> {
                    if (webView != null) webView.evaluateJavascript("window.leaveCardScreen()", null);
                })
                .show();
    }

    @Override protected void onPause() {
        flushWebViewPersistence("native_pause");
        super.onPause();
    }

    @Override protected void onStop() {
        activityStopped = true;
        requestWebViewPauseAfterStop();
        replyInBackground = true;
        // At once while the app still counts as just seen, then again with what the page says by now.
        if (replyWriting) keepWritingReply();
        readReplyStatus();
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        activityStopped = false;
        webViewPauseEpoch++;
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
        }
        reportReplyNoticeAllowed();
    }

    @Override protected void onDestroy() {
        activityStopped = true;
        webViewPauseEpoch++;
        if (isFinishing()) replyWriting = false;
        loseReply();
        ReplyService.stop();
        if (fullscreenView != null) hideFullscreenView();
        completeFileChooser(null);
        if (webView != null) {
            setImeInsetsReportingEnabled(false);
            webView.resumeTimers();
            webView.removeJavascriptInterface("YeyuPlatform"); webView.destroy(); webView = null;
        }
        super.onDestroy();
    }
}
