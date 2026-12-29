package com.yeyu.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class TavernPages {
    private final AssetManager assets;
    private final TavernService service;
    TavernPages(AssetManager assets,TavernService service) {
        this.assets = assets;
        this.service = service;
    }

    static boolean owns(Uri u) {
        return "http".equalsIgnoreCase(u.getScheme()) && "127.0.0.1".equals(u.getHost()) && u.getPort()==8000;
    }

    private static String mime(String path) {
        String ext = path.substring(path.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
        switch (ext) {
            case "js": case "mjs": return "application/javascript";
            case "css": return "text/css";
            case "html": return "text/html";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "mp3": return "audio/mpeg";
            case "wav": return "audio/wav";
            case "ogg": return "audio/ogg";
            case "m4a": return "audio/mp4";
            case "json": return "application/json";
            default:
                String known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                return known == null ? "application/octet-stream" : known;
        }
    }

    private static WebResourceResponse error(int code,String reason,Map<String,String> h) {
        return new WebResourceResponse("text/plain","utf-8",code,reason,h,new ByteArrayInputStream(new byte[0]));
    }

    // addJavascriptInterface exposes the transport in every frame. Only the trusted
    // top-level document gets the capability, closed over before other scripts run.
    private static String bridge(String token) {
        return "(function(native,key){window.AndroidBridge={"
            + "saveFile:(...a)=>native.saveFile(key,...a),"
            + "setSystemBars:v=>native.setSystemBars(key,v),"
            + "setCardFrontendFullscreenMode:v=>native.setCardFrontendFullscreenMode(key,v),"
            + "hapticLongPress:()=>native.hapticLongPress(key),"
            + "onReplyStatusChanged:()=>native.onReplyStatusChanged(key),"
            + "onWebViewPauseReady:(epoch,safe)=>native.onWebViewPauseReady(key,epoch,safe)"
            + "}})(window.YeyuPlatform,'" + token + "');";
    }

    WebResourceResponse answer(WebResourceRequest request, String token) {
        Uri url = request.getUrl();
        if (!owns(url)) return null;
        Map<String,String> h = new HashMap<>();
        h.put("Cache-Control","no-store");
        boolean head = request.getMethod().equals("HEAD");
        InputStream input = null;
        try {
            String path = url.getPath().substring(1);
            if (path.isEmpty()) path="index.html";
            if (!head && !request.getMethod().equals("GET") || path.contains("\\") || path.contains("\0")
                || Arrays.stream(path.split("/",-1)).anyMatch(p -> p.isEmpty() || p.equals(".") || p.equals("..")))
                return error(404,"Not Found",h);
            input = assets.open(path);
            if (token!=null && !head && path.endsWith(".html")) {
                String html = new String(input.readAllBytes(),UTF_8);
                input.close();
                input = new ByteArrayInputStream(html.replace("<head>","<head><script>window.__tavern="
                    + service.admit() + ";" + (path.equals("index.html") ? bridge(token) : "")
                    + "document.currentScript.remove();</script>").getBytes(UTF_8));
            }
            long size=input.available(), start=0, end=size-1;
            String range=null;
            for (Map.Entry<String,String> header : request.getRequestHeaders().entrySet())
                if ("range".equalsIgnoreCase(header.getKey())) range=header.getValue();
            h.put("Accept-Ranges","bytes");
            if (range != null) {
                try {
                    if (!range.matches("bytes=([0-9]+-[0-9]*|-[0-9]+)")) throw new NumberFormatException();
                    String[] pair=range.substring(6).split("-",-1);
                    if (pair[0].isEmpty()) start=Math.max(0,size-Long.parseLong(pair[1]));
                    else {
                        start=Long.parseLong(pair[0]);
                        if (!pair[1].isEmpty()) end=Math.min(end,Long.parseLong(pair[1]));
                    }
                    if (start>end) throw new NumberFormatException();
                    for (long left=start;left>0;) {
                        long skipped=input.skip(left);
                        if (skipped>0) left-=skipped;
                        else if (input.read()<0) throw new EOFException();
                        else left--;
                    }
                    h.put("Content-Range","bytes "+start+"-"+end+"/"+size);
                } catch (NumberFormatException bad) {
                    input.close();
                    h.put("Content-Range","bytes */"+size);
                    // WebView seeks before inspecting the HTTP error. A failed seek hides the 416.
                    return new WebResourceResponse("text/plain","utf-8",416,"Range Not Satisfiable",h,
                        new ByteArrayInputStream(new byte[0]) {
                            @Override public long skip(long n) { return n; }
                        });
                }
            }
            long length=end-start+1;
            if (head) h.put("Content-Length",Long.toString(length));
            if (head) { input.close(); input=new ByteArrayInputStream(new byte[0]); }
            final boolean ranged = range!=null;
            return new WebResourceResponse(mime(path),null,range==null?200:206,range==null?"OK":"Partial Content",h,
                new FilterInputStream(input) {
                    long left=length;
                    // AndroidStreamReader may seek by the requested offset before the first read.
                    // The underlying asset already starts there, including on kernels that don't seek.
                    boolean pendingSeek=ranged;
                    @Override public int available() throws IOException {
                        if (pendingSeek) return (int)size;
                        return (int)Math.min(left,super.available());
                    }
                    @Override public int read() throws IOException {
                        pendingSeek=false;
                        if (left<=0) return -1;
                        left--; return super.read();
                    }
                    @Override public int read(byte[] b,int off,int n) throws IOException {
                        pendingSeek=false;
                        if (left <= 0) return -1;
                        int got=super.read(b,off,(int)Math.min(n,left));
                        if (got>0) left-=got;
                        return got;
                    }
                    @Override public long skip(long n) throws IOException {
                        if (pendingSeek) { pendingSeek=false; return n; }
                        long got=super.skip(Math.min(n,left)); left-=got; return got;
                    }
                });
        } catch (Exception e) {
            if (input!=null) try { input.close(); } catch (IOException ignored) {}
            return error(404,"Not Found",h);
        }
    }
}
