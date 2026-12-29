package com.yeyu.app;

import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.*;

/** Only two isolated built-in documents ever receive the transfer ports. Java never sees a record. */
final class HomeTransfer extends WebViewClient implements android.view.View.OnAttachStateChangeListener {
    static final String MOVING = TavernService.ORIGIN + "/moving.html";
    private static final String OLD = "file:///android_asset/old-home.html";
    private final WebView main;
    private final SharedPreferences prefs;
    private final String home;
    private final WebViewClient normal;
    private final TavernService tavern;
    private WebView old;
    private WebMessagePort control;
    private boolean disposed;

    HomeTransfer(WebView main,String home,TavernService tavern) {
        this.main = main;
        this.home = home;
        this.normal = main.getWebViewClient();
        this.tavern = tavern;
        prefs = main.getContext().getSharedPreferences("home",0);
    }

    void start() {
        main.addOnAttachStateChangeListener(this);
        if (prefs.getBoolean("ready",false)) enter();
        else {
            main.setWebViewClient(this);
            main.loadUrl(MOVING);
        }
    }

    private void enter() {
        main.setWebViewClient(normal);
        main.loadUrl(home);
        if (prefs.contains("cleanup")) main.postDelayed(this::checkReady,1000);
        else dispose();
    }

    @Override public void onViewAttachedToWindow(android.view.View v) {}
    @Override public void onViewDetachedFromWindow(android.view.View v) { dispose(); }
    @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail) {
        dispose();
        return normal.onRenderProcessGone(view,detail);
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) { return true; }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
        if (r.isForMainFrame() && MOVING.equals(r.getUrl().toString())) return tavern.answer(r,"");
        return normal.shouldInterceptRequest(v,r);
    }
    @Override public void onPageFinished(WebView v,String url) {
        if (MOVING.equals(url)) {
            closeSource();
            source(false);
        }
    }

    private void checkReady() {
        if (disposed) return;
        if (!home.equals(main.getUrl())) { main.postDelayed(this::checkReady,1000); return; }
        main.evaluateJavascript("typeof _streamDraftsLoaded!=='undefined' && _streamDraftsLoaded"
            + " && typeof _persistenceBlocked!=='undefined' && !_persistenceBlocked"
            + " && !_storageHealth.readOnlyFallback"
            + " && !document.querySelector('.storage-recovery-card')", result -> {
            if (disposed) return;
            if ("true".equals(result)) source(true);
            else main.postDelayed(this::checkReady,1000);
        });
    }

    private void source(boolean cleanup) {
        WebView view = new WebView(main.getContext());
        old = view;
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (old==v) {
                    closeSource();
                    if (!cleanup && !disposed) main.post(() -> { if (!disposed) main.reload(); });
                }
                return true;
            }
            @Override public void onPageFinished(WebView v,String url) {
                if (disposed || v!=old || !OLD.equals(url) || control!=null) return;
                if (!cleanup && !MOVING.equals(main.getUrl())) return;
                WebMessagePort[] signal = main.createWebMessageChannel();
                control = signal[0];
                control.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
                    @Override public void onMessage(WebMessagePort port,WebMessage message) {
                        if (disposed || port!=control) return;
                        String status = message.getData();
                        if (cleanup) {
                            closeSource();
                            if ("cleared".equals(status)) finishCleanup();
                        } else if ("empty".equals(status) || status.startsWith("{")) {
                            prefs.edit().putBoolean("ready",true)
                                .putString("cleanup","empty".equals(status) ? null : status).apply();
                            closeSource();
                            enter();
                        }
                    }
                });
                if (cleanup) {
                    v.postWebMessage(new WebMessage(prefs.getString("cleanup","{}"),new WebMessagePort[]{signal[1]}),Uri.EMPTY);
                } else {
                    WebMessagePort[] data = main.createWebMessageChannel();
                    main.postWebMessage(new WebMessage("receive",new WebMessagePort[]{data[0],signal[1]}),
                        Uri.parse(TavernService.ORIGIN));
                    v.postWebMessage(new WebMessage("send",new WebMessagePort[]{data[1]}),Uri.EMPTY);
                }
            }
        });
        view.loadUrl(OLD);
    }

    private void closeSource() {
        if (control!=null) { control.close(); control=null; }
        if (old!=null) { WebView v=old; old=null; v.destroy(); }
    }

    private void finishCleanup() {
        WebMessagePort[] ack=main.createWebMessageChannel();
        control=ack[0];
        control.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort p,WebMessage message) {
                if ("ok".equals(message.getData())) prefs.edit().remove("cleanup").apply();
                dispose();
            }
        });
        main.evaluateJavascript("window.addEventListener('message',function done(e){"
            + "if(e.data!=='finish-home'||!e.ports.length)return;window.removeEventListener('message',done);"
            + "YeyuTavern.library.commit([{op:'delete',store:'app_meta',key:'home-transfer-v1'}])"
            + ".then(()=>e.ports[0].postMessage('ok'),()=>e.ports[0].postMessage('retry'))})",ignored -> {
            if (!disposed) main.postWebMessage(new WebMessage("finish-home",new WebMessagePort[]{ack[1]}),
                Uri.parse(TavernService.ORIGIN));
        });
    }

    private void dispose() {
        disposed=true;
        main.removeOnAttachStateChangeListener(this);
        closeSource();
    }
}
